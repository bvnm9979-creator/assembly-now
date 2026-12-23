/*
 * Copyright (c) 2026 고현석. All rights reserved.
 * 무단 복제·배포·전송·2차 가공 및 도용 금지. 위반 시 저작권법 등 관련 법령에 따라 민·형사상 법적 조치를 취할 수 있습니다.
 */
// 어셈블리나우 — 의원·판세·흐름·선거구 지도와 정보 창. 상황판·보궐 화면은 board.js, 판세 계산식은 model.js

// 배포 버전: index.html 의 app.js?v=… (배포 때 커밋 번호로 자동으로 바뀜) → 자료 파일에도 붙여 예전 파일 캐시를 피함
const BUILD = new URL(document.currentScript.src).searchParams.get("v") || "";

const PARTY_COLOR = {
  "더불어민주당": "#1F5BC4",
  "국민의힘": "#E2333C",
  "조국혁신당": "#0BA0DA",
  "개혁신당": "#FF8A1F",
  "진보당": "#B8256A",
  "기본소득당": "#00A497",
  "사회민주당": "#EDB200",
  "무소속": "#9A9FA8",
  // 선거 결과에만 나오는 정당
  "새로운미래": "#2E9C9A",
  "녹색정의당": "#E9B800",
  "새미래민주당": "#4FA3C7",
};
// 의석도·막대에서 왼쪽→오른쪽 순서
const PARTY_ORDER = ["진보당", "기본소득당", "사회민주당", "조국혁신당", "더불어민주당", "무소속", "개혁신당", "국민의힘"];
const OFF = "#E3E5E9";            // 정당 선택 시 나머지
const VACANT = "#FFFFFF";
const KOREA = [[124.6, 33.1], [132.0, 38.65]];   // 동쪽 끝은 독도(131.87)까지
const colorOf = (p) => (p === "공석" ? VACANT : PARTY_COLOR[p] || "#B8BBC2");
// 정당 필터를 반영한 실제 칠할 색
const paint = (p) => (!state.party || state.party === p ? colorOf(p) : OFF);
// 판세: 세 선거(2024 총선·2025 대선·2026 지선) 민주 득표율 − 상대 후보 득표율 평균
const GRADES = [["우세", "#1F5BC4"], ["경합우세", "#8DB1EC"], ["경합", "#F0C24B"], ["경합열세", "#F3A3A7"], ["열세", "#E2333C"]];
const GRADE_COLOR = Object.fromEntries(GRADES);
const gpaint = (g) => (!state.grade || state.grade === g ? GRADE_COLOR[g] || "#B8BBC2" : OFF);
// 흐름: 2020~2026 선거 6번으로 본 6년 변화(전국 분위기 영향 뺌, scripts/build_trend.py) → 5단계
// 이름은 모두 '민주당 입장에서' (좋아짐 = 민주당에 유리해짐)
const TCLS = [["확실히 좋아짐", "#1F5BC4"], ["좋아짐", "#8DB1EC"], ["그대로", "#CDD1D8"], ["나빠짐", "#F3A3A7"], ["확실히 나빠짐", "#E2333C"]];
const TCLS_COLOR = Object.fromEntries(TCLS);
const TREND_STEP = 3;   // ±3%p 넘으면 좋아짐·나빠짐 (확실히 = 통계상 우연으로 보기 어려운 곳)
const tclsOf = (t) => !t ? "" : t.cls ? t.cls : t.sig ? (t.chg > 0 ? "확실히 좋아짐" : "확실히 나빠짐") : t.chg >= TREND_STEP ? "좋아짐" : t.chg <= -TREND_STEP ? "나빠짐" : "그대로";
// 6년 변화를 말로: +7.9 → '민주당에 7.9%p 유리해짐'
const chgSay = (x) => x > 0 ? `민주당에 ${x.toFixed(1)}%p 유리해짐` : x < 0 ? `민주당에 ${(-x).toFixed(1)}%p 불리해짐` : "변화 없음";
const tpaint = (c) => (!state.grade || state.grade === c ? TCLS_COLOR[c] || "#B8BBC2" : OFF);
// 선거구 개편: 인구가 기준(평균의 3분의 2~3분의 4)을 넘거나 모자라는 곳 — 정당 색과 헷갈리지 않게 보라·황토
const RCLS = [["넘침", "#6B3FA0"], ["아슬아슬 넘침", "#C3AEDD"], ["적정", "#D5D8DD"], ["아슬아슬 모자람", "#E8CB93"], ["모자람", "#B36B00"]];
const RCLS_COLOR = Object.fromEntries(RCLS);
const rpaint = (c) => (!state.grade || state.grade === c ? RCLS_COLOR[c] || "#B8BBC2" : OFF);
// 지역구 칸 색: 지금 색칠 기준(의원 / 판세 / 흐름 / 선거구)에 따라
const cellColor = (key) => {
  if (state.mode === "outlook") return gpaint(state.outlook?.district[key]?.grade);
  if (state.mode === "trend") return tpaint(state.trend?.district[key]?.cls);
  if (state.mode === "redist") return rpaint(state.redist?.district[key]?.st);
  const m = state.members.district[key];
  return paint(m ? m.party : "공석");
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const state = { members: null, hexes: null, geo: null, sido: null, party: null, sel: null, map: null, view: "geo", counts: [],
                mode: "board", grade: null, outlook: null, chairs: null, regAdj: {}, uni: false };   // regAdj: 권역별 조정(%p) · uni: 보수 단일화 가정

// 서버가 잠깐 오류(503 등)를 내면 최대 4번까지 다시 받음 · 같은 파일은 한 번만 받음
const loading = {};
function load(f) {
  return loading[f] ??= (async () => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch("data/" + f + (BUILD ? "?v=" + BUILD : ""));
        if (r.ok) return await r.json();
        throw Object.assign(new Error(r.status), { gone: r.status === 404 });
      } catch (e) {
        if (i >= 3 || e.gone) { delete loading[f]; throw e; }
        await new Promise((ok) => setTimeout(ok, 800 * (i + 1)));
      }
    }
  })();
}
const soft = (f) => load(f).catch(() => null);   // 없어도 화면은 뜨는 자료

// 공직선거법 제108조 ①: 총선 6일 전(2028.4.6)부터 투표 마감(4.12 18시)까지 여론조사 결과를 보이지 않음
const pollBan = () => Date.now() >= Date.parse("2028-04-06T00:00+09:00") && Date.now() < Date.parse("2028-04-12T18:00+09:00");

async function init() {
  trackBarHeight();
  setupMenu();
  setupTabs();
  setupSheet();
  try {
    const [members, outlook, poll, cal] = await Promise.all([load("members.json"), load("outlook.json"), soft("poll.json"), soft("calibration.json")]);
    Object.assign(state, { members, outlook, poll: pollBan() ? null : poll, cal });
  } catch {
    $("#board").innerHTML = `<p class="loading">자료를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</p>`;
    return;
  }
  state.keys = Object.keys(state.outlook.district);
  state.counts = partyCounts();
  $("#prcount").textContent = state.members.pr.length;
  loadScenario();
  setupSearch();
  route();
  addEventListener("popstate", route);
  addEventListener("hashchange", route);
  // 나머지는 화면이 뜬 뒤에 이어서 받음(지역구 정보 창에 쓰임)
  Promise.all(["results.json", "local.json", "chairs.json", "redistrict.json", "candidates.json"].map(soft)).then(([results, local, chairs, redist, cand]) => {
    Object.assign(state, { results, local, chairs, redist, cand });
    refresh();
  });
  soft("trend.json").then((t) => {
    if (!t) return;
    for (const d of Object.values(t.district)) d.cls = tclsOf(d);
    state.trend = t;
    tagGeo(); refresh();
  });
  Promise.all(["accuracy.json", "partylist_test.json", "backtest3.json", "ablation.json"].map(soft))
    .then(([acc, pltest, bt3, abl]) => { Object.assign(state, { acc, pltest, bt3, abl }); if (state.mode === "outlook" && !state.sel) refresh(); });
}

// ── 주소 ↔ 화면 ────────────────────────────────────────
// ?mode=outlook|trend|seat|redist|by (없으면 상황판, 지역구 이름만 있으면 의원) · #지역구
const MODES = ["board", "outlook", "trend", "seat", "redist", "by"];
const isMap = (m) => !["board", "by"].includes(m);
const isKey = (k) => !!k && (k in state.outlook.district);
function readURL() {
  const m = new URLSearchParams(location.search).get("mode");
  let key = ""; try { key = decodeURIComponent(location.hash.slice(1)); } catch {}
  key = isKey(key) ? key : null;
  return { mode: MODES.includes(m) ? m : key ? "seat" : "board", key };
}
function urlOf(mode, key) {
  const u = new URL(location.href);
  mode === "board" ? u.searchParams.delete("mode") : u.searchParams.set("mode", mode);
  for (const x of ["env", "r", "uni"]) u.searchParams.delete(x);
  if (mode === "outlook") {
    const r = REGIONS.filter((g) => state.regAdj[g]).map((g) => g + ":" + state.regAdj[g]).join(",");
    if (state.env !== state.outlook.env_default) u.searchParams.set("env", state.env);
    if (r) u.searchParams.set("r", r);
    if (state.uni) u.searchParams.set("uni", "1");
  }
  u.hash = key ? "#" + encodeURIComponent(key) : "";
  return u.pathname + u.search + (key ? u.hash : "");
}
// 화면 이동은 모두 여기로: 주소를 남겨 두므로 휴대폰 '뒤로 가기'가 앞 화면으로 돌아감
function go(mode, key = null, { fly = true, replace = false } = {}) {
  const url = urlOf(mode, key);
  if (url !== location.pathname + location.search + location.hash) {
    history.replaceState({ ...history.state, y: scrollY, top: $("#panel").scrollTop }, "");
    history[replace ? "replaceState" : "pushState"](replace ? history.state : {}, "", url);
  }
  apply(mode, key, fly);
}
function route(e) {
  const { mode, key } = readURL();
  if (e?.type === "hashchange" && mode === state.mode && key === state.sel) return;
  if (mode === "outlook") loadScenario();
  apply(mode, key, true);
  if (!isMap(mode)) scrollTo(0, history.state?.y || 0);
  else if (e?.type === "popstate" && !key) $("#panel").scrollTop = state.listScroll = history.state?.top || 0;
}
const PAGE_TITLE = { board: "2028 총선 상황판", outlook: "총선 판세", trend: "민주당 흐름", seat: "22대 국회의원", redist: "선거구 개편", by: "4·7 강릉 보궐선거" };
function apply(mode, key, fly) {
  const changed = mode !== state.mode || !document.body.dataset.ready;
  document.body.dataset.ready = "1";
  state.mode = mode;
  document.body.dataset.page = mode;
  document.body.classList.toggle("has-sel", !!key);
  document.title = `${key ? key + " · " : ""}${PAGE_TITLE[mode]} · 어셈블리나우`;
  $("#pageTitle").textContent = key ? `${key} ${PAGE_TITLE[mode]}` : PAGE_TITLE[mode];
  $("#board").hidden = mode !== "board";
  $("#by").hidden = mode !== "by";
  $("#stage").hidden = !isMap(mode);
  $$("#menu a").forEach((a) => { const on = a.dataset.go === mode || (mode === "by" && a.dataset.go === "board"); a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
  hideTip();
  if (!isMap(mode)) {
    state.sel = null;
    if (changed) scrollTo(0, 0);
    return mode === "board" ? drawBoard() : drawBy();
  }
  if (changed) { state.party = null; state.grade = null; state.listScroll = 0; $("#parties").classList.remove("filtering"); if (matchMedia(NARROW).matches) scrollTo(0, 0); }
  drawStrip();
  state.sel = key;
  ensureMap();
  if (state.view === "pr" && (key || mode !== "seat")) switchView("geo");
  $("[data-view=pr]").hidden = mode !== "seat";
  if (changed) repaint();
  highlightGeo(key, fly && state.view === "geo");
  highlightHex(key);
  key ? showDistrict(key) : showOverview();
  sheetTo(key ? "half" : matchMedia(NARROW).matches ? (changed ? "half" : state.sheet || "half") : "half");
  if (mode === "outlook" && changed && !methodHidden()) openWelcome();
}
// 자료가 늦게 도착했을 때 지금 화면을 다시 그림
function refresh() {
  if (!state.outlook) return;
  if (state.mode === "board") return drawBoard();
  if (state.mode === "by") return drawBy();
  drawStrip(); repaint();
  const y = $("#panel").scrollTop;
  state.sel ? showDistrict(state.sel) : showOverview();
  $("#panel").scrollTop = y;
}
function setupMenu() {
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-go]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || !state.outlook) return;
    e.preventDefault();
    if (a.dataset.env !== undefined) { state.regAdj = {}; state.uni = a.dataset.uni === "1"; applyEnv(+a.dataset.env); }
    // 지역구를 보다가 다른 메뉴를 누르면 그 지역구를 그대로 들고 감
    const keep = a.closest("#menu") && isMap(a.dataset.go) && isMap(state.mode) && a.dataset.go !== state.mode ? state.sel : null;
    go(a.dataset.go, a.dataset.k || keep);
  });
}
// 좁은 화면(휴대폰): 지도 위로 정보 창이 아래에서 올라옴
const NARROW = "(max-width: 820px)";
function sheetSizes() {
  const h = $("#stage").clientHeight || innerHeight * 0.7;
  return { peek: 92, half: Math.round(h * (state.sel ? 0.54 : 0.47)), full: Math.round(h - 10) };
}
function sheetTo(s) {
  state.sheet = s;
  const el = $("#sheet"), narrow = matchMedia(NARROW).matches;
  el.style.height = narrow ? sheetSizes()[s] + "px" : "";
  el.dataset.s = s;
  $("#grab").setAttribute("aria-label", s === "full" ? "정보 창 줄이기" : "정보 창 크게 보기");
}
function setupSheet() {
  const el = $("#sheet"), grab = $("#grab");
  let drag = null;
  grab.addEventListener("pointerdown", (e) => {
    drag = { y: e.clientY, h: el.offsetHeight, t: e.timeStamp, moved: false };
    grab.setPointerCapture(e.pointerId);
    el.classList.add("dragging");
  });
  grab.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const z = sheetSizes(), dy = drag.y - e.clientY;
    if (Math.abs(dy) > 5) drag.moved = true;
    el.style.height = Math.max(z.peek, Math.min(z.full, drag.h + dy)) + "px";
  });
  const end = (e) => {
    if (!drag) return;
    el.classList.remove("dragging");
    const z = sheetSizes(), order = ["peek", "half", "full"], dy = drag.y - e.clientY, v = dy / Math.max(1, e.timeStamp - drag.t);
    const near = order.reduce((a, b) => Math.abs(z[b] - el.offsetHeight) < Math.abs(z[a] - el.offsetHeight) ? b : a);
    const from = order.indexOf(state.sheet || "half");
    drag.moved ? sheetTo(Math.abs(v) > 0.5 ? order[Math.max(0, Math.min(2, from + Math.sign(v)))] : near) : sheetTo(state.sheet === "half" ? "full" : "half");
    drag = null;
  };
  grab.addEventListener("pointerup", end);
  grab.addEventListener("pointercancel", end);
  grab.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sheetTo(state.sheet === "half" ? "full" : "half"); } });
  new ResizeObserver(() => { if (!drag) sheetTo(state.sheet || "half"); }).observe($("#stage"));   // 위 띠 높이·화면 방향이 바뀌면 다시 맞춤
}

// 고정 띠 높이를 CSS 변수로(패널·지도 높이 계산용)
function trackBarHeight() {
  const set = () => document.documentElement.style.setProperty("--bar-h", $("#bar").offsetHeight + "px");
  new ResizeObserver(set).observe($("#bar"));
  set();
}

// ── 의석 집계 ───────────────────────────────────────────
function partyCounts() {
  const c = {};
  const add = (p, k) => { c[p] ??= { party: p, district: 0, pr: 0 }; c[p][k]++; };
  Object.values(state.members.district).forEach((m) => add(m.party, "district"));
  state.members.pr.forEach((m) => add(m.party, "pr"));
  const rank = (p) => { const i = PARTY_ORDER.indexOf(p); return i < 0 ? PARTY_ORDER.length - 1.5 : i; };
  const list = Object.values(c).map((x) => ({ ...x, total: x.district + x.pr })).sort((a, b) => rank(a.party) - rank(b.party));
  const vac = state.members.vacant.length;
  if (vac) list.push({ party: "공석", district: vac, pr: 0, total: vac });
  return list;
}

