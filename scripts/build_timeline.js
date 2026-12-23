// 상황판 추이 자료: 여론조사 추이(poll.json series)의 주마다 예상 의석을 사이트와 똑같은 식(web/model.js)으로 계산
// 결과 → web/data/timeline.json · 실행: node scripts/build_timeline.js (fetch_polls.py · build_outlook.py 뒤에)
const fs = require("fs"), path = require("path");
const MODEL = require("../web/model.js");
const DATA = path.join(__dirname, "..", "web", "data");
const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8"));

const o = read("outlook.json"), p = read("poll.json");
const seats = (env, uni = false) => { const s = MODEL.simulate(o, env, {}, uni); return { env, mean: s.mean, lo: s.lo, hi: s.hi, maj: s.maj }; };
const counts = (env) => {
  const c = {};
  for (const k of Object.keys(o.district)) { const g = MODEL.gradeOf(MODEL.prob(MODEL.expected(o, k, env), o.sigma)); c[g] = (c[g] || 0) + 1; }
  return c;
};
const out = {
  election: "2028-04-12",
  base: { ...seats(o.env_default), uni: seats(o.env_default, true), grades: counts(o.env_default) },   // 지난 선거 기준
  poll: { ...seats(p.gap), uni: seats(p.gap, true), grades: counts(p.gap) },                           // 요즘 여론 기준
  even: seats(0),
  series: p.series.map((x) => { const s = seats(x.gap); return { d: x.d, n: x.n, orgs: x.orgs, avg: x.avg, gap: x.gap, mean: s.mean, lo: s.lo, hi: s.hi, maj: s.maj }; }),
  total: Object.keys(o.district).length, half: Math.floor(Object.keys(o.district).length / 2) + 1,
  updated: p.updated,
};
fs.writeFileSync(path.join(DATA, "timeline.json"), JSON.stringify(out));
const say = (n, s) => console.log(`${n}: 전국 분위기 ${s.env > 0 ? "+" : ""}${s.env} → ${s.mean}석 (${s.lo}~${s.hi}, 과반 ${s.maj}%) · 단일화 가정 ${s.uni ? s.uni.mean + "석" : "-"}`);
say("지난 선거 기준", out.base); say("요즘 여론 기준", out.poll); say("양당 같음", out.even);
console.log("추이:", out.series.map((x) => `${x.d.slice(5)} ${x.mean}`).join(" · "));
