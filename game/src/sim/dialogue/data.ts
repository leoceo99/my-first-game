// 대화 데이터 모음 (E-2 → 2-5 확정판). 게임과 검사기가 같은 파일을 읽는다. 장면이 늘면 여기에 한 줄씩 더한다.
import intentsJson from '../../../data/dialogue/intents.json';
import flagsJson from '../../../data/flags.json';
import c900 from '../../../data/characters/C-900.json';
import elderNight from '../../../data/dialogue/scenes/test/elder_night.json';
import koIntents from '../../../locales/ko/intents.json';
import koCharacters from '../../../locales/ko/characters.json';
import koElderNight from '../../../locales/ko/scenes/test/elder_night.json';
import { localIntentLineId, type CharacterDef, type FlagLedger, type IntentDef, type IntentDictionary, type LocaleTable, type Scene } from './types';
import type { DialogueData } from './runtime';

export const DICTIONARY = intentsJson as unknown as IntentDictionary;
export const INTENTS: IntentDef[] = DICTIONARY.intents;
export const FLAGS = flagsJson as unknown as FlagLedger;
export const CHARACTERS: Record<string, CharacterDef> = { [c900.id]: c900 as CharacterDef };
export const SCENES: Scene[] = [elderNight as unknown as Scene];
/** 장면 ID → 파일 경로 (game/ 기준, 검사기가 "파일:줄"을 알릴 때 쓴다) */
export const SCENE_FILES: Record<string, string> = { 'scene.test.elder_night': 'data/dialogue/scenes/test/elder_night.json' };
/** 장면 문장 표: 파일 경로 → 표 (검사기의 "안 쓰는 문장" 알림용) */
export const SCENE_TABLES: Record<string, LocaleTable> = {
  'locales/ko/scenes/test/elder_night.json': koElderNight as LocaleTable,
};
export const KO: LocaleTable = {
  ...(koIntents as LocaleTable), ...(koCharacters as LocaleTable), ...Object.assign({}, ...Object.values(SCENE_TABLES)),
};
/** 실행기에 넘기는 묶음 */
export const DIALOGUE_DATA: DialogueData = { intents: INTENTS, replyGroups: DICTIONARY.replyGroups, characters: CHARACTERS, groups: DICTIONARY.groups };

/** 의도 매칭용 예문: 공통 의도 + 장면 전용 의도 */
export function examplesFor(scene: Scene, table: LocaleTable = KO): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const i of INTENTS) out[i.id] = table[`intent.${i.id}`]?.examples ?? [];
  for (const s of scene.localIntents ?? []) out[s.id] = table[localIntentLineId(scene.id, s.id)]?.examples ?? [];
  return out;
}

/** "말 고르기" 버튼 글 */
export function choiceText(scene: Scene, intent: string, table: LocaleTable = KO): string {
  return table[`intent.${intent}`]?.text ?? table[localIntentLineId(scene.id, intent)]?.text ?? intent;
}

/** 화면에 보일 인물 이름 (nameId 문장, 없으면 작업용 이름) */
export function characterName(id: string, table: LocaleTable = KO): string {
  const c = CHARACTERS[id];
  return (c?.nameId && table[c.nameId]?.text) || c?.name || id;
}