// ── 상단 띠: 막대 + 1·2당 ───────────────────────────────
function drawScore() {
  $("#seatbar").innerHTML = state.counts.map((x) =>
    `<span data-p="${esc(x.party)}" style="flex:${x.total}" title="${esc(x.party)} ${x.total}석"></span>`).join("");
  const top = state.counts.filter((x) => x.party !== "공석").sort((a, b) => b.total - a.total);
  const [a, b] = [top[0], top[1]].sort((x, y) => PARTY_ORDER.indexOf(x.party) - PARTY_ORDER.indexOf(y.party));
  $("#leadL").innerHTML = `<i style="background:${colorOf(a.party)}"></i>${esc(a.party)} <b>${a.total}</b>`;
  $("#leadR").innerHTML = `<b>${b.total}</b> ${esc(b.party)}<i style="background:${colorOf(b.party)}"></i>`;
  paintScore();
}
function paintScore() {
  $$("#seatbar span").forEach((s) => {
    const p = s.dataset.p;
    s.style.background = p === "공석" && (!state.party || state.party === "공석")
      ? "repeating-linear-gradient(135deg,#fff 0 3px,#c9ccd2 3px 6px)" : paint(p);
  });
}

// ── 정당 선택 ───────────────────────────────────────────
function drawParties() {
  const byTotal = [...state.counts].sort((a, b) => (a.party === "공석") - (b.party === "공석") || b.total - a.total);
  $("#parties").innerHTML = byTotal.map((x) =>
    `<button data-p="${esc(x.party)}" style="--c:${x.party === "공석" ? "#888" : colorOf(x.party)}" aria-pressed="false">
       <i style="background:${colorOf(x.party)};${x.party === "공석" ? "box-shadow:inset 0 0 0 1px #888" : ""}"></i>${esc(x.party)} <b>${x.total}</b>
     </button>`).join("");
  $("#parties").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    setParty(state.party === b.dataset.p ? null : b.dataset.p);
  };
}

// 예상 격차 = 지역구 성향 + 전국 분위기 → 승리 확률 → 등급 (scripts/build_outlook.py 와 같은 기준)
// 승리 확률 = Φ(예상 격차 / σ) — 식은 model.js, σ는 과거 총선 검증으로 정한 값(scripts/calibrate.py)
const probOf = (m) => MODEL.prob(m, state.outlook?.sigma);
const gradeOf = (m) => MODEL.gradeOf(probOf(m));
const pct = (m) => { const p = Math.round(probOf(m) * 100); return p >= 99 ? "99% 이상" : p <= 1 ? "1% 미만" : p + "%"; };
// 등급 경계를 예상 격차로: 확률 90·70·30·10% 지점
const GRADE_CUTS = () => { const [l, r] = state.outlook?.sigma || [5, 7.5]; return [1.2816 * r, 0.5244 * r, -0.5244 * l, -1.2816 * l].map((x) => Math.round(x * 10) / 10); };
function gradeRange(i) {
  const c = GRADE_CUTS(), f = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1);
  return ["격차 " + f(c[0]) + " 이상", f(c[1]) + " ~ " + f(c[0]), f(c[2]) + " ~ " + f(c[1]), f(c[3]) + " ~ " + f(c[2]), f(c[3]) + " 미만"][i];
}
const GRADE_PROB = ["90% 이상", "70~90%", "30~70%", "10~30%", "10% 미만"];
// 권역: 시도 → 수도권·충청·호남·부울경·대구·경북·강원·제주 (outlook.json region)
const regionOf = (key) => state.outlook?.region?.[key.split(" ")[0]] || "";
const REGIONS = MODEL.REGIONS;
// 시나리오 링크: 전국 분위기·권역 조정을 주소에 담아 그대로 공유 (?mode=outlook&env=3&r=부울경:-2,호남:1)
function loadScenario() {
  const q = new URLSearchParams(location.search), o = state.outlook;
  const clamp = (x, a) => Math.max(-a, Math.min(a, Math.round(x * 10) / 10));
  const env = parseFloat(q.get("env"));
  state.regAdj = {};
  for (const part of (q.get("r") || "").split(",")) {
    const [g, v] = part.split(":");
    if (REGIONS.includes(g) && isFinite(+v) && +v) state.regAdj[g] = clamp(+v, 10);
  }
  state.uni = q.get("uni") === "1";
  if (Object.keys(state.regAdj).length || state.uni) state.regOpen = true;
  applyEnv(isFinite(env) ? clamp(env, 15) : o.env_default);
}
function saveScenario() { history.replaceState(history.state, "", urlOf(state.mode, state.sel)); }
function scenarioText() {
  const r = REGIONS.filter((g) => state.regAdj[g]).map((g) => `${g} ${signed(state.regAdj[g])}`);
  return `전국 분위기 ${envLabel(state.env)}${r.length ? " · " + r.join(" · ") : ""}${state.uni ? " · 보수 단일화" : ""}`;
}

function applyEnv(env) {
  state.env = env;
  const o = state.outlook;
  for (const [k, d] of Object.entries(o.district)) {
    d.adj = state.regAdj[regionOf(k)] || 0;
    d.cut = state.uni ? Math.round(o.uni.t * d.x * 10) / 10 : 0;      // 보수 단일화로 상대 쪽에 더해질 몫
    d.exp = MODEL.expected(o, k, env, state.regAdj, state.uni);
    d.grade = gradeOf(d.exp);
  }
  tagGeo();
}
// 지도 조각에 지금 색칠 기준 값을 붙임
function tagGeo() {
  if (!state.geo) return;
  for (const f of state.geo.features) {
    const k = f.properties.key;
    Object.assign(f.properties, { grade: state.outlook.district[k]?.grade || "", tcls: state.trend?.district[k]?.cls || "", rst: state.redist?.district[k]?.st || "" });
  }
  state.map?.getSource("d")?.setData(state.geo);
}

// 머리띠: 화면마다 요약 막대 + 골라 보기 단추
function drawStrip() {
  const m = state.mode;
  if (m === "outlook") drawGrades();
  else if (m === "trend") drawTrendBar();
  else if (m === "redist") drawRedistBar();
  else { drawParties(); drawScore(); $(".majority").textContent = "과반 150"; if (state.party) setParty(state.party); }
  if (state.grade) markGrade();
}
const markGrade = () => $$("#parties button").forEach((b) => { b.classList.toggle("on", b.dataset.g === state.grade); b.setAttribute("aria-pressed", b.dataset.g === state.grade); });
// 5단계 단추(판세·흐름·선거구 공통): 누르면 그 단계만 표시
function gradeButtons(list, count) {
  $("#parties").innerHTML = list.map(([g, c]) =>
    `<button data-g="${g}" style="--c:${c}" aria-pressed="false"><i style="background:${c}"></i>${g} <b>${count(g)}</b></button>`).join("");
  $("#parties").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    setGrade(state.grade === b.dataset.g ? null : b.dataset.g);
  };
}
function drawRedistBar() {
  const d = Object.values(state.redist?.district || {}), n = (c) => d.filter((x) => x.st === c).length;
  $(".majority").textContent = "254곳";
  $("#leadL").innerHTML = `<i style="background:${RCLS_COLOR["넘침"]}"></i>인구 넘침 <b>${n("넘침")}</b>`;
  $("#leadR").innerHTML = `<b>${n("모자람")}</b> 모자람<i style="background:${RCLS_COLOR["모자람"]}"></i>`;
  $("#seatbar").innerHTML = RCLS.map(([c, col]) => n(c) ? `<span style="flex:${n(c)};background:${col}" title="${c} ${n(c)}곳"></span>` : "").join("");
  gradeButtons(RCLS, n);
}
function drawOutlookScore() {
  if (!state.outlook) return;
  const s = seatSim(), d = Object.values(state.outlook.district);
  $(".majority").textContent = `과반 ${s.half}`;
  $("#leadL").innerHTML = `<i style="background:#1F5BC4"></i>민주 계열 예상 <b>${s.mean}</b>`;
  $("#leadR").innerHTML = `<b>${s.total - s.mean}</b> 국민의힘 등<i style="background:#E2333C"></i>`;
  $("#seatbar").innerHTML = GRADES.map(([g, c]) => { const k = d.filter((x) => x.grade === g).length;
    return k ? `<span style="flex:${k};background:${c}" title="${g} ${k}곳"></span>` : ""; }).join("");
}

// 판세 모드의 띠: 우세~열세 버튼(누르면 그 등급만 표시)
function drawGrades() {
  drawOutlookScore();
  gradeButtons(GRADES, (g) => Object.values(state.outlook.district).filter((d) => d.grade === g).length);
}

// 흐름 모드의 띠: 오름·내림 곳 수 + 5단계 버튼(누르면 그 단계만 표시)
function drawTrendBar() {
  const d = Object.values(state.trend?.district || {});
  const n = (c) => d.filter((x) => x.cls === c).length;
  $(".majority").textContent = `${d.length}곳`;
  $("#leadL").innerHTML = `<i style="background:#1F5BC4"></i>좋아진 곳 <b>${d.filter((x) => x.cls.endsWith("좋아짐")).length}</b>`;
  $("#leadR").innerHTML = `<b>${d.filter((x) => x.cls.endsWith("나빠짐")).length}</b> 나빠진 곳<i style="background:#E2333C"></i>`;
  $("#seatbar").innerHTML = TCLS.map(([c, col]) => n(c) ? `<span style="flex:${n(c)};background:${col}" title="${c} ${n(c)}곳"></span>` : "").join("");
  gradeButtons(TCLS, n);
}

function setGrade(g) {
  state.grade = g;
  $("#parties").classList.toggle("filtering", !!g);
  markGrade();
  repaint();
  state.listScroll = 0;
  if (state.sel) go(state.mode, null); else showOverview();
}

// ── 자판: 지역구를 연 채로 ← → 다음 지역구 · Esc 목록 ─────────
document.addEventListener("keydown", (e) => {
  if (!isMap(state.mode) || !state.sel || $("#method") || e.target.closest("input, select, textarea")) return;
  if (e.key === "Escape") clearSelection();
  if (e.key === "ArrowLeft") $("#prevK")?.click();
  if (e.key === "ArrowRight") $("#nextK")?.click();
});
// 지도·육각형 색 다시 칠하기
function repaint() {
  if (state.map?.getLayer("fill")) state.map.setPaintProperty("fill", "fill-color", fillExpr());
  $$("#hex .cell").forEach((c) => c.setAttribute("fill", cellColor(c.dataset.key)));
}

function setParty(p) {
  state.party = p;
  $("#parties").classList.toggle("filtering", !!p);
  $$("#parties button").forEach((b) => { b.classList.toggle("on", b.dataset.p === p); b.setAttribute("aria-pressed", b.dataset.p === p); });
  paintScore();
  repaint();
  $$("#view-pr .prgroup").forEach((g) => (g.hidden = !!p && g.dataset.p !== p));
  $$(".hemi circle").forEach((c) => c.setAttribute("fill", paint(c.dataset.p)));
  $$(".table tr[data-p]").forEach((r) => (r.style.opacity = !p || r.dataset.p === p ? 1 : 0.4));
}

// ── 실제 지도 ───────────────────────────────────────────
function fillExpr() {
  if (state.mode === "outlook") {
    const g = ["match", ["get", "grade"]];
    for (const [k] of GRADES) g.push(k, gpaint(k));
    g.push("#B8BBC2");
    return g;
  }
  if (state.mode === "trend") {
    const g = ["match", ["get", "tcls"]];
    for (const [k] of TCLS) g.push(k, tpaint(k));
    g.push("#B8BBC2");
    return g;
  }
  if (state.mode === "redist") {
    const g = ["match", ["get", "rst"]];
    for (const [k] of RCLS) g.push(k, rpaint(k));
    g.push("#D5D8DD");
    return g;
  }
  const e = ["match", ["get", "party"]];
  for (const p of [...Object.keys(PARTY_COLOR), "공석"]) e.push(p, paint(p));
  e.push(state.party ? OFF : "#B8BBC2");
  return e;
}

// 지도 부품과 경계 자료(약 3MB)는 지도 화면에 처음 들어올 때만 받음 — 상황판은 가볍게
let mapJob = null;
function ensureMap() {
  if (mapJob) { requestAnimationFrame(() => state.map?.resize()); return mapJob; }
  $("#map").innerHTML = `<p class="loading">지도를 불러오는 중이에요</p>`;
  const v = BUILD ? "?v=" + BUILD : "";
  const lib = new Promise((ok, no) => {
    const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "vendor/maplibre-gl.css" + v });
    document.head.prepend(css);
    document.head.append(Object.assign(document.createElement("script"), { src: "vendor/maplibre-gl.js" + v, onload: ok, onerror: no }));
  });
  mapJob = Promise.all([load("districts.geojson"), load("sido.geojson"), load("hex.json"), lib]).then(([geo, sido, hexes]) => {
    for (const f of geo.features) f.properties.party = state.members.district[f.properties.key]?.party || "공석";
    Object.assign(state, { geo, sido, hexes });
    tagGeo();
    $("#map").innerHTML = "";
    drawGeo(); drawHex(); drawPR();
    if (state.sel) highlightHex(state.sel);
  }).catch(() => {
    mapJob = null;
    $("#map").innerHTML = `<p class="loading">지도를 불러오지 못했어요 <button class="clear" onclick="ensureMap()">다시 받기</button></p>`;
  });
  return mapJob;
}
// 좁은 화면에서는 아래 정보 창이 지도를 가리므로 그만큼 위로 맞춤
const mapPad = (p) => matchMedia(NARROW).matches ? { top: 14, left: 14, right: 14, bottom: Math.min(sheetSizes().half, $("#map").offsetHeight * 0.55) + 14 } : p;
const KOREA_PAD = { top: 64, bottom: 24, left: 24, right: 24 };

function drawGeo() {
  const map = new maplibregl.Map({
    container: "map",
    style: { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eef0f1" } }] },
    bounds: KOREA,
    fitBoundsOptions: { padding: mapPad(KOREA_PAD) },
    minZoom: 4, maxZoom: 13,
    dragRotate: false, pitchWithRotate: false,
    attributionControl: { compact: true, customAttribution: "선거구 경계 © 오마이뉴스 · 독도 해안선 © OpenStreetMap 기여자" },
  });
  map.touchZoomRotate.disableRotation();
  if (!matchMedia("(pointer: coarse)").matches) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");   // 손가락으로는 벌려서 확대
  state.map = map;

  // 화면 크기가 바뀌면 다시 맞춤(사용자가 지도를 움직이기 전까지는 전국이 다 보이게)
  let touched = false;
  map.on("dragstart", () => (touched = true));
  map.on("wheel", () => (touched = true));
  new ResizeObserver(() => {
    map.resize();
    if (!touched && !state.sel && $("#map").offsetHeight) map.fitBounds(KOREA, { padding: mapPad(KOREA_PAD), duration: 0 });
  }).observe($("#map"));

  map.on("load", () => {
    map.addSource("d", { type: "geojson", data: state.geo });
    map.addSource("s", { type: "geojson", data: state.sido });
    map.addLayer({ id: "fill", type: "fill", source: "d", paint: { "fill-color": fillExpr(), "fill-color-transition": { duration: 250 } } });
    map.addLayer({ id: "line", type: "line", source: "d", paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.35, 10, 1.2] } });
    map.addLayer({ id: "vacant", type: "line", source: "d", filter: ["==", ["get", "party"], "공석"], paint: { "line-color": "#6b7079", "line-width": 1, "line-dasharray": [2, 2] } });
    map.addLayer({ id: "sido", type: "line", source: "s", paint: { "line-color": "rgba(17,19,24,0.55)", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 10, 1.6] } });
    map.addLayer({ id: "hover", type: "line", source: "d", filter: ["==", ["get", "key"], ""], paint: { "line-color": "#111318", "line-width": 1.6 } });
    map.addLayer({ id: "sel", type: "line", source: "d", filter: ["==", ["get", "key"], ""], paint: { "line-color": "#111318", "line-width": 3 } });
    if (state.sel) highlightGeo(state.sel, true);

    // 독도: 전국 지도에서는 섬이 점보다 작아 이름표를 항상 붙여 둠(누르면 포항남구·울릉 선거구)
    const dokdo = document.createElement("button");
    dokdo.className = "dokdo";
    dokdo.textContent = "독도";
    dokdo.title = "독도 · 경북 울릉군 울릉읍 독도리 (경북 포항시남구울릉군 선거구)";
    dokdo.addEventListener("click", () => select("경북 포항시남구울릉군", false));
    // 서도 서쪽 끝 바로 옆(울릉도 쪽)에 붙임 — 섬 모양을 가리지 않고, 휴대폰 좁은 화면에서도 오른쪽 끝에 잘리지 않게
    new maplibregl.Marker({ element: dokdo, anchor: "right", offset: [-4, 0] }).setLngLat([131.8600, 37.2415]).addTo(map);
    // 출처 상자는 접힌 채로 시작(펼쳐져 있으면 휴대폰에서 지도를 가림) · ⓘ 누르면 펼쳐짐
    map.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");

    map.on("mousemove", "fill", (e) => {
      const k = e.features[0].properties.key;
      map.getCanvas().style.cursor = "pointer";
      map.setFilter("hover", ["==", ["get", "key"], k]);
      showTip(k, e.originalEvent);
    });
    map.on("mouseleave", "fill", () => {
      map.getCanvas().style.cursor = "";
      map.setFilter("hover", ["==", ["get", "key"], ""]);
      hideTip();
    });
    map.on("click", "fill", (e) => select(e.features[0].properties.key, false));
  });
}

