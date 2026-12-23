"""'여론조사' 버튼 값: 중앙선거여론조사심의위원회(선관위 산하)에 등록된 전국 정당 지지도 조사의 최근 2주 평균 + 과거 선거 보정.

1) nesdc.go.kr '여론조사결과 주요 데이터'(매주 월요일 게시) 최신 글의 엑셀을 받는다
   — 2023.10.30부터 등록된 전국 조사 전부: 등록번호·조사기관·조사일자·방법·정당 지지율
2) 조사마다 민주 계열(더불어민주당+조국혁신당+진보당 …) − 국민의힘
3) 최근 2주(가장 늦게 끝난 조사 기준) 조사를 조사기관별로 먼저 평균 → 기관 평균들의 평균
   (한 기관이 여러 번 조사해도 한 표만 갖게)
4) 보정: 과거 세 선거 직전 20일 여론조사 평균(같은 방식)과 실제 전국 평균 격차(판세 계산과 같은 정의)의 차이를 평균해 더함
   — 지방선거 실제값은 광역비례 '더불어민주당' 표만 쓰므로 여론조사도 더불어민주당만으로 비교
5) 추이: 마지막 조사일에서 7일씩 거슬러 올라가며 같은 방식(그날까지 2주 평균 + 보정)으로 계산 → poll.json 의 series
   (예상 의석은 scripts/build_timeline.js 가 붙여 timeline.json 으로 저장)
6) 쓴 조사 목록: 등록번호·기관·의뢰자·조사일·방법·표본·응답률·표본오차 → web/data/polls.json (공직선거법 108조⑥ 함께 공표할 사항)
결과 → web/data/poll.json, polls.json · 실행: python3 scripts/fetch_polls.py
"""
import datetime as dt, json, os, re, statistics as st, sys, urllib.request, zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX = os.path.join(ROOT, "raw", "nesdc_polls.xlsx")
OUT = os.path.join(ROOT, "web", "data", "poll.json")
EXTRA = os.path.join(ROOT, "data", "polls_extra.json")   # 엑셀에 아직 없는 최신 등록 조사(손으로 옮김)
BASE = "https://www.nesdc.go.kr"
LIST = BASE + "/portal/bbs/B0000025/list.do?menuNo=200500"
DBLOC = ("더불어민주당", "조국혁신당", "진보당", "기본소득당", "사회민주당", "더불어민주연합", "새진보연합")
RIVAL = ("국민의힘", "국민의미래")
# 과거 선거: (날짜, 실제 전국 평균 격차 = outlook.json national 과 같은 정의, 여론조사 쪽 민주 기준)
PAST = [("2024 총선", dt.date(2024, 4, 10), 6.4, "bloc"),
        ("2025 대선", dt.date(2025, 6, 3), 8.2, "bloc"),
        ("2026 지방선거", dt.date(2026, 6, 3), 6.0, "dem")]
SERIES_FROM = dt.date(2026, 6, 4)      # 추이 시작: 제9회 지방선거 다음 날
DAYS = 14                              # '요즘 여론' = 마지막 조사일까지 2주
M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(req, timeout=60).read()


def download():
    """최신 '주요 데이터' 글 → 엑셀 첨부 받기. 돌려주는 값: 글 제목(예: 2026.10.1주차), 글 주소"""
    html = get(LIST).decode("utf-8", "ignore")
    ntt = re.search(r"view\.do[^\"?]*\?nttId=(\d+)", html).group(1)          # 주소에 ;jsessionid=… 가 끼어 있음
    view = f"{BASE}/portal/bbs/B0000025/view.do?nttId={ntt}&menuNo=200500"
    page = get(view).decode("utf-8", "ignore")
    title = re.search(r"(\d{4}\.\d{1,2}\.\d주차)[^<]*주요 데이터", page).group(1)
    for href, name in re.findall(r'href="(/portal/cmm/fms/FileDown\.do\?[^"]+)"[^>]*>\s*([^<]+?\.xlsx)', page):
        open(XLSX, "wb").write(get(BASE + href.replace("&amp;", "&")))
        return title, view
    raise SystemExit("엑셀 첨부를 찾지 못함: " + view)


