"""상황판이 쓰는 자료 네 가지를 한 번에 만든다. 실행: python3 scripts/build_board.py
1) map-lite.json   : 실제 지도 경계를 가볍게 줄인 그림(상황판·브리핑·카드·공유 그림용, 1.6MB → 60KB 안팎)
2) redistrict.json : 지역구 인구와 다음 선거구 개편 기준(인구 2:1)에 걸리는 곳
3) dongs.json      : 읍면동 → 지역구 (동 이름 검색용)
4) by2027.json     : 2027.4.7 강릉 보궐선거 — 읍면동별 최근 세 선거 결과
원자료: districts.geojson(선거구 경계), raw/pop/age_YYYYMM.csv(행정안전부 주민등록 인구), raw/nec_*(선관위 투표구별 개표)"""
import collections, csv, glob, json, math, os, re, sys
from collections import Counter

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_outlook as bo

ROOT = bo.ROOT if hasattr(bo, "ROOT") else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "web", "data")


def save(name, obj):
    p = os.path.join(DATA, name)
    json.dump(obj, open(p, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"{name} {os.path.getsize(p) / 1024:.0f}KB")


# ── 1) 간단 지도 ─────────────────────────────────────────
def maplite(H=1000, tol=1.6, min_area=14):
    """이웃한 지역구가 같은 선을 나눠 갖도록 '갈림점 사이 선' 단위로 줄인다(더글러스-포이커)."""
    geo = json.load(open(os.path.join(DATA, "districts.geojson")))["features"]
    LON0, LAT1, LAT0 = 124.55, 38.65, 33.08
    S = H / (LAT1 - LAT0); K = math.cos(math.radians(36)) * S
    px = lambda p: ((p[0] - LON0) * K, (LAT1 - p[1]) * S)
    rings = []                                       # (지역구, 점 목록)
    for f in geo:
        g = f["geometry"]
        for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
            for r in poly:
                rings.append((f["properties"]["key"], [tuple(p[:2]) for p in r]))
    owner = collections.defaultdict(set)
    for k, r in rings:
        for a, b in zip(r, r[1:]):
            owner[frozenset((a, b))].add(k)
    deg, kinds = collections.defaultdict(set), collections.defaultdict(set)
    for e, ks in owner.items():
        for p in e:
            deg[p].add(e); kinds[p].add(frozenset(ks))
    node = lambda p: len(deg[p]) != 2 or len(kinds[p]) > 1
    cache = {}

    def simplify(line):
        key = tuple(line)
        if key in cache: return cache[key]
        if key[::-1] in cache: return cache[key[::-1]][::-1]
        P = [px(p) for p in line]
        keep, stack = {0, len(P) - 1}, [(0, len(P) - 1)]
        while stack:
            i, j = stack.pop()
            (x1, y1), (x2, y2) = P[i], P[j]
            L = math.hypot(x2 - x1, y2 - y1); best, bi = tol, None
            for m in range(i + 1, j):
                x, y = P[m]
                d = abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / L if L else math.hypot(x - x1, y - y1)
                if d > best: best, bi = d, m
            if bi is not None:
                keep.add(bi); stack += [(i, bi), (bi, j)]
        out = [tuple(round(v) for v in P[i]) for i in sorted(keep)]
        cache[key] = out
        return out

    area = lambda q: abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(q, q[1:]))) / 2
    shapes = collections.defaultdict(list)
    for k, r in rings:
        idx = [i for i, p in enumerate(r[:-1]) if node(p)]
        if idx:
            r2 = r[idx[0]:-1] + r[:idx[0]] + [r[idx[0]]]
            cut = [i for i, p in enumerate(r2) if node(p)]
        else:                                         # 섬: 가장 먼 두 점에서 끊음
            a = min(range(len(r) - 1), key=lambda i: r[i]); r2 = r[a:-1] + r[:a] + [r[a]]
            far = max(range(len(r2)), key=lambda i: math.dist(r2[i], r2[0])); cut = [0, far, len(r2) - 1]
        pts = []
        for i, j in zip(cut, cut[1:]):
            seg = simplify(r2[i:j + 1]); pts += seg if not pts else seg[1:]
        dedup = [p for i, p in enumerate(pts) if i == 0 or p != pts[i - 1]]
        shapes[k].append((area([px(p) for p in r]), dedup))

    def path(q):
        s, (x, y) = f"M{q[0][0]} {q[0][1]}l", q[0]
        for a, b in q[1:-1]:
            s += f"{a - x} {b - y} "; x, y = a, b
        return re.sub(r" (?=-)", "", s.strip()) + "z"

    d, c = {}, {}
    for k, qs in shapes.items():
        qs.sort(key=lambda t: -t[0])
        good = [q for a, q in qs if (a >= min_area and len(q) >= 4)] or [qs[0][1]]
        if len(good[0]) < 4:                          # 아주 작은 도심 지역구: 네모라도 남김
            xs, ys = [p[0] for p in good[0]], [p[1] for p in good[0]]
            x0, y0 = min(xs), min(ys); good = [[(x0, y0), (x0 + 2, y0), (x0 + 2, y0 + 2), (x0, y0 + 2), (x0, y0)]]
        d[k] = "".join(path(q) for q in good)
        big = good[0]; A = cx = cy = 0                # 무게중심(이름표·깜빡임 위치)
        for (x1, y1), (x2, y2) in zip(big, big[1:]):
            t = x1 * y2 - x2 * y1; A += t; cx += (x1 + x2) * t; cy += (y1 + y2) * t
        c[k] = [round(cx / (3 * A)), round(cy / (3 * A))] if A else list(big[0])
    # 시도 경계: 양쪽 지역구의 시도가 다르거나 바다와 닿은 선
    sido_edges, done = [], set()
    for k, r in rings:
        idx = [i for i, p in enumerate(r[:-1]) if node(p)]
        if not idx: continue
        r2 = r[idx[0]:-1] + r[:idx[0]] + [r[idx[0]]]; cut = [i for i, p in enumerate(r2) if node(p)]
        for i, j in zip(cut, cut[1:]):
            ks = owner[frozenset((r2[i], r2[i + 1]))]
            key = frozenset((tuple(r2[i:j + 1]), tuple(r2[i:j + 1][::-1])))
            if len(ks) == 2 and len({x.split()[0] for x in ks}) == 2 and key not in done:
                done.add(key); q = simplify(r2[i:j + 1])
                if len(q) > 1:
                    s, (x, y) = f"M{q[0][0]} {q[0][1]}l", q[0]
                    for a, b in q[1:]: s += f"{a - x} {b - y} "; x, y = a, b
                    sido_edges.append(re.sub(r" (?=-)", "", s.strip()))
    W = round((131.95 - LON0) * K)
    save("map-lite.json", {"w": W, "h": H, "d": d, "c": c, "sido": "".join(sido_edges)})
    assert len(d) == 254