function bboxOf(key) {
  let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
  const walk = (c) => typeof c[0] === "number"
    ? (x0 = Math.min(x0, c[0]), y0 = Math.min(y0, c[1]), x1 = Math.max(x1, c[0]), y1 = Math.max(y1, c[1]))
    : c.forEach(walk);
  state.geo.features.filter((f) => f.properties.key === key).forEach((f) => walk(f.geometry.coordinates));
  return [[x0, y0], [x1, y1]];
}

function highlightGeo(key, fly) {
  const map = state.map;
  if (!map?.getLayer("sel")) return;
  map.setFilter("sel", ["==", ["get", "key"], key || ""]);
  if (key && fly) map.fitBounds(bboxOf(key), { padding: mapPad({ top: 80, bottom: 40, left: 40, right: 40 }), maxZoom: 9.5, duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 800 });
}

// ── 육각형 지도 ─────────────────────────────────────────
function drawHex() {
  const S = 14, W = Math.sqrt(3) * S, H = 1.5 * S, PAD = 16;
  const center = (c, r) => [PAD + W / 2 + (c + (r & 1 ? 0.5 : 0)) * W, PAD + S + r * H];
  const corners = (x, y) => Array.from({ length: 6 }, (_, i) => {
    const a = Math.PI / 180 * (60 * i - 90);
    return [x + S * Math.cos(a), y + S * Math.sin(a)];
  });
  const byPos = new Map();
  const cells = state.hexes.map((h) => {
    const [x, y] = center(h.c, h.r);
    const cell = { ...h, x, y, pts: corners(x, y) };
    byPos.set(`${Math.round(x)},${Math.round(y)}`, cell);
    return cell;
  });
  const maxX = Math.max(...cells.map((c) => c.x)) + W / 2 + PAD;
  const maxY = Math.max(...cells.map((c) => c.y)) + S + PAD;

  // 시도 경계: 이웃 칸이 다른 시도(또는 빈칸)인 변만 그림
  const edges = [];
  for (const c of cells) {
    for (let i = 0; i < 6; i++) {
      const a = c.pts[i], b = c.pts[(i + 1) % 6];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const n = byPos.get(`${Math.round(2 * mx - c.x)},${Math.round(2 * my - c.y)}`);
      if (!n || n.sido !== c.sido) edges.push(`M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}`);
    }
  }

  // 시도 이름: 각 시도 칸들의 중심에 가장 가까운 칸 위
  const groups = cells.reduce((g, c) => ((g[c.sido] ??= []).push(c), g), {});
  const labels = Object.entries(groups).map(([s, list]) => {
    const ax = list.reduce((t, c) => t + c.x, 0) / list.length, ay = list.reduce((t, c) => t + c.y, 0) / list.length;
    const best = list.reduce((b, c) => (Math.hypot(c.x - ax, c.y - ay) < Math.hypot(b.x - ax, b.y - ay) ? c : b));
    return `<text class="sidolabel" x="${best.x.toFixed(1)}" y="${(best.y + 3.5).toFixed(1)}" text-anchor="middle">${esc(s)}</text>`;
  });

  const svg = $("#hex");
  svg.setAttribute("viewBox", `0 0 ${maxX.toFixed(0)} ${maxY.toFixed(0)}`);
  svg.innerHTML =
    cells.map((c) => {
      const m = state.members.district[c.key];
      const party = m ? m.party : "공석";
      return `<polygon class="cell" data-key="${esc(c.key)}" data-party="${esc(party)}" points="${c.pts.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="${cellColor(c.key)}"${m ? "" : ' stroke-dasharray="3 2" style="stroke:#6b7079"'}/>`;
    }).join("") +
    `<path class="sidoline" d="${edges.join("")}"/>` + labels.join("");

  svg.addEventListener("mousemove", (e) => {
    const t = e.target.closest(".cell");
    t ? showTip(t.dataset.key, e) : hideTip();
  });
  svg.addEventListener("mouseleave", hideTip);
  svg.addEventListener("click", (e) => {
    const t = e.target.closest(".cell");
    if (t) select(t.dataset.key, false);
  });
}

function highlightHex(key) {
  $$("#hex .cell.sel").forEach((c) => c.classList.remove("sel"));
  if (!key) return;
  const el = document.querySelector(`#hex .cell[data-key="${CSS.escape(key)}"]`);
  // 굵은 테두리가 이웃 칸에 가리지 않게 칸들 중 맨 위로
  if (el) { el.classList.add("sel"); el.parentNode.insertBefore(el, el.parentNode.querySelector(".sidoline")); }
}

// ── 비례대표 ───────────────────────────────────────────
function drawPR() {
  const groups = {};
  state.members.pr.forEach((m, i) => (groups[m.party] ??= []).push([m, i]));
  const order = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length || a.localeCompare(b));
  $("#pr").innerHTML = order.map((p) => `
    <section class="prgroup" data-p="${esc(p)}">
      <h3><i style="background:${colorOf(p)}"></i>${esc(p)} <small>${groups[p].length}명</small></h3>
      <div class="prgrid">${groups[p].map(([m, i]) => `
        <button class="prcard" data-i="${i}">
          <img src="${esc(m.photo)}" alt="" loading="lazy">
          <b>${esc(m.name)}</b><small>${esc(m.reele)}</small>
        </button>`).join("")}
      </div>
    </section>`).join("");
  $("#pr").addEventListener("click", (e) => {
    const b = e.target.closest(".prcard");
    if (b) showMember(state.members.pr[+b.dataset.i], null);
  });
}

// ── 오른쪽 패널: 전체 현황(반원 의석도) ─────────────────
function hemicycle() {
  const total = state.counts.reduce((t, x) => t + x.total, 0);
  const rows = 9, r0 = 0.42;
  const radii = Array.from({ length: rows }, (_, i) => r0 + (1 - r0) * i / (rows - 1));
  const sumR = radii.reduce((a, b) => a + b, 0);
  const per = radii.map((r) => Math.round(total * r / sumR));
  per[rows - 1] += total - per.reduce((a, b) => a + b, 0);
  const seats = [];
  radii.forEach((r, i) => {
    for (let k = 0; k < per[i]; k++) {
      const t = Math.PI * (1 - k / (per[i] - 1));
      seats.push({ t, r, x: r * Math.cos(t), y: -r * Math.sin(t) });
    }
  });
  seats.sort((a, b) => b.t - a.t || a.r - b.r);
  const owners = state.counts.flatMap((x) => Array(x.total).fill(x.party));
  const dot = (1 - r0) / (rows - 1) * 0.42;
  const lead = [...state.counts].filter((x) => x.party !== "공석").sort((a, b) => b.total - a.total)[0];
  return `<svg class="hemi" viewBox="-1.06 -1.06 2.12 1.12" role="img" aria-label="정당별 의석 반원 그림">
    ${seats.map((s, i) => `<circle data-p="${esc(owners[i])}" cx="${s.x.toFixed(4)}" cy="${s.y.toFixed(4)}" r="${dot.toFixed(4)}" fill="${paint(owners[i])}"${owners[i] === "공석" ? ' stroke="#8a8f99" stroke-width="0.006"' : ""}/>`).join("")}
    <g transform="scale(0.0042)"><text class="num" x="0" y="-24" text-anchor="middle">${total}</text><text class="cap" x="0" y="-2" text-anchor="middle">전체 의석 · 1당 ${esc(lead.party)}</text></g>
  </svg>`;
}

