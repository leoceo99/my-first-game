// R-007: 모델 없이 할 수 있는 매칭 개선 실험(연구용, 게임 코드 아님).
// 비교: ① 현재(글자 2개 묶음 Dice) ② 자모 분해 n-gram Dice ③ 글자 1~3-gram TF-IDF 코사인 ④ 자모 2~4-gram TF-IDF 코사인 ⑤ 어미·조사 정리 + ④
// 평가: (가) 하나 빼고 맞히기(예문 237개) (나) 시범 시험 문장 120개(예문과 별도로 새로 씀, 의도 20개)
// 사용: node docs/research/dev/R-007_매칭_실험.mjs
import { readFileSync } from 'node:fs';
const here = new URL('.', import.meta.url);
const ko = JSON.parse(readFileSync(new URL('../../../game/locales/ko/intents.json', here), 'utf8'));
const intents = JSON.parse(readFileSync(new URL('../../../game/data/dialogue/intents.json', here), 'utf8'));
const pilot = JSON.parse(readFileSync(new URL('R-007_시험문장_시범.json', here), 'utf8'));
const refs = []; // {id, text}
for (const i of intents) for (const e of ko[`intent.${i.id}`]?.examples ?? []) if (!e.startsWith('(')) refs.push({ id: i.id, text: e });
const norm = (s) => s.toLowerCase().replace(/[\s.,!?…~"'“”‘’·()\-]/g, '');
const ENDINGS = /(습니다|ㅂ니다|합니다|입니다|하오|하시오|시오|겠소|겠습니다|했소|했어요|해요|이오|이야|이지|구려|군요|로군|네요|어요|아요|지요|세요|했다|한다|이다|소|오|요|다|야|군|지)+$/;
const stripEnd = (s) => norm(s).replace(ENDINGS, '') || norm(s);
const jamo = (s) => norm(s).normalize('NFD');
function grams(str, ns) { const m = new Map(); for (const n of ns) { if (str.length < n) { if (n === Math.min(...ns)) m.set(str, 1); continue; } for (let i = 0; i + n <= str.length; i++) { const g = str.slice(i, i + n); m.set(g, (m.get(g) ?? 0) + 1); } } return m; }
const dice = (A, B) => { let inter = 0, na = 0, nb = 0; for (const v of A.values()) na += v; for (const v of B.values()) nb += v; for (const [g, v] of A) inter += Math.min(v, B.get(g) ?? 0); return na + nb ? (2 * inter) / (na + nb) : 0; };
const cosine = (A, B, idf) => { let d = 0, na = 0, nb = 0; for (const [g, v] of A) { const w = v * (idf.get(g) ?? 1); na += w * w; const wb = (B.get(g) ?? 0) * (idf.get(g) ?? 1); d += w * wb; } for (const [g, v] of B) { const w = v * (idf.get(g) ?? 1); nb += w * w; } return na && nb ? d / Math.sqrt(na * nb) : 0; };
const makeIdf = (gs) => { const df = new Map(); for (const g of gs) for (const k of g.keys()) df.set(k, (df.get(k) ?? 0) + 1); const N = gs.length; const idf = new Map(); for (const [k, v] of df) idf.set(k, Math.log(1 + N / v)); return idf; };
const methods = {
  '① 현재(글자 2묶음 Dice)': { feat: (s) => grams(norm(s), [2]), sim: (a, b) => dice(a, b), th: 0.34 },
  '② 자모 3묶음 Dice': { feat: (s) => grams(jamo(s), [3]), sim: (a, b) => dice(a, b), th: 0.3 },
  '③ 글자 1~3묶음 TF-IDF': { feat: (s) => grams(norm(s), [1, 2, 3]), idf: true, th: 0.2 },
  '④ 자모 2~4묶음 TF-IDF': { feat: (s) => grams(jamo(s), [2, 3, 4]), idf: true, th: 0.2 },
  '⑤ 어미 정리 + 자모 2~4 TF-IDF': { feat: (s) => grams(stripEnd(s).normalize('NFD'), [2, 3, 4]), idf: true, th: 0.2 },
};
function evaluate(name, M, queries, excludeSelf) {
  const rf = refs.map((r) => ({ ...r, f: M.feat(r.text) }));
  const idf = M.idf ? makeIdf(rf.map((r) => r.f)) : null;
  const sim = M.sim ?? ((a, b) => cosine(a, b, idf));
  let top1 = 0, top3 = 0, answered = 0, answeredOk = 0;
  for (const q of queries) {
    const qf = M.feat(q.text);
    const scores = new Map();
    rf.forEach((r, idx) => { if (excludeSelf && idx === q.refIndex) return; const s = sim(qf, r.f); if (s > (scores.get(r.id) ?? -1)) scores.set(r.id, s); });
    const rank = [...scores.entries()].sort((a, b) => b[1] - a[1]);
    if (rank[0][0] === q.id) top1++;
    if (rank.slice(0, 3).some(([id]) => id === q.id)) top3++;
    if (rank[0][1] >= M.th) { answered++; if (rank[0][0] === q.id) answeredOk++; }
  }
  const n = queries.length, p = (x) => (100 * x / n).toFixed(1) + '%';
  return `${name.padEnd(30)} 1등 ${p(top1).padStart(6)} · 상위3 ${p(top3).padStart(6)} · 임계값(${M.th}) 이상 답변 ${p(answered).padStart(6)} 중 정답률 ${answered ? (100 * answeredOk / answered).toFixed(1) + '%' : '-'}`;
}
const loo = refs.map((r, i) => ({ id: r.id, text: r.text, refIndex: i }));
const pil = []; for (const [id, arr] of Object.entries(pilot)) if (id[0] !== '_') for (const t of arr) pil.push({ id, text: t });
console.log(`예문 ${refs.length}개(의도 ${new Set(refs.map((r) => r.id)).size}개) / 시범 시험 문장 ${pil.length}개`);
console.log('\n(가) 하나 빼고 맞히기'); for (const [k, M] of Object.entries(methods)) console.log(evaluate(k, M, loo, true));
console.log('\n(나) 시범 시험 문장(후보는 60개 전체)'); for (const [k, M] of Object.entries(methods)) console.log(evaluate(k, M, pil, false));

// (다) 예문을 늘리면 얼마나 좋아지나: 시범 문장 중 절반을 예문에 추가하고 나머지 절반으로 시험(2겹 교차). 의도당 예문이 약 4개 → 약 7개(20개 의도만).
console.log('\n(다) 예문 추가 효과(의도 20개는 예문이 4→7개, 나머지 40개는 4개 그대로)');
const folds = [0, 1].map((k) => ({ add: pil.filter((_, i) => i % 2 === k), test: pil.filter((_, i) => i % 2 !== k) }));
const baseRefs = [...refs];
for (const [k, M] of Object.entries(methods)) {
  let tot = 0, t1 = 0, t3 = 0;
  for (const f of folds) {
    refs.length = 0; refs.push(...baseRefs, ...f.add);
    const rf = refs.map((r) => ({ ...r, f: M.feat(r.text) })); const idf = M.idf ? makeIdf(rf.map((r) => r.f)) : null; const sim = M.sim ?? ((a, b) => cosine(a, b, idf));
    for (const q of f.test) { const qf = M.feat(q.text); const sc = new Map(); rf.forEach((r) => { const s = sim(qf, r.f); if (s > (sc.get(r.id) ?? -1)) sc.set(r.id, s); }); const rank = [...sc.entries()].sort((a, b) => b[1] - a[1]); tot++; if (rank[0][0] === q.id) t1++; if (rank.slice(0, 3).some(([id]) => id === q.id)) t3++; }
  }
  console.log(`${k.padEnd(30)} 1등 ${(100 * t1 / tot).toFixed(1)}% · 상위3 ${(100 * t3 / tot).toFixed(1)}%`);
}
refs.length = 0; refs.push(...baseRefs);

// (라) 장면이 허용하는 의도 수를 줄이면(무작위 부분집합, 정답 의도는 항상 포함) 1등 정답률이 얼마나 오르나. 시범 문장 120개 × 50회 반복.
console.log('\n(라) 허용 의도 수에 따른 1등 정답률(시범 문장, 방법 ⑤ 어미 정리 + 자모 TF-IDF / ① 현재)');
let seed = 12345; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const allIds = [...new Set(refs.map((r) => r.id))];
for (const key of ['① 현재(글자 2묶음 Dice)', '⑤ 어미 정리 + 자모 2~4 TF-IDF']) {
  const M = methods[key]; const rf = refs.map((r) => ({ ...r, f: M.feat(r.text) })); const idf = M.idf ? makeIdf(rf.map((r) => r.f)) : null; const sim = M.sim ?? ((a, b) => cosine(a, b, idf));
  const line = [];
  for (const k of [60, 40, 20, 10, 5]) {
    let ok = 0, n = 0;
    for (let rep = 0; rep < 50; rep++) for (const q of pil) {
      const others = allIds.filter((x) => x !== q.id).sort(() => rnd() - 0.5).slice(0, k - 1); const allowed = new Set([q.id, ...others]);
      const qf = M.feat(q.text); const sc = new Map(); rf.forEach((r) => { if (!allowed.has(r.id)) return; const s = sim(qf, r.f); if (s > (sc.get(r.id) ?? -1)) sc.set(r.id, s); });
      const top = [...sc.entries()].sort((a, b) => b[1] - a[1])[0]; n++; if (top[0] === q.id) ok++;
    }
    line.push(`${k}개 ${(100 * ok / n).toFixed(1)}%`);
  }
  console.log(`${key.padEnd(30)} ${line.join(' · ')}`);
}