# ── 2) 선거구 인구 ────────────────────────────────────────
SIDO = {"서울특별시": "1100", "부산광역시": "2600", "대구광역시": "2700", "인천광역시": "2800", "광주광역시": "2900", "대전광역시": "3000",
        "울산광역시": "3100", "세종특별자치시": "5100", "경기도": "4100", "강원특별자치도": "5200", "충청북도": "4300", "충청남도": "4400",
        "전북특별자치도": "5300", "전라남도": "4600", "경상북도": "4700", "경상남도": "4800", "제주특별자치도": "4900"}
# 2024 총선 뒤 새로 생기거나 이름이 바뀐 동 → 갈라져 나온 옛 동(지역구는 옛 동과 같음)
NEW_DONG = {("4100", "의정부시", "고산동"): "송산1동", ("4300", "청주시흥덕구", "봉명2·송정동"): "봉명제2·송정동", ("4300", "청주시상당구", "탑대성동"): "탑·대성동",
            ("1100", "동대문구", "용두동"): "용신동", ("1100", "동대문구", "신설동"): "용신동", ("4100", "용인시처인구", "양지읍"): "양지면",
            ("5100", "세종특별자치시", "집현동"): "반곡동", ("4100", "안양시만안구", "명학동"): "안양8동", ("4100", "안양시만안구", "병목안동"): "안양9동"}
bo.ALIAS.setdefault(("2800", "서해구"), ["서구"])          # 2026.7 인천 서구 → 서해구·검단구