function showOverview() {
  if (state.mode === "outlook") return showOutlookOverview();
  if (state.mode === "trend") return showTrendOverview();
  if (state.mode === "redist") return showRedistOverview();
  const rows = [...state.counts].sort((a, b) => (a.party === "공석") - (b.party === "공석") || b.total - a.total);
  $("#panel").innerHTML = `
    <h2 class="ov-title">지금 국회는</h2>
    <p class="ov-sub">지도에서 지역구를 누르면 그 지역 의원이 나와요.</p>
    ${hemicycle()}
    <table class="table">
      <thead><tr><th>정당</th><th>지역구</th><th>비례</th><th>합계</th></tr></thead>
      <tbody>${rows.map((x) => `<tr data-p="${esc(x.party)}"><td><i style="background:${colorOf(x.party)};${x.party === "공석" ? "box-shadow:inset 0 0 0 1px #888" : ""}"></i>${esc(x.party)}</td><td>${x.district}</td><td>${x.pr || "–"}</td><td>${x.total}</td></tr>`).join("")}</tbody>
    </table>
    <p class="src">국회 열린국회정보 ${esc(state.members.fetched.replace(/-/g, "."))} 기준</p>`;
  $("#panel tbody").addEventListener("click", (e) => {
    const r = e.target.closest("tr"); if (r) setParty(state.party === r.dataset.p ? null : r.dataset.p);
  });
  setParty(state.party);
}

// ── 선택 / 의원 정보 ───────────────────────────────────
// fly: 검색·목록으로 고른 경우 그 지역구로 지도 이동 · step: 목록에서 다음·이전으로 넘길 때는 '뒤로 가기'에 쌓지 않음
function select(key, fly = true, step = false) {
  if (!state.sel) state.listScroll = $("#panel").scrollTop;
  const first = !state.sel;
  go(state.mode, key, { fly, replace: step });
  if (first) history.replaceState({ fromList: true }, "");
}
function clearSelection() {
  if (history.state?.fromList) history.back();       // 목록에서 들어왔으면 그대로 되돌아감
  else go(state.mode, null, { replace: true });
}
const backBtn = () => `<button class="back" id="back">← 전체 현황</button>`;
const bindBack = () => $("#back").addEventListener("click", clearSelection);
// 목록 앞뒤로 넘기는 단추(판세·흐름·선거구 공통)
function bindStep(key) {
  bindBack();
  const list = state.list || [], i = list.indexOf(key);
  $("#prevK")?.addEventListener("click", () => select(list[i - 1], true, true));
  $("#nextK")?.addEventListener("click", () => select(list[i + 1], true, true));
  $("#panel").scrollTop = 0;
}

function showDistrict(key) {
  const m = state.members.district[key];
  if (state.mode === "outlook") return showOutlook(key, m);
  if (state.mode === "trend") return showTrend(key, m);
  if (state.mode === "redist") return showRedist(key, m);
  if (m) return showMember(m, key);
  $("#panel").innerHTML = `${backBtn()}<p class="where"><span>지역구</span><b>${esc(key)}</b></p>
    <div class="vacant"><b>지금은 공석이에요.</b> ${byOf(key) ? `2027년 4월 7일 보궐선거로 새 의원을 뽑아요.` : "재·보궐선거 전까지 이 지역구의 국회의원이 없어요."}</div>
    ${byOf(key) ? `<a class="linkrow" href="?mode=by" data-go="by">보궐선거 화면 보기</a>` : ""}
    ${toolsHTML(key)}
    ${electionHTML(key, null)}`;
  bindBack();
  $("#panel").scrollTop = 0;
}
// 지금 등록 중인 재·보궐선거가 있는 지역구인지
const byOf = (key) => state.cand?.elections.find((e) => e.date < "2028-01-01" && e.district[key]);

// ── 지역구 도구: 관심 · 브리핑 · 카드 · 링크 ─────────────────
const FAV_KEY = "favs";
function favs() { try { return JSON.parse(localStorage.getItem(FAV_KEY) || "[]").filter(isKey); } catch { return []; } }
function toggleFav(key) {
  const f = favs(), on = !f.includes(key);
  try { localStorage.setItem(FAV_KEY, JSON.stringify(on ? [...f, key] : f.filter((k) => k !== key))); } catch {}
  return on;
}
const toolsHTML = (key) => {
  const on = favs().includes(key);
  return `<div class="tools" data-k="${esc(key)}">
    <button data-act="fav" aria-pressed="${on}">${on ? "관심 지역구 빼기" : "관심 지역구 담기"}</button>
    <a href="brief.html#${encodeURIComponent(key)}" target="_blank" rel="noopener">1쪽 브리핑</a>
    <button data-act="card">카드 그림</button>
    <button data-act="link">링크 복사</button>
  </div>`;
};
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600);
}
async function copyLink(url, msg) {
  try { await navigator.clipboard.writeText(url); toast(msg); } catch { prompt("이 주소를 복사하세요", url); }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".tools [data-act]"); if (!b) return;
  const key = b.closest(".tools").dataset.k;
  if (b.dataset.act === "fav") {
    const on = toggleFav(key);
    b.setAttribute("aria-pressed", on); b.textContent = on ? "관심 지역구 빼기" : "관심 지역구 담기";
    toast(on ? "상황판의 관심 지역구에 담았어요" : "관심 지역구에서 뺐어요");
  }
  if (b.dataset.act === "link") copyLink(location.href, "링크를 복사했어요");
  if (b.dataset.act === "card") saveCard(key, b);
});

function showMember(m, key) {
  const age = m.birth ? Math.floor((Date.now() - new Date(m.birth)) / 31557600000) : null;
  $("#panel").innerHTML = `
    ${backBtn()}
    <p class="where"><span>${key ? "지역구" : "비례대표"}</span><b>${esc(key || m.party + " 비례대표")}</b></p>
    <div class="person">
      ${m.photo ? `<img src="${esc(m.photo)}" alt="${esc(m.name)} 의원 사진">` : "<div></div>"}
      <div>
        <p class="nm">${esc(m.name)}</p>
        <p class="hj">${esc(m.hanja)}</p>
        <span class="party-tag"><i style="background:${colorOf(m.party)}"></i>${esc(m.party)}</span>
      </div>
    </div>
    ${snsHTML(m.sns)}
    <ul class="facts">
      <li><span>당선</span>${esc(m.reele)}</li>
      ${age ? `<li><span>나이</span>${age}세 · ${esc(m.sex)}</li>` : ""}
      ${m.cmit ? `<li><span>위원회</span>${esc(m.cmit)}</li>` : ""}
      <li id="bills" hidden></li>
      ${m.office ? `<li><span>사무실</span>${esc(m.office)}</li>` : ""}
      ${m.tel ? `<li><span>전화</span>${esc(m.tel)}</li>` : ""}
      ${m.home ? `<li><span>홈페이지</span><a href="${esc(m.home)}" target="_blank" rel="noopener">${esc(m.home.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a></li>` : ""}
    </ul>
    ${key ? toolsHTML(key) : ""}
    ${key ? electionHTML(key, m.name) : ""}
    ${key ? `<a class="linkrow" href="?mode=outlook" data-go="outlook" data-k="${esc(key)}">이 지역구 판세와 지역위원장 보기</a>` : ""}`;
  key ? bindBack() : $("#back").addEventListener("click", showOverview);
  fillBills(m, key);
  $("#panel").scrollTop = 0;
  sheetTo("half");
}

// 22대 국회 대표발의 법안(scripts/fetch_bills.py) — 의원 화면을 처음 열 때만 받음
function fillBills(m, key) {
  const li = $("#bills");
  soft("bills.json").then((b) => {
    const v = b && (b.m[m.name] || b.m[`${m.name}|${m.birth}`]);
    if (!v || !li.isConnected) return;
    const by = state.results?.elections.find((e) => e.id !== "g22" && e.district[key]?.cands[0].name === m.name);
    li.innerHTML = `<span>법안</span><div>대표발의 <b>${n0(v.n)}건</b>${v.n ? ` · 통과 ${n0(v.pass)}건 · 대안에 반영 ${n0(v.alt)}건` : ""}${by ? ` (${esc(by.date)} 당선 뒤)` : ""}
      ${v.last.length ? `<details class="fold"><summary>최근 법안</summary>
        <ul class="billist">${v.last.map(([t, d, id]) => `<li><a href="https://likms.assembly.go.kr/bill/billDetail.do?billId=${esc(id)}" target="_blank" rel="noopener">${esc(t)}</a> <small>${esc(d.replace(/-/g, "."))}</small></li>`).join("")}</ul>
        <p class="src">22대 국회 대표발의 기준, 열린국회정보 ${esc(b.updated.replace(/-/g, "."))}. 대안에 반영은 비슷한 법안을 하나로 합쳐 처리한 것.</p></details>` : ""}</div>`;
    li.hidden = false;
  });
}

// ── SNS ───────────────────────────────────────────────
const SNS = [
  ["youtube", "유튜브", "#FF0033", '<path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3z"/>'],
  ["facebook", "페이스북", "#0866FF", '<path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 22 12z"/>'],
  ["blog", "블로그", "#03C75A", '<path d="M4 3h16a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-5.5L12 21l-2.5-3H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm3.2 4.5v6h2.3c1.3 0 2.1-.7 2.1-1.7 0-.7-.4-1.2-1-1.4.5-.2.8-.7.8-1.2 0-1-.8-1.7-2-1.7zm1.4 1.1h.8c.4 0 .7.2.7.6s-.3.6-.7.6h-.8zm0 2.2h.9c.5 0 .8.3.8.7s-.3.7-.8.7h-.9zm4.6-3.3v6h1.4v-6z"/>'],
  ["x", "X", "#111318", '<path d="M17.8 3h3.1l-6.8 7.7 8 10.3h-6.2l-4.9-6.3L5.4 21H2.3l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/>'],
];
function snsHTML(sns) {
  const links = SNS.filter(([k]) => sns?.[k]);
  if (!links.length) return "";
  return `<div class="sns">${links.map(([k, label, c, path]) =>
    `<a href="${esc(sns[k])}" target="_blank" rel="noopener" style="--c:${c}" title="${label}"><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>${label}</a>`).join("")}</div>`;
}

// ── 선거 결과 ─────────────────────────────────────────
const n0 = (x) => x.toLocaleString("ko-KR");
const p1 = (x) => x.toFixed(2).replace(/\.?0+$/, "");

// 이 의원이 당선된 선거(재보궐이 있으면 그것) + 그 전 총선 결과
function electionHTML(key, name) {
  if (!state.results) return "";
  const found = state.results.elections
    .map((e) => ({ e, r: e.district[key] }))
    .filter((x) => x.r);
  if (!found.length) return "";
  const won = [...found].reverse().find((x) => x.r.cands[0].name === name) || found[found.length - 1];
  const before = found.filter((x) => x !== won && x.e.date < won.e.date);
  return `<section class="elec">
      ${raceHTML(won, true)}
      ${before.map((x) => `<details class="prev"><summary>${esc(x.e.name)} 결과 보기 <small>${esc(x.e.date)} · ${esc(x.r.cands[0].name)} 당선</small></summary>${raceHTML(x, false)}</details>`).join("")}
      <p class="src">출처 중앙선거관리위원회 선거통계시스템</p>
    </section>`;
}

function raceHTML({ e, r }, main) {
  const [w, s] = r.cands;
  const top = r.cands[0].votes;
  const head = main
    ? `<div class="elec-head"><h3>${esc(e.name)} 결과</h3><span>${esc(e.date)}</span></div>
       <p class="margin">${s
         ? `<b>${p1(w.pct)}%</b>로 당선 · 2위 ${esc(s.name)}<small>(${esc(s.party)})</small>에 <b>${n0(w.votes - s.votes)}표</b>(${p1(w.pct - s.pct)}%p) 앞섬`
         : `<b>${p1(w.pct)}%</b>로 당선`}</p>`
    : "";
  return `${head}
    <ol class="cands">${r.cands.map((c, i) => `
      <li class="${i === 0 ? "win" : ""}">
        <div class="c-top"><span class="c-nm"><i style="background:${colorOf(c.party)}"></i>${esc(c.name)}<small>${esc(c.party)}</small></span>
          <span class="c-pct">${p1(c.pct)}%</span></div>
        <div class="c-bar"><span style="width:${(c.votes / top) * 100}%;background:${colorOf(c.party)}"></span></div>
        <div class="c-v">${n0(c.votes)}표${i === 0 ? " · 당선" : ""}</div>
      </li>`).join("")}
    </ol>
    <p class="turnout">투표율 <b>${p1((r.turnout / r.electors) * 100)}%</b> · 선거인 ${n0(r.electors)}명 · 투표 ${n0(r.turnout)}명 · 무효 ${n0(r.invalid)}표</p>
    ${r.areas.length ? `<div class="areas"><p class="areas-t">지역별 득표율</p>
      ${r.areas.map((a) => `<div class="area"><span>${esc(a.name)}</span>
        <div class="stack">${a.pct.map((p, i) => p ? `<span style="width:${p}%;background:${colorOf(r.cands[i].party)}" title="${esc(r.cands[i].name)} ${p1(p)}%"></span>` : "").join("")}</div>
        <small>${esc(r.cands[0].name)} ${p1(a.pct[0])} · ${esc(r.cands[1].name)} ${p1(a.pct[1])}</small></div>`).join("")}
    </div>` : ""}`;
}

// ── 판세 · 민주당 지역위원장 ────────────────────────────
const signed = (x) => x === 0 ? "0" : (x > 0 ? "+" : "−") + Math.abs(x).toFixed(1);
const leanTag = (x) => x > 0 ? `민+${x.toFixed(1)}` : x < 0 ? `국+${(-x).toFixed(1)}` : "중립";
const leanSay = (x) => x > 0 ? `전국 평균보다 더불어민주당 쪽으로 ${x.toFixed(1)}%p 기운 곳` : x < 0 ? `전국 평균보다 국민의힘 쪽으로 ${(-x).toFixed(1)}%p 기운 곳` : "전국 평균과 같은 곳";
const envLabel = (x) => x > 0 ? `민주 +${x.toFixed(1)}` : x < 0 ? `국민의힘 +${(-x).toFixed(1)}` : "양당 같음";
const chairOf = (key) => state.chairs?.district[key];
const newsSpan = () => state.chairs?.since ? `${+state.chairs.since.slice(5, 7)}월 ${+state.chairs.since.slice(8)}일 이후` : "최근 90일";
const chairName = (key) => chairOf(key)?.chair?.name || "";
const naverNews = (q) => "https://search.naver.com/search.naver?where=news&sort=1&query=" + encodeURIComponent(q);
const highCount = (key) => (chairOf(key)?.news || []).filter((n) => n.level === "high").length;

// 오른쪽 목록: 경합권 / 전체 / 리스크 탭. 지역구를 눌렀다 돌아와도 탭·스크롤 위치 유지
const LIST_TABS = [["close", "접전"], ["gain", "탈환"], ["hold", "수성"], ["risk", "리스크"]];
const LIST_META = { close: "승리 확률 50%에 가까운 순", gain: "지금 민주 계열이 아닌 의원 자리 중 승리 확률 30% 이상", hold: "지금 민주 계열 의원 자리 중 승리 확률 70% 미만", risk: "지역위원장 리스크 기사 많은 순(높음/전체)" };
// 지금 지역구 의원이 민주 계열인지 (판세의 '민주 계열'과 같은 묶음)
const DBLOC = ["더불어민주당", "조국혁신당", "진보당", "기본소득당", "사회민주당"];
const holder = (k) => state.members?.district[k]?.party || "공석";
const heldByD = (k) => DBLOC.includes(holder(k));
function listKeys(tab) {
  const d = state.outlook.district;
  let keys = Object.keys(d);
  if (state.grade) return keys.filter((k) => d[k].grade === state.grade).sort((a, b) => d[b].exp - d[a].exp);   // 위 띠에서 등급을 고르면 그 등급 전체
  if (tab === "close") return keys.filter((k) => ["경합우세", "경합", "경합열세"].includes(d[k].grade)).sort((a, b) => Math.abs(d[a].exp) - Math.abs(d[b].exp));
  // 탈환 가능: 지금 민주 계열이 아닌 의원(·공석) 자리인데 승리 확률 30% 이상 · 수성 위험: 민주 계열 자리인데 70% 미만
  if (tab === "gain") return keys.filter((k) => !heldByD(k) && probOf(d[k].exp) > 0.3).sort((a, b) => d[b].exp - d[a].exp);
  if (tab === "hold") return keys.filter((k) => heldByD(k) && probOf(d[k].exp) < 0.7).sort((a, b) => d[a].exp - d[b].exp);
  if (tab === "risk") return keys.filter((k) => highCount(k) || (chairOf(k)?.news || []).length)
    .sort((a, b) => highCount(b) - highCount(a) || (chairOf(b)?.news.length || 0) - (chairOf(a)?.news.length || 0));
  return keys.sort((a, b) => d[b].exp - d[a].exp);
}

// 판세 산출 방법 팝업: 방법론 출처(Cook PVI · Antony Green 스윙) + 검증 결과
// 처음 들어오면 자동으로 뜨고, '다시 보지 않기'를 누르면 이 브라우저에서는 다음부터 자동으로 안 뜸
const METHOD_KEY = "methodHidden";
function methodHidden() {
  try { return localStorage.getItem(METHOD_KEY) === "1"; } catch { return false; }
}
// 처음 들어오면 짧은 '보는 법' 안내 한 번만 (닫으면 이 브라우저에서는 다시 안 뜸) · 자세한 방법론은 버튼으로
// 과거 총선 적중률 한 줄: backtest3.json(2016) + calibration.json(2020·2024)
function hitText() {
  const h = state.cal?.hit, b = state.bt3?.all, r = (a, n) => Math.round(a / n * 100) + "%";
  return [b && `2016 ${r(b.hit, b.n)}`, h && `2020 ${r(h.r2020, h.n2020)}`, h && `2024 ${r(h.r2024, h.n2024)}`].filter(Boolean).join(" · ");
}
function openWelcome() {
  $("#method")?.remove();
  const box = document.createElement("div");
  box.id = "method";
  box.innerHTML = `<div class="m-card m-welcome" role="dialog" aria-modal="true" aria-labelledby="w-title">
    <button class="m-x" aria-label="닫기">×</button>
    <h2 id="w-title">판세 지도 보는 법</h2>
    <ol class="w-steps">
      <li><b>지도 색</b> 지역구별 예상 승패 <span class="w-sw"><i style="background:#1F5BC4"></i>민주 우세 <i style="background:#F0C24B"></i>접전 <i style="background:#E2333C"></i>열세</span></li>
      <li><b>전국 분위기</b> 버튼이나 막대로 다음 총선 분위기를 고르면 지도와 의석이 바로 바뀌어요</li>
      <li><b>예상 의석</b> 그 분위기에서 민주 계열이 얻을 지역구 수 · 지역구를 누르면 승리 확률이 나와요</li>
    </ol>
    <p class="w-note">2024.4.10 총선 · 2025.6.3 대선 · 2026.6.3 지방선거 결과로 계산 · 과거 총선을 미리 맞혀 본 적중률 ${hitText()}</p>
    <div class="m-btns"><button class="m-more">계산 방법 자세히</button><button class="m-close">시작하기</button></div>
  </div>`;
  document.body.append(box);
  const seen = () => { try { localStorage.setItem(METHOD_KEY, "1"); } catch {} };
  const close = () => { seen(); box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  box.addEventListener("click", (e) => {
    if (e.target.closest(".m-more")) { close(); openMethod(); }
    else if (e.target === box || e.target.closest(".m-x, .m-close")) close();
  });
  box.querySelector(".m-close").focus({ preventScroll: true });
}

function openMethod(auto = false) {
  const o = state.outlook;
  $("#method")?.remove();
  const box = document.createElement("div");
  box.id = "method";
  box.innerHTML = `<div class="m-card" role="dialog" aria-modal="true" aria-labelledby="m-title">
    <button class="m-x" aria-label="닫기">×</button>
    <h2 id="m-title">판세 산출 방법</h2>
    <p class="m-lead">미국·호주 선거 분석에서 쓰는 방식을 22대 254개 지역구에 맞춰 적용</p>

    <div class="m-eq">
      <div><small>1</small><b>지역구 성향</b><em>Cook PVI 방식</em></div>
      <i>+</i>
      <div><small>2</small><b>전국 분위기</b><em>스윙 계산 방식</em></div>
      <i>=</i>
      <div class="m-res"><small>3</small><b>예상 격차</b><em>→ 승리 확률 → 등급</em></div>
    </div>

    <section>
      <h3><span>1</span>지역구 성향: 미국 Cook Political Report의 PVI 방식</h3>
      <ul>
        <li>PVI(Partisan Voter Index, 정당 성향 지수): 미국에서 지역구가 전국 평균보다 어느 당 쪽으로 몇 %p 기우는지 나타내는 지수</li>
        <li>표기: <b>D+5</b> = 전국보다 민주당(Democratic) 쪽으로 5%p · <b>R+3</b> = 공화당(Republican) 쪽으로 3%p · EVEN = 전국과 같음</li>
        <li>계산: 지역구 대선 득표율 − 전국 대선 득표율, 최근 대선 75%·직전 대선 25% 반영(2022년부터)</li>
        <li><b>이 지도</b>: 선거마다 (지역구 격차 − 전국 평균 격차)를 구해 세 선거 평균 · 표기는 <b>민+5</b>(전국보다 더불어민주당 쪽) · <b>국+3</b>(국민의힘 쪽)</li>
      </ul>
    </section>
    <section>
      <h3><span>2</span>전국 분위기: 호주 ABC Antony Green의 스윙 계산기 방식</h3>
      <ul>
        <li>스윙(swing): 전국 지지율이 한쪽으로 움직인 폭 · 이 폭을 입력하면 모든 지역구에 똑같이 더해 결과를 다시 계산하는 방식</li>
        <li><b>이 지도</b>: 판세 현황의 막대 · 기본값 ${signed(o.env_default)} = 최근 세 선거 전국 평균 격차(${["g22", "p21", "l9"].map((e) => signed((o.env_parts || o.national)[e])).join(" · ")})의 평균${o.env_parts ? " · 2026 지방선거는 더불어민주당 표 기준(비례 정당 합은 총선 지역구 대결보다 민주 쪽으로 크게 나와서, 2024 비례 합 +14.3 vs 지역구 +6.4)" : ""}</li>
      </ul>
    </section>
    <section>
      <h3><span>3</span>예상 격차 → 승리 확률 → 등급</h3>
      <ul>
        <li>승리 확률: 과거 총선에서 예상 격차가 이만큼이던 지역구가 실제로 몇 % 이겼는지를 공식으로 만든 값 (미국 FiveThirtyEight·Economist 예측 모델처럼 과거 예측 오차로 확률을 냄)</li>
        <li>계산: 정규분포 Φ(예상 격차 ÷ σ) · σ = 예측이 빗나가는 정도 · 민주 불리 쪽 ${(o.sigma || [5, 7.5])[0]} · 유리 쪽 ${(o.sigma || [5, 7.5])[1]}(불리한 곳은 예상보다 더 크게 지는 일이 많아 따로 맞춤)</li>
        <li>예: 예상 격차 +3 → ${pct(3)} · +6 → ${pct(6)} · −3 → ${pct(-3)}</li>
      </ul>
      <div class="m-grades">${GRADES.map(([g, c], i) => `<span style="--c:${c}"><b>${g}</b>${GRADE_PROB[i]}<small>${gradeRange(i)}</small></span>`).join("")}</div>
    </section>

    <section>
      <h3><span>4</span>예상 의석: 모의 선거 2,000번</h3>
      <ul>
        <li>지역구마다 승리 확률대로 모의 선거를 2,000번 치러 민주 계열 지역구 의석을 셈 · 평균 = 예상 의석, 가운데 80% = 범위 (FiveThirtyEight·Economist 의석 전망과 비슷한 원리)</li>
        <li>한 권역이 통째로 같이 움직이는 일을 반영해 권역별로 ±${o.sigma_region || 4}%p씩 함께 흔듦. 이 폭을 빼면 범위가 너무 좁아져 과거 실제 의석이 범위 밖으로 나감</li>
      </ul>
      ${state.cal?.seats ? (() => { const sv = { ...(state.bt3 ? { 2016: state.bt3.seats } : {}), ...state.cal.seats }; return `<div class="m-stats m-stats3">
        ${Object.keys(sv).sort().map((y) => { const v = sv[y], inside = v.lo <= v.actual && v.actual <= v.hi; return `<div class="${inside ? "" : "miss"}"><b>${v.actual}<small>석</small></b><span>${y} 총선 실제<br>예상 ${Math.round(v.mean)}석 · 범위 ${v.lo}~${v.hi}<br>${inside ? "범위 안" : "범위 밖"}</span></div>`; }).join("")}
      </div><p class="m-note">그해 실제 전국 분위기를 넣고, 그 이전 선거만으로 계산한 결과 (시간 순) · 2020·2024는 실제 의석이 80% 범위 안 · 국민의당 3당 구도였던 2016은 범위 밖</p>`; })() : ""}
    </section>

    <section class="m-check">
      <h3>검증: 과거 총선 세 번을 미리 맞혀 보기 (시간 순)</h3>
      <p>예측할 총선 이전 선거만으로 같은 방식으로 계산해 실제 총선 결과와 대조 · 전국 분위기는 그해 실제 값 · 승리 확률 공식은 2020·2024로만 정했으므로 2016은 처음 보는 선거로 시험한 셈</p>
      <div class="m-tbl m-dates"><table>
        <tr><th></th><th>총선</th><th>대선</th><th>지방선거<br><small>광역비례 정당 투표</small></th><th>→ 맞혀 본 총선</th></tr>
        <tr><td>1차 검증</td><td><b>2012.4.11</b><br><small>제19대</small></td><td><b>2012.12.19</b><br><small>제18대</small></td><td><b>2014.6.4</b><br><small>제6회</small></td><td><b>2016.4.13</b><br><small>제20대</small></td></tr>
        <tr><td>2차 검증</td><td><b>2016.4.13</b><br><small>제20대</small></td><td><b>2017.5.9</b><br><small>제19대</small></td><td><b>2018.6.13</b><br><small>제7회</small></td><td><b>2020.4.15</b><br><small>제21대</small></td></tr>
        <tr><td>3차 검증</td><td><b>2020.4.15</b><br><small>제21대</small></td><td><b>2022.3.9</b><br><small>제20대</small></td><td><b>2022.6.1</b><br><small>제8회</small></td><td><b>2024.4.10</b><br><small>제22대</small></td></tr>
        <tr><td>지금 판세</td><td><b>2024.4.10</b><br><small>제22대</small></td><td><b>2025.6.3</b><br><small>제21대</small></td><td><b>2026.6.3</b><br><small>제9회</small></td><td>다음 총선</td></tr>
      </table></div>
      ${checkHTML(true)}
    </section>

    ${ablationHTML()}

    ${methodExtraHTML(o)}

    <section>
      <h3>용어 풀이</h3>
      <dl class="m-gloss">
        <dt>%p</dt><dd>퍼센트포인트 · 비율끼리 뺀 차이 (51%와 46%의 차이 = 5%p)</dd>
        <dt>격차</dt><dd>민주당 득표율 − 상대 1위(국민의힘 등 민주당 외 가장 많이 받은 후보) 득표율</dd>
        <dt>지역구 성향</dt><dd>그 지역구가 전국 평균보다 어느 당 쪽으로 기우는 정도 · 민+는 민주당 쪽, 국+는 국민의힘 쪽</dd>
        <dt>전국 분위기</dt><dd>그해 선거에서 전국적으로 민주당이 몇 %p 앞설지에 대한 가정 · 화면의 막대로 정함</dd>
        <dt>예상 격차</dt><dd>지역구 성향 + 전국 분위기 · 그 분위기라면 이 지역구에서 민주당이 몇 %p 앞설지</dd>
        <dt>승리 확률</dt><dd>그 전국 분위기라면 민주 계열 후보가 이길 가능성 · 과거 총선 결과로 맞춘 값</dd>
        <dt>경합</dt><dd>승리 확률 30~70%인 접전 지역 · 경합우세 70~90%, 경합열세 10~30%</dd>
        <dt>적중</dt><dd>예상한 승패가 실제 결과와 맞은 비율</dd>
      </dl>
    </section>
    <section>
      <h3>원래 방식과 다른 점</h3>
      <div class="m-tbl"><table>
        <tr><th></th><th>Cook PVI</th><th>이 지도</th></tr>
        <tr><td>쓰는 선거</td><td>대통령 선거 2회</td><td>총선 · 대선 · 지방선거 3회</td></tr>
        <tr><td>비교 기준</td><td>양당 득표 비율</td><td>민주 − 상대 1위 격차</td></tr>
        <tr><td>전국 기준</td><td>실제 전국 득표</td><td>254개 지역구 단순 평균</td></tr>
        <tr><td>가중치</td><td>최근 75 · 직전 25</td><td>세 선거 같게</td></tr>
      </table></div>
      <p class="m-note">여론조사·후보 요인은 들어가지 않음 · 현역 의원 효과·총선 비례 정당 투표는 과거 총선으로 검증해 보니 효과가 해마다 달라 넣지 않음</p>
    </section>
    <section>
      <h3>대선·지방선거 숫자를 지역구에 맞춘 방법</h3>
      ${accHTML()}
    </section>

    <p class="m-src">참고: <a href="https://www.cookpolitical.com/cook-pvi/2022-partisan-voting-index/state-map-and-list" target="_blank" rel="noopener">Cook Political Report — 2022 Cook PVI</a> · <a href="https://aceproject.org/ero-en/regions/pacific/AU/australia-antony-greens-house-of-reps-calculator" target="_blank" rel="noopener">Antony Green’s House of Reps Calculator (ABC)</a> · 자료: 중앙선거관리위원회 선거통계시스템</p>
    <div class="m-btns">
      ${auto ? `<button class="m-hide">다시 보지 않기</button>` : ""}
      <button class="m-close">확인</button>
    </div>
  </div>`;
  document.body.append(box);
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  box.addEventListener("click", (e) => {
    if (e.target.closest(".m-hide")) { try { localStorage.setItem(METHOD_KEY, "1"); } catch {} close(); }
    else if (e.target === box || e.target.closest(".m-x, .m-close")) close();
  });
  box.querySelector(".m-close").focus({ preventScroll: true });
}

// 예상 의석: 권역마다 함께 흔들리는 폭(sigma_region) + 지역구 승리 확률로 2000번 모의 선거 → 평균·80% 범위
// 같은 입력이면 같은 숫자가 나오도록 씨앗 고정 난수(mulberry32)
function seatSim() {
  const key = state.env + "|" + JSON.stringify(state.regAdj) + state.uni;
  if (state.simKey !== key) { state.simKey = key; state.simRes = MODEL.simulate(state.outlook, state.env, state.regAdj, state.uni); }
  return state.simRes;
}
function seatHTML() {
  const s = seatSim(), half = s.half, pc = (x) => (x / s.total * 100).toFixed(1) + "%";
  const majTxt = s.maj >= 99 ? "99% 이상" : s.maj <= 1 ? "1% 미만" : s.maj + "%";
  // 승부처: 승리 확률 30~70%(경합) 지역구가 가장 많은 권역
  const d = state.outlook.district, by = {};
  for (const [k, x] of Object.entries(d)) if (x.grade === "경합") by[regionOf(k)] = (by[regionOf(k)] || 0) + 1;
  const [bg, bn] = Object.entries(by).sort((a, b) => b[1] - a[1])[0] || [];
  const now = state.members ? Object.keys(d).filter(heldByD).length : null;
  return `<p class="hero-eye">다음 총선 예상 · 전국 분위기 ${envLabel(state.env)}</p>
      <h2 class="hero-h">민주 계열 지역구 <b>${s.mean}석</b><span>${s.mean >= half ? "과반 확보 예상" : `과반에 ${half - s.mean}석 부족`} · 과반 가능성 ${majTxt}</span></h2>
      <div class="sb-bar" title="80% 범위 ${s.lo}~${s.hi}석">
        <span class="sb-rng" style="left:${pc(s.lo)};width:${pc(s.hi - s.lo)}"></span>
        <span class="sb-mean" style="left:${pc(s.mean)}"></span>
        <span class="sb-half" style="left:${pc(half)}"><em>과반 ${half}</em></span>
      </div>
      <ul class="hero-facts">
        <li><b>${s.lo}~${s.hi}석</b><span>10번 중 8번 범위</span></li>
        ${bg ? `<li><b>${esc(bg)} ${bn}곳</b><span>가장 큰 승부처(경합)</span></li>` : ""}
        ${now != null ? `<li><b>${s.mean >= now ? "+" : "−"}${Math.abs(s.mean - now)}석</b><span>지금 ${now}석 대비</span></li>` : ""}
      </ul>`;
}

// 검증 결과: calibration.json (scripts/calibrate.py)
function checkHTML(cards) {
  const c = state.cal;
  if (!c) return `<p class="m-note">검증 자료를 불러오지 못했어요</p>`;
  const h = c.hit, g = c.grades, r = (a, b) => Math.round(a / b * 100);
  const b = state.bt3?.all;
  if (cards) return `<div class="m-stats m-stats3">
        ${b ? `<div class="miss"><b>${Math.round(b.pct)}<small>%</small></b><span>1차 · 2016 총선<br>${b.n}곳 중 ${b.hit}곳 적중</span></div>` : ""}
        <div><b>${r(h.r2020, h.n2020)}<small>%</small></b><span>2차 · 2020 총선<br>${h.n2020}곳 중 ${h.r2020}곳 적중</span></div>
        <div><b>${r(h.r2024, h.n2024)}<small>%</small></b><span>3차 · 2024 총선<br>${h.n2024}곳 중 ${h.r2024}곳 적중</span></div>
      </div>
      ${b ? `<p class="m-note"><b>2016이 낮은 이유</b>: 국민의당이 호남을 휩쓴 3당 구도라, '전국 분위기를 모든 지역구에 똑같이 더한다'는 가정이 깨짐. 호남에서 민주당이 크게 진 만큼 전국 평균이 내려가 수도권·부울경을 실제보다 낮게 봄 · 호남 빼고 보면 ${Math.round(state.bt3.no_honam.pct)}%${state.bt3.honam_free ? `, 호남을 전국 기준 계산에서도 빼면 ${Math.round(state.bt3.honam_free.pct)}%` : ""} · 강한 제3당이 나오는 선거에서는 이 지도가 크게 빗나갈 수 있음</p>` : ""}
      <div class="m-tbl"><table>
        <tr><th>등급 <small>(2020·2024 합계)</small></th><th>예상 승리 확률</th><th>실제 민주 승리</th></tr>
        ${GRADES.map(([n], i) => g[n] ? `<tr><td>${n}</td><td>${GRADE_PROB[i]}</td><td>${g[n][0]}곳 중 ${g[n][1]}곳 (${Math.round(g[n][2])}%)</td></tr>` : "").join("")}
      </table></div>
      <p class="m-note">등급마다 실제 승률이 예상 확률 범위에 들어옴 · 세 선거를 그냥 평균 낸 방식은 2020 ${h.simple2020}%·2024 ${h.simple2024}% 적중 · 전국 분위기를 ±3%p 틀리게 넣어도 ${h.env_err3[0]}~${h.env_err3[1]}%</p>`;
  return `<ul>
        ${b ? `<li>1차: 2012.4.11 총선·2012.12.19 대선·2014.6.4 지방선거만으로 2016.4.13 총선 예측 → ${b.n}곳 중 ${b.hit}곳(${Math.round(b.pct)}%) 승패 적중 (국민의당 3당 구도)</li>` : ""}
        <li>2차: 2016.4.13 총선·2017.5.9 대선·2018.6.13 지방선거만으로 2020.4.15 총선 예측 → ${h.n2020}곳 중 ${h.r2020}곳(${r(h.r2020, h.n2020)}%) 승패 적중</li>
        <li>3차: 2020.4.15 총선·2022.3.9 대선·2022.6.1 지방선거만으로 2024.4.10 총선 예측 → ${h.n2024}곳 중 ${h.r2024}곳(${r(h.r2024, h.n2024)}%) 승패 적중</li>
        <li>2020·2024 합친 등급별 실제 민주 승리: ${GRADES.map(([n]) => g[n] ? `${n} ${g[n][0]}곳 중 ${g[n][1]}곳(${Math.round(g[n][2])}%)` : "").filter(Boolean).join(" · ")}</li>
        <li>그냥 평균 낸 방식은 2020 ${h.simple2020}%·2024 ${h.simple2024}% 적중 · 전국 분위기를 ±3%p 틀리게 넣어도 ${h.env_err3[0]}~${h.env_err3[1]}%</li>
      </ul>`;
}
// 어떤 선거를 쓸까: ablation.json (scripts/ablation.py) — 조합별 과거 세 총선 적중, 시간 순
function ablationHTML() {
  const a = state.abl;
  if (!a) return "";
  const best = Object.fromEntries(a.years.map((y) => [y, Math.max(...a.rows.map((r) => r[y][0] / r[y][1]))]));
  return `<section>
      <h3>왜 총선·대선·지방선거를 같이 쓰나</h3>
      <p class="m-note">하나씩 빼고 같은 검증을 다시 해 본 결과 (맞힌 곳 / 대조한 곳) · 파란 글씨 = 그해 가장 잘 맞힌 조합</p>
      <div class="m-tbl m-abl"><table>
        <tr><th>성향 계산에 쓴 선거</th>${a.years.map((y) => `<th>${y} 총선</th>`).join("")}</tr>
        ${a.rows.map((r, i) => `<tr${i === 0 ? ' class="now"' : ""}><td>${r.name}${i === 0 ? " (지금)" : ""}</td>${a.years.map((y) => `<td${r[y][0] / r[y][1] === best[y] ? ' class="best"' : ""}>${r[y][0]}/${r[y][1]} (${(r[y][0] / r[y][1] * 100).toFixed(1)}%)</td>`).join("")}</tr>`).join("")}
      </table></div>
      <p class="m-note">세 해 모두 고르게 좋은 조합은 셋 다 쓰는 경우 · 대선을 빼면 2020·2024는 나빠지고 3당 구도였던 2016만 조금 나아짐 · 총선을 빼면 2024가, 지방선거를 빼면 2020이 크게 나빠짐 · 대선은 전국이 같은 두 후보라 후보 효과가 가장 적고 투표율이 가장 높아 동네 성향이 깨끗하게 드러남</p>
    </section>`;
}

// 재합산 정확도: accuracy.json (scripts/accuracy.py)
function accHTML() {
  const a = state.acc;
  if (!a) return "";
  const n = (x) => x.toLocaleString("ko-KR"), e = (x) => (100 - x.exact).toFixed(1);
  return `<ul>
        <li>표 보존: 지역구로 나눠 더한 유효표 합계가 선관위 공식 합계와 같음: 대선 ${n(a.p21.summed)}표(차이 ${n(a.p21.diff)}) · 지방선거 ${n(a.l9.summed)}표(차이 ${n(a.l9.diff)})</li>
        <li>그대로 배정: 유효표의 ${a.p21.exact}%(대선)·${a.l9.exact}%(지방선거)는 동·투표구 단위로 정확히 한 지역구에 들어감 · 22대 선거구는 동 하나가 둘로 나뉜 곳이 없음</li>
        <li>비율로 나눈 표: 관외사전·거소·재외처럼 구 단위로만 나오는 ${e(a.p21)}%·${e(a.l9)}%는 구 하나가 여러 지역구인 곳에서 동 득표 비율로 나눔 · 이로 인한 지역구 격차 오차는 평균 ${a.p21.town_error.mean_abs}%p, 가장 큰 곳 ${Math.max(a.p21.town_error.max, a.l9.town_error.max)}%p 추정</li>
      </ul>`;
}

// 4) 믿을 근거 한 줄: 자료 출처 · 검증 적중 · 갱신일 · 계산 방법 열기
function trustHTML() {
  const h = state.cal?.hit, r = (a, b) => Math.round(a / b * 100);
  const day = (state.poll?.updated || "").slice(5).replace("-", ".");
  return `<span>중앙선관위 개표 결과로 계산</span>${h ? `<span>지난 총선 미리 맞혀 보기 2020 ${r(h.r2020, h.n2020)}% · 2024 ${r(h.r2024, h.n2024)}%</span>` : ""}${day ? `<span>${day} 갱신</span>` : ""}<button id="openMethod">계산 방법·검증 보기 →</button>`;
}

function showOutlookOverview() {
  const d = state.outlook?.district;
  if (!d) { $("#panel").innerHTML = `<h2 class="ov-title">판세</h2><p class="ov-sub">판세 자료를 불러오는 중이에요…</p>`; return; }
  if (!LIST_TABS.some(([t]) => t === state.listTab)) state.listTab = "close";
  const list = listKeys(state.listTab);
  state.list = list;
  const right = (k) => state.listTab === "risk" && !state.grade
    ? `${esc(chairName(k))} · <b class="hi">${highCount(k)}</b>/${(chairOf(k)?.news || []).length}건`
    : ["gain", "hold"].includes(state.listTab) && !state.grade
      ? `${esc(holder(k))} 현역 · <b class="${d[k].exp >= 0 ? "pos" : "neg"}">${pct(d[k].exp)}</b>`
      : `<b class="${d[k].exp >= 0 ? "pos" : "neg"}">${pct(d[k].exp)}</b>`;
  const o = state.outlook, def = o.env_default, p = state.poll;
  // 빠른 버튼: 기본값 · 최근 여론조사 · 접전
  const presets = [["지난 선거", def, "최근 세 선거 평균"], ...(p ? [["요즘 여론", p.gap, `선관위 등록 전국 조사 ${p.n}건 평균(${p.window[0]}~${p.window[1]}) ${signed(p.avg)}, 과거 선거 보정 ${signed(p.correction)}`]] : []), ["양당 같음", 0, "민주 계열과 국민의힘 지지가 같을 때"]];
  const adjusted = Object.values(state.regAdj).some(Boolean);
  $("#panel").innerHTML = `
    <section class="hero" id="seatbox">${seatHTML()}</section>
    ${o.uni ? `<label class="uni"><input type="checkbox" id="uni" ${state.uni ? "checked" : ""}><span>보수 단일화 가정 <small>이준석(2025 대선) 표의 ${Math.round(o.uni.t * 100)}%가 국민의힘 쪽으로</small></span></label>` : ""}
    <p class="trust">${trustHTML()}</p>
    <div class="envbox">
      <label for="env">전국 분위기 <b id="envv" class="${state.env >= 0 ? "pos" : "neg"}">${envLabel(state.env)}</b></label>
      <div class="presets">${presets.map(([n, v, t]) => `<button data-v="${v}" title="${esc(t)}" class="${state.env === v ? "on" : ""}">${n} <b>${signed(v)}</b></button>`).join("")}</div>
      <input type="range" id="env" min="-15" max="15" step="0.5" value="${state.env}">
      <div class="envscale"><span>국민의힘 +15</span><span>0</span><span>민주 +15</span></div>
      <details class="more" ${state.regOpen ? "open" : ""}>
        <summary>더 자세히 조정 <small>권역별 · 링크 공유</small>${adjusted ? ` <b class="on">권역 조정 중</b>` : ""}</summary>
        ${p ? `<p class="pollnote"><b>요즘 여론 ${signed(p.gap)}</b> = 선관위(중앙선거여론조사심의위원회)에 등록된 전국 정당 지지도 조사 ${p.n}건(${p.orgs}개 기관, ${p.window[0].slice(5).replace("-", ".")}~${p.window[1].slice(5).replace("-", ".")} 조사) 평균 ${signed(p.avg)} ${p.correction < 0 ? "−" : "+"} 과거 보정 ${Math.abs(p.correction).toFixed(1)} · 보정: 지난 세 선거 직전 여론조사가 실제보다 민주 쪽으로 평균 ${Math.abs(p.correction).toFixed(1)}%p ${p.correction < 0 ? "높게" : "낮게"} 나왔음(${p.past.map((x) => `${x.name} ${signed(x.poll)}→실제 ${signed(x.actual)}`).join(", ")})${p.extra ? ` · 주간 자료에 아직 없는 최신 등록 조사 ${p.extra}건은 결과표에서 직접 옮김` : ""} · <a href="${esc(p.url)}" target="_blank" rel="noopener">선관위 주간 자료</a></p>` : ""}
        <p class="more-h">권역별 조정 <small>특정 권역만 분위기가 다를 때 · 기본 0</small></p>
        ${REGIONS.map((g) => `<label class="reg"><span>${g}</span><input type="range" min="-10" max="10" step="0.5" value="${state.regAdj[g] || 0}" data-r="${g}"><b class="${(state.regAdj[g] || 0) >= 0 ? "pos" : "neg"}">${signed(state.regAdj[g] || 0)}</b></label>`).join("")}
        ${adjusted ? `<button class="clear" id="regReset">권역 모두 0으로</button>` : ""}
        <p class="more-h">링크 공유</p>
        <div class="sharebox"><button class="clear" id="shareLink">이 설정 그대로 링크 복사</button><span id="shareMsg">${esc(scenarioText())}</span></div>
      </details>
    </div>
    <div class="ltabs" role="tablist">${LIST_TABS.map(([t, n]) => `<button data-t="${t}" class="${state.listTab === t && !state.grade ? "on" : ""}">${n}</button>`).join("")}</div>
    <p class="lmeta">${state.grade ? `<b>${state.grade}</b> ${list.length}곳 · 승리 확률 높은 순 <button class="clear" id="clearGrade">등급 해제</button>` : `${list.length}곳 · ${LIST_META[state.listTab]}`}</p>
    ${listHTML(list, (k) => GRADE_COLOR[d[k].grade], right)}
    ${state.chairs ? `<p class="ov-hint">리스크 기사 갱신 ${esc(state.chairs.updated)}</p>` : ""}`;
  bindList();
  $$(".ltabs button").forEach((b) => b.addEventListener("click", () => { state.listTab = b.dataset.t; state.listScroll = 0; state.grade ? setGrade(null) : showOutlookOverview(); }));
  $("#clearGrade")?.addEventListener("click", () => setGrade(null));
  $("#uni")?.addEventListener("change", (e) => { state.uni = e.target.checked; setEnv(state.env); });
  $("#openMethod").addEventListener("click", () => openMethod());
  const setEnv = (v) => { applyEnv(Math.max(-15, Math.min(15, v))); saveScenario(); drawGrades(); repaint(); state.listScroll = $("#panel").scrollTop; showOutlookOverview(); };
  $$(".presets button").forEach((b) => b.addEventListener("click", () => setEnv(+b.dataset.v)));
  // 막대: 움직이는 동안 지도·띠·의석만 다시 칠하고, 손을 떼면 목록까지 다시 그림
  const env = $("#env");
  env.addEventListener("input", () => {
    applyEnv(+env.value);
    $("#envv").textContent = envLabel(state.env);
    $("#envv").className = state.env >= 0 ? "pos" : "neg";
    $$(".presets button").forEach((b) => b.classList.toggle("on", +b.dataset.v === state.env));
    drawGrades(); repaint();
    $("#seatbox").innerHTML = seatHTML();
  });
  env.addEventListener("change", () => setEnv(+env.value));
  $(".more").addEventListener("toggle", (e) => (state.regOpen = e.target.open));
  $$(".more input[data-r]").forEach((r) => {
    r.addEventListener("input", () => {
      state.regAdj[r.dataset.r] = +r.value;
      const b = r.nextElementSibling; b.textContent = signed(+r.value); b.className = +r.value >= 0 ? "pos" : "neg";
      applyEnv(state.env); drawGrades(); repaint();
      $("#seatbox").innerHTML = seatHTML();
    });
    r.addEventListener("change", () => { saveScenario(); state.listScroll = $("#panel").scrollTop; showOutlookOverview(); });
  });
  $("#regReset")?.addEventListener("click", () => { state.regAdj = {}; applyEnv(state.env); saveScenario(); drawGrades(); repaint(); showOutlookOverview(); });
  $("#shareLink").addEventListener("click", async () => {
    saveScenario();
    copyLink(location.href, "링크를 복사했어요. 받는 사람도 이 설정 그대로 봐요");
  });
  $("#panel").scrollTop = state.listScroll || 0;
}

// 판세 산출 방법 팝업 아래쪽: 종로구 계산 예시 + 참고 사항(예전 '판세 기준' 안내문에서 옮김)
function methodExtraHTML(o) {
  return `
    <section class="m-plain">
      <h3>계산 예시: 서울 종로구</h3>
      <table class="ex">
        <tr><th></th><th>종로구</th><th>전국</th><th>차이</th></tr>
        ${(() => { const z = o.district["서울 종로구"], es = o.elections.filter((e) => z[e.id]?.m !== undefined), df = (e) => Math.round((z[e.id].m - o.national[e.id]) * 10) / 10;
          return es.map((e) => `<tr><td>${esc(e.name)}</td><td>${signed(z[e.id].m)}</td><td>${signed(o.national[e.id])}</td><td>${signed(df(e))}</td></tr>`).join("")
            + `<tr class="sum"><td colspan="3">지역구 성향 = (${es.map((e) => signed(df(e))).join(" ")}) ÷ ${es.length}</td><td>${signed(z.lean)}</td></tr>
      </table>
      <ul>
        <li>전국 분위기 ${envLabel(o.env_default)}이면 → ${signed(z.lean)} + ${o.env_default.toFixed(1)} = <b>${signed(z.lean + o.env_default)} → 승리 확률 ${pct(z.lean + o.env_default)} ${gradeOf(z.lean + o.env_default)}</b></li>
        <li>전국 분위기 양당 같음(0)이면 → ${signed(z.lean)} + 0 = <b>${signed(z.lean)} → 승리 확률 ${pct(z.lean)} ${gradeOf(z.lean)}</b></li>
      </ul>`; })()}
    </section>
    <section class="m-plain">
      <h3>참고 사항</h3>
      <ul>
        <li>민주당이 후보를 안 낸 곳은 같은 계열 후보로 계산</li>
        <li>민주 계열 후보가 없던 3곳(세종갑·대구 서구·경북 의성청송영덕울진)은 총선 빼고 두 선거만으로 성향 계산</li>
        <li>전국 평균 격차는 254개 지역구 단순 평균</li>
        <li>검증 때 전국 분위기는 그해 실제 값 입력 · 이전 총선은 선거구 경계가 같은 곳만 사용(${[["2016", state.bt3?.same], ["2020", state.cal?.same?.["2020"]], ["2024", state.cal?.same?.["2024"]]].filter(([, n]) => n).map(([y, n]) => `${y} ${n}곳`).join("·")}) · 민주 계열 후보가 없던 곳은 대조에서 뺌</li>
        <li>지방선거는 시·도지사보다 정당 투표가 더 정확해 정당 투표를 씀(2차 검증 89% → 91%)</li>
        <li>여론조사·후보 인지도는 들어가지 않음</li>
        ${state.cal?.incumbent ? `<li>현역 의원 효과는 검증 후 뺐음: 이전 당선자가 다시 나온 곳은 현역 없는 곳보다 민주 현역 +${state.cal.incumbent["2024"].D}%p(2024)·+${state.cal.incumbent["2020"].D}%p(2020), 국민의힘 현역 ${signed(state.cal.incumbent["2024"].R)}%p·${signed(state.cal.incumbent["2020"].R)}%p로 해마다 들쭉날쭉하고, 넣어도 적중률이 거의 그대로(0~1곳)</li>` : ""}
        ${state.pltest ? (() => { const t = state.pltest; return `<li>총선 비례대표 정당 투표도 검증 후 뺐음: 성향 계산에 더하면 2024 총선 ${t.now2024[0]} → ${t.add2024[0]}곳, 2020 총선 ${t.now2020[0]} → ${t.add2020[0]}곳 적중으로 한 번은 오르고 한 번은 내려감(2016 국민의당 돌풍처럼 비례 표가 크게 흔들린 해가 있음)</li>`; })() : ""}
        <li>'요즘 여론' 버튼: 선관위(중앙선거여론조사심의위원회)가 매주 올리는 등록 전국 조사 자료에서 ${state.poll?.since ? `${state.poll.since.slice(5).replace("-", ".")}부터 최신까지` : "최근 2주"} 조사를 기관별로 평균한 뒤 기관 평균들을 다시 평균(한 기관이 여러 번 조사해도 한 표) → 민주 계열(민주당+조국혁신당+진보당 등) − 국민의힘 · 여기에 지난 세 선거 직전 여론조사와 실제 결과의 차이 평균을 보정값으로 더함 ${state.poll ? `(지금: ${state.poll.n}건 평균 ${signed(state.poll.avg)} ${signed(state.poll.correction)} = ${signed(state.poll.gap)})` : ""}</li>
        ${state.poll ? `<li>여론조사 보정 근거: ${state.poll.past.map((x) => `${x.name} 직전 20일 ${x.n}건 평균 ${signed(x.poll)} → 실제 전국 평균 격차 ${signed(x.actual)} (${signed(x.diff)})`).join(" · ")} · 지방선거는 실제값이 더불어민주당 표만이라 여론조사도 더불어민주당만으로 비교</li>` : ""}
        <li>권역: 수도권(서울·인천·경기) · 충청(대전·세종·충북·충남) · 호남(광주·전북·전남) · 부울경(부산·울산·경남) · 대구·경북 · 강원·제주</li>
      </ul>
    </section>`;
}
// 지역구 화면 위에 붙는 띠: 목록으로 / 이전 · 다음
function navBar(key) {
  const list = state.list || [], i = list.indexOf(key);
  const name = state.mode === "trend" ? TREND_TABS.find(([t]) => t === state.trendTab)?.[1] || "흐름"
    : state.mode === "redist" ? "선거구" : (LIST_TABS.find(([t]) => t === state.listTab)?.[1] || "지역구") + " 목록";
  return `<div class="pnav">
    <button class="pback" id="back">← ${name}</button>
    ${i >= 0 ? `<span class="pstep"><button id="prevK" ${i === 0 ? "disabled" : ""} aria-label="이전 지역구">‹</button><b>${i + 1}</b>/${list.length}<button id="nextK" ${i === list.length - 1 ? "disabled" : ""} aria-label="다음 지역구">›</button></span>` : ""}
  </div>`;
}

function showOutlook(key, m) {
  $("#panel").innerHTML = `
    ${navBar(key)}
    <p class="where big"><span>지역구</span><b>${esc(key)}</b></p>
    ${outlookHTML(key)}
    ${toolsHTML(key)}
    ${candHTML(key)}
    ${chairHTML(key, m)}
    ${primaryHTML(key)}
    ${localHTML(key)}
    <details class="prev"><summary>현재 국회의원 · 2024 총선 결과 <small>${m ? `${esc(m.name)} (${esc(m.party)})` : "공석"}</small></summary>
      ${electionHTML(key, m?.name) || ""}
    </details>`;
  bindStep(key);
}

// 성향 계산 표: 선거마다 (이 지역구 격차 − 전국 평균 격차) → 평균 → + 전국 분위기
function leanHTML(o) {
  const nat = state.outlook.national;
  const used = state.outlook.elections.filter((e) => o[e.id]?.m !== undefined);
  const diff = (e) => Math.round((o[e.id].m - nat[e.id]) * 10) / 10;
  const rows = used.map((e) => `<tr><td>${esc(e.name)}</td><td>${signed(o[e.id].m)}</td><td>${signed(nat[e.id])}</td><td><b>${signed(diff(e))}</b></td></tr>`).join("");
  const sum = used.map((e) => signed(diff(e))).join(" ");
  return `<div class="leancalc">
    <p class="lc-h">지역구 성향 <span class="ltag ${o.lean >= 0 ? "pos" : "neg"}">${leanTag(o.lean)}</span></p>
    <p class="lc-say">${leanSay(o.lean)}</p>
    <table class="ex">
      <tr><th></th><th>이 지역구</th><th>전국 평균</th><th>차이</th></tr>
      ${rows}
      <tr class="sum"><td colspan="3">성향 = (${sum}) ÷ ${used.length}</td><td>${signed(o.lean)}</td></tr>
      <tr class="sum"><td colspan="3">예상 격차 = 성향 ${signed(o.lean)} + 전국 분위기 ${signed(state.env)}${o.adj ? ` + 권역 조정 ${signed(o.adj)}` : ""}${o.cut ? ` − 보수 단일화 ${o.cut.toFixed(1)}` : ""}</td><td>${signed(o.exp)}</td></tr>
      <tr class="sum"><td colspan="3">민주 계열 승리 확률 → ${o.grade}</td><td>${pct(o.exp)}</td></tr>
    </table>
  </div>`;
}

function outlookHTML(key) {
  const o = state.outlook?.district[key];
  if (!o) return "";
  const row = (e) => {
    const r = o[e.id];
    if (!r || r.m === undefined) return `<li><span class="el">${esc(e.name)}</span><span class="na">${esc(r?.none || "자료 없음")}</span></li>`;
    const w = Math.min(Math.abs(r.m), 50) / 50 * 50;
    return `<li><span class="el">${esc(e.name)}<small>${esc(e.desc)}</small></span>
      <span class="mbar"><span class="${r.m >= 0 ? "pos" : "neg"}" style="width:${w}%"></span></span>
      <b class="${r.m >= 0 ? "pos" : "neg"}">${signed(r.m)}</b>
      <small class="dr">민주 ${r.d}% · 상대 ${r.r}%</small>
      ${r.note ? `<small class="note">${esc(r.note)}</small>` : ""}</li>`;
  };
  return `<section class="outlook">
    <div class="grade-badge" style="--c:${GRADE_COLOR[o.grade]}"><b>${o.grade}</b><span>민주 계열 승리 확률 <b class="big">${pct(o.exp)}</b> <small>예상 격차 ${signed(o.exp)}%p · 전국 분위기 ${envLabel(state.env)}${o.adj ? ` · 권역 조정 ${signed(o.adj)}` : ""}${o.cut ? ` · 보수 단일화 −${o.cut.toFixed(1)}` : ""}</small></span></div>
    <details class="calc"><summary>계산 자세히 보기 <small>선거별 결과 · 성향 계산</small></summary>
    <ul class="mrows">${state.outlook.elections.map(row).join("")}</ul>
    ${leanHTML(o)}
    ${o.trend != null ? `<p class="trend">2024 총선 → 2026 지방선거: 민주당 격차 <b class="${o.trend >= 0 ? "pos" : "neg"}">${o.trend >= 0 ? "▲" : "▼"} ${Math.abs(o.trend).toFixed(1)}%p</b> ${o.trend >= 0 ? "좋아짐" : "나빠짐"}</p>` : ""}
    <p class="src">대선·지방선거는 투표구·읍면동 결과를 이 지역구로 다시 더한 값(관외사전·재외 등 구 단위 표만 비율로 나눔)</p>
    </details>
  </section>`;
}

// ── 흐름 모드 ───────────────────────────────────────────
const TREND_TABS = [["up", "민주당에 좋아진 곳"], ["down", "민주당에 나빠진 곳"]];
const TREND_KINDS = [["총선 비례", ["g20", "g21", "g22"]], ["대선", ["p19", "p20", "p21"]], ["지선 비례", ["l7", "l8", "l9"]]];
const sigTag = (t) => t.sig ? `<em class="tsig">확실</em>` : "";
function trendKeys(tab) {
  const d = state.trend.district, keys = Object.keys(d);
  if (state.grade) return keys.filter((k) => d[k].cls === state.grade).sort((a, b) => d[b].chg - d[a].chg);
  return tab === "down" ? keys.filter((k) => d[k].cls.endsWith("나빠짐")).sort((a, b) => d[a].chg - d[b].chg)
                        : keys.filter((k) => d[k].cls.endsWith("좋아짐")).sort((a, b) => d[b].chg - d[a].chg);
}
function trendMethodHTML() {
  const t = state.trend, ok = Object.values(t.district).filter((x) => x.sig).length;
  return `<details class="calc"><summary>어떻게 계산했나요? <small>방법 · 주의할 점</small></summary>
    <ul class="tmethod">
      <li>선관위 개표 결과(투표구·읍면동별)를 지금 지역구 254곳 경계로 다시 더함</li>
      <li>쓴 선거 6번: 2020·2024 총선 비례, 2022·2025 대선, 2022·2026 지방선거 광역의원 비례. 후보 개인 인기가 덜 섞이게 정당 투표 위주로 고름</li>
      <li>격차 = 민주 계열 − 보수 1당 득표율 (총선 비례는 2020 더불어시민당+열린민주당, 2024 더불어민주연합+조국혁신당, 지방선거 비례는 민주당+조국혁신당+진보당 등. 2026 조국혁신당이 부산·대구·경북엔 후보를 안 내 민주당만 세면 비뚤어짐)</li>
      <li>격차는 두 방식으로 계산(전체 표 대비 / 두 쪽 표만). 호남처럼 국민의힘 표가 아주 적은 곳은 작은 정당 표에 따라 두 방식이 반대로 나오기도 해서, <b>두 방식이 같은 방향일 때만</b> 좋아짐·나빠짐으로 표시하고 숫자는 두 값의 평균</li>
      <li>지역구마다 '격차 = 기본 성향 + 전국 분위기에 따라 움직이는 몫 + 해마다 바뀌는 몫'으로 맞춘 뒤, 해마다 바뀌는 몫 × 6년을 흐름으로 표시</li>
      <li>전국 분위기 몫을 따로 빼는 이유: 호남처럼 이미 80~90%를 받는 곳은 분위기가 좋아져도 더 오를 자리가 없어, 그냥 비교하면 떨어지는 것처럼 보임</li>
      <li>좋아짐·나빠짐 = 두 방식 모두 6년 동안 민주당에 ${TREND_STEP}%p 이상 유리해지거나 불리해진 곳 · 확실히 = 두 방식 모두 선거 6번이 한 방향으로 고르게 움직여 우연으로 보기 어려운 곳(${ok}곳)</li>
      <li>2016 총선·2017 대선·2018 지선은 국민의당 3당 구도라 흐름 계산에서 빼고 지역구 화면 표에만 참고로 보여 줌</li>
      <li>과거 흐름일 뿐 앞으로도 이어진다는 뜻은 아님 · 판세(승리 확률) 계산에는 넣지 않음</li>
    </ul>
    <p class="src">출처 중앙선거관리위원회 선거통계시스템 · 이름이 바뀌거나 나뉜 동은 옛 이름과 맞춰 넣음(끝내 짝을 못 찾은 표 ${Math.max(...Object.values(t.lost || { x: 0 }))}% 이하)</p>
  </details>`;
}
function showTrendOverview() {
  const t = state.trend;
  if (!t) { $("#panel").innerHTML = `<h2 class="ov-title">민주당 흐름</h2><p class="ov-sub">자료를 불러오는 중이에요…</p>`; return; }
  const d = t.district;
  if (!TREND_TABS.some(([x]) => x === state.trendTab)) state.trendTab = "up";
  const list = trendKeys(state.trendTab);
  state.list = list;
  const n = (c) => Object.values(d).filter((x) => x.cls === c).length;
  // 시도별 평균 6년 변화
  const by = {};
  for (const [k, v] of Object.entries(d)) (by[k.split(" ")[0]] ??= []).push(v.chg);
  const sido = Object.entries(by).map(([s, xs]) => [s, xs.reduce((a, b) => a + b, 0) / xs.length, xs.length]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...sido.map(([, x]) => Math.abs(x)), 1);
  $("#panel").innerHTML = `
    <h2 class="ov-title">민주당 흐름</h2>
    <p class="ov-sub">최근 6년(2020~2026년 선거 6번) 동안 우리 지역이 <b class="pos">민주당에 좋아졌는지</b>, <b class="neg">나빠졌는지</b> · 파랑 = 좋아짐, 빨강 = 나빠짐</p>
    <div class="tsum"><span style="--c:${TCLS_COLOR["확실히 좋아짐"]}">확실히 좋아진 곳 <b>${n("확실히 좋아짐")}</b>곳</span><span style="--c:${TCLS_COLOR["확실히 나빠짐"]}">확실히 나빠진 곳 <b>${n("확실히 나빠짐")}</b>곳</span></div>
    <h3 class="sec-h">시·도별 평균 <small>+ 민주당에 좋아짐 · − 나빠짐</small></h3>
    <ul class="tbars">${sido.map(([s, x, c]) => `<li><span>${esc(s)} <small>${c}곳</small></span><span class="tb"><span class="${x >= 0 ? "pos" : "neg"}" style="width:${Math.abs(x) / max * 50}%"></span></span><b class="${x >= 0 ? "pos" : "neg"}">${signed(Math.round(x * 10) / 10)}</b></li>`).join("")}</ul>
    <div class="ltabs" role="tablist">${TREND_TABS.map(([x, nm]) => `<button data-t="${x}" class="${state.trendTab === x && !state.grade ? "on" : ""}">${nm}</button>`).join("")}</div>
    <p class="lmeta">${state.grade ? `<b>${state.grade}</b> ${list.length}곳 <button class="clear" id="clearGrade">해제</button>` : `${list.length}곳 · 변화 큰 순(숫자 = 6년간 %p) · <em class="tsig">확실</em> = 우연으로 보기 어려운 곳`}</p>
    ${listHTML(list, (k) => TCLS_COLOR[d[k].cls], (k) => `${sigTag(d[k])} <b class="${d[k].chg >= 0 ? "pos" : "neg"}">${signed(d[k].chg)}</b>`)}
    ${trendMethodHTML()}`;
  bindList();
  $$(".ltabs button").forEach((b) => b.addEventListener("click", () => { state.trendTab = b.dataset.t; state.listScroll = 0; state.grade ? setGrade(null) : showTrendOverview(); }));
  $("#clearGrade")?.addEventListener("click", () => setGrade(null));
  $("#panel").scrollTop = state.listScroll || 0;
}
function showTrend(key, m) {
  const t = state.trend?.district[key];
  if (!t) { $("#panel").innerHTML = `${navBar(key)}<p class="where big"><span>지역구</span><b>${esc(key)}</b></p><p class="ov-sub">흐름 자료를 불러오는 중이에요…</p>`; bindBack(); return; }
  const yr = Object.fromEntries(state.trend.elections.map((e) => [e.id, e.year]));
  const cell = (id) => t.rel[id] === undefined ? `<td>–</td>` : `<td class="${id in { g20: 1, p19: 1, l7: 1 } ? "old" : ""}"><small>${yr[id]}</small> <b class="${t.rel[id] >= 0 ? "pos" : "neg"}">${signed(t.rel[id])}</b></td>`;
  $("#panel").innerHTML = `
    ${navBar(key)}
    <p class="where big"><span>지역구</span><b>${esc(key)}</b></p>
    <section class="outlook">
      ${t.a !== undefined && (t.a > 0) !== (t.b > 0)
        ? `<div class="grade-badge tbadge" style="--c:${TCLS_COLOR[t.cls]}"><b>판단 보류</b><span>계산 방식에 따라 좋아짐·나빠짐이 엇갈림<small>전체 표 대비 ${signed(t.a)}%p · 두 당 표만 ${signed(t.b)}%p. 국민의힘 표가 아주 적거나 작은 정당 표가 많은 곳에서 생김</small></span></div>`
        : `<div class="grade-badge tbadge" style="--c:${TCLS_COLOR[t.cls]}"><b>${t.cls === "그대로" ? "큰 변화 없음" : "민주당에 " + t.cls}</b><span>최근 6년간 <b class="${t.chg >= 0 ? "pos" : "neg"}">${chgSay(t.chg)}</b><small>${t.sig ? "선거 6번 모두 같은 방향이라 확실한 흐름" : t.cls === "그대로" ? "변화가 작음" : "선거마다 들쭉날쭉해 아직 확실하지 않음"} · 전국 분위기 영향은 뺀 값</small></span></div>`}
      <div class="leancalc">
        <p class="lc-h">이 지역이 전국 평균보다 민주당을 얼마나 더 찍었나</p>
        <p class="lc-say"><b class="pos">+</b> = 전국보다 민주당 표가 많음 · <b class="neg">−</b> = 전국보다 국민의힘 표가 많음 · 오른쪽으로 갈수록 최근</p>
        <table class="ex ttable">
          <tr><th></th><th>2016~18</th><th>2020~22</th><th>2024~26</th></tr>
          ${TREND_KINDS.map(([nm, ids]) => `<tr><td>${nm}</td>${ids.map(cell).join("")}</tr>`).join("")}
        </table>
        <p class="lc-say">${t.el >= 1.2 ? "전국 분위기(바람)를 크게 타는 곳" : t.el <= 0.8 ? "전국 분위기(바람)를 덜 타는 곳" : "전국 분위기(바람)를 보통으로 타는 곳"}. 전국이 1%p 움직이면 이 지역은 약 ${t.el.toFixed(1)}%p 움직임</p>
        <p class="src">흐름은 2020~2026 선거 6번으로 계산 · 2016~18(흐린 글씨)은 국민의당 3당 구도라 참고만</p>
      </div>
    </section>
    ${toolsHTML(key)}
    <a class="linkrow" href="?mode=outlook" data-go="outlook" data-k="${esc(key)}">이 지역구 판세(승리 확률) 보기</a>
    <details class="prev"><summary>현재 국회의원 · 2024 총선 결과 <small>${m ? `${esc(m.name)} (${esc(m.party)})` : "공석"}</small></summary>
      ${electionHTML(key, m?.name) || ""}
    </details>`;
  bindStep(key);
}

// ── 선거구 개편 (redistrict.json, scripts/build_board.py) ─────────
const n1 = (x) => Math.round(x).toLocaleString("ko-KR");
const man = (x) => (x / 10000).toFixed(1) + "만";
const REDIST_TABS = [["넘침", "넘치는 곳"], ["모자람", "모자란 곳"], ["near", "아슬아슬"]];
const rgap = (x, r) => x.st.endsWith("넘침") ? x.pop - r.hi : x.st.endsWith("모자람") ? x.pop - r.lo : 0;   // 기준선까지의 차이
function redistSay(x, r) {
  const g = Math.abs(rgap(x, r));
  return x.st === "넘침" ? `기준보다 ${n1(g)}명 많음` : x.st === "모자람" ? `기준보다 ${n1(g)}명 적음`
    : x.st === "아슬아슬 넘침" ? `${n1(g)}명 더 늘면 기준 밖` : x.st === "아슬아슬 모자람" ? `${n1(g)}명 더 줄면 기준 밖` : "기준 안";
}
function showRedistOverview() {
  const r = state.redist;
  if (!r) { $("#panel").innerHTML = `<h2 class="ov-title">선거구 개편</h2><p class="ov-sub">자료를 불러오는 중이에요</p>`; return; }
  const d = r.district;
  if (!REDIST_TABS.some(([t]) => t === state.redistTab)) state.redistTab = "넘침";
  const inTab = (x) => state.grade ? x.st === state.grade : state.redistTab === "near" ? x.st.startsWith("아슬") : x.st === state.redistTab;
  const list = state.keys.filter((k) => inTab(d[k])).sort((a, b) => ["모자람", "아슬아슬 모자람"].includes(d[a].st) ? d[a].pop - d[b].pop : d[b].pop - d[a].pop);
  state.list = list;
  $("#panel").innerHTML = `
    <h2 class="ov-title">선거구가 바뀔 수 있는 곳</h2>
    <p class="ov-sub">지역구끼리 인구가 2배 넘게 차이 나면 안 돼요. 지금 인구로 보면 <b>${n1(r.lo)}명보다 적거나 ${n1(r.hi)}명보다 많은 곳</b>이 기준 밖이에요.</p>
    <ol class="steps">
      <li><b>2027.1.31</b> 이날 인구로 기준을 정함</li>
      <li><b>2027.3.12</b> 선거구획정위원회가 국회에 획정안 제출</li>
      <li><b>2027.4.12</b> 국회 확정(총선 1년 전, 법정 시한)</li>
    </ol>
    <div class="ltabs" role="tablist">${REDIST_TABS.map(([t, n]) => `<button role="tab" data-t="${t}" class="${state.redistTab === t && !state.grade ? "on" : ""}" aria-selected="${state.redistTab === t && !state.grade}">${n}</button>`).join("")}</div>
    <p class="lmeta">${state.grade ? `<b>${state.grade}</b> ${list.length}곳 <button class="clear" id="clearGrade">해제</button>` : `${list.length}곳 · ${{ 넘침: "인구 많은 순", 모자람: "인구 적은 순", near: "기준선에서 3% 안쪽" }[state.redistTab]}`}</p>
    ${listHTML(list, (k) => RCLS_COLOR[d[k].st], (k) => `${man(d[k].pop)}명`)}
    <p class="src">행정안전부 주민등록 인구 ${esc(r.asof.replace("-", "."))}월을 지금 지역구 경계로 더한 어림 계산이에요. 전국 ${n1(r.nation)}명 ÷ 254곳 = 평균 ${n1(r.avg)}명, 기준은 평균에서 위아래 3분의 1. 실제 조정은 행정구역·생활권까지 따져 선거구획정위원회가 정해요.</p>`;
  bindList();
  $$(".ltabs button").forEach((b) => b.addEventListener("click", () => { state.redistTab = b.dataset.t; state.listScroll = 0; state.grade ? setGrade(null) : showRedistOverview(); }));
  $("#clearGrade")?.addEventListener("click", () => setGrade(null));
  $("#panel").scrollTop = state.listScroll || 0;
}
function showRedist(key, m) {
  const r = state.redist, x = r?.district[key];
  if (!x) { $("#panel").innerHTML = `${navBar(key)}<p class="ov-sub">자료를 불러오는 중이에요</p>`; bindBack(); return; }
  const lo = r.lo * 0.75, hi = r.hi * 1.25, pos = (v) => Math.max(1, Math.min(99, (v - lo) / (hi - lo) * 100)).toFixed(1) + "%";
  const say = { 넘침: "둘로 나뉘거나, 일부 동이 옆 지역구로 옮겨질 수 있어요.", 모자람: "옆 지역구와 합쳐지거나, 옆 지역구 일부가 넘어올 수 있어요." }[x.st]
    || (x.st === "적정" ? "인구만 보면 그대로 둘 수 있어요. 다만 옆 지역구가 바뀌면 함께 조정되기도 해요." : "2027년 1월 말 인구에 따라 기준을 벗어날 수 있어요.");
  $("#panel").innerHTML = `
    ${navBar(key)}
    <p class="where big"><span>지역구</span><b>${esc(key)}</b></p>
    <div class="grade-badge" style="--c:${RCLS_COLOR[x.st]}"><b>${x.st === "적정" ? "기준 안" : x.st}</b><span>인구 <b class="big">${n1(x.pop)}명</b><small>${redistSay(x, r)}</small></span></div>
    <div class="popscale" role="img" aria-label="기준 ${n1(r.lo)}명에서 ${n1(r.hi)}명 사이, 이 지역구 ${n1(x.pop)}명">
      <span class="ok" style="left:${pos(r.lo)};right:calc(100% - ${pos(r.hi)})"></span><i style="left:${pos(x.pop)};background:${RCLS_COLOR[x.st] === "#D5D8DD" ? "#111318" : RCLS_COLOR[x.st]}"></i>
      <em style="left:${pos(r.lo)}">${man(r.lo)}</em><em style="left:${pos(r.hi)}">${man(r.hi)}</em>
    </div>
    <p class="ov-sub">${say}</p>
    ${toolsHTML(key)}
    <dl class="kv"><div><dt>지금 의원</dt><dd>${m ? `${esc(m.name)} <small>${esc(m.party)}</small>` : "공석"}</dd></div><div><dt>평균 인구</dt><dd>${n1(r.avg)}명</dd></div></dl>
    <a class="linkrow" href="?mode=outlook" data-go="outlook" data-k="${esc(key)}">이 지역구 판세 보기</a>
    <p class="src">행정안전부 주민등록 인구 ${esc(r.asof.replace("-", "."))}월 · 어림 계산</p>`;
  bindStep(key);
}
// 지역구 목록(누르거나 자판으로 고름)
const listHTML = (list, color, right) => `<ul class="klist" id="klist">${list.map((k, i) => `<li><button data-k="${esc(k)}"><em>${i + 1}</em><i style="background:${color(k)}"></i><span>${esc(k)}</span><small>${right(k)}</small></button></li>`).join("") || "<li class='none'>해당 지역구가 없어요</li>"}</ul>`;
const bindList = () => $("#klist").addEventListener("click", (e) => { const b = e.target.closest("button[data-k]"); if (b) select(b.dataset.k, true); });

// ── 예비후보·후보 (candidates.json, scripts/fetch_candidates.py) ─────
const candList = (list) => `<ul class="candlist">${list.map((c) => `<li><i style="background:${colorOf(c.party)}"></i><div><b>${esc(c.name)}</b> <small>${esc(c.party)} · ${c.age}세 · ${esc(c.job)}</small><p>${c.career.map(esc).join("<br>")}</p></div></li>`).join("")}</ul>`;
function candHTML(key) {
  const e = state.cand?.elections.find((x) => x.district[key]?.length);
  if (!e) return "";
  return `<section class="cand"><h3 class="sec-h">예비후보 <small>${esc(e.name)} · ${e.district[key].length}명</small></h3>${candList(e.district[key])}<p class="src">중앙선거관리위원회 예비후보자 명부 ${esc(state.cand.updated.replace(/-/g, "."))} 기준</p></section>`;
}

const STATUS_CLASS = { "현역 의원": "s-mp", "위원장": "s-chair", "직무대행": "s-acting", "확인필요": "s-unknown" };
function chairHTML(key, m) {
  const c = chairOf(key);
  if (!state.chairs) return `<section class="chair"><h3 class="sec-h">민주당 지역위원장</h3><p class="ov-sub">불러오는 중…</p></section>`;
  if (!c?.chair) return "";
  const ch = c.chair;
  const isMP = ch.status === "현역 의원" && m && m.name === ch.name;
  const news = c.news || [];
  const hi = news.filter((n) => n.level === "high"), lo = news.filter((n) => n.level === "low");
  const li = (n) => `<li class="${n.level}"><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a>
      <small>${esc(n.date)} · ${esc(n.press)}${n.reason ? ` · ${esc(n.reason)}` : ""}</small></li>`;
  const ordered = [...hi, ...lo, ...news.filter((n) => !n.level)];
  return `<section class="chair">
    <h3 class="sec-h">민주당 지역위원장</h3>
    <div class="chair-card">
      ${isMP && m.photo ? `<img src="${esc(m.photo)}" alt="">` : ""}
      <div>
        <p class="cn">${ch.name ? `${esc(ch.name)}<span class="st ${STATUS_CLASS[ch.status] || ""}">${esc(ch.status)}</span>` : "이름 확인 중"}</p>
        ${ch.note ? `<p class="cnote">${esc(ch.note)}</p>` : ""}
        ${ch.name ? `<a class="nlink" href="${naverNews(ch.name + " " + key.split(" ")[1].replace(/[갑을병정]$/, ""))}" target="_blank" rel="noopener">네이버 뉴스에서 더 보기 ↗</a>` : ""}
      </div>
    </div>
    ${c.unread ? `<p class="src">최근에 바뀐 위원장이라 리스크 기사는 아직 모으지 않았어요. 위 네이버 뉴스에서 확인하세요.</p>`
    : ch.name ? `<h4 class="risk-h">리스크 기사 <small>${newsSpan()}</small></h4>
    <div class="riskline"><span class="rk hi">높음 ${hi.length}</span><span class="rk lo">주의 ${lo.length}</span></div>
    <ul class="news">${ordered.slice(0, 8).map(li).join("") || `<li class='none'>${newsSpan()} 리스크 기사가 없어요</li>`}</ul>
    ${ordered.length > 8 ? `<details class="more"><summary>기사 ${ordered.length - 8}건 더 보기</summary><ul class="news">${ordered.slice(8).map(li).join("")}</ul></details>` : ""}
    <p class="src">자동 수집 ${esc(state.chairs.updated)} · 본인의 비리·범죄 혐의·사회적 물의 기사만(AI 판단) · 높음: 수사·기소·재판·징계 진행 / 주의: 의혹·논란 단계 · 법안 발의·정책 주장·상대 측 정치 공방 고소는 제외</p>` : ""}
  </section>`;
}

function primaryHTML(key) {
  const p = chairOf(key)?.primary2024;
  if (!p) return "";
  const method = p.method.replace(/\[\d+\]/g, "");
  return `<section class="primary">
    <h3 class="sec-h">2024 총선 민주당 후보군 <small>${esc(method)}</small></h3>
    <ul class="plist">${p.cands.map((c) => `<li class="${c.won ? "won" : ""}">
      <a href="${naverNews(c.name + " " + key.split(" ")[1].replace(/[갑을병정]$/, ""))}" target="_blank" rel="noopener"><b>${esc(c.name)}</b></a>
      ${c.won ? `<span class="tag w">공천</span>` : ""}${c.note ? `<span class="tag">${esc(c.note)}</span>` : ""}
      <small>${esc(c.career)}</small></li>`).join("")}</ul>
    <p class="src">예비후보·경선·컷오프 명단(나무위키 정리) · 이름을 누르면 최근 기사</p>
  </section>`;
}

// 우리 지역 단체장 (2026 지방선거 구청장·시장·군수 + 시·도지사) — 참고용, 판세 계산에는 안 씀
const f1 = (x) => x.toFixed(1);
const SHORT = { "더불어민주당": "민주", "국민의힘": "국민의힘", "조국혁신당": "조국혁신당", "무소속": "무소속" };
function localHTML(key) {
  const L = state.local, towns = L?.district[key];
  if (!towns?.length) return "";
  const rows = towns.map((t) => ({ ...t, m: L.mayor[t.t] })).filter((t) => t.m);
  const gov = L.governor[key.split(" ")[0]] || L.governor[key.replace(/특별자치시.*/, "")];
  if (!rows.length && !gov) return "";
  const multi = rows.length > 1;
  const counts = {};
  rows.forEach((t) => { const p = t.m.cands[0].party; counts[p] = (counts[p] || 0) + 1; });
  const sub = rows.length === 1
    ? `${esc(rows[0].m.office)} ${esc(rows[0].m.cands[0].name)} (${esc(rows[0].m.cands[0].party)})`
    : rows.length ? `${rows.length}곳 · ${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${esc(SHORT[p] || p)} ${n}`).join(" · ")}`
    : `${esc(gov.title)} ${esc(gov.cands[0].name)}`;
  const item = (t) => {
    const m = t.m, [w, s] = m.cands;
    const tag = multi ? `지역구 유권자의 ${Math.round(t.share)}%` : t.cover < 99 ? `${esc(t.t.split(" ")[1])} 전체 결과` : "";
    const bar = m.nocontest ? "" : `<div class="stack">${m.cands.map((c) => `<span style="width:${c.pct}%;background:${colorOf(c.party)}" title="${esc(c.name)} ${f1(c.pct)}%"></span>`).join("")}</div>`;
    const line = m.nocontest ? "후보 1명 · 무투표 당선"
      : `${s ? `2위 ${esc(s.name)}<small>(${esc(SHORT[s.party] || s.party)})</small> ${f1(s.pct)}% · 격차 ${(w.pct - s.pct).toFixed(1)}%p · ` : ""}투표율 ${f1((m.turnout / m.electors) * 100)}%`;
    const fx = m.dcand != null && m.dparty != null ? Math.round((m.dcand - m.dparty) * 10) / 10 : null;
    return `<li>
      <div class="lg-top"><span>${esc(m.office)}</span>${tag ? `<small>${tag}</small>` : ""}</div>
      <div class="lg-win"><i style="background:${colorOf(w.party)}"></i><b>${esc(w.name)}</b><small>${esc(w.party)}</small>${m.nocontest ? "" : `<span>${f1(w.pct)}%</span>`}</div>
      ${bar}
      <p class="lg-sub">${line}</p>
      ${fx != null ? `<p class="lg-sub">후보 개인 효과 <b class="${fx >= 0 ? "pos" : "neg"}">${signed(fx)}%p</b> · 민주당 후보 ${f1(m.dcand)}% vs 정당표 ${f1(m.dparty)}%</p>` : ""}
    </li>`;
  };
  return `<details class="prev local"><summary>우리 지역 단체장 · ${esc(L.election.name)}<small>${sub}</small></summary>
    <ul class="lg">${rows.map(item).join("")}</ul>
    ${gov ? `<p class="lg-gov"><span>${esc(gov.title)}</span><b>${esc(gov.cands[0].name)}</b><small>(${esc(SHORT[gov.cands[0].party] || gov.cands[0].party)})</small> ${f1(gov.cands[0].pct)}%${gov.cands[1] ? ` · 2위 ${esc(gov.cands[1].name)} ${f1(gov.cands[1].pct)}%` : ""} · 투표율 ${f1((gov.turnout / gov.electors) * 100)}%</p>` : ""}
    <p class="src">${esc(L.election.date)} 지방선거 · 중앙선거관리위원회 · 후보 개인 효과 = 민주당 후보 득표율 − 같은 지역 민주당 광역비례 득표율 · 판세 계산에는 넣지 않음</p>
  </details>`;
}

// ── 말풍선 ─────────────────────────────────────────────
function showTip(key, ev) {
  const m = state.members.district[key];
  const tip = $("#tip");
  const o = state.outlook?.district[key];
  const t = state.trend?.district[key];
  const r = state.redist?.district[key];
  if (state.mode === "redist" && r) tip.innerHTML = `<div class="k">${esc(key)}</div><i style="background:${RCLS_COLOR[r.st]}"></i><b>${n1(r.pop)}명</b> · ${redistSay(r, state.redist)}`;
  else if (state.mode === "trend" && t) tip.innerHTML = `<div class="k">${esc(key)}</div><i style="background:${TCLS_COLOR[t.cls]}"></i><b>${t.cls === "그대로" ? "큰 변화 없음" : t.cls}</b> · 6년간 ${chgSay(t.chg)}`;
  else tip.innerHTML = `<div class="k">${esc(key)}</div>` + (state.mode === "outlook" && o
    ? `<i style="background:${GRADE_COLOR[o.grade]}"></i><b>${o.grade}</b> · 승리 확률 ${pct(o.exp)} · 예상 ${signed(o.exp)}%p${chairName(key) ? `<div class="k2">민주당 ${esc(chairName(key))}</div>` : ""}`
    : (m ? `<i style="background:${colorOf(m.party)}"></i><b>${esc(m.name)}</b> · ${esc(m.party)}` : "공석"));
  tip.hidden = false;
  tip.style.left = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px";
  tip.style.top = Math.min(ev.clientY + 14, innerHeight - tip.offsetHeight - 8) + "px";
}
function hideTip() { $("#tip").hidden = true; }

// ── 검색: 직접 만든 결과 목록 ───────────────────────────
// (예전 datalist 는 검색창에서 포커스가 빠질 때 'change' 가 다시 일어나
//  지도에서 고른 지역구를 검색 결과로 덮어썼다 → 고른 순간에만 이동하도록 변경)
// 동네 이름: '숭인제1동'='숭인1동'='숭인동' 이 모두 같은 곳을 찾게
const plain = (x) => x.replace(/[\s·.,]/g, "").replace(/제(?=\d)/g, "").toLowerCase();
function setupSearch() {
  const items = [];
  for (const k of state.keys) {
    const m = state.members.district[k];
    items.push({ key: k, title: k, sub: m ? m.name : "공석", party: m ? m.party : "공석", text: [plain(k), plain(k.split(" ").slice(1).join(""))] });
    if (m) items.push({ key: k, title: m.name, sub: k, party: m.party, text: [m.name], mode: "seat" });
  }
  state.members.pr.forEach((m, i) => items.push({ pr: i, title: m.name, sub: "비례대표", party: m.party, text: [m.name] }));
  // 동 이름·지역위원장 이름은 검색 칸을 처음 누를 때 받음
  let more = null;
  const loadMore = () => more ??= Promise.all([soft("dongs.json"), soft("chairs.json")]).then(([dongs, chairs]) => {
    for (const [k, c] of Object.entries(chairs?.district || {})) {
      const n = c.chair?.name;
      if (n && n !== state.members.district[k]?.name) items.push({ key: k, title: n, sub: k + " 지역위원장", party: "더불어민주당", text: [n], mode: "outlook" });
    }
    for (const [k, v] of Object.entries(dongs || {})) for (const part of v.split("|")) {
      const [town, list] = part.split(":");
      for (const d of list.split(" ")) {
        const t = plain(d), base = t.replace(/\d+(?=[동가]$)/, "");
        items.push({ key: k, title: d.replace(/제(?=\d)/, ""), sub: k, party: state.members.district[k]?.party || "공석", text: [t, base, plain(town) + t, plain(town) + base], dong: true });
      }
    }
    if ($("#q").value) update();
  });
  const input = $("#q"), list = $("#results");
  let hits = [], cur = -1, pendingEnter = false;

  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); cur = -1; };
  const render = () => {
    list.innerHTML = hits.length
      ? hits.map((it, i) => `<li role="option" id="opt${i}" data-i="${i}" aria-selected="${i === cur}"><i style="background:${colorOf(it.party)};${it.party === "공석" ? "box-shadow:inset 0 0 0 1px #888" : ""}"></i><span>${esc(it.title)}</span><small>${esc(it.sub)}</small></li>`).join("")
      : `<li class="none">결과가 없어요</li>`;
    list.hidden = false; input.setAttribute("aria-expanded", "true");
    cur >= 0 ? input.setAttribute("aria-activedescendant", "opt" + cur) : input.removeAttribute("aria-activedescendant");
  };
  const choose = (it) => {
    if (!it) return;
    close(); input.blur();
    // 한글 입력기가 조합 중이던 글자를 다시 넣지 않도록 포커스를 뺀 뒤 비움
    setTimeout(() => (input.value = ""), 0);
    if (it.pr !== undefined) { go("seat"); switchView("pr"); showMember(state.members.pr[it.pr], null); }
    else go(isMap(state.mode) ? (state.mode === "seat" && it.mode ? it.mode : state.mode) : it.mode || "outlook", it.key);
  };

  const update = () => {
    const v = plain(input.value);
    if (!v) { hits = []; return close(); }
    // 이름·지역구가 정확히 같은 것 → 앞부분이 같은 것 → 짧은 것 순
    const score = (it) => Math.min(...it.text.map((t) => t === v ? 0 : t.startsWith(v) ? 1 : t.includes(v) ? 2 : 9)) + (it.dong ? 0.5 : 0);
    hits = items.map((it) => [score(it), it]).filter(([n]) => n < 9).sort((a, b) => a[0] - b[0] || a[1].title.length - b[1].title.length).slice(0, 9).map(([, it]) => it);
    cur = hits.length ? 0 : -1;
    render();
  };

  input.addEventListener("focus", loadMore);
  input.addEventListener("input", () => { loadMore(); update(); });
  // 한글은 조합이 끝난 뒤에 검색어가 확정됨. 조합 중 Enter 는 확정 후 처리
  input.addEventListener("compositionend", () => setTimeout(() => {
    update();
    if (pendingEnter) { pendingEnter = false; choose(hits[cur]); }
  }, 0));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.isComposing || e.keyCode === 229)) { pendingEnter = true; e.preventDefault(); return; }
    if (e.key === "Enter") { update(); choose(hits[cur]); e.preventDefault(); return; }
    if (list.hidden) return;
    if (e.key === "ArrowDown") { cur = Math.min(cur + 1, hits.length - 1); render(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { cur = Math.max(cur - 1, 0); render(); e.preventDefault(); }
    else if (e.key === "Escape") close();
  });
  list.addEventListener("mousedown", (e) => {   // blur 보다 먼저 잡아야 클릭이 먹힘
    const li = e.target.closest("li[data-i]"); if (!li) return;
    e.preventDefault(); choose(hits[+li.dataset.i]);
  });
  input.addEventListener("blur", () => setTimeout(close, 100));
}

// ── 보기 전환 ──────────────────────────────────────────
function setupTabs() {
  $(".seg").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]");
    if (b) switchView(b.dataset.view);
  });
}
function switchView(v) {
  state.view = v;
  $$(".seg:not(.mode) button").forEach((b) => { b.classList.toggle("on", b.dataset.view === v); b.setAttribute("aria-selected", b.dataset.view === v); });
  for (const id of ["geo", "hex", "pr"]) $("#view-" + id).hidden = id !== v;
  hideTip();
  if (v === "pr" && matchMedia(NARROW).matches) sheetTo("peek");
  if (v === "geo" && state.map) { state.map.resize(); if (state.sel) highlightGeo(state.sel, true); }
}
