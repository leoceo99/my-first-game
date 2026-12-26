// 의도 매칭: 바깥에서는 이 파일만 불러 쓴다.
import { ngramMatcher } from './ngramMatcher';
import { charTfidfMatcher, jamoTfidfMatcher } from './tfidfMatcher';
import type { Examples, IntentMatcher } from './types';

export * from './types';
export * from './score';
export * from './report';
export { createMatcher, type ScorerSpec } from './decide';
export { ngramMatcher, charTfidfMatcher, jamoTfidfMatcher };

/** 채점 대상 목록. 새 매처(모델 등)는 여기에 한 줄 더하면 채점표에 나온다 */
export const MATCHERS: ((examples: Examples) => IntentMatcher)[] = [ngramMatcher, charTfidfMatcher, jamoTfidfMatcher];
