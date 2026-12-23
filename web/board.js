/*
 * Copyright (c) 2026 고현석. All rights reserved.
 * 무단 복제·배포·전송·2차 가공 및 도용 금지. 위반 시 저작권법 등 관련 법령에 따라 민·형사상 법적 조치를 취할 수 있습니다.
 */
// 상황판(첫 화면) · 4·7 강릉 보궐선거 · 지역구 카드 그림 — 공통 도구와 자료(state)는 app.js, 계산식은 model.js

// 공직선거법에 정해진 날짜(선거일에서 거꾸로 셈). kind: 총선 / 보궐 / 선거구
const EVENTS = [
  ["2027-01-31", "선거구 나누는 기준 인구가 정해지는 날", "선거구", "총선 15개월 전이 든 달의 마지막 날"],
  ["2027-03-12", "선거구획정안 국회 제출 시한", "선거구", "총선 13개월 전"],
  ["2027-03-18", "4·7 재·보궐 후보자 등록", "보궐", "19일까지"],
  ["2027-04-02", "4·7 재·보궐 사전투표", "보궐", "3일까지"],
  ["2027-04-07", "재·보궐선거", "보궐", "강릉시 국회의원 등"],
  ["2027-04-12", "선거구 확정 시한", "선거구", "총선 1년 전"],
  ["2027-12-14", "총선 예비후보 등록 시작", "총선", "선거일 120일 전"],
  ["2028-01-13", "공직자 사퇴 시한", "총선", "선거일 90일 전"],
  ["2028-03-23", "총선 후보자 등록", "총선", "24일까지"],
  ["2028-03-30", "공식 선거운동 시작", "총선", ""],
  ["2028-04-06", "여론조사 공표 금지 시작", "총선", "투표 마감까지"],
  ["2028-04-07", "총선 사전투표", "총선", "8일까지"],
  ["2028-04-12", "제23대 국회의원선거", "총선", "수요일"],
];
const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const dday = (d) => { const n = Math.round((Date.parse(d) - Date.parse(todayKST())) / 864e5); return n > 0 ? "D-" + n : n === 0 ? "오늘" : "D+" + -n; };
const dot = (d) => d.replace(/-0?/g, ".");                                   // 2027-04-07 → 2027.4.7
const md = (d) => `${+d.slice(5, 7)}.${+d.slice(8)}`;
const seatPct = (p) => p >= 99 ? "99% 이상" : p <= 1 ? "1% 미만" : p + "%";

// 두 기준: base = 지난 세 선거 평균 · poll = 최근 2주 여론조사(보정)
const basisEnv = (b) => b === "poll" && state.poll ? state.poll.gap : state.outlook.env_default;
const probAt = (k, env) => MODEL.prob(MODEL.expected(state.outlook, k, env), state.outlook.sigma);
const pctOf = (p) => { const n = Math.round(p * 100); return n >= 99 ? "99% 이상" : n <= 1 ? "1% 미만" : n + "%"; };

// ── 가벼운 전국 지도(map-lite.json) ─────────────────────────
// 울릉도·독도는 동해 쪽 상자로 당겨 그림
const ISLE = { from: 860, dx: -135, dokdo: [1064, 253], shift: -212 };
function liteMap(lite, fill, { mark = null, label = "전국 지역구 지도" } = {}) {   // mark: 동그라미로 위치를 알릴 지역구
  const main = [], isle = [];
  for (const [k, d] of Object.entries(lite.d)) {
    const parts = d.split(/(?=M)/), far = parts.filter((p) => +p.slice(1).split(" ")[0] > ISLE.from), near = parts.filter((p) => !far.includes(p));
    const attr = `data-k="${esc(k)}" fill="${fill(k)}"`;
    main.push(`<path ${attr} d="${near.join("")}"/>`);
    if (far.length) isle.push(`<path ${attr} transform="translate(${ISLE.dx} 0)" d="${far.join("")}"/>`,
      `<circle ${attr} cx="${ISLE.dokdo[0] + ISLE.shift}" cy="${ISLE.dokdo[1]}" r="3.5"/>`);
  }
  return `<svg class="litemap" viewBox="0 0 890 1000" role="img" aria-label="${esc(label)}">
    <g class="ds">${main.join("")}</g><path class="sd" d="${lite.sido}"/>
    <rect class="box" x="752" y="168" width="136" height="112" rx="4"/><g class="ds">${isle.join("")}</g>
    <text x="787" y="186" text-anchor="middle">울릉도</text><text x="852" y="240" text-anchor="middle">독도</text>${mark ? `<circle class="mark" cx="${lite.c[mark][0]}" cy="${lite.c[mark][1]}" r="34"/>` : ""}</svg>`;
}

