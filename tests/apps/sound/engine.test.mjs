// D1.5 엔진 소리와 맞추기 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/D-sound/D1.5.md
// 엔진·화면·클립보드가 있어야 하는 잎(D1.5.1.6, D1.5.2.6, D1.5.3.6, D1.5.4.1, .2, .5, .6, D1.5.5.2)은 건너뛰어요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../../../docs/apps/sound/library.js";
import * as P from "../../../docs/apps/sound/presets.js";
import * as T from "../../../docs/apps/sound/tone.js";
import * as E from "../../../docs/apps/sound/edit.js";
import { render, isAudible, pitchAt } from "../../../docs/apps/sound/synth.js";
import { freqOf } from "./helpers.mjs";

const NAMES = ["coin", "jump", "hit", "boom", "laser", "powerup", "click"];
const sound = () => P.generate("coin", 3);
const save = (lib, name, s = sound()) => L.saveEffect(lib, name, s);

// ── D1.5.1 기본 일곱 소리
test("D1.5.1.1 일곱 소리 — 모두 들림", () => {
  assert.deepEqual(P.BUILTINS.map((b) => b.name), NAMES);
  for (const n of NAMES) assert.ok(isAudible(P.bakeBuiltin(n)), n);
});

test("D1.5.1.2 복사본 — 효과음 +1, 손잡이로 열림", () => {
  const r = L.copyBuiltin(L.newLibrary(), "coin");
  assert.equal(r.lib.effects.length, 1);
  assert.equal(r.effect.name, "coin_내것");
  assert.equal(r.notice, "비슷하게 옮겼어요");
  assert.equal(E.current(E.turn(E.openEditor(r.effect), "pitch", 500)).params.pitch, 500);
  assert.equal(L.copyBuiltin(r.lib, "coin").effect.name, "coin_내것_2");
});

test("D1.5.1.3 기본 안 바뀜 — 복사본을 고쳐도 coin 이 같음", () => {
  const before = P.bakeBuiltin("coin");
  const r = L.copyBuiltin(L.newLibrary(), "coin");
  const lib = L.updateEffect(r.lib, r.effect.id, { params: { ...r.effect.params, pitch: 100 } });
  const found = L.resolveSound(lib, "coin");
  assert.equal(found.kind, "builtin");
  assert.deepEqual(P.bakeBuiltin("coin"), before);
});

test("D1.5.1.4 바꾸기 막음 — 기본 소리 값은 얼려 둠", () => {
  const b = P.builtinByName("coin");
  assert.throws(() => { b.params.pitch = 1; }, TypeError);
  assert.equal(P.BUILTIN_LOCKED, "기본 소리는 바꿀 수 없어요. 복사해서 고쳐 보세요");
});

test("D1.5.1.5 우리말 이름 — 일곱 칸 모두 두 이름", () => {
  const labels = L.builtinLabels();
  assert.equal(labels.length, 7);
  for (const l of labels) assert.match(l, /^[a-z]+ [가-힣 ]+$/);
});

// ── D1.5.2 이름으로 부르기
test("D1.5.2.1 찾는 차례 — 소리 이름(D5)이 먼저", () => {
  const r = save(L.newLibrary(), "발소리");
  const lib = { ...r.lib, events: [{ name: "발소리", sounds: [], pick: "random", avoidRepeat: 1 }] };
  assert.equal(L.resolveSound(lib, "발소리").kind, "event");
});

test("D1.5.2.2 내 것이 기본보다 먼저", () => {
  const r = save(L.newLibrary(), "jump");
  assert.equal(r.notice, "내 소리가 먼저 나요");
  assert.equal(L.resolveSound(r.lib, "jump").effect.id, r.effect.id);
});

test("D1.5.2.3 이름 겹침 — 저장이 막힘", () => {
  const a = save(L.newLibrary(), "점프음");
  const b = save(a.lib, "점프음");
  assert.equal(b.ok, false);
  assert.equal(b.notice, "같은 이름의 소리가 있어요");
  assert.equal(b.lib, a.lib);
});

test("D1.5.2.4 빈칸 — 저장 못 함", () => {
  assert.equal(save(L.newLibrary(), "내 점프").notice, L.SPACE_NOTICE);
  assert.equal(save(L.newLibrary(), "").ok, false);
  assert.equal(save(L.newLibrary(), "가".repeat(65)).ok, false);
  assert.equal(save(L.newLibrary(), "a.b.c.d.e").ok, false);
  assert.equal(save(L.newLibrary(), "영웅A.무기.쏘기").ok, true);
});

test("D1.5.2.5 바꾼 뒤 별명 — 옛 이름을 불러도 남", () => {
  const a = save(L.newLibrary(), "내점프");
  const r = L.renameEffect(a.lib, a.effect.id, "높은점프");
  assert.equal(L.resolveSound(r.lib, "내점프").effect.name, "높은점프");
  assert.equal(L.resolveSound(r.lib, "높은점프").effect.name, "높은점프");
});

