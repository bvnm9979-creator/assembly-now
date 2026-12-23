"""상황판 '바뀐 것' → web/data/changes.json
지금 자료(web/data)를 직전 공개본(git HEAD)과 견줘 달라진 점을 쉬운 문장으로 남긴다(최근 60줄).
실행: python3 scripts/build_changes.py [--base 커밋] [--note "직접 적을 문장"]  — 커밋하기 전에 돌린다"""
import argparse, datetime as dt, json, os, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")
OUT = os.path.join(DATA, "changes.json")
KST = dt.timezone(dt.timedelta(hours=9))


def new(f):
    p = os.path.join(DATA, f)
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else None


def old(f, base):
    r = subprocess.run(["git", "-C", ROOT, "show", f"{base}:web/data/{f}"], capture_output=True)
    return json.loads(r.stdout) if r.returncode == 0 else None


def josa(w, a="이", b="가"):                       # 받침에 맞는 조사
    c = ord(w[-1]) - 0xAC00
    return w + (a if 0 <= c < 11172 and c % 28 else b)


def diff(base):
    out, md = [], lambda d: f"{int(d[5:7])}월 {int(d[8:10])}일"
    a, b = old("timeline.json", base), new("timeline.json")
    pa, pb = old("poll.json", base), new("poll.json")
    if pb and (not pa or pa["window"][1] != pb["window"][1]):
        was = f"{a['poll']['mean']}석에서 " if a and a["poll"]["mean"] != b["poll"]["mean"] else ""
        out.append(f"여론조사를 {md(pb['window'][1])} 조사까지 반영했어요. 요즘 여론 기준 예상 의석은 {was}{b['poll']['mean']}석{'으로 바뀌었어요' if was else '이에요'}.")
    if a and a["base"]["mean"] != b["base"]["mean"]:
        out.append(f"지난 선거 기준 예상 의석이 {a['base']['mean']}석에서 {b['base']['mean']}석으로 바뀌었어요.")
    ca, cb = old("candidates.json", base), new("candidates.json")
    if cb:
        was = {(e["id"], k, c["party"], c["name"]) for e in (ca or {"elections": []})["elections"] for k, l in e["district"].items() for c in l}
        now = {(e["id"], k, c["party"], c["name"]) for e in cb["elections"] for k, l in e["district"].items() for c in l}
        for label, s in (("예비후보 등록", now - was), ("예비후보 명단에서 빠짐", was - now)):
            by = {}
            for _, k, p, n in sorted(s): by.setdefault(k, []).append(f"{n}({p})")
            if len(by) > 5: out.append(f"{label}: {len(by)}개 지역구 {len(s)}명")
            else: out += [f"{label}: {k} {', '.join(v)}" for k, v in by.items()]
    ma, mb = old("members.json", base), new("members.json")
    if ma and mb:
        cm = 0
        for k in sorted(set(ma["district"]) | set(mb["district"])):
            x, y = ma["district"].get(k), mb["district"].get(k)
            if x and not y: out.append(f"{k} 지역구가 공석이 됐어요.")
            elif y and not x: out.append(f"{k}에 {y['name']} 의원({y['party']})이 새로 들어왔어요.")
            elif x["name"] != y["name"]: out.append(f"{k} 의원이 {josa(x['name'], '에서', '에서')} {y['name']}({y['party']})로 바뀌었어요.")
            elif x["party"] != y["party"]: out.append(f"{y['name']} 의원({k}) 소속이 {x['party']}에서 {y['party']}(으)로 바뀌었어요.")
            elif x.get("cmit") != y.get("cmit"): cm += 1
        pa_, pb_ = {m["name"]: m for m in ma["pr"]}, {m["name"]: m for m in mb["pr"]}
        out += [f"비례대표 {josa(n)} 새로 들어왔어요({pb_[n]['party']})." for n in sorted(set(pb_) - set(pa_))]
        out += [f"비례대표 {josa(n)} 물러났어요({pa_[n]['party']})." for n in sorted(set(pa_) - set(pb_))]
        cm += sum(1 for n in set(pa_) & set(pb_) if pa_[n].get("cmit") != pb_[n].get("cmit"))
        if cm: out.append(f"의원 {cm}명의 위원회 정보를 새로 고쳤어요.")
    ha, hb = old("chairs.json", base), new("chairs.json")
    if ha and hb:
        moved = [(k, (hb["district"][k].get("chair") or {}).get("name") or "공석") for k in hb["district"]
                 if (ha["district"].get(k, {}).get("chair") or {}).get("name") != (hb["district"][k].get("chair") or {}).get("name")]
        if len(moved) > 6: out.append(f"민주당 지역위원장 {len(moved)}곳을 새로 고쳤어요.")
        else: out += [f"민주당 지역위원장: {k} {n}" for k, n in moved]
    ra, rb = old("redistrict.json", base), new("redistrict.json")
    if ra and rb and ra["asof"] != rb["asof"]:
        c = lambda r: sum(1 for x in r["district"].values() if x["st"] in ("넘침", "모자람"))
        out.append(f"인구를 {rb['asof'].replace('-', '년 ')}월 것으로 바꿨어요. 선거구 기준 밖은 {c(ra)}곳에서 {c(rb)}곳.")
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--base", default="HEAD"); ap.add_argument("--note", action="append", default=[])
    a = ap.parse_args()
    today = dt.datetime.now(KST).date().isoformat()
    had = (new("changes.json") or {"items": []})["items"]
    add = [t for t in a.note + diff(a.base) if t not in {x["t"] for x in had}]
    json.dump({"items": ([{"d": today, "t": t} for t in add] + had)[:60]}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"바뀐 것 {len(add)}줄"); [print(" ·", t) for t in add]
