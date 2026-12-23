"""판세 분석: 2024 총선 · 2025 대선 · 2026 지선(시·도지사)을 22대 지역구 단위로 맞춰 비교한다.

대선·지선은 국회의원 지역구별 결과가 없으므로
 1) 2024 총선 투표구별 표(raw/nec_22_precinct_raw.json)로 '어느 동이 어느 지역구인지' 짝을 만들고
 2) 대선(투표구별, raw/nec_p21_precinct_raw.json)·지선(읍면동별, raw/nec_l9_governor_raw.json)을 그 짝대로 더한다.
 - 두 지역구에 나뉜 동: 대선은 투표구 이름으로 나누고(관내사전은 투표구 득표 비율로),
   지선은 투표구가 없어 2024 선거인수 비율로 나눈다.
 - 구시군 단위로만 나오는 표(관외사전·거소·재외): 그 구시군 안 지역구별 동 득표 비율로 나눈다.
 - 선관위 총선 표는 여러 구시군에 걸친 특례 지역구를 한 구시군 표에 몰아 싣는다(성동구 금호·옥수동이 중구 표에).
   자기 구시군 표에 없는 동은 같은 시도의 다른 표에서 찾는다(aggregate 의 moved, 2026.12.23 고침: 다섯 곳 15개 동).
결과 → web/data/outlook.json
"""
import json, math, os, re, collections
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, OUT = os.path.join(ROOT, "raw"), os.path.join(ROOT, "web", "data")
CITY = {"1100": "서울", "2600": "부산", "2700": "대구", "2800": "인천", "2900": "광주", "3000": "대전",
        "3100": "울산", "5100": "세종", "4100": "경기", "5200": "강원", "4300": "충북", "4400": "충남",
        "5300": "전북", "4600": "전남", "4700": "경북", "4800": "경남", "4900": "제주"}
TOWN_ROWS = {"거소·선상투표", "거소투표", "관외사전투표", "재외투표", "국외부재자투표", "잘못 투입·구분된 투표지"}
LEFT = ["더불어민주당", "진보당", "조국혁신당", "녹색정의당", "새진보연합"]   # 민주당이 후보를 안 낸 곳은 다음 순서로 대신

def num(s):
    return int(s.replace(",", "")) if s and s.strip() else 0

def base(town):
    """구시군 이름 → 짝 맞출 때 쓰는 기준 이름. '화성시을'·'화성시동탄구'·'수원시장안구' → '화성시'/'수원시'."""
    town = re.sub(r"[갑을병정무]$", "", town)
    m = re.match(r"^(.+?[시군])(.+구)?$", town)
    return m.group(1) if m else town

def dong_of(precinct):
    """투표구 이름 → [(동 이름, 비중)]. '중계2·3동'은 그 이름 그대로,
    '광명2동·광명1동'처럼 두 동이 한 투표구를 쓰면 각 동에도 나눠 적는다."""
    whole = re.sub(r"(제?\d+)?투(표소)?$", "", precinct)
    parts = [d for d in whole.split("·") if d.endswith(("동", "읍", "면", "가"))]
    return [(whole, 1)] + ([(d, 1 / len(parts)) for d in parts] if len(parts) > 1 else [])

def loose(dong):
    """동 이름이 나뉘거나 합쳐진 경우(금암1·2동→금암동, 유림동→유림1·2동) 비교용 이름."""
    return re.sub(r"제?\d+(가)?동$", "동", dong)

def has_unit(sgg, unit):
    """지역구 이름에 그 구시군이 들어 있나 — '서울 중구성동구을'·'성동구' → 참, '부산 강서구'·'서구' → 거짓"""
    return re.search(r"(^|[시군구])" + re.escape(unit), sgg.split(" ", 1)[1]) is not None

# 2026년 7월 인천 행정구역 개편: 새 구 → 2024년 옛 구
ALIAS = {("2800", "영종구"): ["중구"], ("2800", "제물포구"): ["중구", "동구"], ("2800", "검단구"): ["서구"]}

