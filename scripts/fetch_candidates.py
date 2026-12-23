"""예비후보자·후보자 명부 → web/data/candidates.json
중앙선거관리위원회 선거통계시스템(info.nec.go.kr)의 '예비후보자 명부'를 지역구별로 받는다.
- 2027.4.7 재·보궐선거(강원 강릉시)는 지금 등록 중
- 제23대 총선(2028.4.12)은 2027.12.14 예비후보 등록이 시작되면 같은 방식으로 저절로 채워짐(그 전에는 조회 결과가 없어 건너뜀)
공개하는 칸은 정당·이름·성별·나이·직업·경력·등록일만(주소·전과 칸은 담지 않음)
실행: python3 scripts/fetch_candidates.py"""
import datetime as dt, html, json, os, re, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "web", "data", "candidates.json")
SITE = "http://info.nec.go.kr"
ELECTIONS = [("0020270407", "2027년 4·7 재·보궐선거", "2027-04-07"), ("0020280412", "제23대 국회의원선거", "2028-04-12")]
CITY = {"1100": "서울", "2600": "부산", "2700": "대구", "2800": "인천", "2900": "광주", "3000": "대전",
        "3100": "울산", "5100": "세종", "4100": "경기", "5200": "강원", "4300": "충북", "4400": "충남",
        "5300": "전북", "4600": "전남", "4700": "경북", "4800": "경남", "4900": "제주"}
KEYS = {f["properties"]["key"] for f in json.load(open(os.path.join(ROOT, "web", "data", "districts.geojson")))["features"]}


def post(path, data):
    req = urllib.request.Request(SITE + path, data=urllib.parse.urlencode(data).encode(), headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")


def districts(eid, city):
    """그 선거에서 선거가 있는 국회의원 지역구 목록 [(코드, 이름)]"""
    try:
        d = json.loads(post("/bizcommon/selectbox/selectbox_getSggCityCodeJson.json", {"electionId": eid, "electionCode": "2", "cityCode": city}))
        return [(str(x["CODE"]), x["NAME"]) for x in d["jsonResult"]["body"]]
    except Exception:
        return []


def roster(eid, city, sgg):
    t = post("/electioninfo/electionInfo_report.xhtml", {
        "electionId": eid, "requestURI": f"/electioninfo/{eid}/pc/pcri03_ex.jsp", "topMenuId": "PC", "secondMenuId": "PCRI03", "menuId": "PCRI03",
        "statementId": "PCRI03_#2", "electionCode": "2", "cityCode": city, "sggCityCode": sgg, "townCode": "-1", "sggTownCode": "0", "x": "30", "y": "12"})
    m = re.search(r'(?s)<table[^>]*id="table01".*?</table>', t)
    out = []
    for tr in re.findall(r"(?s)<tr.*?</tr>", m[0]) if m else []:
        # 칸 안의 줄바꿈은 살려 둠(경력이 두 줄)
        cells = [re.sub(r"[ \t\r]+", " ", html.unescape(re.sub(r"<[^>]+>", "", re.sub(r"<br\s*/?>", "\n", c)))).strip() for c in re.findall(r"(?s)<td.*?</td>", tr)]
        if len(cells) < 12:
            continue
        birth = re.search(r"\((\d+)세\)", cells[5])
        career = [x.strip() for x in re.split(r"\n+|(?=\((?:전|현)\))", cells[9]) if x.strip()]
        out.append({"party": cells[1], "name": re.sub(r"\s*\(.*", "", cells[3].replace("\n", " ")).strip(), "sex": cells[4], "age": int(birth[1]) if birth else None,
                    "job": cells[7].replace("\n", " "), "career": career[:3], "date": cells[11]})
    return out


def main():
    res = {"source": "중앙선거관리위원회 선거통계시스템 예비후보자 명부", "url": SITE, "updated": dt.date.today().isoformat(), "elections": []}
    for eid, name, day in ELECTIONS:
        found = {}
        for city, sido in CITY.items():
            for sgg, nm in districts(eid, city):
                key = f"{sido} {nm}".replace(" ", "", 0)
                if key not in KEYS:
                    print("   지도에 없는 지역구 이름:", key)
                found[key] = roster(eid, city, sgg)
                time.sleep(0.15)
        if found:
            res["elections"].append({"id": eid, "name": name, "date": day, "district": found})
        print(f"{name}: 지역구 {len(found)}곳 · 예비후보 {sum(map(len, found.values()))}명")
    if not res["elections"] and os.path.exists(OUT):
        print("받은 명부가 없어 예전 자료를 그대로 둠"); return
    json.dump(res, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