// ── 주별 추이 그래프(화면 폭에 맞춰 그려 글자 크기가 늘 같음) ─────────
function drawChart() {
  const box = $("#tchart"), t = state.timeline; if (!box || !box.clientWidth) return;
  const S = t.series, W = box.clientWidth, H = W < 560 ? 230 : 280, L = 6, R = 78, T = 26, B = 30, half = t.half;
  const lo = Math.min(...S.map((x) => x.lo), half) - 6, hi = Math.max(...S.map((x) => x.hi), half) + 6;
  const x0 = Date.parse(S[0].d), x1 = Date.parse(S.at(-1).d);
  const X = (d) => L + (Date.parse(d) - x0) / (x1 - x0) * (W - L - R), Y = (v) => T + (hi - v) / (hi - lo) * (H - T - B);
  const pts = S.map((p) => [X(p.d), Y(p.mean)]), line = (f) => S.map((p) => `${X(p.d).toFixed(1)},${Y(f(p)).toFixed(1)}`);
  const months = [];
  for (let m = new Date(x0); m <= x1; m.setMonth(m.getMonth() + 1, 1)) if (+m > x0) months.push(new Date(m));
  const last = S.at(-1), peak = S.reduce((a, b) => b.mean > a.mean ? b : a), show1 = peak !== last && peak !== S[0];
  const gap = Math.abs(Y(last.mean) - Y(half)) < 24 ? (Y(last.mean) > Y(half) ? 14 : -14) : 0;     // 과반 글자와 겹치지 않게
  box.innerHTML = `<svg class="tchart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="요즘 여론 기준 예상 의석 추이. ${md(S[0].d)} ${S[0].mean}석, 가장 높을 때 ${md(peak.d)} ${peak.mean}석, ${md(last.d)} ${last.mean}석. 좌우 방향키로 주마다 볼 수 있어요.">
    <polygon class="band" points="${line((p) => p.hi).join(" ")} ${line((p) => p.lo).reverse().join(" ")}"/>
    <line class="half" x1="${L}" x2="${W - R + 6}" y1="${Y(half)}" y2="${Y(half)}"/>
    <text class="lab" x="${W - R + 12}" y="${Y(half) + 5}">과반 ${half}</text>
    ${months.map((m) => `<text x="${X(m.toISOString().slice(0, 10)).toFixed(1)}" y="${H - 8}" text-anchor="middle">${m.getMonth() + 1}월</text>`).join("")}
    <polyline class="mean" points="${line((p) => p.mean).join(" ")}"/>
    ${show1 ? `<circle class="end" cx="${X(peak.d)}" cy="${Y(peak.mean)}" r="4"/><text class="pk" x="${X(peak.d)}" y="${Y(peak.mean) - 12}" text-anchor="middle">${peak.mean}석</text>` : ""}
    <circle class="end" cx="${X(last.d)}" cy="${Y(last.mean)}" r="5"/>
    <text class="val" x="${W - R + 12}" y="${Y(last.mean) + 7 + gap}">${last.mean}석</text>
    <g class="cur" visibility="hidden"><line y1="${T}" y2="${H - B}"/><circle r="5"/></g></svg>`;
  const svg = box.firstElementChild, cur = svg.querySelector(".cur");
  let at = S.length - 1;
  const show = (i, x, y) => {
    at = Math.max(0, Math.min(S.length - 1, i));
    const p = S[at], [px, py] = pts[at], r = svg.getBoundingClientRect();
    cur.setAttribute("visibility", "visible");
    for (const [n, v] of [["x1", px], ["x2", px]]) cur.children[0].setAttribute(n, v);
    cur.children[1].setAttribute("cx", px); cur.children[1].setAttribute("cy", py);
    $("#tip").innerHTML = `<div class="k">${md(p.d)}까지 2주 · 조사 ${p.n}건</div><b>${p.mean}석</b> · ${p.lo}~${p.hi}석<br>전국 분위기 ${envLabel(p.gap)}`;
    placeTip(x ?? r.left + px, y ?? r.top + py);
  };
  const hide = () => { cur.setAttribute("visibility", "hidden"); hideTip(); };
  const near = (e) => { const x = e.clientX - svg.getBoundingClientRect().left; return pts.reduce((m, q, i) => Math.abs(q[0] - x) < Math.abs(pts[m][0] - x) ? i : m, 0); };
  svg.addEventListener("pointermove", (e) => show(near(e), e.clientX, e.clientY));
  svg.addEventListener("pointerdown", (e) => show(near(e), e.clientX, e.clientY));
  svg.addEventListener("pointerleave", hide);
  svg.addEventListener("blur", hide);
  svg.addEventListener("focus", () => svg.matches(":focus-visible") && show(at));
  svg.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); show(at + (e.key === "ArrowLeft" ? -1 : 1)); } });
}
function placeTip(x, y) {
  const t = $("#tip"); t.hidden = false;
  t.style.left = Math.max(8, Math.min(x + 14, innerWidth - t.offsetWidth - 8)) + "px";
  t.style.top = Math.max(8, Math.min(y + 14, innerHeight - t.offsetHeight - 8)) + "px";
}