test("D1.5.2.7 파일 주소 — 주소를 주면 파일", () => {
  assert.deepEqual(L.resolveSound(L.newLibrary(), "sounds/a.wav"), { kind: "file", url: "sounds/a.wav" });
  assert.equal(L.resolveSound(L.newLibrary(), "없음").notice, "없는 소리: 없음");
});

// ── D1.5.3 tone 가져오기
test("D1.5.3.1 같은 소리 — 높이·길이(±5ms)", () => {
  const r = T.importTone('game.tone(440, 0.2, "square", 0.5)');
  const s = render(r.sound.params, r.sound.seed);
  assert.ok(Math.abs(s.length / 48000 - 0.2) <= 0.005);
  assert.ok(Math.abs(freqOf(s, 0.01, 0.15) - 440) < 4);
  assert.equal(r.sound.params.volume, 50);
  assert.equal(r.notice, null);
});

test("D1.5.3.2 끝 높이 — 880이면 올라감", () => {
  const { sound: s } = T.importTone('game.tone(440, 0.5, "sine", 0.5, 660)');
  assert.ok(Math.abs(pitchAt(s.params, 0.5) - 660) < 1);
  const up = T.importTone('game.tone(440, 0.2, "square", 0.5, 880)').sound.params;
  assert.ok(pitchAt(up, 0.19) > 500);
});

test("D1.5.3.3 빠진 값 — 두 값만 써도 읽음", () => {
  assert.deepEqual(T.parseTone("game.tone(440, 0.2)"), { freq: 440, seconds: 0.2, wave: "square", volume: 0.3, to: null });
  assert.equal(T.parseTone('game::tone(440, 0.2, "sine");').wave, "sine");
  assert.equal(T.parseTone('tone(440, wave="triangle")').wave, "triangle");
});

test("D1.5.3.4 변수 줄 — 안내, 만들지 않음", () => {
  for (const line of ["game.tone(freq, 0.2)", "game.tone(440 + 1, 0.2)", "game.tone()", "print(1)", "game.tone(440, 0.2, noise)"]) {
    const r = T.importTone(line);
    assert.equal(r.ok, false, line);
    assert.equal(r.sound, undefined);
    assert.equal(r.notice, T.TONE_FAIL);
  }
});

test("D1.5.3.5 범위 밖 — 끝값 + 알림", () => {
  const r = T.importTone("game.tone(9000, 5)");
  assert.equal(r.sound.params.pitch, 4000);
  assert.equal(r.sound.params.decay, 2);
  assert.equal(r.notice, T.TONE_CLAMPED);
});

// ── D1.5.4 코드 복사
test("D1.5.4.3 게임 말 기본 — C++ 게임에서 C++가 먼저", () => {
  assert.deepEqual(T.copyMenu("내점프", "cpp").items.map((i) => i.line), ['game::sound("내점프");', 'game.sound("내점프")']);
  assert.equal(T.copyMenu("내점프").items[0].lang, "python");
});

test("D1.5.4.4 저장 전 — 꺼짐", () => {
  assert.equal(T.copyMenu(null).enabled, false);
});

// ── D1.5.5 구워 두기
const many = (n) => {
  let lib = L.newLibrary();
  for (let i = 0; i < n; i++) lib = save(lib, `소리_${i}`, P.generate(P.CATEGORIES[i % 11].id, i)).lib;
  return lib;
};

test("D1.5.5.1 1초 준비 — 200개", () => {
  const lib = many(200);
  const t = performance.now();
  L.createBank().prepare(lib);
  assert.ok(performance.now() - t < 1000);
});

test("D1.5.5.3 값만 원본 — 저장한 글에 손잡이 값", () => {
  const e = JSON.parse(L.serialize(many(1))).effects[0];
  assert.equal(typeof e.params.pitch, "number");
  assert.equal(e.samples, undefined);
});

test("D1.5.5.4 바꿔 끼우기 — 고치면 다음 부름부터 새 소리", () => {
  let lib = many(1);
  const bank = L.createBank().prepare(lib);
  const before = bank.get(lib, "소리_0");
  assert.equal(bank.get(lib, "소리_0"), before);
  lib = L.updateEffect(lib, lib.effects[0].id, { params: { ...lib.effects[0].params, pitch: 200 } });
  const after = bank.get(lib, "소리_0");
  assert.notDeepEqual(after, before);
  assert.equal(bank.bytes, after.length * 2);
});

test("D1.5.5.5 준비 전 부름 — 바로 구워서 냄", () => {
  const lib = many(1);
  assert.ok(isAudible(L.createBank().get(lib, "소리_0")));
});

test("D1.5.5.6 10MB 넘음 — 알림, 그래도 소리는 남", () => {
  const lib = many(3);
  const bank = L.createBank(1000).prepare(lib);
  assert.equal(bank.notice, L.BANK_FULL);
  assert.ok(bank.bytes <= 1000);
  assert.ok(isAudible(bank.get(lib, "소리_2")));
});