# 이름이 바뀌거나 나뉘고 합쳐진 동 — {(시도, 기준 구시군): {옛 이름: 지금 이름들}}. 표에 같은 이름이 없을 때만, 양쪽 방향 모두 쓴다.
# 앞뒤 선거의 동별 표 수로 대조해 확인(예: 2018 지선 원미1·역곡1·2·춘의·도당동 38,972표 ↔ 2020 총선 부천동 40,959표). 2026.12.23
RENAMED = {
    ("4100", "부천시"): {                                     # 광역동 2019.7~2023.12 (2020 총선·2022 대선·지선 표)
        "심곡동": "심곡1동 심곡2동 심곡3동 원미2동 소사동", "부천동": "원미1동 역곡1동 역곡2동 춘의동 도당동",
        "신중동": "약대동 중1동 중2동 중3동 중4동", "대산동": "심곡본동 심곡본1동 송내1동 송내2동",
        "소사본동": "소사본동 소사본1동 소사본3동", "범안동": "괴안동 범박동 옥길동 역곡3동",
        "성곡동": "성곡동 고강본동 고강1동", "오정동": "오정동 원종1동 원종2동 신흥동"},
    ("4100", "광주시"): {"오포읍": "오포1동 오포2동 신현동 능평동", "중부면": "남한산성면"},
    ("4100", "하남시"): {"풍산동": "미사3동"},
    ("4100", "남양주시"): {"도농동": "다산1동", "지금동": "다산2동"},
    ("4100", "수원시"): {"태장동": "망포1동 망포2동", "금호동": "금곡동 호매실동"},
    ("4100", "고양시"): {"신도동": "삼송1동 삼송2동", "송산동": "가좌동 덕이동"},
    ("4100", "용인시"): {"역삼동": "역북동 삼가동"},
    ("4100", "안산시"): {"원곡본동": "원곡동 백운동"},
    ("4100", "화성시"): {"동탄면": "동탄6동 동탄7동 동탄8동"},
    ("4100", "김포시"): {"김포1동": "김포본동", "김포2동": "장기본동"},
    ("4100", "의정부시"): {"송산1동": "송산1동 고산동"},        # 2025년 분동
    ("4100", "안양시"): {"박달2동": "호현동"},                 # 2026년 이름 바뀜
    ("1100", "동대문구"): {"용신동": "용두동 신설동"},          # 2026년 분동
    ("4800", "김해시"): {"장유면": "장유1동 장유2동 장유3동"},
    ("5300", "전주시"): {"동산동": "여의동"}, ("4500", "전주시"): {"동산동": "여의동"},
}
# 옛 총선 표에서 이웃 구시군 표에 같이 실린 동: 21대까지 부산 '북구강서구을'의 화명·금곡동이 강서구 표에 있음(총선 비례)
NEIGHBOR = {("2600", "강서구"): ["북구"]}

def renamed(code, b, dong):
    """표에 없는 동 이름 → 같은 곳일 수 있는 이름들(앞에서부터 차례로 찾아봄)"""
    table = RENAMED.get((code, b), {})
    if dong in table:
        yield table[dong].split()
    for big, parts in table.items():
        if dong in parts.split():
            yield [big]

def respelled(dong):
    """'안심3·4동' → 안심3동·안심4동, '퇴계원면' → 퇴계원읍(승격)"""
    m = re.match(r"^(.*?\D)(\d+(?:·\d+)+)동$", dong)
    if m:
        yield [f"{m[1]}{x}동" for x in m[2].split("·")]
    if dong[-1] in "읍면동":
        yield [dong[:-1] + x for x in "읍면동" if x != dong[-1]]

def scale(v, f):
    return Counter({k: x * f for k, x in v.items()})

def pick(cands, parties):
    for p in parties:
        for i, c in enumerate(cands):
            if c.split("|")[0] == p:
                return i
    return None

