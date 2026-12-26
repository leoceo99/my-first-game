// 임시 의도 매칭기 (E-2). 기기 안 매칭 모델(E-3에서 후보 조사)이 들어오기 전까지 쓰는 "글자 겹침" 방식.
// 입력과 각 의도 예문의 두 글자 묶음이 얼마나 겹치는지(Dice 계수)를 잰다. 인터넷·모델 파일 없음.
// 정확도는 낮다: 뜻이 같아도 낱말이 다르면 못 알아듣는다. 그때는 NPC가 되묻는다(docs/08 0절 4).

export interface MatchResult { intent: string | null; score: number; second: number }

const normalize = (s: string) => s.toLowerCase().replace(/[\s.,!?…~"'“”‘’·()\-]/g, '');

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = normalize(s);
  if (t.length === 1) m.set(t, 1);
  for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); }
  return m;
}

export function similarity(a: string, b: string): number {
  const A = bigrams(a), B = bigrams(b);
  let inter = 0, na = 0, nb = 0;
  for (const v of A.values()) na += v;
  for (const v of B.values()) nb += v;
  for (const [g, v] of A) inter += Math.min(v, B.get(g) ?? 0);
  return na + nb === 0 ? 0 : (2 * inter) / (na + nb);
}

/**
 * 빈 입력: 아무것도 안 썼거나 "…"·기호·숫자만 (docs/12 4절 a, docs/13 5절 4).
 * 의도가 아니라 게임 규칙(input.empty)으로 받는다 → SceneRunner.answerEmpty(). 한 글자("네", "응")는 빈 입력이 아니다.
 */
export function isEmptyInput(input: string): boolean {
  return input.replace(/[\s\d.,!?…~"'“”‘’·()\-_*#@^%&+=:;/\\[\]{}<>|]/g, '') === '';
}

/** 게임 전체 기본 기준값 (정확도 시험 T-108 뒤에 다시 정한다). 장면이 threshold로 바꿀 수 있다 */
export const DEFAULT_THRESHOLD = 0.34;

/**
 * examples: 의도 ID → 예문들. allowed가 있으면 그 의도만 본다.
 * 빈 입력은 먼저 isEmptyInput으로 걸러 낸다. 여기서는 의도를 못 찾으면 intent = null(되묻기).
 */
export function matchIntent(input: string, examples: Record<string, string[]>, allowed?: Set<string>, threshold = DEFAULT_THRESHOLD): MatchResult {
  let best: string | null = null, top = 0, second = 0;
  for (const [id, exs] of Object.entries(examples)) {
    if (allowed && !allowed.has(id)) continue;
    let s = 0;
    for (const ex of exs) s = Math.max(s, similarity(input, ex));
    if (s > top) { second = top; top = s; best = id; } else if (s > second) second = s;
  }
  return { intent: top >= threshold ? best : null, score: top, second };
}
