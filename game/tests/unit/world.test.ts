import { describe, expect, it } from 'vitest';
import { checkStringId, DATA_ID, isTestCharacter } from '../../src/sim/ids';
import { checkWorld, type WorldData } from '../../src/sim/data/check';
import { PLACES, QUESTS } from '../../src/sim/data/world';
import { CHARACTERS, FLAGS, KO, SCENES } from '../../src/sim/dialogue/data';
import ko from '../../data/strings/ko.json';

const world = (): WorldData => JSON.parse(JSON.stringify({ characters: CHARACTERS, places: PLACES, quests: QUESTS, ledger: FLAGS, locales: {} })) as WorldData;
const full = (w: WorldData): WorldData => ({ ...w, scenes: new Set(SCENES.map((s) => s.id)), locales: { ko: { ...KO, ...(ko as WorldData['locales']['ko']) } } });
const errors = (w: WorldData) => checkWorld(full(w)).filter((p) => p.level === 'error').map((p) => `${p.where}: ${p.msg}`);

describe('문장 ID 규칙 (docs/12 부록 A)', () => {
  it('맞는 예시', () => {
    for (const id of ['ui.talk.send', 'combat.cut.oberhau', 'scene.o01.y22_library.c012_03', 'scene.test.elder_night.intent_name_son', 'char.c012.echo', 'intent.truth', 'place.test.well_square.name', 'quest.test.elder_secret.step_ask'])
      expect(checkStringId(id), id).toBeNull();
  });
  it('틀린 예시: 대문자·한글·모르는 접두어·모양', () => {
    expect(checkStringId('ui.Talk.send')).toMatch(/쓸 수 없는 글자/);
    expect(checkStringId('ui.대화.send')).toMatch(/쓸 수 없는 글자/);
    expect(checkStringId('dlg.test.a')).toMatch(/접두어/);
    expect(checkStringId('scene.x01.a.b')).toMatch(/모양이 아님/);
    expect(checkStringId('char.c12.echo')).toMatch(/모양이 아님/);
  });
  it('데이터 ID: 인물·장면 전용 의도·대답 묶음, C-900번대는 시험용', () => {
    expect(DATA_ID.character.test('C-012')).toBe(true);
    expect(DATA_ID.character.test('C-12')).toBe(false);
    expect(DATA_ID.localIntent.test('scene:name_son')).toBe(true);
    expect(DATA_ID.replyGroup.test('reply:warm')).toBe(true);
    expect(isTestCharacter('C-900')).toBe(true);
    expect(isTestCharacter('C-012')).toBe(false);
  });
  it('게임의 모든 문장 ID가 규칙을 지킨다', () => {
    const bad = Object.keys({ ...ko, ...KO }).map(checkStringId).filter(Boolean);
    expect(bad).toEqual([]);
  });
});

describe('인물·장소·퀘스트 검사 (부록 B 초안)', () => {
  it('지금 있는 시험 데이터는 오류가 없다', () => {
    expect(errors(world())).toEqual([]);
  });
  it('없는 장소·인물·장면, 장부에 없는 플래그, 지역 조각 불일치를 잡는다', () => {
    const w = world();
    w.places['place.test.well_square'].exits = [{ to: 'place.test.nowhere' }];
    w.places['place.test.elder_house'].owner = 'C-999';
    w.places['place.test.elder_house'].region = 'town';
    w.quests['quest.test.elder_secret'].steps[0].scene = 'scene.test.없음';
    w.quests['quest.test.elder_secret'].steps[1].done = "knows('없는기억')";
    const e = errors(w).join('\n');
    expect(e).toMatch(/없는 장소 'place.test.nowhere'/);
    expect(e).toMatch(/없는 인물 'C-999'/);
    expect(e).toMatch(/region 'town'/);
    expect(e).toMatch(/없는 장면/);
    expect(e).toMatch(/장부에 없는 이름 'knows.없는기억'/);
  });
  it('퀘스트: 단계 id 겹침, 목표 글 ID 머리, 문장 표에 없는 ID를 잡는다', () => {
    const w = world();
    const q = w.quests['quest.test.elder_secret'];
    q.steps[1].id = 'ask';
    q.steps[1].goalId = 'quest.test.other.step';
    const e = errors(w).join('\n');
    expect(e).toMatch(/단계 id 'ask'가 겹침/);
    expect(e).toMatch(/'quest.test.elder_secret.'로 시작/);
    expect(e).toMatch(/문장 표에 없는 ID 'quest.test.other.step'/);
  });
});
