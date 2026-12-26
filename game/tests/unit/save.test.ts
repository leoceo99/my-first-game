import { describe, expect, it } from 'vitest';
import {
  deserialize, loadLife, newRun, revives, rewindDeath, sealLife, serialize, writeSnapshot, SAVE_VERSION,
  type LifeSnapshot, type RunState,
} from '../../src/sim/save';
import { SaveSlot } from '../../src/sim/saveSlot';

const player = { x: 3.5, z: -2, yaw: 1.2, pitch: 0.3 };
const snap: LifeSnapshot = { savedAt: '2026-11-17T00:00:00Z', player, camera: 'first' };
const cradle: LifeSnapshot = { savedAt: '', player: { x: 0, z: 2, yaw: 0, pitch: 0 }, camera: 'third' };
const saved = (opts: Parameters<typeof newRun>[0] = {}): RunState => writeSnapshot(newRun(opts), snap)!;
const die = (run: RunState) => sealLife(run, 'combat', { cradle }).run;
const roundTrip = (run: RunState) => deserialize(serialize(run, 't'))?.run;

function memoryStore() {
  const map = new Map<string, string>();
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
}

describe('저장 데이터', () => {
  it('저장 → 불러오기 하면 그대로 돌아온다', () => {
    const run = saved();
    run.flags.meta.knows = true;
    run.lives[0].flags.seen = ['a'];
    expect(deserialize(serialize(run, 't'))).toEqual({ version: SAVE_VERSION, savedAt: 't', run });
  });
  it('옛 v2 저장은 첫째 삶의 저장 지점이 된다', () => {
    const d = deserialize(JSON.stringify({ version: 2, savedAt: 's', player, camera: 'first' }))!;
    expect(d.version).toBe(3);
    expect(d.run).toMatchObject({ life: 1, livesLeft: 3, ended: false });
    expect(loadLife(d.run)).toEqual({ savedAt: 's', player, camera: 'first' });
  });
  it('옛 v1 저장을 변환해서 불러온다', () => {
    const d = deserialize(JSON.stringify({ version: 1, pos: [4, 5], facing: 0.5 }))!;
    expect(loadLife(d.run)).toMatchObject({ player: { x: 4, z: 5, yaw: 0.5, pitch: 0 }, camera: 'third' });
  });
  it('깨진 저장·빈 저장·미래 버전은 거절한다', () => {
    expect(deserialize('{망가짐')).toBeNull();
    expect(deserialize(null)).toBeNull();
    expect(deserialize(JSON.stringify({ version: 99, player }))).toBeNull();
    expect(deserialize(JSON.stringify({ version: 2, player: { x: 'a' } }))).toBeNull();
    expect(deserialize(JSON.stringify({ version: 3, savedAt: 't', run: newRun() }))).toBeNull(); // 체크섬 없음
  });
});

