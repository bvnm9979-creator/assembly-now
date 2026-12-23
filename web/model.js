/*
 * Copyright (c) 2026 고현석. All rights reserved.
 * 판세 계산 — 화면(app.js 등)과 자동 갱신(scripts/build_timeline.js)이 같은 식을 쓰도록 한곳에 모음
 *   예상 격차 = 지역구 성향(lean) + 전국 분위기(env) + 권역 조정 − (보수 단일화 가정 시) 이준석 표 × 0.55
 *   승리 확률 = Φ(예상 격차 / σ), σ 는 민주 불리 쪽 5.0 · 유리 쪽 7.5 (scripts/calibrate.py)
 *   예상 의석 = 권역마다 함께 흔들리는 폭(σ 4)을 넣은 모의 선거 2,000번의 평균 · 80% 범위
 */
(function (root) {
  const REGIONS = ["수도권", "충청", "호남", "부울경", "대구·경북", "강원·제주"];

  function erf(x) {   // Abramowitz–Stegun 7.1.26 (오차 1.5e-7)
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x < 0 ? -y : y;
  }
  const prob = (m, sigma = [5, 7.5]) => 0.5 * (1 + erf(m / (m < 0 ? sigma[0] : sigma[1]) / Math.SQRT2));
  const gradeOf = (p) => p >= 0.9 ? "우세" : p >= 0.7 ? "경합우세" : p > 0.3 ? "경합" : p > 0.1 ? "경합열세" : "열세";

  // 한 지역구의 예상 격차 (소수 첫째 자리까지)
  function expected(o, key, env, regAdj = {}, uni = false) {
    const d = o.district[key], adj = regAdj[o.region[key.split(" ")[0]]] || 0;
    return Math.round((d.lean + env + adj - (uni ? (o.uni?.t || 0) * (d.x || 0) : 0)) * 10) / 10;
  }

  // 같은 입력이면 언제나 같은 숫자가 나오도록 씨앗을 고정한 난수(mulberry32, 씨앗 = 총선 날짜)
  function simulate(o, env, regAdj = {}, uni = false, n = 2000) {
    const sr = o.sigma_region || 4, sigma = o.sigma || [5, 7.5];
    let a = 20280412;
    const rnd = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    const ds = Object.keys(o.district).map((k) => [REGIONS.indexOf(o.region[k.split(" ")[0]]), expected(o, k, env, regAdj, uni)]);
    const sims = [];
    for (let i = 0; i < n; i++) {
      const sh = REGIONS.map(() => gauss() * sr);
      let w = 0;
      for (const [r, x] of ds) if (rnd() < prob(x + (sh[r] || 0), sigma)) w++;
      sims.push(w);
    }
    sims.sort((x, y) => x - y);
    const half = Math.floor(ds.length / 2) + 1;
    return { mean: Math.round(sims.reduce((x, y) => x + y, 0) / n), lo: sims[Math.floor(n * 0.1)], hi: sims[Math.floor(n * 0.9)],
             total: ds.length, half, maj: Math.round(sims.filter((w) => w >= half).length / n * 100) };
  }

  root.MODEL = { REGIONS, erf, prob, gradeOf, expected, simulate };
  if (typeof module !== "undefined") module.exports = root.MODEL;
})(typeof window !== "undefined" ? window : globalThis);
