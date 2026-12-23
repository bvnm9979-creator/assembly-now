"""의원별 22대 국회 대표발의 법안 수 → web/data/bills.json (의원 화면 '법안' 칸)
열린국회정보 '국회의원 발의법률안'(nzmimeepazxkubdpn)에서 의원 이름으로 걸러 건수만 센다.
- 통과 = 원안가결 + 수정가결, 대안에 반영 = 대안반영폐기 + 수정안반영폐기(내용이 다른 법안에 합쳐져 처리됨)
- 최근 3건은 제목·날짜·주소도 남긴다
- 이름이 같은 의원은 의원 번호(RST_MONA_CD)로 나눠 센다
국회 서버가 해외 접속을 막아 GitHub 자동 갱신에서는 못 받는다 → 내 컴퓨터에서 실행: python3 scripts/fetch_bills.py"""
import collections, datetime as dt, json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = "nzmimeepazxkubdpn"
KEY = os.environ.get("ASSEMBLY_KEY")
OUT = os.path.join(ROOT, "web", "data", "bills.json")
LETTERS = ("가 나 다 라 마 바 사 아 자 차 카 타 파 하 고 공 국 기 노 도 문 민 방 법 변 보 부 산 상 소 수 식 신 안 약 어 여 연 영 예 외 위 유 은 의 이 인 임 재 저 전 정 "
           "조 주 중 증 지 직 진 채 청 체 초 최 축 출 통 특 평 폐 표 필 학 한 할 항 해 행 헌 형 화 환 활 회").split()


def q(page=1, **f):
    p = dict(Type="json", pIndex=page, pSize=5, AGE=22, **f, **({"KEY": KEY} if KEY else {}))
    u = f"https://open.assembly.go.kr/portal/openapi/{API}?" + urllib.parse.urlencode(p)
    for i in range(4):
        try:
            d = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read().decode())
            break
        except Exception:
            time.sleep(1 + i)
    else:
        raise RuntimeError("국회 서버가 답하지 않음")
    if API not in d:                    # 결과 없음
        if (d.get("RESULT") or {}).get("CODE") != "INFO-200":
            raise RuntimeError(json.dumps(d, ensure_ascii=False)[:200])
        return 0, []
    return d[API][0]["head"][0]["list_total_count"], d[API][1]["row"]


def one(m):
    who = {"PROPOSER": m["HG_NM"] + "의원"}
    n, rows = q(**who)
    cnt = {r: q(PROC_RESULT=r, **who)[0] if n else 0 for r in ("원안가결", "수정가결", "대안반영폐기", "수정안반영폐기")}
    return n, cnt, rows


TWIN = {}


def same_name(m):
    """이름이 같은 의원: 인증키 없이는 앞 5건만 보이므로 '등 N인'으로, 많으면 법안 이름 글자로 더 나눠 전부 받은 뒤 의원 번호로 가른다"""
    name = m["HG_NM"] + "의원"
    if name not in TWIN:
        with ThreadPoolExecutor(6) as ex:
            groups = list(ex.map(lambda k: q(PROPOSER=f"{name} 등 {k}인"), range(10, 101)))
            rows = {}
            for k, (n, r) in enumerate(groups, 10):
                got = {x["BILL_ID"]: x for x in r}
                if n > len(got):
                    for _, r2 in ex.map(lambda t: q(PROPOSER=f"{name} 등 {k}인", BILL_NAME=t), LETTERS):
                        got.update({x["BILL_ID"]: x for x in r2})
                rows.update(got)
        TWIN[name] = (rows, q(PROPOSER=name)[0] - len(rows))
    rows, left = TWIN[name]
    mine = sorted((r for r in rows.values() if m["MONA_CD"] in (r["RST_MONA_CD"] or "")), key=lambda r: r["PROPOSE_DT"], reverse=True)
    return (None if left else len(mine)), collections.Counter(r["PROC_RESULT"] for r in mine), mine


def main():
    members = json.load(open(os.path.join(ROOT, "data", "members_raw.json"), encoding="utf-8"))["members"]
    twins = {n for n, c in collections.Counter(m["HG_NM"] for m in members).items() if c > 1}

    def run(m):
        n, c, rows = (same_name if m["HG_NM"] in twins else one)(m)
        wrong = [r for r in rows if m["MONA_CD"] not in (r["RST_MONA_CD"] or "")]
        return m, {"n": n, "pass": c["원안가결"] + c["수정가결"], "alt": c["대안반영폐기"] + c["수정안반영폐기"],
                   "last": [[r["BILL_NAME"], r["PROPOSE_DT"], r["BILL_ID"]] for r in rows[:3]]}, len(wrong)
    out, bad = {}, []
    for m in members:                   # 이름이 같은 의원은 먼저 한 번에 받아 둔다(안에서 여럿을 동시에 받음)
        if m["HG_NM"] in twins:
            same_name(m)
    with ThreadPoolExecutor(6) as ex:
        for m, v, wrong in ex.map(run, members):
            out[m["HG_NM"] + ("|" + m["BTH_DATE"] if m["HG_NM"] in twins else "")] = v
            if wrong:
                bad.append(m["HG_NM"])
    total = q()[0]
    print(f"의원 {len(out)}명 · 대표발의 합 {sum(v['n'] or 0 for v in out.values())}건 / 국회 전체 {total}건 · 통과 {sum(v['pass'] for v in out.values())} · 대안 반영 {sum(v['alt'] for v in out.values())}")
    print("이름이 같은 의원:", sorted(twins) or "없음", "· 다른 사람 법안이 섞인 이름:", bad or "없음")
    if len(out) != len(members):
        sys.exit("의원 수가 맞지 않아 저장하지 않음")
    for k in [k for k, v in out.items() if v["n"] is None]:       # 다 가르지 못한 이름은 틀린 수를 보이느니 뺀다
        print("다 나누지 못해 뺌:", k); del out[k]
    json.dump({"updated": dt.date.today().isoformat(), "total": total, "m": out}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