def population():
    path = sorted(glob.glob(os.path.join(ROOT, "raw", "pop", "age_*.csv")))[-1]
    rows = list(csv.reader(open(path, encoding="cp949")))
    col = next(i for i, h in enumerate(rows[0]) if h.endswith("_계_총인구수"))
    num = lambda s: int(s.replace(",", "")) if s.strip() else 0
    pop, nation = {}, 0
    for r in rows[1:]:
        name = re.sub(r"\(\d+\)$", "", r[0]).split()
        code = re.search(r"\((\d{10})\)", r[0])[1]
        if code.endswith("00000000"):                 # 시도 줄(세종은 시도·시 두 줄로 나와 이름으로 세면 두 번 더해짐)
            nation += num(r[col])
        if code.endswith("00000"):                    # 시도·구시군 줄
            continue
        if name and name[0] == "세종특별자치시" and len(name) == 2:
            name = [name[0], "세종특별자치시", name[1]]
        if name and name[0] == "전남광주통합특별시" and len(name) >= 3:      # 2026 행정통합 → 옛 광주·전남으로 나눠 봄
            name[0] = "광주광역시" if name[1] in ("광산구", "남구", "동구", "북구", "서구") else "전라남도"
        if len(name) >= 3 and name[-1].endswith("출장소"):                  # 출장소 인구는 속한 읍면동에 더함
            m = re.match(r"^(.+?[읍면동])", name[-1]) or re.match(r"^(.+?[읍면동])$", name[-2])
            name = name[:2] + [m.group(1)] if m else name
        assert len(name) >= 3 and name[0] in SIDO, r[0]
        if num(r[col]):
            k = (SIDO[name[0]], "".join(name[1:-1]), name[-1].replace(".", "·"))
            pop[k] = pop.get(k, 0) + num(r[col])
    ym = re.search(r"(\d{4})(\d{2})", os.path.basename(path))
    return pop, nation, f"{ym[1]}-{ym[2]}"


def locate(code, town, dong):
    """읍면동 → {지역구: 비율}"""
    b = bo.base(town)
    for x in bo.ALIAS.get((code, town), []) + [b] + bo.NEIGHBOR.get((code, b), []):
        for name in [dong, NEW_DONG.get((code, town, dong))]:
            if not name: continue
            m = bo.dong_map.get((code, x, name)) or bo.loose_map.get((code, x, bo.loose(name)))
            if m:
                t = sum(m.values()); return {s: w / t for s, w in m.items()}
        for names in list(bo.renamed(code, x, dong)) + list(bo.respelled(dong)):
            got = [bo.dong_map.get((code, x, n)) or bo.loose_map.get((code, x, bo.loose(n))) for n in names]
            got = [g for g in got if g]
            if got:
                c = sum(got, Counter()); t = sum(c.values()); return {s: w / t for s, w in c.items()}
    # 여러 지역구에 걸친 구에서 이웃 지역구에 붙은 동(예: 성동구 금호동 → 중구성동구을)은 다른 구 표에 실려 있음
    near = [m for (c, t, d), m in bo.dong_map.items() if c == code and d == dong and any(bo.has_unit(s, re.sub(r"(시|군|구)$", r"\1", b)) for s in m)]
    if len(near) == 1:
        t = sum(near[0].values()); return {s: w / t for s, w in near[0].items()}
    one = bo.town_sgg.get((code, b), ())
    return {next(iter(one)): 1} if len(one) == 1 else {}


