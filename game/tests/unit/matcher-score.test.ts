import { describe, expect, it } from 'vitest';
import { confusionCsv, confusionMatrix, createMatcher, pairErrors, pairsOf, run, summarize, topMistakes, type IntentScore } from '../../src/sim/intent';

// 손으로 계산할 수 있는 가짜 매처: 입력마다 점수를 정해 둔다
const table: Record<string, IntentScore[]> = {
  가: [{ id: 'a', score: 0.9 }, { id: 'b', score: 0.1 }],                          // 정답 a: 맞음
  나: [{ id: 'b', score: 0.8 }, { id: 'a', score: 0.7 }],                          // 정답 a: b로 오답
  다: [{ id: 'b', score: 0.3 }, { id: 'a', score: 0.2 }],                          // 정답 b: 1등은 맞지만 되묻기
  라: [{ id: 'a', score: 0.9 }, { id: 'c', score: 0.8 }, { id: 'd', score: 0.7 }, { id: 'b', score: 0.6 }], // 정답 b: a로 오답, 상위 3 밖
  마: [{ id: 'a', score: 0.2 }],                                                   // 범위 밖: 되묻기
  바: [{ id: 'c', score: 0.9 }],                                                   // 범위 밖: c로 답해 버림
};
const matcher = createMatcher({ id: 'fake', label: '가짜', threshold: 0.5, score: (input) => table[input] ?? [] });
const sentences = [
  { text: '가', intent: 'a' }, { text: '나', intent: 'a' }, { text: '다', intent: 'b' }, { text: '라', intent: 'b' },
  { text: '마', intent: null }, { text: '바', intent: null }, { text: '…', intent: null },
];
const rows = await run(matcher, sentences);
const family = { a: '갑', b: '갑', c: '을', d: '을' };

describe('채점 함수 (손 계산 예시)', () => {
  it('정답률·되묻기·오답', () => {
    const s = summarize(rows, family);
    expect(s.top1).toMatchObject({ hit: 2, total: 4, rate: 0.5 });   // 가, 다
    expect(s.top3).toMatchObject({ hit: 3, total: 4 });              // 라만 4등
    expect(s.family).toMatchObject({ hit: 4, total: 4 });            // a·b는 같은 계열
    expect(s.reask).toMatchObject({ hit: 1, total: 4 });             // 다
    expect(s.correct).toMatchObject({ hit: 1, total: 4 });           // 가
    expect(s.wrong).toMatchObject({ hit: 2, total: 4 });             // 나, 라
    expect(s.precision).toMatchObject({ hit: 1, total: 3 });
    expect(s.outOfScope).toMatchObject({ hit: 1, total: 2 });        // 마
    expect(s.silence).toMatchObject({ hit: 1, total: 1 });
  });

  it('혼동 행렬', () => {
    expect(confusionMatrix(rows)).toEqual({
      a: { a: 1, b: 1 },
      b: { '(되묻기)': 1, a: 1 },
      '(범위 밖)': { '(되묻기)': 1, c: 1 },
      '(침묵)': { '(침묵)': 1 },
    });
    const csv = confusionCsv({ a: { b: 2 }, b: { b: 1 } });
    expect(csv).toBe('정답\\판정,b\na,2\nb,1\n');
  });

  it('헷갈리는 짝은 한쪽에만 적혀도 양쪽으로 읽고, 짝별 오답을 센다', () => {
    const pairs = pairsOf([{ id: 'a', confusable: ['b'] }, { id: 'b', confusable: ['a'] }, { id: 'c', confusable: ['d'] }]);
    expect(pairs).toEqual([['a', 'b'], ['c', 'd']]);
    // 1등이 상대: 나(a→b), 라(b→a). 판정까지: 둘 다 0.5 이상. c-d는 시험 문장이 없어 빠진다
    expect(pairErrors(rows, pairs)).toEqual([{ a: 'a', b: 'b', total: 4, top1: 2, judged: 2 }]);
    expect(topMistakes(rows, pairs)).toEqual([
      { expected: 'a', got: 'b', count: 1, inPair: true },
      { expected: 'b', got: 'a', count: 1, inPair: true },
    ]);
  });
});