// ── 상황판 ──────────────────────────────────────────────────
function estHTML(b, s, total, half) {
  const pc = (v) => (v / total * 100).toFixed(1) + "%", env = basisEnv(b);
  const uni = s.uni ? `<p class="est-u">국민의힘과 개혁신당이 단일 후보를 내면 <b>${s.uni.mean}석</b></p>` : "";
  return `<article class="est">
    <h3>${b === "poll" ? "요즘 여론 기준" : "지난 선거 기준"}</h3>
    <p class="est-d">${b === "poll" ? "최근 2주 여론조사만큼 나오면" : "최근 세 선거 평균만큼 나오면"}</p>
    <p class="est-n"><b>${s.mean}</b>석</p>
    <div class="scale" aria-hidden="true"><span class="rng" style="left:${pc(s.lo)};width:${pc(s.hi - s.lo)}"></span><i style="left:${pc(s.mean)}"></i><span class="mid"></span></div>
    <p class="est-r"><b>${s.lo}~${s.hi}석</b> 사이가 유력 · 과반(${half}석) 가능성 <b>${seatPct(s.maj)}</b></p>
    ${uni}
    <a class="linkrow" href="?mode=outlook&env=${env}" data-go="outlook" data-env="${env}">이 기준으로 판세 지도 보기</a>
  </article>`;
}
function whyHTML(t, p) {
  const [a, b] = t.series.slice(-2), d = b.mean - a.mean, w = p.week;
  const move = d === 0 ? "지난주와 같아요." : `한 주 전보다 <b>${Math.abs(d)}석 ${d < 0 ? "줄었어요" : "늘었어요"}</b>.`;
  if (!(w?.orgs >= 2)) return move;
  const all = w.down === w.orgs || w.up === w.orgs, side = w.chg < 0 ? "국민의힘" : "민주 계열";
  return `${move} 두 주 모두 조사한 기관 ${w.orgs}곳${all ? `이 모두 ${side} 쪽으로, 평균` : `을 평균하면 ${side} 쪽으로`} ${Math.abs(w.chg).toFixed(1)}%p 움직였어요.`;
}
// 여론조사 목록(공직선거법 제108조 ⑥ · 선거여론조사기준: 의뢰자·기관·조사일시와 함께 표시)
function pollListHTML(P, w) {
  const row = (x) => `<tr><td>${esc(x.period || x.date)}</td><td>${esc(x.org)}<small>의뢰 ${esc(x.client || "자체")}</small></td><td>${esc(x.method)}<small>${x.n ? x.n.toLocaleString("ko-KR") + "명" : ""}${x.resp ? ` · 응답률 ${x.resp}%` : ""}${x.moe ? ` · ${esc(x.moe)}%p` : ""}</small></td><td class="${x.bloc >= x.R ? "pos" : "neg"}">${signed(Math.round((x.bloc - x.R) * 10) / 10)}</td></tr>`;
  const list = P.polls.filter((x) => x.date >= w[0] && x.date <= w[1]);
  return `<div class="tblw"><table class="ptable"><thead><tr><th>조사 기간</th><th>조사 기관</th><th>방법</th><th>민주 계열 − 국민의힘</th></tr></thead><tbody>${list.map(row).join("")}</tbody></table></div>
    <p class="src">그 밖의 사항은 <a href="${esc(P.url)}" target="_blank" rel="noopener">중앙선거여론조사심의위원회 홈페이지</a> 참조 · ${esc(P.source)}</p>`;
}

