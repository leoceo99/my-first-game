// 모든 매처가 함께 쓰는 판정 규칙: 빈 입력 = 침묵, 허용 의도만, 확신 낮으면 null.
// 나중의 모델 매처도 "의도별 점수"만 만들고 이 함수에 넘기면 같은 규칙을 따른다.
import { isEmptyInput } from '../dialogue/match';
import type { IntentMatcher, IntentScore, MatchOutcome } from './types';

export interface ScorerSpec {
  id: string;
  label: string;
  threshold: number;
  /** 1등과 2등 점수 차이가 이보다 작으면 되묻는다. 기본 0(끔) */
  margin?: number;
  /** 의도별 점수. allowed 밖의 의도를 돌려줘도 여기서 걸러진다 */
  score(input: string, allowed?: ReadonlySet<string>): IntentScore[] | Promise<IntentScore[]>;
}

export function createMatcher(spec: ScorerSpec): IntentMatcher {
  return {
    id: spec.id,
    label: spec.label,
    threshold: spec.threshold,
    async match(input, options = {}): Promise<MatchOutcome> {
      if (isEmptyInput(input)) return { intent: null, score: 0, second: 0, ranked: [], reason: 'silence' };
      const { allowed, threshold = spec.threshold } = options;
      const ranked = (await spec.score(input, allowed))
        .filter((r) => r.score > 0 && (!allowed || allowed.has(r.id)))
        .sort((a, b) => b.score - a.score); // 안정 정렬: 동점이면 예문 표에 먼저 나온 의도
      const score = ranked[0]?.score ?? 0, second = ranked[1]?.score ?? 0;
      const sure = ranked.length > 0 && score >= threshold && score - second >= (spec.margin ?? 0);
      return { intent: sure ? ranked[0].id : null, score, second, ranked, reason: sure ? 'ok' : 'unsure' };
    },
  };
}