def rival(cands, votes):
    """민주 계열이 아닌 후보 가운데 가장 많이 받은 후보 번호(대부분 국민의힘, 2024 화성시을은 개혁신당)."""
    idx = [i for i, c in enumerate(cands) if c.split("|")[0] not in LEFT]
    return max(idx, key=lambda i: votes[i]) if idx else None

# ── 1) 2024 총선 투표구별: 동 → 지역구 ──────────────────────────────
dong_map = collections.defaultdict(Counter)   # (시도,기준,동) → {지역구: 선거인수}
loose_map = collections.defaultdict(Counter)  # (시도,기준,비교용 동) → {지역구: 선거인수}
prec_map = {}                                 # (시도,기준,투표구) → 지역구
town_sgg = collections.defaultdict(set)       # (시도,기준) → {지역구}
for code, pages in json.load(open(os.path.join(RAW, "nec_22_precinct_raw.json"))).items():
    for page, rows in pages.items():
        b, sgg = base(page.split("|")[1]), None
        for r in rows[2:]:
            if len(r) < 4:
                continue
            if r[0] and r[1] == "계":
                sgg = CITY[code] + " " + r[0]
                town_sgg[(code, b)].add(sgg)
            elif sgg and not r[0] and r[1] not in TOWN_ROWS | {"소계", "관내사전투표", "계"}:
                for d, w in dong_of(r[1]):
                    dong_map[(code, b, d)][sgg] += num(r[2]) * w
                    loose_map[(code, b, loose(d))][sgg] += num(r[2]) * w
                prec_map[(code, b, r[1])] = sgg

# ── 2) 대선·지선 표를 지역구별로 더하기 ───────────────────────────────
def party_table(src):
    """총선 비례대표 투표구별 표 → aggregate 가 읽는 대선 표 모양으로 바꾼다.
    비례 표는 읍면동 칸이 없고 동마다 '소계' 줄로 시작(그 아래 관내사전·투표구) · 구시군 합계 줄 이름은 '계'.
    → [읍면동, 투표구, 선거인수, 투표수, 정당…, 계, 무효, 기권] · 동 이름은 그 동 첫 투표구 이름에서 뽑음"""
    out = {}
    for code, pages in src.items():
        out[code] = {}
        for page, rows in pages.items():
            new = [["읍면동명", "투표구명"] + rows[0][1:], rows[1]]
            for i, r in enumerate(rows[2:], 2):
                name, rest = r[0], r[1:]
                if name == "계":
                    new.append(["합계", ""] + rest)
                elif name.startswith("재외투표"):                       # 2020 '재외투표(공관)' 포함
                    new.append(["재외투표", ""] + rest)
                elif name in TOWN_ROWS:
                    new.append([name, ""] + rest)
                elif name == "소계":
                    dong = None
                    for x in rows[i + 1:]:
                        if x[0] == "소계":
                            break
                        if x[0] != "관내사전투표":
                            dong = re.sub(r"(제?\d+)?투(표소)?$", "", x[0]); break
                    new.append([dong or "?", "계"] + rest)
                else:
                    new.append(["", name] + rest)
            out[code][page] = new
    return out


