"""자동 갱신 점검(올리기 전에 돌림) — .github/workflows/update.yml
1) 숫자가 이상하면 그 자료를 직전 공개본으로 되돌리고 마지막에 실패로 알림(이상한 자료는 절대 올리지 않음)
2) 받은 날짜만 바뀌고 내용이 같으면 되돌림(쓸데없는 올리기 막기). 단 7일이 지났으면 '확인한 날짜'를 새로 올림
실행: python3 scripts/check_data.py"""
import datetime as dt, json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = "web/data/"
STAMP = ("updated", "fetched")                 # 받은 날짜 칸
git = lambda *a: subprocess.run(["git", "-C", ROOT, *a], capture_output=True)


def pair(f):
    r = git("show", "HEAD:" + DATA + f)
    return (json.loads(r.stdout) if r.returncode == 0 else None), json.load(open(os.path.join(ROOT, DATA + f), encoding="utf-8"))


def polls(old, new):
    lo, hi = new["window"]
    yield new["n"] >= 5, f"조사 {new['n']}건뿐"
    yield abs(new["gap"]) <= 30, f"보정 값 {new['gap']}"
    yield not old or abs(new["gap"] - old["gap"]) <= 12, f"보정 값이 {old and old['gap']} → {new['gap']} 로 한 번에 크게 바뀜"
    yield not old or hi >= old["window"][1], f"마지막 조사일이 {old and old['window'][1]} 보다 예전({hi})"
    yield not old or len(new["series"]) >= len(old["series"]), "추이 자료가 줄어듦"
    yield hi <= dt.date.today().isoformat(), f"조사일이 미래({hi})"


def timeline(old, new):
    p = json.load(open(os.path.join(ROOT, DATA + "poll.json"), encoding="utf-8"))
    yield new["total"] == 254 and 0 < new["poll"]["mean"] < 254, "의석 합이 이상함"
    yield new["series"][-1]["gap"] == p["gap"], "추이 끝 값과 여론조사 값이 다름"
    yield new["poll"]["lo"] <= new["poll"]["mean"] <= new["poll"]["hi"], "범위가 뒤집힘"


def candidates(old, new):
    count = lambda d: sum(len(l) for e in d["elections"] for l in e["district"].values())
    today = dt.date.today().isoformat()
    # 이미 끝난 선거가 빠지는 것은 정상, 남은 선거의 후보가 절반 넘게 사라지면 이상
    was = {**old, "elections": [e for e in old["elections"] if e["date"] >= today]} if old else None
    yield not was or count(new) >= count(was) / 2, f"예비후보 {was and count(was)}명 → {count(new)}명"
    yield all(c["name"] and c["party"] for e in new["elections"] for l in e["district"].values() for c in l), "이름·정당이 빈 후보"


GROUPS = [(["poll.json", "polls.json", "timeline.json"], {"poll.json": polls, "timeline.json": timeline}), (["candidates.json"], {"candidates.json": candidates})]


def same(f):
    old, new = pair(f)
    if old is None:
        return False
    a, b = ({k: v for k, v in d.items() if k not in STAMP} for d in (old, new))
    day = next((old[k] for k in STAMP if k in old), None)
    return a == b and not (day and (dt.date.today() - dt.date.fromisoformat(day[:10])).days >= 7)


def main():
    bad = []
    for files, tests in GROUPS:
        try:
            errs = [msg for f, t in tests.items() for ok, msg in t(*pair(f)) if not ok]
        except Exception as e:                    # 자료가 깨져 읽지 못하는 때도 되돌림
            errs = [f"{type(e).__name__}: {e}"]
        if errs or all(same(f) for f in files):
            tracked = [DATA + f for f in files if git("ls-files", "--error-unmatch", DATA + f).returncode == 0]
            git("checkout", "HEAD", "--", *tracked)
        bad += [f"{files[0]}: {m}" for m in errs]
    if not git("status", "--porcelain", DATA + "poll.json").stdout:      # 여론조사가 그대로면 원본 엑셀도 그대로 둠
        git("checkout", "HEAD", "--", "raw/nesdc_polls.xlsx")
    for m in bad:
        print("이상해서 되돌림 ·", m)
    print("바뀐 자료:", git("status", "--porcelain", "web/data").stdout.decode().split() or "없음")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
