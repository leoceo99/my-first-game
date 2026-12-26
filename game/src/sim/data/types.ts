// 인물·장소(건물)·퀘스트 데이터의 모양 — 초안 (docs/12 확정판 부록 B).
// ⚠ 디자인팀 2-2(퀘스트·장소 틀) 결과에 맞춰 바뀔 수 있는 초안이다. 인물 칸은 docs/12 3-3(대화에 쓰는 칸)이 기준.
import type { Family } from '../dialogue/types';

export type Binding = '없음' | '명부' | '계약' | '서원';

/** 인물 카드의 기계용 부분 (data/characters/C-xxx.json). 사람이 읽는 원본은 docs/lore/인물/*.md */
export interface CharacterDef {
  /** C-세 자리 (인물 양식 4절 범위). C-900~C-999는 개발 시험 전용 */
  id: string;
  /** 작업용 이름(화면에는 nameId 문장을 쓴다) */
  name: string;
  /** 화면에 보일 이름의 문장 ID: char.c<세 자리>.name */
  nameId?: string;
  /** false = 정사 아님. C-900번대는 반드시 false */
  canon?: boolean;
  /** 나오는 출신: ['o01'] · ['common'] · ['test'] */
  origins?: string[];
  /** 묶임 상태(R10). 시점이 있으면 { type, from: 'year >= 12' } */
  binding: Binding | { type: Exclude<Binding, '없음'>; from: string };
  /** 말투 낱말 3~4개 (작가 참고, 엔진은 안 읽음) */
  voice?: string[];
  /** 이 인물이 절대 하지 않는 말(문구·낱말). 검사기가 이 인물 대사에서 찾는다 */
  neverSay?: { words: string[]; until?: string }[];
  /** 이 인물에게 쓰지 않는 의도(사전 id만) */
  neverIntents?: string[];
  /** 이 인물에게 두 의도의 반응이 달라야 하는 짝 */
  confusablePairs?: [string, string][];
  /** 4계열 반응 경향 한 낱말씩 (작가 참고) */
  familyBias?: Partial<Record<Family, string>>;
  /** 되묻는 말의 문장 ID (장면의 unclear.say가 비면 쓴다) */
  unclearLine?: string;
  /** 셈판 자동 증가: counts = 의도 id · group:이름 · family:계열 */
  counters?: { name: string; counts: string[]; scope: 'scene' | 'life' }[];
  /** 주로 있는 장소 id */
  home?: string;
  doc?: string;
}

export type PlaceKind = '지역' | '바깥' | '건물' | '방';

/** 장소·건물 (data/places/<지역>/<장소>.json) — 초안. 결정 12-22 12번 "지역제": 지역 안은 걸어서, 지역 사이는 지도 이동 */
export interface PlaceDef {
  /** place.<지역>.<장소> */
  id: string;
  canon?: boolean;
  kind: PlaceKind;
  /** 지역 조각 (id 둘째 조각과 같아야 한다) */
  region: string;
  /** 들어 있는 곳 (방 → 건물 → 바깥 → 지역) */
  parent?: string;
  nameId: string;
  descId?: string;
  /** 갈 수 있는 조건(식). 없으면 늘 열림 */
  when?: string;
  owner?: string;
  residents?: string[];
  /** 여기서 일어나는 장면 id */
  scenes?: string[];
  exits?: { to: string; when?: string }[];
  tags?: string[];
}

/** 퀘스트 (data/quests/<출신>/<이름>.json) — 초안. 진행은 플래그 장부의 식으로만 판정한다(코드 없이 작가가 쓰게) */
export interface QuestDef {
  /** quest.<출신>.<이름> */
  id: string;
  canon?: boolean;
  /** o01~o99 · common · test (id 둘째 조각과 같아야 한다) */
  origin: string;
  nameId: string;
  giver?: string;
  place?: string;
  /** 시작 조건(식) */
  start: string;
  steps: QuestStep[];
  /** 끝 갈래: 위에서부터 처음 맞는 것 */
  outcomes: { id: string; when: string; do?: string[] }[];
  /** 실패 조건(식). 맞으면 퀘스트가 닫힌다 */
  fail?: string;
}

export interface QuestStep {
  id: string;
  /** 목표 글 문장 ID: quest.<출신>.<이름>.<꼬리> */
  goalId: string;
  /** 이 단계가 끝났는가(식) */
  done: string;
  do?: string[];
  scene?: string;
  place?: string;
}