def aggregate(src, precinct_level, stats=None, with_town=True, d_parties=None, r_parties=None):
    """{시도: {'코드|구시군': rows}} → ({지역구: Counter(D,R,valid)}, {짝 못 찾은 곳: 유효표})
    stats(Counter)를 주면 유효표가 어떻게 배정됐는지 센다 — official(선관위 합계), exact(한 지역구에 그대로),
    split(두 지역구에 나뉜 동), town(관외사전·거소·재외 등 구시군 단위 표), unknown(짝 못 찾은 새 동)
    with_town=False 면 구시군 단위 표를 빼고 더한다(그 표를 나누는 방식이 결과를 얼마나 움직이는지 점검용).
    d_parties 를 주면 그 정당들 득표를 합쳐 민주 쪽으로 본다(예: 비례 더불어민주연합 + 조국혁신당).
    r_parties 를 주면 상대 쪽을 그 정당으로 고정한다(2016·2017 호남처럼 국민의당이 1위인 곳도 보수 정당과 비교)."""
    acc, lost = collections.defaultdict(Counter), Counter()
    where = collections.defaultdict(set)          # (시도, 동) → {(그 동이 실린 구시군 표, 지역구)}
    for (c, b0, d), v in dong_map.items():
        where[(c, d)].add((b0, max(v, key=v.get)))
    for code, pages in src.items():
        for page, rows in pages.items():
            town = page.split("|")[1]
            b = base(town)
            cands = [c for c in rows[1] if c and c != "계"]
            n = len(cands)
            iDs = [i for i, c in enumerate(cands) if c.split("|")[0] in d_parties] if d_parties else \
                  [i for i in [pick(cands, LEFT)] if i is not None]
            total = next(r for r in rows[2:] if r[0] == "합계")
            tv_ = [num(x) for x in total[4:4 + n]]
            others = [i for i in range(n) if i not in iDs and cands[i].split("|")[0] not in LEFT]
            iR = max(others, key=lambda i: tv_[i]) if others else None   # 시도 전체에서 민주 쪽 아닌 1위(대선 김문수, 지선 국민의힘 후보)
            if r_parties:
                iR = pick(cands, r_parties)

            def vec(r):   # E·T(선거인수·투표수)는 투표율 분석용(scripts/report_decline.py), 판세 계산엔 안 씀
                return Counter({"D": sum(num(r[4 + i]) for i in iDs),
                                "R": num(r[4 + iR]) if iR is not None else 0, "valid": num(r[4 + n]),
                                "E": num(r[2]), "T": num(r[3])})
            bases = ALIAS.get((code, town), [b])
            sggs = set().union(*(town_sgg.get((code, x), set()) for x in bases))

            def own(dong):                                     # 자기 구시군 표에서 찾기: 같은 이름 → 이름표 → 번호만 다른 이름 → 읍 승격 등
                def together(names):
                    for x in bases:
                        got = [dong_map[(code, x, d)] for d in names if (code, x, d) in dong_map]
                        if got:
                            return sum(got, Counter())
                for x in bases + NEIGHBOR.get((code, town), []):
                    if (code, x, dong) in dong_map:
                        return dong_map[(code, x, dong)]
                for x in bases:
                    for names in renamed(code, x, dong):
                        m = together(names)
                        if m:
                            return m
                for x in bases:
                    if (code, x, loose(dong)) in loose_map:
                        return loose_map[(code, x, loose(dong))]
                for names in respelled(dong):
                    m = together(names)
                    if m:
                        return m
                return None

            moved = {}                                         # 다른 구시군 표에 실린 이 구시군 동 → 지역구
            for r in rows[2:]:
                if len(r) >= 5 + n and r[0] and r[1] == "계" and r[0] != "합계" and r[0] not in TOWN_ROWS and not own(r[0]):
                    hit = {s for b0, s in where.get((code, r[0]), ()) if b0 not in bases and any(has_unit(s, x) for x in bases)}
                    if len(hit) == 1:
                        moved[r[0]] = next(iter(hit))
                        if stats is not None:
                            stats["moved"] += num(r[4 + n])
            sggs |= set(moved.values())

            def find(dong):
                m = own(dong)
                if m:
                    return m
                if dong in moved:
                    return {moved[dong]: 1}
                if len(sggs) == 1:                             # 구시군 전체가 한 지역구
                    return {next(iter(sggs)): 1}
                return None
            local = collections.defaultdict(Counter)   # 이 구시군 안 지역구별 동 득표
            town_rows, unknown = Counter(), Counter()
            st = Counter()                             # 이 구시군의 배정 방식별 유효표
            split = None                               # 지금 읽는 '나뉜 동': [동 전체, {지역구: 투표구 합}, 선거인수 비율]

            def close_split():
                whole, parts, m = split
                if not sum(v["valid"] for v in parts.values()):        # 투표구 이름까지 바뀐 동(부천 광역동): 선거인수 비율로 나눔
                    tot = sum(m.values()) or 1
                    for s, w in m.items():
                        local[s] += scale(whole, w / tot)
                    return
                rest = whole - sum(parts.values(), Counter())          # 관내사전 등 투표구에 없는 표
                pv = sum(v["valid"] for v in parts.values()) or 1
                for s, v in parts.items():
                    local[s] += v + scale(rest, v["valid"] / pv)

            for r in rows[2:]:
                if len(r) < 5 + n or r[0] == "합계":
                    continue
                if r[0] in TOWN_ROWS:
                    town_rows += vec(r); st["town"] += vec(r)["valid"]
                elif r[0] and r[1] == "계":                            # 동 합계 줄
                    if split:
                        close_split(); split = None
                    m = find(r[0])
                    if not m:                                          # 새로 생긴 동: 아래에서 구시군 비율로 나눔
                        lost[f"{CITY[code]} {town} {r[0]}"] += vec(r)["valid"]
                        unknown += vec(r); st["unknown"] += vec(r)["valid"]
                    elif precinct_level and len(m) > 1:
                        split = [vec(r), collections.defaultdict(Counter), m]; st["split"] += vec(r)["valid"]
                    else:
                        st["exact" if len(m) == 1 else "split"] += vec(r)["valid"]
                        tot = sum(m.values()) or 1
                        for s, w in m.items():
                            local[s] += scale(vec(r), w / tot)
                elif split and not r[0] and r[1] != "관내사전투표":     # 나뉜 동의 투표구 줄
                    s = next((prec_map[(code, x, r[1])] for x in bases if (code, x, r[1]) in prec_map), None)
                    if s:
                        split[1][s] += vec(r)
            if split:
                close_split()
            if stats is not None:
                stats["official"] += vec(total)["valid"]
                if len(sggs) <= 1:                     # 구시군 전체가 한 지역구면 모든 표가 그대로 들어감
                    stats["exact"] += sum(st.values())
                else:
                    stats.update(st)
            tv = sum(v["valid"] for v in local.values()) or 1
            for s, v in local.items():
                acc[s] += v + scale((town_rows if with_town else Counter()) + unknown, v["valid"] / tv)
    return acc, lost

