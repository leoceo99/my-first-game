// 의도 매처의 자리(인터페이스). 지금은 글자 겹침 계열이 들어가고, 나중에 모델이 와도 같은 자리에 끼운다.
// 화면·게임 상태·모델 파일을 모르는 순수 로직이다.

export interface IntentScore { id: string; score: number }

/** 판정 이유. ok = 의도 결정, unsure = 확신이 낮음(NPC가 되묻는다), silence = 빈 입력(게임 규칙 input.empty가 받는다) */
export type MatchReason = 'ok' | 'unsure' | 'silence';

/** 앞의 세 칸(intent·score·second)은 지금 dialogue/match.ts의 MatchResult와 같은 모양이다 */
export interface MatchOutcome {
  intent: string | null;
  score: number;
  second: number;
  /** 허용 의도만, 점수 높은 순. 점수 0인 의도는 넣지 않는다. 1등·상위 3 채점과 "후보 보여 주기"에 쓴다 */
  ranked: IntentScore[];
  reason: MatchReason;
}

export interface MatchOptions {
  /** 볼 수 있는 의도. 없으면 예문이 있는 모든 의도. 빈 집합이면 아무것도 고르지 않는다 */
  allowed?: ReadonlySet<string>;
  /** 장면이 정한 기준값. 없으면 매처의 기본값. 매처마다 점수 눈금이 다르므로 값을 그대로 옮겨 쓰면 안 된다 */
  threshold?: number;
}

export interface IntentMatcher {
  readonly id: string;
  /** 사람이 읽는 이름 (채점표용) */
  readonly label: string;
  /** 점수 눈금에 맞춘 기본 기준값 */
  readonly threshold: number;
  /** 모델은 비동기이므로 처음부터 Promise다 */
  match(input: string, options?: MatchOptions): Promise<MatchOutcome>;
}

/** 의도 ID → 예문들 */
export type Examples = Record<string, string[]>;
