// 문장 ID·데이터 ID 규칙 (docs/12 확정판 부록 A). 문장 표·대화·인물·장소·퀘스트 검사기가 모두 이 한 곳을 쓴다.
// 규칙을 바꾸면 docs/12 부록 A 표도 같이 고친다.

export interface StringIdRule {
  prefix: string;
  /** 사람이 읽는 모양 */
  shape: string;
  pattern: RegExp;
  example: string;
  use: string;
}

/** 한 조각: 영문 소문자로 시작, 영문 소문자·숫자·밑줄(_) */
const SEG = '[a-z][a-z0-9_]*';
/** 꼬리 조각: 숫자로 시작해도 된다(01, 2nd …) */
const TAIL = '[a-z0-9][a-z0-9_]*';
/** 출신 조각: o01~o99, 공통(common), 개발 시험(test) */
export const ORIGIN_SEG = '(?:o\\d{2}|common|test)';

export const STRING_ID_RULES: readonly StringIdRule[] = [
  { prefix: 'ui', shape: 'ui.<화면>.<이름>[.<더>]', pattern: new RegExp(`^ui\\.${SEG}\\.${TAIL}(?:\\.${TAIL})*$`), example: 'ui.talk.send', use: '화면 글(버튼·안내·알림)' },
  { prefix: 'combat', shape: 'combat.<무엇>.<이름>', pattern: new RegExp(`^combat\\.${SEG}\\.${TAIL}$`), example: 'combat.cut.oberhau', use: '전투 화면 글(기술 이름 등)' },
  { prefix: 'scene', shape: 'scene.<출신>.<장면>.<꼬리>', pattern: new RegExp(`^scene\\.${ORIGIN_SEG}\\.${SEG}\\.${TAIL}$`), example: 'scene.o01.y22_library.c012_03', use: '장면 대사·되묻기·장면 전용 의도 예문(intent_<이름>)' },
  { prefix: 'char', shape: 'char.c<세 자리>.<꼬리>', pattern: new RegExp(`^char\\.c\\d{3}\\.${TAIL}$`), example: 'char.c012.s01 · char.c012.echo · char.c012.name', use: '인물 카드 예시 대사·이름·되묻는 말' },
  { prefix: 'intent', shape: 'intent.<의도 id>', pattern: new RegExp(`^intent\\.${SEG}$`), example: 'intent.truth', use: '공통 의도 대표 문장·예문(자동 생성)' },
  { prefix: 'place', shape: 'place.<지역>.<장소>.<꼬리>', pattern: new RegExp(`^place\\.${SEG}\\.${SEG}\\.${TAIL}$`), example: 'place.test.well_square.name', use: '장소·건물 이름·설명' },
  { prefix: 'quest', shape: 'quest.<출신>.<퀘스트>.<꼬리>', pattern: new RegExp(`^quest\\.${ORIGIN_SEG}\\.${SEG}\\.${TAIL}$`), example: 'quest.test.elder_secret.step_ask', use: '퀘스트 이름·단계 목표 글' },
  { prefix: 'item', shape: 'item.<물건>.<꼬리>', pattern: new RegExp(`^item\\.${SEG}\\.${TAIL}$`), example: 'item.well_key.name', use: '(예약) 물건 이름·설명' },
];

/** 문장 ID 하나를 검사한다. 맞으면 null, 틀리면 한국어 이유 */
export function checkStringId(id: string): string | null {
  if (!/^[a-z0-9_.]+$/.test(id)) {
    const bad = [...new Set(id.replace(/[a-z0-9_.]/g, ''))].join('');
    return `문장 ID '${id}'에 쓸 수 없는 글자 '${bad}' (영문 소문자·숫자·밑줄·점만)`;
  }
  const prefix = id.split('.')[0];
  const rule = STRING_ID_RULES.find((r) => r.prefix === prefix);
  if (!rule) return `문장 ID '${id}'의 접두어 '${prefix}'은(는) 정해지지 않음 (가능: ${STRING_ID_RULES.map((r) => r.prefix).join(' · ')})`;
  if (!rule.pattern.test(id)) return `문장 ID '${id}'이(가) ${rule.prefix} 규칙의 모양이 아님 — ${rule.shape} (예: ${rule.example})`;
  return null;
}

// ── 데이터 ID (문장이 아니라 "무엇"을 가리키는 이름)
export const DATA_ID = {
  /** 인물: C-세 자리. C-900~C-999는 개발 시험 전용(정사 아님) */
  character: /^C-\d{3}$/,
  scene: new RegExp(`^scene\\.${ORIGIN_SEG}\\.${SEG}$`),
  place: new RegExp(`^place\\.${SEG}\\.${SEG}$`),
  quest: new RegExp(`^quest\\.${ORIGIN_SEG}\\.${SEG}$`),
  /** 장면 전용 의도 */
  localIntent: new RegExp(`^scene:${SEG}$`),
  /** 대답 묶음 */
  replyGroup: new RegExp(`^reply:${SEG}$`),
} as const;

/** C-900~C-999 = 개발 시험 전용 */
export const isTestCharacter = (id: string) => /^C-9\d{2}$/.test(id);
/** 인물 ID → 그 인물 문장 ID 머리 (C-012 → char.c012) */
export const charLinePrefix = (id: string) => `char.${id.replace('C-', 'c').toLowerCase()}`;
