// 모델 없는 개선판 (개발 조사 R-007의 방법 ③·⑤): n글자 묶음 TF-IDF 코사인. 점수 = 의도의 예문 중 가장 비슷한 것.
// R-007 결론: 지금 방식보다 1등 정답률이 조금 높지만 차이가 오차 범위(±9%p) 안이다. 게임에 바꿔 끼우기 전에 채점표를 볼 것.
import { createMatcher } from './decide';
import type { Examples, IntentMatcher } from './types';

const normalize = (s: string) => s.toLowerCase().replace(/[\s.,!?…~"'“”‘’·()\-]/g, '');

// 문장 끝의 말투(존대·반말·옛말투 어미)를 떼어 낸다. 형태소 분석이 아니라 거친 규칙이다.
const ENDINGS = /(습니다|ㅂ니다|합니다|입니다|하오|하시오|시오|겠소|겠습니다|했소|했어요|해요|이오|이야|이지|구려|군요|로군|네요|어요|아요|지요|세요|했다|한다|이다|소|오|요|다|야|군|지)+$/;
export const stripEnding = (s: string) => normalize(s).replace(ENDINGS, '') || normalize(s);

/** 한글을 첫소리·가운뎃소리·끝소리로 쪼갠다 (유니코드 NFD) */
export const toJamo = (s: string) => s.normalize('NFD');

function grams(text: string, sizes: number[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const n of sizes) {
    if (text.length < n) { if (n === Math.min(...sizes)) out.set(text, 1); continue; }
    for (let i = 0; i + n <= text.length; i++) { const g = text.slice(i, i + n); out.set(g, (out.get(g) ?? 0) + 1); }
  }
  return out;
}

interface TfidfSpec { id: string; label: string; threshold: number; prepare: (s: string) => string; sizes: number[] }

function tfidfMatcher(examples: Examples, spec: TfidfSpec): IntentMatcher {
  const feature = (s: string) => grams(spec.prepare(s), spec.sizes);
  const refs = Object.entries(examples).flatMap(([id, list]) => list.map((text) => ({ id, f: feature(text) })));
  // 흔한 묶음일수록 가볍게: 예문 전체(허용 의도와 무관)에서 센다
  const df = new Map<string, number>();
  for (const r of refs) for (const g of r.f.keys()) df.set(g, (df.get(g) ?? 0) + 1);
  const idf = (g: string) => { const n = df.get(g); return n ? Math.log(1 + refs.length / n) : 1; };
  const weigh = (f: Map<string, number>) => {
    const w = new Map([...f].map(([g, v]) => [g, v * idf(g)] as const));
    return { w, norm: Math.sqrt([...w.values()].reduce((sum, v) => sum + v * v, 0)) };
  };
  const weighted = refs.map((r) => ({ id: r.id, ...weigh(r.f) }));

  return createMatcher({
    id: spec.id,
    label: spec.label,
    threshold: spec.threshold,
    score: (input, allowed) => {
      const q = weigh(feature(input));
      const top = new Map<string, number>();
      for (const r of weighted) {
        if (allowed && !allowed.has(r.id)) continue;
        let dot = 0;
        for (const [g, v] of q.w) dot += v * (r.w.get(g) ?? 0);
        const s = q.norm && r.norm ? dot / (q.norm * r.norm) : 0;
        if (s > (top.get(r.id) ?? -1)) top.set(r.id, s);
      }
      return [...top].map(([id, score]) => ({ id, score }));
    },
  });
}

/** R-007 ③: 글자 1~3묶음 */
export const charTfidfMatcher = (examples: Examples) => tfidfMatcher(examples, {
  id: 'char-tfidf', label: '글자 1~3묶음 TF-IDF', threshold: 0.2, prepare: normalize, sizes: [1, 2, 3],
});

/** R-007 ⑤: 어미 정리 + 자모 2~4묶음 (R-007에서 상위 3 정답률이 가장 높았다) */
export const jamoTfidfMatcher = (examples: Examples) => tfidfMatcher(examples, {
  id: 'jamo-tfidf', label: '어미 정리 + 자모 TF-IDF', threshold: 0.2, prepare: (s) => toJamo(stripEnding(s)), sizes: [2, 3, 4],
});
