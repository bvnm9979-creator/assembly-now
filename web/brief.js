/*
 * Copyright (c) 2026 고현석. All rights reserved.
 * 무단 복제·배포·전송·2차 가공 및 도용 금지. 위반 시 저작권법 등 관련 법령에 따라 민·형사상 법적 조치를 취할 수 있습니다.
 */
// 지역구 1쪽 브리핑(brief.html#지역구) — 도구·계산은 app.js·board.js·model.js 것을 그대로 씀
const won = (x) => x.toLocaleString("ko-KR");

// 첫 문장: 성향 → 두 기준의 결과 → 반반이 되는 전국 분위기
function briefSay(o, pa, pb) {
  const word = (p) => ({ 우세: "우세예요", 경합우세: "조금 앞서요", 경합: "접전이에요", 경합열세: "조금 밀려요", 열세: "열세예요" }[MODEL.gradeOf(p)]);
  const cut = (p) => word(p).replace(/(이에요|예요)$/, "").replace("앞서요", "앞서고").replace("밀려요", "밀리고");
  const same = pb != null && MODEL.gradeOf(pa) === MODEL.gradeOf(pb);
  return `${o.lean ? `전국 평균보다 ${o.lean > 0 ? "민주당" : "국민의힘"} 쪽으로 ${Math.abs(o.lean).toFixed(1)}%p 기운 곳이에요.` : "전국 평균과 같은 곳이에요."} `
    + (pb == null ? `민주 계열은 지난 선거만큼 나오면 ${word(pa)}.` : same ? `민주 계열은 지난 선거로 보나 요즘 여론으로 보나 ${word(pa)}.` : `민주 계열은 지난 선거만큼 나오면 ${cut(pa)}, 요즘 여론대로면 ${word(pb)}.`)
    + ` 전국 분위기가 <b>${envLabel(-o.lean)}</b>일 때 승부가 반반이에요.`;
}