def redistrict():
    pop, nation, ym = population()
    agg, lost, dongs = Counter(), {}, collections.defaultdict(list)
    for (code, town, dong), n in pop.items():
        m = locate(code, town, dong)
        if not m: lost[(code, town, dong)] = n; continue
        for s, w in m.items():
            agg[s] += n * w
            if not dong.endswith("출장소"): dongs[s].append((town, dong))
    print(f"인구 {ym}: 읍면동 {len(pop):,}개 · 전국 {nation:,}명 · 지역구 합 {sum(agg.values()):,.0f}명 · 짝 못 찾은 동 {len(lost)}개 {lost}")
    assert len(agg) == 254 and not lost and abs(sum(agg.values()) - nation) < 1
    avg = nation / 254; lo, hi = avg * 2 / 3, avg * 4 / 3
    d = {}
    for k, n in agg.items():
        st = "넘침" if n > hi else "모자람" if n < lo else "아슬아슬 넘침" if n > hi * .97 else "아슬아슬 모자람" if n < lo * 1.03 else "적정"
        d[k] = {"pop": round(n), "st": st}
    save("redistrict.json", {"asof": ym, "nation": nation, "avg": round(avg), "lo": round(lo), "hi": round(hi), "district": d})
    print("  ", Counter(x["st"] for x in d.values()))
    for st in ("넘침", "모자람"):
        print("  ", st, ", ".join(f"{k} {v['pop']:,}" for k, v in sorted(d.items(), key=lambda x: -x[1]["pop"]) if v["st"] == st))
    # ── 3) 동 이름 검색 ── 지역구마다 '구시군 동 동 동' (구시군이 여럿이면 | 로 나눔)
    out = {}
    for k in sorted(dongs):
        by = collections.OrderedDict()
        for t, x in dongs[k]: by.setdefault(t, []).append(x)
        out[k] = "|".join(t + ":" + " ".join(sorted(set(x))) for t, x in by.items())
    save("dongs.json", out)


# ── 4) 강릉 보궐선거: 읍면동별 최근 세 선거 ─────────────────
def byelection():
    L = lambda f: json.load(open(os.path.join(ROOT, "raw", f)))["5200"]
    page = lambda d: next(v for k, v in d.items() if k.endswith("강릉시"))
    n = lambda s: int(s.replace(",", "")) if s else 0
    D = {"더불어민주당", "조국혁신당", "진보당", "기본소득당", "사회민주당"}
    rows = collections.OrderedDict()

    def add(eid, dong, cands, r, off):
        votes = [n(x) for x in r[off:off + len(cands) - 1]]
        names = [c.split("|")[0] for c in cands[:-1]]
        rows.setdefault(dong, {})[eid] = {"e": n(r[off - 2]), "t": n(r[off - 1]), "v": sum(votes),
                                          "d": sum(v for c, v in zip(names, votes) if c in D), "r": sum(v for c, v in zip(names, votes) if c == "국민의힘"),
                                          "x": sum(v for c, v in zip(names, votes) if c == "개혁신당")}
    for eid, f in (("p21", "nec_p21_precinct_raw.json"), ("l9", "nec_l9_partylist_raw.json")):
        t = page(L(f))
        for r in t[2:]:
            if r[0] == "합계" or r[1] == "계" or (not r[1] and r[0]):
                add(eid, r[0], t[1], r, 4)
    t = page(L("nec_22_precinct_raw.json")); cur = None
    for i, r in enumerate(t[2:], 2):
        if r[0] and r[1] == "계": add("g22", "합계", t[1], r, 4)
        elif r[1] == "소계":
            dong = re.sub(r"(제?\d+)?투(표소)?$", "", next(x[1] for x in t[i + 1:] if x[1] != "관내사전투표"))
            add("g22", dong, t[1], r, 4)
        elif r[1] and not r[0] and r[1] in ("거소·선상투표", "관외사전투표", "국외부재자투표", "재외투표"):
            add("g22", r[1], t[1], r, 4)
    total = rows.pop("합계")
    dongs = {k: v for k, v in rows.items() if re.search(r"[읍면동]$", k)}
    for eid in ("g22", "p21", "l9"):
        assert abs(sum(x[eid]["v"] for x in rows.values() if eid in x) - total[eid]["v"]) == 0, eid
        assert all(eid in x for x in dongs.values()), (eid, [k for k, x in dongs.items() if eid not in x])
    save("by2027.json", {"key": "강원 강릉시", "date": "2027-04-07", "total": total, "dong": dongs,
                         "elections": [{"id": "g22", "name": "2024 총선", "date": "2024.4.10"}, {"id": "p21", "name": "2025 대선", "date": "2025.6.3"},
                                       {"id": "l9", "name": "2026 지방선거 비례", "date": "2026.6.3"}]})
    m = lambda x: round((x["d"] - x["r"]) / x["v"] * 100, 1)
    print("   강릉 전체", {e: m(total[e]) for e in total}, f"· 읍면동 {len(dongs)}곳", {k: m(v["l9"]) for k, v in dongs.items()})


if __name__ == "__main__":
    maplite(); redistrict(); byelection()
