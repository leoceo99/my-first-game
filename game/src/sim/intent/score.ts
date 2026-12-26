// 채점: 어떤 매처든 같은 시험 문장 묶음으로 잰다 (docs/13 6절: 1등·상위 3·되묻기·헷갈리는 짝·계열).
import type { IntentMatcher, MatchOutcome } from './types';

export interface TestSentence {
  text: string;
  /** 정답 의도. null = 의도 목록 밖의 말이라 되물어야 하는 것. 빈 입력("…")도 null */
  intent: string | null;
  /** 말투: 존대 / 반말 / 옛말투 */
  style?: string;
  /** 일부러 헷갈리게 쓴 상대 의도 */
  pair?: string;
  /** 묶음 이름 (출처·목적별로 점수를 나눠 볼 때) */
  set?: string;
  /** 겉말·속뜻이 다른 문장의 게임 상태 (docs/13 D3-22). 지금 매처는 쓰지 않는다 */
  state?: 'true' | 'false';
  note?: string;
}

export interface TestSet { version: 1; lang: string; description: string; sentences: TestSentence[] }

export interface Row { sentence: TestSentence; outcome: MatchOutcome }

export const REASK = '(되묻기)';
export const SILENCE = '(침묵)';
export const OUT_OF_SCOPE = '(범위 밖)';

export async function run(matcher: IntentMatcher, sentences: TestSentence[], allowed?: ReadonlySet<string>, threshold?: number): Promise<Row[]> {
  const rows: Row[] = [];
  for (const sentence of sentences) rows.push({ sentence, outcome: await matcher.match(sentence.text, { allowed, threshold }) });
  return rows;
}

/** 비율 = hit / total (total이 0이면 0) */
export interface Ratio { hit: number; total: number; rate: number }
const ratio = (hit: number, total: number): Ratio => ({ hit, total, rate: total ? hit / total : 0 });

export interface Summary {
  // 아래 값들은 정답 의도가 있는 문장만 센다
  top1: Ratio;      // 기준값과 무관하게 1등이 정답
  top3: Ratio;      // 상위 3 안에 정답
  family: Ratio;    // 1등의 계열이 정답 계열 (계열 표를 주지 않으면 total 0)
  reask: Ratio;     // 되묻기로 빠짐
  wrong: Ratio;     // 다른 의도로 판정 (플레이어에게 가장 나쁨)
  correct: Ratio;   // 정답으로 판정
  precision: Ratio; // 답한 것 중 정답
  // 정답 의도가 없는 문장
  outOfScope: Ratio; // 범위 밖 말을 되물음
  silence: Ratio;    // 빈 입력을 침묵으로
}

const isBlankExpected = (r: Row) => r.sentence.intent === null;

export function summarize(rows: Row[], familyOf: Record<string, string> = {}): Summary {
  const inScope = rows.filter((r) => !isBlankExpected(r));
  const n = inScope.length;
  const count = (f: (r: Row) => boolean) => inScope.filter(f).length;
  const correct = count((r) => r.outcome.intent === r.sentence.intent);
  const answered = count((r) => r.outcome.intent !== null);
  const withFamily = inScope.filter((r) => familyOf[r.sentence.intent!]);
  // 빈 입력이 정답인 문장은 note가 아니라 글 자체로 가른다: 글자·한글이 하나도 없으면 침묵 문장
  const blank = rows.filter(isBlankExpected);
  const silent = blank.filter((r) => !/\p{L}/u.test(r.sentence.text));
  const oos = blank.filter((r) => /\p{L}/u.test(r.sentence.text));
  return {
    top1: ratio(count((r) => r.outcome.ranked[0]?.id === r.sentence.intent), n),
    top3: ratio(count((r) => r.outcome.ranked.slice(0, 3).some((s) => s.id === r.sentence.intent)), n),
    family: ratio(withFamily.filter((r) => familyOf[r.outcome.ranked[0]?.id ?? ''] === familyOf[r.sentence.intent!]).length, withFamily.length),
    reask: ratio(n - answered, n),
    wrong: ratio(answered - correct, n),
    correct: ratio(correct, n),
    precision: ratio(correct, answered),
    outOfScope: ratio(oos.filter((r) => r.outcome.intent === null).length, oos.length),
    silence: ratio(silent.filter((r) => r.outcome.reason === 'silence').length, silent.length),
  };
}

/** 혼동 행렬: matrix[정답][판정] = 문장 수. 판정 칸에는 의도 ID 또는 (되묻기)·(침묵) */
export type Confusion = Record<string, Record<string, number>>;

export function confusionMatrix(rows: Row[]): Confusion {
  const m: Confusion = {};
  for (const { sentence, outcome } of rows) {
    const expected = sentence.intent ?? (/\p{L}/u.test(sentence.text) ? OUT_OF_SCOPE : SILENCE);
    const got = outcome.intent ?? (outcome.reason === 'silence' ? SILENCE : REASK);
    (m[expected] ??= {})[got] = (m[expected][got] ?? 0) + 1;
  }
  return m;
}

export interface PairError {
  a: string; b: string;
  /** 정답이 a 또는 b인 문장 수 */
  total: number;
  /** 1등이 짝의 상대였던 수 (기준값 무관) */
  top1: number;
  /** 상대 의도로 판정까지 난 수 */
  judged: number;
}

/** 헷갈리는 짝 목록(한쪽에만 적혀도 양쪽으로 읽는다) */
export function pairsOf(intents: { id: string; confusable?: string[] }[]): [string, string][] {
  const seen = new Map<string, [string, string]>();
  for (const i of intents) for (const other of i.confusable ?? []) {
    const pair = [i.id, other].sort() as [string, string];
    seen.set(pair.join('|'), pair);
  }
  return [...seen.values()];
}

/** 짝별 오답률. 시험 문장이 하나도 없는 짝은 뺀다. 오답률 높은 순 */
export function pairErrors(rows: Row[], pairs: [string, string][]): PairError[] {
  return pairs.map(([a, b]) => {
    const own = rows.filter((r) => r.sentence.intent === a || r.sentence.intent === b);
    const other = (r: Row) => (r.sentence.intent === a ? b : a);
    return {
      a, b, total: own.length,
      top1: own.filter((r) => r.outcome.ranked[0]?.id === other(r)).length,
      judged: own.filter((r) => r.outcome.intent === other(r)).length,
    };
  }).filter((p) => p.total > 0).sort((x, y) => y.top1 / y.total - x.top1 / x.total || y.top1 - x.top1);
}

/** 1등이 틀린 (정답 → 1등) 짝을 많은 순으로. inPair = 사전에 헷갈리는 짝으로 적혀 있는가 */
export function topMistakes(rows: Row[], pairs: [string, string][] = []): { expected: string; got: string; count: number; inPair: boolean }[] {
  const known = new Set(pairs.map((p) => [...p].sort().join('|')));
  const counts = new Map<string, number>();
  for (const r of rows) {
    const got = r.outcome.ranked[0]?.id, expected = r.sentence.intent;
    if (expected && got && got !== expected) counts.set(`${expected}|${got}`, (counts.get(`${expected}|${got}`) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([key, count]) => {
    const [expected, got] = key.split('|');
    return { expected, got, count, inPair: known.has([expected, got].sort().join('|')) };
  });
}