def read_xlsx(path):
    """표준 라이브러리만으로 엑셀 읽기 → 시트마다 [{열: 값}]"""
    z = zipfile.ZipFile(path)
    ss = ["".join(t.text or "" for t in si.iter(M + "t")) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(M + "si")]
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    rid = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    for s in ET.fromstring(z.read("xl/workbook.xml")).iter(M + "sheet"):
        rows = []
        for r in ET.fromstring(z.read("xl/" + rels[s.get(rid)].replace("/xl/", "").lstrip("/"))).iter(M + "row"):
            out = {}
            for c in r.findall(M + "c"):
                v = c.find(M + "v")
                if v is not None:
                    out[re.match(r"[A-Z]+", c.get("r")).group()] = ss[int(v.text)] if c.get("t") == "s" else v.text
            rows.append(out)
        yield s.get("name"), rows


def end_date(s):
    """'26.09.28.~30.' · '24.06.05,06.07.' · '23.12.30.~24.01.02.' → 조사가 끝난 날"""
    n = [int(x) for x in re.findall(r"\d+", s)]
    if len(n) < 3:
        return None
    y, mo, d = n[:3]
    rest = n[3:]
    if len(rest) == 1:
        d = rest[0]
    elif len(rest) == 2:
        mo, d = rest
    elif len(rest) >= 3:
        y, mo, d = rest[-3:]
    try:
        return dt.date(2000 + y, mo, d)
    except ValueError:
        return None


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def org_name(s):
    """'여론조사공정(주)' = '여론조사공정' — 같은 기관이 두 이름으로 세어지지 않게"""
    return re.sub(r"\s*(\(주\)|㈜|주식회사)\s*", "", s.replace("\n", " ")).strip()


def polls():
    out = []
    for _, rows in read_xlsx(XLSX):
        cols = {v.replace("\n", ""): k for k, v in rows[1].items()}      # 둘째 줄 = 정당 이름
        for r in rows[2:]:
            day = end_date(r.get("D", ""))
            if not r.get("A") or not day:
                continue
            out.append({"no": r["A"], "org": org_name(r.get("B", "")), "date": day, "method": r.get("E", ""),
                        "client": r.get("C", "").replace("\n", " ").strip(), "period": r.get("D", "").replace("\n", " ").strip(),
                        "frame": r.get("F", "").replace("\n", " ").strip(), "n": int(num(r.get("G"))), "resp": round(num(r.get("I")), 1),
                        "moe": r.get("J", "").strip(), "reform": num(r.get(cols.get("개혁신당"))),
                        "bloc": round(sum(num(r.get(cols[p])) for p in DBLOC if p in cols), 1),
                        "dem": num(r.get(cols["더불어민주당"])), "R": round(sum(num(r.get(cols[p])) for p in RIVAL if p in cols), 1)})
    have = {p["no"] for p in out}
    if os.path.exists(EXTRA):
        for e in json.load(open(EXTRA))["polls"]:
            if e["no"] not in have:
                out.append({**e, "date": dt.date.fromisoformat(e["date"]), "extra": True})
    return out


def org_avg(ps, key):
    """조사기관별 평균 → 기관 평균들의 평균"""
    by = defaultdict(list)
    for p in ps:
        by[p["org"]].append(p[key] - p["R"])
    return st.mean(st.mean(v) for v in by.values()), len(by)


def window(ps, end, days=DAYS):
    return sorted((p for p in ps if end - dt.timedelta(days=days - 1) <= p["date"] <= end), key=lambda p: (p["date"], p["no"]))