describe('죽음과 되감기', () => {
  it('죽으면 그 삶이 잠기고 목숨 −1, 삶 번호 +1, 요람의 날에서 시작', () => {
    const before = saved();
    const { run, outcome } = sealLife(before, 'combat', { cradle });
    expect(outcome).toBe('rewind');
    expect(run).toMatchObject({ life: 2, livesLeft: 2, ended: false });
    expect(run.lives[0]).toMatchObject({ sealed: true, sealedReason: 'combat', snapshot: null });
    expect(loadLife(run)).toEqual(cradle);
    expect(before.lives[0].sealed).toBe(false); // 원래 값은 바꾸지 않는다
    expect(roundTrip(run)).toEqual(run);
  });
  it('잠긴 삶은 불러오기도 덮어쓰기도 거부한다', () => {
    const run = die(saved());
    expect(loadLife(run, 1)).toBeNull();
    expect(writeSnapshot(run, snap, 1)).toBeNull();
    expect(rewindDeath(run)).toBeNull();
  });
  it('튜토리얼·연습장에서는 목숨이 줄지 않는다', () => {
    const before = saved();
    for (const context of ['tutorial', 'practice'] as const) {
      expect(sealLife(before, 'combat', { context })).toEqual({ run: before, outcome: 'retry' });
    }
  });
  it('셋째 삶이 죽으면 엔딩이고 더는 저장할 수 없다', () => {
    let run = die(die(saved()));
    expect(run).toMatchObject({ life: 3, livesLeft: 1 });
    const last = sealLife(run, 'accident', { cradle });
    run = last.run;
    expect(last.outcome).toBe('ending');
    expect(run).toMatchObject({ life: 3, livesLeft: 0, ended: true });
    expect(loadLife(run)).toBeNull();
    expect(writeSnapshot(run, snap)).toBeNull();
    expect(sealLife(run, 'combat').run).toBe(run);
    expect(roundTrip(run)).toEqual(run);
  });
  it('가장 쉬운 난이도 + 되돌리기 옵션이면 죽음을 되돌릴 수 있다(엔딩 포함)', () => {
    const before = saved({ difficulty: 'easy', rewindOption: true });
    const dead = die(before);
    expect(loadLife(dead, 1)).toEqual(snap);
    expect(writeSnapshot(dead, snap, 1)).toBeNull(); // 되돌리기 전에는 덮어쓸 수 없다
    expect(rewindDeath(dead)).toEqual(before);
    const ended = die(die(die(before)));
    expect(rewindDeath(ended)).toMatchObject({ life: 3, livesLeft: 1, ended: false });
  });
  it('옵션만 켜거나 쉬운 난이도만으로는 안 되고, 죽은 뒤에 옵션을 켜도 안 된다', () => {
    for (const opts of [{ difficulty: 'normal', rewindOption: true }, { difficulty: 'easy', rewindOption: false }] as const) {
      const dead = die(saved(opts));
      expect(rewindDeath(dead)).toBeNull();
      expect(rewindDeath({ ...dead, difficulty: 'easy', rewindOption: true })).toBeNull();
    }
  });
});

describe('잠금을 풀려는 시도', () => {
  const dead = die(saved());
  const text = serialize(dead, 't');
  it('저장 글자를 고쳐 sealed를 풀면 거절한다(체크섬)', () => {
    expect(deserialize(text.replace('"sealed":true', '"sealed":false'))).toBeNull();
    expect(deserialize(text.replace('"livesLeft":2', '"livesLeft":3'))).toBeNull();
  });
  it('체크섬까지 맞춰도 앞뒤가 안 맞으면 거절한다', () => {
    const unsealed = { ...dead, lives: dead.lives.map((l) => ({ ...l, sealed: false })) };
    expect(deserialize(serialize(unsealed, 't'))).toBeNull();
    expect(deserialize(serialize({ ...dead, livesLeft: 3 }, 't'))).toBeNull();
  });
  it('죽기 전 상태로는 덮어쓸 수 없다 (옛 탭·옛 메모리)', () => {
    const alive = saved();
    expect(revives(dead, alive)).toBe(true);
    expect(revives(dead, newRun({ runId: 'other' }))).toBe(false);
    const slot = new SaveSlot(() => store, 'k');
    const store = memoryStore();
    slot.write(dead, 't');
    expect(slot.write(alive, 't')).toBe('refused');
    expect(slot.read()).toMatchObject({ state: 'ok', data: { run: { life: 2 } } });
  });
});

describe('저장 칸', () => {
  it('본 저장이 깨지면 같은 내용의 백업을 읽고, 둘 다 깨지면 알려 준다', () => {
    const store = memoryStore();
    const slot = new SaveSlot(() => store, 'k');
    expect(slot.read().state).toBe('none');
    const dead = die(saved());
    expect(slot.write(dead, 't')).toBe('stored');
    store.map.set('k', store.map.get('k')!.replace('"sealed":true', '"sealed":false'));
    expect(slot.read()).toMatchObject({ state: 'ok', data: { run: dead } });
    store.map.set('k.bak', '{');
    expect(slot.read().state).toBe('broken');
  });
  it('저장소가 막히면 메모리에 보관한다', () => {
    const slot = new SaveSlot(() => { throw new Error('막힘'); }, 'k');
    expect(slot.write(saved(), 't')).toBe('memory');
    expect(slot.read()).toMatchObject({ state: 'ok' });
  });
  it('더 새 게임의 저장은 덮어쓰지 않는다', () => {
    const store = memoryStore();
    store.map.set('k', JSON.stringify({ version: 99 }));
    expect(new SaveSlot(() => store, 'k').write(saved(), 't')).toBe('refused');
  });
});
