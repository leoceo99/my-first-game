// 대화 데이터의 모양 (docs/12 확정판 2~3절). 작가가 쓰는 JSON 파일이 이 모양을 따른다.
export type { CharacterDef } from '../data/types';

export type Family = '믿는다' | '따진다' | '떠본다' | '숨긴다';
export const FAMILIES: readonly Family[] = ['믿는다', '따진다', '떠본다', '숨긴다'];

/** 공통 의도 사전의 한 줄 (docs/13 표 → scripts/build-intents.mjs → data/dialogue/intents.json) */
export interface IntentDef {
  id: string;
  family: Family;
  /** common = 일반 장면 50개, important = 중요 장면에서 더하는 ★ 10개 */
  tier: 'common' | 'important';
  name: string;
  desc: string;
  confusable: string[];
  no?: number;
  /** false = ◇ 일상 의도(인사·감사·농담·작별). 결정 노드의 계열 기록(FAMILY_OK/FAIL)에서 뺀다. 없으면 true */
  stance?: boolean;
  /** 'SURE' = 이 의도가 맞으면 SURE에 단정 기록 (docs/12 3-4 suspects) */
  records?: 'SURE';
}

/** 의도 사전 파일 전체 (docs/12 3-2) */
export interface IntentDictionary {
  families: Family[];
  intents: IntentDef[];
  /** 셈 묶음: 인물 카드의 셈판·짝에서 `group:이름`으로 부른다. 겹쳐도 된다 */
  groups: Record<string, string[]>;
  /** 인물 카드의 옛 이름 → 사전 id 또는 `group:이름` */
  aliases: Record<string, string>;
  /** 대답 묶음 기본표(결정 12-22 13번): `reply:이름` → 의도 목록. 한 의도는 한 묶음에만, 한 묶음은 한 계열 */
  replyGroups: Record<string, string[]>;
}

/** 플래그 장부 (data/flags.json). 장부에 없는 이름이 장면에 나오면 검사 실패. */
export interface FlagDef {
  type: 'int' | 'bool' | 'enum' | 'list' | 'str';
  /** life = 한 번의 삶(되감기면 지워짐), run = 한 출신의 세 삶, meta = 주인공의 기억(되감겨도 남음), scene = 한 장면 안(장면이 끝나면 지워짐) */
  scope: 'life' | 'run' | 'meta' | 'scene';
  range?: [number, number];
  values?: string[];
  per?: 'character';
  default?: number | string | boolean | string[];
  desc: string;
}
export type FlagLedger = Record<string, FlagDef>;

export interface LineRef {
  line: string;
  when?: string;
  /** 세 삶 반복 대사: 반복 금지 범위가 '세 삶 전체'여도 삶마다 한 번 다시 할 수 있다 (인물마다 최대 1줄) */
  repeatAcrossLives?: boolean;
  /** 일부러 되풀이하는 줄 (인물 양식 5-5): 같은 범위 안에서 max번까지 */
  allowRepeat?: { max: number; why: string };
}
export type LineCand = string | LineRef;

export interface Route {
  go: string;
  do?: string[];
  when?: string;
  /** byIntent 줄에서만: true면 계열(byFamily)의 효과(do)도 함께 받는다. 없으면 byIntent가 byFamily를 통째로 대신한다 */
  inherit?: boolean;
}

/** 장면 전용 의도 (docs/12 3-4 localIntents). id는 `scene:`으로 시작, 계열 필수 */
export interface LocalIntent {
  id: string;
  family: Family;
  desc: string;
  /** 없으면 true (계열 기록에 넣음) */
  stance?: boolean;
}

/** 못 알아들었을 때 두 번째의 갈 곳: 노드로 가거나, 그 계열로 읽는다 */
export type UnclearThen = { go: string } | { family: Family };

