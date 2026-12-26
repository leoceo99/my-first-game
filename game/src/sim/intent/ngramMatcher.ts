// 지금 게임이 쓰는 방식(dialogue/match.ts의 두 글자 묶음 Dice)을 인터페이스에 끼운 것. 기준선이자 폴백.
// 점수 함수는 match.ts의 similarity를 그대로 불러 쓴다(두 벌이 어긋나지 않게).
import { DEFAULT_THRESHOLD, similarity } from '../dialogue/match';
import { createMatcher } from './decide';
import type { Examples, IntentMatcher } from './types';

export function ngramMatcher(examples: Examples): IntentMatcher {
  return createMatcher({
    id: 'ngram',
    label: '현재: 글자 2묶음 겹침',
    threshold: DEFAULT_THRESHOLD,
    score: (input, allowed) => Object.entries(examples)
      .filter(([id]) => !allowed || allowed.has(id))
      .map(([id, list]) => ({ id, score: list.reduce((top, ex) => Math.max(top, similarity(input, ex)), 0) })),
  });
}