def same_orgs(ps, last):
    """앞 7일과 마지막 7일에 모두 조사한 기관끼리만 견준 변화(조사 기관이 달라서 생기는 착시를 뺌)"""
    def by_org(end):
        by = defaultdict(list)
        for p in window(ps, end, 7):
            by[p["org"]].append(p["bloc"] - p["R"])
        return {o: st.mean(v) for o, v in by.items()}
    a, b = by_org(last - dt.timedelta(days=7)), by_org(last)
    d = [b[o] - a[o] for o in a if o in b]
    return {"orgs": len(d), "down": sum(x < 0 for x in d), "up": sum(x > 0 for x in d), "chg": round(st.mean(d), 1)} if d else None


def main():
    title, view = download()
    ps = polls()
    past = []
    for name, day, actual, key in PAST:
        w = [p for p in ps if day - dt.timedelta(days=20) <= p["date"] < day]
        avg, n_org = org_avg(w, key)
        past.append({"name": name, "date": day.isoformat(), "poll": round(avg, 1), "actual": actual, "diff": round(actual - avg, 1),
                     "n": len(w), "orgs": n_org, "basis": "민주 계열" if key == "bloc" else "더불어민주당"})
    corr = round(st.mean(x["diff"] for x in past), 1)
    last = max(p["date"] for p in ps)

    series, end = [], last                       # 마지막 조사일부터 한 주씩 거슬러 — 맨 끝 값이 곧 '요즘 여론'
    while end - dt.timedelta(days=DAYS - 1) >= SERIES_FROM:
        w = window(ps, end)
        if w:
            avg, n_org = org_avg(w, "bloc")
            series.append({"d": end.isoformat(), "n": len(w), "orgs": n_org, "avg": round(avg, 1), "gap": round(avg + corr, 1)})
        end -= dt.timedelta(days=7)
    series.reverse()

    recent, now = window(ps, last), series[-1]
    week = same_orgs(ps, last)
    row = lambda p: {"no": p["no"], "org": p["org"], "client": p.get("client", ""), "date": p["date"].isoformat(), "period": p.get("period", ""),
                     "method": p["method"], "frame": p.get("frame", ""), "n": p.get("n"), "resp": p.get("resp"), "moe": p.get("moe", ""),
                     "bloc": p["bloc"], "R": p["R"], **({"extra": True} if p.get("extra") else {})}
    out = {"kind": "average", "source": "중앙선거여론조사심의위원회 '여론조사결과 주요 데이터' " + title, "url": view,
           "window": [recent[0]["date"].isoformat(), last.isoformat()], "days": DAYS, "n": now["n"], "orgs": now["orgs"],
           "avg": now["avg"], "correction": corr, "gap": now["gap"], "week": week, "past": past, "series": series,
           "extra": sum(1 for p in recent if p.get("extra")), "updated": dt.date.today().isoformat()}
    json.dump(out, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
    used = [p for p in ps if p["date"] >= dt.date.fromisoformat(series[0]["d"]) - dt.timedelta(days=DAYS - 1)]
    json.dump({"source": out["source"], "url": view, "polls": [row(p) for p in sorted(used, key=lambda p: (p["date"], p["no"]), reverse=True)]},
              open(os.path.join(os.path.dirname(OUT), "polls.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"{title}: 전국 조사 {len(ps)}건 · 최근 2주({out['window'][0]}~{out['window'][1]}) {now['n']}건 {now['orgs']}개 기관")
    print(f"평균 {now['avg']:+.1f} · 과거 보정 {corr:+.1f} → 요즘 여론 {now['gap']:+.1f} · 두 주 모두 조사한 기관 {week}")
    for x in past:
        print(f"  {x['name']}: 직전 20일 {x['n']}건({x['orgs']}개 기관, {x['basis']}) {x['poll']:+.1f} → 실제 {x['actual']:+.1f} ({x['diff']:+.1f})")
    print("추이:", " ".join(f"{x['d'][5:]} {x['gap']:+.1f}" for x in series))


if __name__ == "__main__":
    main()