export interface Ask {
  /** "common50", "common60", 또는 "common50 + ['appeal_faith']". 장면의 localIntents는 따로 쓰지 않아도 받는다 */
  intents: string;
  byFamily: Partial<Record<Family, Route>>;
  byIntent?: Record<string, Route>;
  /** 빈 입력(input.empty)이 가는 곳. 없으면 silence(숨긴다)로 읽는다 */
  empty?: Route;
  /** 모델이 고른 의도를 게임 상태로 고쳐 읽기. 위에서부터 처음 맞는 줄 하나만 */
  resolve?: { when: string; as: string }[];
  /** NPC 첫 반응 후보. 키 = 의도 id · `scene:` 장면 전용 의도 · `reply:` 대답 묶음 */
  replies?: Record<string, LineCand[]>;
  /** 의도별·묶음 반응이 없을 때 쓰는 계열 기본 반응 */
  familyReplies?: Partial<Record<Family, LineCand[]>>;
  /** 못 알아들었을 때: 첫 번째는 say로 되묻고(비면 인물 카드 unclearLine), 두 번째는 then */
  unclear: { say?: LineCand[]; then: UnclearThen };
  /** "말 고르기" 버튼에 보일 의도(7~10개). 없으면 자동으로 고른다 */
  choices?: string[];
  /** 의심 설계 4계열 결과(결정 노드만). partner = 상대 종류 */
  familyResult?: Partial<Record<Family, 'OK' | 'FAIL' | '중립'>> & { partner?: '동료' | '증인' | '무리' | '적' };
}

export interface SceneNode {
  say?: LineCand[];
  ask?: Ask;
  go?: string;
  do?: string[];
  end?: boolean;
  /** 한 삶에 한 번만: 같은 삶에서 두 번째로 오면 say·do를 건너뛴다 */
  once?: boolean;
  /** 의심 설계 4계열 표에 오른 결정 노드 */
  decision?: boolean;
}

export interface Suspect { id: string; names: string[] }

export interface Scene {
  id: string;
  tier: 'normal' | 'important';
  when?: string;
  cast: string[];
  start: string;
  /** 장면 전용 의도 선언 */
  localIntents?: LocalIntent[];
  /** 장면 대답 묶음: 기본표보다 먼저. 여기 든 의도는 기본표 묶음에서 빠진다 */
  replyGroups?: Record<string, string[]>;
  /** 단정 대상 후보 (records: SURE 의도가 입력 글에서 이름을 찾는다) */
  suspects?: Suspect[];
  /** 의도 매칭 기준값(0~1). 없으면 게임 기본값 */
  threshold?: number;
  nodes: Record<string, SceneNode>;
}

export interface LocaleEntry { text: string; context: string; examples?: string[] }
export type LocaleTable = Record<string, LocaleEntry>;

export const asLineRef = (l: LineCand): LineRef => (typeof l === 'string' ? { line: l } : l);

/** 같은 말 반복 금지 범위 (11-19 결정 9: 플레이어 설정). life = 한 삶 안에서 한 번(기본), run = 세 삶 전체에서 한 번 */
export type RepeatScope = 'life' | 'run';

/** 장면 전용 의도의 예문 문장 ID: `<장면ID>.intent_<scene: 뗀 이름>` */
export const localIntentLineId = (sceneId: string, intentId: string) => `${sceneId}.intent_${intentId.replace(/^scene:/, '')}`;

/** 장면에서 쓰는 대답 묶음: 기본표 + 장면 묶음(장면 묶음에 든 의도는 기본표에서 빠진다). 의도 → 묶음 */
export function replyGroupOf(scene: Pick<Scene, 'replyGroups'>, common: Record<string, string[]>): Map<string, string> {
  const out = new Map<string, string>();
  for (const [g, ids] of Object.entries(common)) for (const id of ids) out.set(id, g);
  for (const [g, ids] of Object.entries(scene.replyGroups ?? {})) for (const id of ids) out.set(id, g);
  return out;
}