# 민주 계열 승리 확률 = Φ(예상 격차 / σ). σ는 scripts/calibrate.py 가 2024·2020 총선 검증(503곳)으로 정한 값:
# 민주 불리 쪽 5.0, 유리 쪽 7.5 (불리한 곳은 예상보다 더 크게 지는 일이 많아 흩어짐이 작다)
SIGMA = (5.0, 7.5)
# 예상 의석 범위: 권역마다 함께 흔들리는 폭(σ). 과거 두 총선에서 권역 평균 오차가 해마다 ±2~8%p 달라 4로 둠 —
# 이때 80% 범위가 2024(134~164, 실제 162)·2020(156~185, 실제 164) 실제 의석을 모두 포함 (scripts/calibrate.py)
SIGMA_REGION = 4.0
REGION = {"서울": "수도권", "인천": "수도권", "경기": "수도권", "대전": "충청", "세종": "충청", "충북": "충청", "충남": "충청",
          "광주": "호남", "전북": "호남", "전남": "호남", "부산": "부울경", "울산": "부울경", "경남": "부울경",
          "대구": "대구·경북", "경북": "대구·경북", "강원": "강원·제주", "제주": "강원·제주"}

def win_prob(m):
    return 0.5 * (1 + math.erf(m / (SIGMA[0] if m < 0 else SIGMA[1]) / math.sqrt(2)))