function drawBrief(key) {
  const s = state, o = s.outlook.district[key], m = s.members.district[key], t = s.trend?.district[key], x = s.redist?.district[key];
  const pa = probAt(key, basisEnv("base")), pb = s.poll ? probAt(key, s.poll.gap) : null, ch = chairOf(key)?.chair;
  const [sido, ...rest] = key.split(" ");
  const big = (p, name) => `<div><p>${name}</p><b>${pctOf(p)}</b><p><i style="background:${GRADE_COLOR[MODEL.gradeOf(p)]}"></i>${MODEL.gradeOf(p)}</p></div>`;
  const rows = s.outlook.elections.map((e) => { const v = o[e.id], nat = s.outlook.national[e.id];
    return v?.m === undefined ? `<tr><td>${esc(e.name)}</td><td colspan="5">${esc(v?.none || "자료 없음")}</td></tr>`
      : `<tr><td>${esc(e.name)}</td><td>${v.d.toFixed(1)}%</td><td>${v.r.toFixed(1)}%</td><td class="${v.m >= 0 ? "pos" : "neg"}"><b>${signed(v.m)}</b></td><td>${signed(nat)}</td><td>${signed(Math.round((v.m - nat) * 10) / 10)}</td></tr>`; }).join("");
  // 실제 총선·재보궐 결과 한 줄
  const races = (s.results?.elections || []).filter((e) => e.district[key]).map((e) => { const [a, b] = e.district[key].cands;
    return [e.id === "g22" ? "2024 총선" : `${e.date} 재보궐`, `${esc(a.name)} (${esc(a.party)}) ${a.pct.toFixed(1)}%${b ? ` · ${esc(b.name)} (${esc(b.party)}) ${b.pct.toFixed(1)}% · <b>${won(a.votes - b.votes)}표 차</b>` : " · 무투표 당선"}`]; });
  const towns = (s.local?.district[key] || []).map((v) => s.local.mayor[v.t]).filter(Boolean).map((v) => `${esc(v.office)} ${esc(v.cands[0].name)} (${esc(v.cands[0].party)})`);
  const gov = s.local && (s.local.governor[sido] || s.local.governor[key.replace(/특별자치시.*/, "")]);
  const cand = byOf(key) || s.cand?.elections.find((e) => e.district[key]), byParty = {};
  (cand?.district[key] || []).forEach((c) => (byParty[c.party] ??= []).push(c.name));
  const kv = [["국회의원", m ? `${esc(m.name)} (${esc(m.party)}) · ${esc(m.reele)}${m.cmit ? ` · ${esc(m.cmit)}` : ""}` : "공석"],
    ["민주당 지역위원장", ch?.name ? `${esc(ch.name)}${ch.status === "위원장" ? "" : ` · ${esc(ch.status)}`}` : "확인 필요"], ...races,
    ["단체장", [...towns, gov && `${esc(gov.title)} ${esc(gov.cands[0].name)} (${esc(gov.cands[0].party)})`].filter(Boolean).join(" · ")],
    cand && [`${esc(cand.name.replace(/^\d{4}년 /, "").replace("재·보궐선거", "보궐"))} 예비후보`, Object.entries(byParty).map(([p, l]) => `${esc(p)} ${l.map(esc).join(", ")}`).join(" · ")],
    x && ["인구", `${won(x.pop)}명 (${s.redist.asof.replace("-0", "-").replace("-", "년 ")}월) · 선거구 기준 ${x.st === "적정" ? "안" : `${esc(x.st)}, ${redistSay(x, s.redist)}`}`]].filter((r) => r && r[1]);
  document.title = `${key} 총선 브리핑 ${dot(todayKST())}`;
  $("#toSite").href = `./?mode=outlook#${encodeURIComponent(key)}`; $("#toSite").textContent = "← 지역구 화면";
  $("#pick").value = key;
  $("#sheetA4").innerHTML = `
    <header class="b-top">
      <div><p class="k">2028 총선 지역구 브리핑 · ${dot(todayKST())} · ${dday("2028-04-12")}</p><h1><small style="display:block;font-size:.5em;color:var(--ink-2)">${esc(sido)}</small>${esc(rest.join(" "))}</h1></div>
      ${liteMap(s.lite, (k) => k === key ? GRADE_COLOR[MODEL.gradeOf(pa)] : "#DFE1E5", { mark: key, label: `${key} 위치` })}
      <p class="say">${briefSay(o, pa, pb)}</p>
    </header>
    <section class="b-two">${big(pa, "지난 선거 기준 민주 계열 승리 확률")}${pb != null ? big(pb, "요즘 여론 기준 민주 계열 승리 확률") : ""}</section>
    <section><h2>최근 세 선거</h2>
      <table><thead><tr><th>선거</th><th>민주 계열</th><th>상대 1위</th><th>격차(%p)</th><th>전국 평균 격차</th><th>전국과 차이</th></tr></thead><tbody>${rows}</tbody></table>
      ${t ? `<p style="margin-top:2mm">최근 6년 흐름: ${t.a !== undefined && (t.a > 0) !== (t.b > 0) ? "계산 방식에 따라 엇갈려 판단 보류" : `${chgSay(t.chg)}${t.sig ? " (선거 6번이 고르게 한 방향)" : ""}`}</p>` : ""}
    </section>
    <section><h2>사람과 선거구</h2><dl class="b-kv">${kv.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl></section>
    <section class="b-memo"><h2>메모</h2>${"<i></i>".repeat(14)}</section>
    <footer class="b-foot">승리 확률은 최근 세 선거 개표 결과로 낸 지역구 성향에 전국 분위기(지난 선거 ${envLabel(basisEnv("base"))}${s.poll ? `, 요즘 여론 ${envLabel(s.poll.gap)}` : ""})를 더해 계산한 어림값이고, 후보 개인 요인은 들어가지 않아요. 2026 지방선거는 광역의원 비례대표 정당 투표.<br>
      자료: 중앙선거관리위원회 선거통계시스템, 열린국회정보, 행정안전부 주민등록 인구${s.poll ? `, 중앙선거여론조사심의위원회 등록 전국 조사 ${s.poll.n}건(${dot(s.poll.window[0])}~${dot(s.poll.window[1])}, 자세한 사항은 심의위 홈페이지 참조)` : ""}. © 2026 고현석 · 어셈블리나우</footer>`;
}

async function startBrief() {
  try {
    const f = ["outlook", "members", "map-lite"].map((n) => load(n + ".json")), g = ["poll", "trend", "redistrict", "results", "local", "chairs", "candidates"].map((n) => soft(n + ".json"));
    const [outlook, members, lite, poll, trend, redist, results, local, chairs, cand] = await Promise.all([...f, ...g]);
    Object.assign(state, { outlook, members, lite, poll: pollBan() ? null : poll, trend, redist, results, local, chairs, cand });
  } catch { $("#sheetA4").innerHTML = `<p class="loading">자료를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.</p>`; return; }
  const keys = Object.keys(state.outlook.district), by = {};
  keys.forEach((k) => (by[k.split(" ")[0]] ??= []).push(k));
  $("#pick").innerHTML = Object.entries(by).map(([s, l]) => `<optgroup label="${esc(s)}">${l.map((k) => `<option>${esc(k)}</option>`).join("")}</optgroup>`).join("");
  const show = () => { let k = ""; try { k = decodeURIComponent(location.hash.slice(1)); } catch {} drawBrief(isKey(k) ? k : keys[0]); };
  $("#pick").addEventListener("change", (e) => history.replaceState(null, "", "#" + encodeURIComponent(e.target.value)) || show());
  addEventListener("hashchange", show);
  show();
}
startBrief();