let boardJob = null;
function drawBoard() {
  const el = $("#board");
  boardJob ??= Promise.all([load("timeline.json"), load("map-lite.json"), soft("redistrict.json"), soft("candidates.json"), soft("changes.json")])
    .then(([timeline, lite, redist, cand, changes]) => { Object.assign(state, { timeline, lite, redist, cand, changes }); state.boardReady = true; if (state.mode === "board") drawBoard(); })
    .catch(() => { boardJob = null; el.innerHTML = `<p class="loading">상황판 자료를 불러오지 못했어요 <button class="clear" onclick="drawBoard()">다시 받기</button></p>`; });
  if (!state.boardReady) return;
  // 자료가 더 도착해 다시 그릴 때 화면이 튀지 않게, 바뀌는 칸만 고침
  if (el.dataset.done) { drawFavs(); return; }
  el.dataset.done = "1";
  const t = state.timeline, p = state.poll, by = state.cand?.elections.find((e) => e.date < "2028-01-01");
  const byKey = by && Object.keys(by.district)[0], next = EVENTS.filter(([d]) => d >= todayKST());
  const r = state.redist, rc = (s) => Object.values(r?.district || {}).filter((x) => x.st === s).length;
  const top = (s, up) => Object.entries(r?.district || {}).filter(([, x]) => x.st === s).sort((a, b) => up ? a[1].pop - b[1].pop : b[1].pop - a[1].pop).slice(0, 3);
  el.innerHTML = `
    <section class="hb">
      <img src="img/assembly-night.webp" srcset="img/assembly-night-960.webp 960w, img/assembly-night.webp 1920w" sizes="(max-width: 820px) 100vw, 860px" width="1920" height="690" alt="밤에 불을 밝힌 국회의사당" fetchpriority="high">
      <div class="hb-t">
        <h2>2028 총선 상황판</h2>
        <p class="hb-d"><b>${dday("2028-04-12")}</b><span>2028년 4월 12일 수요일<br>제23대 국회의원선거</span></p>
      </div>
    </section>

    <section class="bs">
      <h2>지금 총선을 치르면</h2>
      <p class="bs-sub">지역구 254곳 가운데 민주 계열이 얻을 의석을 두 기준으로 따로 계산해요.</p>
      <div class="two">${estHTML("base", t.base, t.total, t.half)}${p ? estHTML("poll", t.poll, t.total, t.half) : `<article class="est"><h3>요즘 여론 기준</h3><p class="est-d">공직선거법에 따라 투표가 끝날 때까지 여론조사 결과를 보이지 않아요.</p></article>`}</div>
      ${p ? `<figure class="tl">
        <figcaption><h3>요즘 여론 기준 의석, 주마다</h3><p>${whyHTML(t, p)}</p></figcaption>
        <div id="tchart"></div>
        <details class="fold" id="polls"><summary>계산에 쓴 여론조사 ${p.n}건 보기</summary><div></div></details>
      </figure>` : ""}
    </section>

    <section class="bs">
      <h2>승부처</h2>
      <div class="seg2" role="group" aria-label="기준 고르기">
        <button data-b="base" aria-pressed="true">지난 선거 기준</button>${p ? `<button data-b="poll" aria-pressed="false">요즘 여론 기준</button>` : ""}
      </div>
      <div class="mapgrid"><div id="liteBox"></div><div id="nearBox"></div></div>
    </section>

    <section class="bs cols">
      <div>
        <h2>다가오는 일정</h2>
        <ol class="cal">${next.slice(0, 5).map(calRow).join("")}</ol>
        ${next.length > 5 ? `<details class="fold"><summary>총선까지 모두 보기</summary><ol class="cal">${next.slice(5).map(calRow).join("")}</ol></details>` : ""}
      </div>
      ${by && dday(by.date) !== "오늘" && by.date >= todayKST() ? `<div>
        <h2>4·7 강릉 보궐선거</h2>
        <p class="big1">${dday(by.date)}</p>
        <p>예비후보 ${by.district[byKey].length}명 등록. ${partyCount(by.district[byKey])}.</p>
        <a class="linkrow" href="?mode=by" data-go="by">후보와 동네별 결과 보기</a>
      </div>` : ""}
      ${r ? `<div>
        <h2>선거구 개편</h2>
        <p class="big1">${rc("넘침") + rc("모자람")}곳</p>
        <p>지금 인구로 보면 넘치는 곳 ${rc("넘침")}곳, 모자란 곳 ${rc("모자람")}곳이 기준 밖이에요. 가장 넘치는 곳은 ${esc(top("넘침")[0][0])}, 가장 모자란 곳은 ${esc(top("모자람", true)[0][0])}.</p>
        <a class="linkrow" href="?mode=redist" data-go="redist">지도로 보기</a>
      </div>` : ""}
    </section>

    <section class="bs" id="favBox"></section>
    ${state.changes?.items?.length ? `<section class="bs"><h2>바뀐 것</h2><ul class="chg">${state.changes.items.slice(0, 6).map((c) => `<li><time datetime="${c.d}">${md(c.d)}</time><span>${esc(c.t)}</span></li>`).join("")}</ul>
      ${state.changes.items.length > 6 ? `<details class="fold"><summary>지난 기록 보기</summary><ul class="chg">${state.changes.items.slice(6, 40).map((c) => `<li><time datetime="${c.d}">${md(c.d)}</time><span>${esc(c.t)}</span></li>`).join("")}</ul></details>` : ""}</section>` : ""}`;
  if (p) { let w = 0; new ResizeObserver(([x]) => { if (Math.round(x.contentRect.width) !== w) { w = Math.round(x.contentRect.width); drawChart(); } }).observe($("#tchart")); }
  $("#polls")?.addEventListener("toggle", (e) => {
    const box = e.target.querySelector("div"); if (box.dataset.done) return;
    box.dataset.done = "1"; box.innerHTML = `<p class="loading">불러오는 중이에요</p>`;
    load("polls.json").then((P) => (box.innerHTML = pollListHTML(P, p.window))).catch(() => { delete box.dataset.done; box.innerHTML = `<p class="loading">목록을 불러오지 못했어요. 접었다가 다시 펴 주세요.</p>`; });
  });
  $(".seg2", el).addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) drawFront(b.dataset.b); });
  $("#liteBox").addEventListener("pointermove", (e) => {
    const k = e.pointerType === "mouse" && e.target.dataset?.k; if (!k) return hideTip();
    const pr = probAt(k, basisEnv(state.front));
    $("#tip").innerHTML = `<div class="k">${esc(k)}</div><i style="background:${GRADE_COLOR[MODEL.gradeOf(pr)]}"></i><b>${MODEL.gradeOf(pr)}</b> · 민주 계열 승리 확률 ${pctOf(pr)}`;
    placeTip(e.clientX, e.clientY);
  });
  $("#liteBox").addEventListener("pointerleave", hideTip);
  $("#liteBox").addEventListener("click", (e) => { const k = e.target.dataset?.k; if (k) openAt(k); });
  drawFront(state.front || "base");
  drawFavs();
}
const calRow = ([d, name, kind, note]) => `<li><time datetime="${d}">${dot(d)}</time><span>${name}${note ? `<small>${note}</small>` : ""}</span><b>${dday(d)}</b></li>`;
const partyCount = (list) => Object.entries(list.reduce((c, x) => (c[x.party] = (c[x.party] || 0) + 1, c), {})).map(([p, n]) => `${esc(p)} ${n}명`).join(", ");
// 상황판에서 지역구를 누르면 보고 있던 기준 그대로 판세 화면으로
function openAt(k) { state.regAdj = {}; state.uni = false; applyEnv(basisEnv(state.front)); go("outlook", k); }