def grade(m):
    """등급 = 승리 확률 구간: 우세 90%↑ · 경합우세 70~90 · 경합 30~70 · 경합열세 10~30 · 열세 10%↓
    (예상 격차로는 대략 +9.6↑ · +3.9~9.6 · −2.6~+3.9 · −6.4~−2.6 · −6.4↓)"""
    p = win_prob(m)
    if p >= 0.9: return "우세"
    if p >= 0.7: return "경합우세"
    if p > 0.3: return "경합"
    if p > 0.1: return "경합열세"
    return "열세"


# 보수 단일화 가정: 그 지역구 이준석(2025 대선) 표의 55%가 보수 단일 후보로 간다고 봄
# 근거: 2025.5 여론조사에서 두 후보 단순 합 48.0% → 단일 후보 가상대결 43.5% (scripts/report_unique.py, 2026.10 분석)
UNI_T = 0.55


def main():
    p21_raw = json.load(open(os.path.join(RAW, "nec_p21_precinct_raw.json")))
    p21, lost_p = aggregate(p21_raw, True)
    lee, _ = aggregate(p21_raw, True, d_parties=["개혁신당"], r_parties=["국민의힘"])
    # 2026 지선은 시·도지사 대신 광역의원 비례대표 정당 투표 — 후보 개인 인기가 빠져 성향이 더 정확 (backtest·backtest2 두 검증 모두 같거나 더 높음)
    # 민주 쪽은 민주 계열 정당 합: 2026 조국혁신당이 부산·대구·경북엔 비례 후보를 안 내고 호남에선 12~15%를 받아
    # 더불어민주당만 세면 영남은 민주 쪽, 호남은 반대로 기울어 보임. 총선 지역구에선 조국혁신당 지지자도 민주 후보를 찍으므로 합이 맞음
    l9, lost_l = aggregate(json.load(open(os.path.join(RAW, "nec_l9_partylist_raw.json"))), False,
                           d_parties=["더불어민주당", "조국혁신당", "진보당", "기본소득당", "사회민주당"])

    # ── 3) 2024 총선은 공식 지역구 결과 그대로, 세 선거 비교 ──────────────────
    res = json.load(open(os.path.join(OUT, "results.json")))
    g = next(e for e in res["elections"] if e["id"] == "g22")["district"]


    out = {}
    for k in sorted(g):
        c = g[k]["cands"]
        parties = [x["party"] + "|" for x in c]
        di, ri = pick(parties, LEFT), rival(parties, [x["votes"] for x in c])
        e24 = Counter({"D": c[di]["votes"] if di is not None else 0,
                       "R": c[ri]["votes"] if ri is not None else 0, "valid": g[k]["valid"]})
        row = {}
        for eid, e in (("g22", e24), ("p21", p21.get(k)), ("l9", l9.get(k))):
            row[eid] = {"d": round(e["D"] / e["valid"] * 100, 1), "r": round(e["R"] / e["valid"] * 100, 1),
                        "m": round((e["D"] - e["R"]) / e["valid"] * 100, 1)} if e and e["valid"] else None
        notes = []
        if di is not None and c[di]["party"] != "더불어민주당":
            notes.append(f"민주당 무공천 — {c[di]['party']} {c[di]['name']} 기준")
        if ri is not None and c[ri]["party"] != "국민의힘":
            notes.append(f"상대 후보 {c[ri]['party']} {c[ri]['name']}")
        if notes:
            row["g22"]["note"] = " · ".join(notes)
        if di is None:                                   # 세종갑(민주당 공천 취소)·대구 서구·의성청송영덕울진: 민주 계열 후보 없음
            why = "(공천 취소)" if k == "세종 세종특별자치시갑" else ""
            row["g22"] = {"none": f"민주 계열 후보 없음{why} — 평균에서 제외"}
        ms = [row[x]["m"] for x in ("g22", "p21", "l9") if row[x] and "m" in row[x]]
        out[k] = dict(row, avg=round(sum(ms) / len(ms), 1), x=round(lee[k]["D"] / lee[k]["valid"] * 100, 1),
                      trend=round(row["l9"]["m"] - row["g22"]["m"], 1) if row["l9"] and "m" in row["g22"] else None)

    # 지역구 성향 = 선거마다 (지역구 격차 − 전국 평균 격차)의 평균. 예상 격차 = 성향 + 전국 분위기(화면 막대, 기본값은 세 선거 전국 평균)
    # 전국 평균 격차는 254개 지역구 단순 평균 (scripts/backtest.py 로 2024 총선 예측 검증한 방식과 같음)
    ids = ("g22", "p21", "l9")
    nat = {e: round(sum(v[e]["m"] for v in out.values() if v[e] and "m" in v[e]) /
                    sum(1 for v in out.values() if v[e] and "m" in v[e]), 1) for e in ids}
    # 기본 전국 분위기는 2026을 더불어민주당 표 기준으로: 비례 정당 합은 총선 지역구 대결보다 민주 쪽으로 크게 나옴
    # (2024 총선 비례 합 +14.3 vs 지역구 +6.4) → 성향(지역 간 차이)만 정당 합으로 고치고 분위기 수준은 그대로
    l9_dem, _ = aggregate(json.load(open(os.path.join(RAW, "nec_l9_partylist_raw.json"))), False)
    ms = [(v["D"] - v["R"]) / v["valid"] * 100 for k, v in l9_dem.items() if k in out and v["valid"]]
    env_parts = dict(nat, l9=round(sum(ms) / len(ms), 1))
    env = round(sum(env_parts.values()) / len(env_parts), 1)
    for v in out.values():
        ls = [v[e]["m"] - nat[e] for e in ids if v[e] and "m" in v[e]]
        v["lean"] = round(sum(ls) / len(ls), 1)
        v["exp"] = round(v["lean"] + env, 1)
        v["grade"] = grade(v["exp"])
        v["prob"] = round(win_prob(v["exp"]) * 100)

    json.dump({"source": "중앙선거관리위원회 선거통계시스템 투표구·읍면동별 개표결과를 22대 지역구로 다시 합산",
               "elections": [{"id": "g22", "name": "2024 총선", "desc": "2024.4.10 제22대 · 지역구 후보"},
                             {"id": "p21", "name": "2025 대선", "desc": "2025.6.3 제21대 · 이재명 · 김문수"},
                             {"id": "l9", "name": "2026 지방선거", "desc": "2026.6.3 제9회 · 광역비례 정당 투표(민주·조국·진보 등 합)"}],
               "national": nat, "env_default": env, "env_parts": env_parts, "sigma": SIGMA, "sigma_region": SIGMA_REGION, "region": REGION,
               "uni": {"t": UNI_T, "name": "이준석(2025 대선) 표의 55%가 보수 단일 후보로 간다고 가정"},
               "rule": "예상 격차 = 지역구 성향(선거별 지역구 격차 − 전국 평균 격차의 평균) + 전국 분위기 · 승리 확률 = Φ(예상 격차 / σ), σ 불리 5.0·유리 7.5 · 우세 90%↑ · 경합우세 70~90 · 경합 30~70 · 경합열세 10~30 · 열세 10%↓",
               "district": out},
              open(os.path.join(OUT, "outlook.json"), "w"), ensure_ascii=False, separators=(",", ":"))

    # ── 확인 ─────────────────────────────────────────────────────────────
    for name, acc, lost in (("대선", p21, lost_p), ("지선", l9, lost_l)):
        tot, lv = sum(v["valid"] for v in acc.values()), sum(lost.values())
        print(f"{name}: 지역구 {len([k for k in g if k in acc])}/{len(g)}곳, 지도에 없는 이름 {sorted(set(acc) - set(g))[:5]},",
              f"유효표 {tot:,.0f}, 동 짝 못 찾아 구시군 비율로 나눈 표 {lv:,} ({lv / (tot + lv) * 100:.2f}%)")
        for k, v in lost.most_common(10):
            print("   못 찾음:", k, f"{v:,}")
    print(Counter(v["grade"] for v in out.values()))


if __name__ == "__main__":
    main()