// 승부처 지도 + 50%에 가까운 10곳
function drawFront(b) {
  state.front = b;
  const env = basisEnv(b), pr = Object.fromEntries(state.keys.map((k) => [k, probAt(k, env)]));
  const n = (g) => state.keys.filter((k) => MODEL.gradeOf(pr[k]) === g).length;
  $$(".seg2 button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.b === b));
  $("#liteBox").innerHTML = liteMap(state.lite, (k) => GRADE_COLOR[MODEL.gradeOf(pr[k])], { label: `전국 판세 지도. ${GRADES.map(([g]) => `${g} ${n(g)}곳`).join(", ")}` })
    + `<ul class="legend">${GRADES.map(([g, c]) => `<li><i style="background:${c}"></i>${g} <b>${n(g)}</b></li>`).join("")}</ul>`;
  const near = [...state.keys].sort((x, y) => Math.abs(pr[x] - .5) - Math.abs(pr[y] - .5)).slice(0, 10);
  $("#nearBox").innerHTML = `<h3>승리 확률이 50%에 가장 가까운 10곳</h3>
    <ol class="near">${near.map((k) => { const m = state.members.district[k];
      return `<li><button data-k="${esc(k)}"><span>${esc(k)}<small>${m ? `현역 ${esc(m.name)} (${esc(m.party)})` : "공석"}</small></span><b>${pctOf(pr[k])}</b></button></li>`; }).join("")}</ol>
    <a class="linkrow" href="?mode=outlook&env=${env}" data-go="outlook" data-env="${env}">254곳 모두 보기</a>`;
  $("#nearBox .near").addEventListener("click", (e) => { const x = e.target.closest("button"); if (x) openAt(x.dataset.k); });
}

// 관심 지역구: 두 기준 확률 · 6년 흐름 · 인구를 나란히(비교)
function drawFavs() {
  const box = $("#favBox"); if (!box) return;
  const f = favs(), poll = state.poll?.gap;
  box.innerHTML = `<h2>관심 지역구</h2>` + (f.length ? `<div class="tblw"><table class="ftable">
      <thead><tr><th>지역구</th><th>지난 선거 기준</th>${poll != null ? "<th>요즘 여론 기준</th>" : ""}<th>6년 흐름</th><th>인구</th><th><span class="vh">빼기</span></th></tr></thead>
      <tbody>${f.map((k) => { const a = probAt(k, basisEnv("base")), t = state.trend?.district[k], x = state.redist?.district[k];
        const cell = (p, n) => `<td data-l="${n}"><i style="background:${GRADE_COLOR[MODEL.gradeOf(p)]}"></i>${pctOf(p)} <small>${MODEL.gradeOf(p)}</small></td>`;
        return `<tr><th scope="row"><a href="?mode=outlook#${encodeURIComponent(k)}" data-go="outlook" data-k="${esc(k)}">${esc(k)}</a></th>${cell(a, "지난 선거 기준")}${poll != null ? cell(probAt(k, poll), "요즘 여론 기준") : ""}<td data-l="6년 흐름">${t ? signed(t.chg) : "–"}</td><td data-l="인구">${x ? man(x.pop) : "–"}${x && x.st !== "적정" ? ` <small>${x.st}</small>` : ""}</td><td><button class="clear" data-del="${esc(k)}" aria-label="${esc(k)} 빼기">빼기</button></td></tr>`; }).join("")}</tbody>
    </table></div>` : `<p class="bs-sub">지역구 화면에서 '관심 지역구 담기'를 누르면 여기에 모여 나란히 비교할 수 있어요. 이 기기에만 저장돼요.</p>`);
  box.onclick = (e) => { const b = e.target.closest("[data-del]"); if (b) { toggleFav(b.dataset.del); drawFavs(); } };
}

// ── 4·7 강릉 보궐선거 ───────────────────────────────────────
function drawBy() {
  const el = $("#by");
  if (el.dataset.done) return;
  el.innerHTML = `<p class="loading">불러오는 중이에요</p>`;
  Promise.all([load("by2027.json"), soft("candidates.json"), soft("results.json")]).then(([b, cand, results]) => {
    el.dataset.done = "1";
    const key = b.key, e = cand?.elections.find((x) => x.district[key]), list = e?.district[key] || [], m = (x) => Math.round((x.d - x.r) / x.v * 1000) / 10;
    const parties = [...new Set(list.map((c) => c.party))];
    const dongs = Object.entries(b.dong).sort((x, y) => y[1].l9.e - x[1].l9.e);
    const [first, last] = [b.elections[0], b.elections.at(-1)], max = Math.max(...dongs.map(([, v]) => Math.abs(m(v[last.id]))));
    const flip = dongs.filter(([, v]) => m(v[first.id]) < 0 && m(v[last.id]) > 0).map(([d]) => d);
    const big = dongs.slice(0, 5), share = Math.round(big.reduce((s, [, v]) => s + v.l9.e, 0) / b.total.l9.e * 100);
    const p = state.poll;
    el.innerHTML = `
      <section class="bs by-top">
        <a class="back" href="./" data-go="board">← 상황판</a>
        <h2>4·7 강릉 국회의원 보궐선거</h2>
        <p class="hb-d ink"><b>${dday(b.date)}</b><span>2027년 4월 7일 수요일<br>강원 강릉시 · 유권자 ${b.total.l9.e.toLocaleString("ko-KR")}명 <small>(2026.6 기준)</small></span></p>
      </section>
      <section class="bs">
        <h2>예비후보 ${list.length}명</h2>
        <div class="two">${parties.map((q) => `<div><h3 class="ptit"><i style="background:${colorOf(q)}"></i>${esc(q)} ${list.filter((c) => c.party === q).length}명</h3>
          <ul class="candlist">${list.filter((c) => c.party === q).map((c) => `<li><div><b>${esc(c.name)}</b> <small>${c.age}세 · ${esc(c.job)}</small><p>${c.career.map(esc).join("<br>")}</p></div><time datetime="${c.date}">${md(c.date)} 등록</time></li>`).join("")}</ul></div>`).join("")}</div>
        <p class="src">중앙선거관리위원회 예비후보자 명부 ${cand ? dot(cand.updated) : ""} 기준 · 이름 순서는 명부 순서</p>
      </section>
      <section class="bs">
        <h2>강릉의 최근 세 선거</h2>
        <div class="three">${b.elections.map((x) => { const v = b.total[x.id], g = m(v);
          return `<div><h3>${esc(x.name)}</h3><p class="big1 ${g >= 0 ? "pos" : "neg"}">${signed(g)}</p><p>민주 계열 ${(v.d / v.v * 100).toFixed(1)}% · 국민의힘 ${(v.r / v.v * 100).toFixed(1)}%<br>투표율 ${(v.t / v.e * 100).toFixed(1)}%</p></div>`; }).join("")}</div>
        <p class="bs-sub">숫자는 민주 계열과 국민의힘 득표율 차이(%p)예요. 플러스면 민주 계열이 앞선 선거.</p>
        <dl class="kv wide"><div><dt>총선 계산으로 본 승리 확률</dt><dd>지난 선거 기준 <b>${pctOf(probAt(key, basisEnv("base")))}</b>${p ? ` · 요즘 여론 기준 <b>${pctOf(probAt(key, p.gap))}</b>` : ""}</dd></div></dl>
        <p class="src">총선용 계산이라 참고만 하세요. 보궐선거는 투표율이 낮고 후보 한 사람의 영향이 커서 그대로 맞지 않을 수 있어요.</p>
      </section>
      <section class="bs">
        <h2>동네별로 보면</h2>
        <p class="bs-sub">유권자가 많은 다섯 동네(${big.map(([d]) => esc(d)).join(", ")})에 전체 유권자의 ${share}%가 살아요.${flip.length ? ` 2024년엔 뒤졌지만 2026년엔 앞선 곳은 ${flip.map(esc).join(", ")}.` : ""}</p>
        <div class="tblw"><table class="dtable">
          <thead><tr><th>읍면동</th><th>유권자</th>${b.elections.map((x) => `<th>${esc(x.name.replace(" 비례", "")).replace(" ", "<br>")}</th>`).join("")}<th class="barh">2026 지방선거 차이</th></tr></thead>
          <tbody>${dongs.map(([d, v]) => { const g = m(v[last.id]);
            return `<tr><th scope="row">${esc(d)}</th><td>${v.l9.e.toLocaleString("ko-KR")}</td>${b.elections.map((x) => { const q = m(v[x.id]); return `<td class="${q >= 0 ? "pos" : "neg"}">${signed(q)}</td>`; }).join("")}
              <td class="barh"><span class="dv"><i class="${g >= 0 ? "p" : "n"}" style="width:${Math.abs(g) / max * 50}%"></i></span></td></tr>`; }).join("")}</tbody>
        </table></div>
        <p class="src">중앙선거관리위원회 개표 결과. 관외사전·거소·재외 투표는 동네별로 나뉘지 않아 이 표에 없어요. 2026 지방선거는 광역의원 비례대표 정당 투표(민주당·조국혁신당·진보당·기본소득당 합).</p>
      </section>
      <section class="bs"><h2>남은 일정</h2><ol class="cal">${EVENTS.filter(([d, , k]) => k === "보궐" && d >= todayKST()).map(calRow).join("")}</ol>
        <a class="linkrow" href="?mode=outlook" data-go="outlook" data-k="${esc(key)}">강릉시 판세 자세히 보기</a></section>`;
  }).catch(() => { el.innerHTML = `<p class="loading">자료를 불러오지 못했어요. 잠시 뒤 다시 들어와 주세요.</p>`; });
}

// ── 지역구 카드 그림(1080×1350) ─────────────────────────────
async function saveCard(key, btn) {
  btn.disabled = true;
  try {
    const [lite, results, chairs] = await Promise.all([load("map-lite.json"), soft("results.json"), soft("chairs.json")]);
    const SER = '"MaruBuri Web", serif', SAN = '"IBM Plex Sans KR", sans-serif';
    await Promise.all([`800 90px ${SER}`, `600 40px ${SAN}`, `400 30px ${SAN}`].map((f) => document.fonts.load(f, key + "승리확률0123456789%")));
    const cv = Object.assign(document.createElement("canvas"), { width: 1080, height: 1350 }), c = cv.getContext("2d");
    const text = (s, x, y, font, color = "#111318", max) => { c.font = font; c.fillStyle = color; c.fillText(s, x, y, max); };
    c.fillStyle = "#fbfaf7"; c.fillRect(0, 0, 1080, 1350);
    // 지도: 이 지역구만 등급 색
    const pa = probAt(key, basisEnv("base")), pb = state.poll ? probAt(key, state.poll.gap) : null;
    c.save(); c.translate(530, 372); c.scale(0.62, 0.62); c.beginPath(); c.rect(0, 0, 760, 1000); c.clip();
    for (const [k, d] of Object.entries(lite.d)) { c.fillStyle = k === key ? GRADE_COLOR[MODEL.gradeOf(pa)] : "#dfe1e5"; c.fill(new Path2D(d)); }
    c.strokeStyle = "#fbfaf7"; c.lineWidth = 1; for (const d of Object.values(lite.d)) c.stroke(new Path2D(d));
    const [mx, my] = lite.c[key]; c.strokeStyle = "#111318"; c.lineWidth = 3; c.beginPath(); c.arc(mx, my, 34, 0, 7); c.stroke();
    c.restore();
    const [sido, ...rest] = key.split(" "), name = rest.join(" ");
    text("2028 총선 상황판", 72, 108, `600 34px ${SAN}`, "#4a4f59");
    text(sido, 72, 218, `600 44px ${SAN}`, "#4a4f59");
    let size = 104; do { c.font = `800 ${size}px ${SER}`; size -= 4; } while (c.measureText(name).width > 936 && size > 44);
    c.fillStyle = "#111318"; c.fillText(name, 72, 330);
    text("민주 계열 승리 확률", 72, 470, `600 32px ${SAN}`, "#4a4f59");
    text(pctOf(pa), 72, 590, `800 118px ${SER}`);
    text(`지난 선거 기준 · ${MODEL.gradeOf(pa)}`, 72, 642, `400 30px ${SAN}`, "#4a4f59");
    if (pb != null) { text(pctOf(pb), 72, 770, `800 82px ${SER}`); text(`요즘 여론 기준 · ${MODEL.gradeOf(pb)}`, 72, 820, `400 30px ${SAN}`, "#4a4f59"); }
    const m = state.members.district[key], g = results?.elections.find((x) => x.id === "g22")?.district[key], ch = chairs?.district[key]?.chair;
    const rows = [["현역", m ? `${m.name} (${m.party})` : "공석"], ["민주당 지역위원장", ch?.name || "확인 필요"],
      ["2024 총선", g ? g.cands.slice(0, 2).map((x) => `${x.name} ${x.pct.toFixed(1)}%`).join(" · ") : "–"]];
    rows.forEach(([a, b], i) => { const y = 1040 + i * 66; c.fillStyle = "#d9dadd"; c.fillRect(72, y - 46, 936, 1.5); text(a, 72, y, `400 29px ${SAN}`, "#666c77"); text(b, 350, y, `600 31px ${SAN}`, "#111318", 658); });
    c.fillStyle = "#d9dadd"; c.fillRect(72, 1040 + 3 * 66 - 46, 936, 1.5);
    text(`${dot(todayKST())} · 최근 세 선거 개표 결과로 계산${pb != null ? `, 여론조사 ${state.poll.n}건 평균 반영(중앙선거여론조사심의위원회)` : ""}`, 72, 1262, `400 23px ${SAN}`, "#666c77", 936);
    text("어셈블리나우 © 고현석", 72, 1298, `400 23px ${SAN}`, "#666c77");
    const blob = await new Promise((ok) => cv.toBlob(ok, "image/png")), file = new File([blob], `${key.replace(/\s/g, "_")}_2028총선.png`, { type: "image/png" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] }).catch(() => {});
    else { const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast("카드 그림을 저장했어요"); }
  } catch { toast("그림을 만들지 못했어요. 다시 눌러 주세요."); }
  btn.disabled = false;
}
