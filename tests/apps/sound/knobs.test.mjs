// D1.3 손잡이 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/D-sound/D1.3.md
// 화면·소리 장치가 있어야 하는 잎(D1.3.1.6, D1.3.2.7, D1.3.3.4~.6)은 화면을 만든 뒤 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../../docs/apps/sound/params.js";
import * as E from "../../../docs/apps/sound/edit.js";
import { render, peak, rms, truePeak, isClipping, isAudible, silentWarning, dbToLinear } from "../../../docs/apps/sound/synth.js";
import { encodeWAV } from "../../../docs/apps/sound/wav.js";
import { band, freqOf } from "./helpers.mjs";

const flat = (patch) => P.newParams({ wave: "sine", sustain: 0.3, decay: 0, volume: 50, ...patch });
const valid = (s) => s.every((v) => Number.isFinite(v) && Math.abs(v) < 4);
const sound = { params: flat({}), seed: 1 };

// ── D1.3.1 소리 모양
test("D1.3.1.1 다섯 모양 — 파형이 서로 다름", () => {
  const all = P.WAVE_IDS.map((wave) => render(flat({ wave })).join());
  assert.equal(new Set(all).size, 5);
});

test("D1.3.1.2 다른 값 유지 — 모양을 바꿔도 길이·높이 같음", () => {
  const a = flat({ pitch: 700 });
  const b = P.setKnob(a, "wave", "sawtooth");
  assert.deepEqual({ ...b, wave: a.wave }, a);
  assert.equal(render(b).length, render(a).length);
});

test("D1.3.1.3 글 이름 — 모든 모양에 글", () => {
  assert.deepEqual(P.WAVES.map((w) => w.label), ["네모", "톱니", "세모", "둥근", "잡음"]);
});

test("D1.3.1.4 네모 폭 — 10%와 50%가 다른 파형", () => {
  const at = (duty) => render(flat({ wave: "square", duty }));
  assert.notDeepEqual(at(0.1), at(0.5));
});

test("D1.3.1.5 잡음 때 이름 — 높이 칸이 거칠기", () => {
  assert.equal(P.knobLabel("pitch", flat({ wave: "noise" })), "거칠기");
  assert.equal(P.knobLabel("pitch", flat({})), "높이");
});

// ── D1.3.2 높이
test("D1.3.2.1 높이 범위 — 양 끝에서 오류 없이 소리", () => {
  for (const wave of P.WAVE_IDS) {
    for (const pitch of [30, 4000]) {
      const s = render(flat({ wave, pitch }));
      assert.ok(valid(s) && isAudible(s), `${wave} ${pitch}`);
    }
  }
});

test("D1.3.2.2 미끄러짐 방향 — 올리면 끝 음이 시작보다 높음", () => {
  const up = render(flat({ pitch: 300, slide: 24 }));
  const down = render(flat({ pitch: 600, slide: -24 }));
  assert.ok(freqOf(up, 0.2, 0.29) > freqOf(up, 0.01, 0.1) * 1.2);
  assert.ok(freqOf(down, 0.2, 0.29) < freqOf(down, 0.01, 0.1) / 1.2);
});

test("D1.3.2.3 뛰기 — 0.1초 뒤 +12면 한 옥타브 위", () => {
  const s = render(flat({ pitch: 400, jumpTime: 0.1, jumpSemis: 12 }));
  assert.ok(Math.abs(freqOf(s, 0.01, 0.099) - 400) < 4);
  assert.ok(Math.abs(freqOf(s, 0.101, 0.29) - 800) < 8);
});

test("D1.3.2.4 떨림 0 — 깊이 0이면 빠르기를 바꿔도 같음", () => {
  assert.deepEqual(render(flat({ vibRate: 1 })), render(flat({ vibRate: 30 })));
  assert.notDeepEqual(render(flat({ vibDepth: 1 })), render(flat({})));
});

test("D1.3.2.5 기본값 — 틀의 처음 값으로", () => {
  let ed = E.openEditor(sound);
  ed = E.reset(E.turn(ed, "pitch", 900), "pitch");
  assert.equal(E.current(ed).params.pitch, sound.params.pitch);
});

test("D1.3.2.6 글자 입력 — 잘못 쓰면 앞 값", () => {
  const p = flat({});
  for (const bad of ["abc", "", " ", "12a", "NaN", "Infinity"]) assert.equal(P.parseKnobInput(p, "pitch", bad), p);
  assert.equal(P.parseKnobInput(p, "pitch", " 880 ").pitch, 880);
  assert.equal(P.parseKnobInput(p, "pitch", "9").pitch, 30);
});

// ── D1.3.3 크기
test("D1.3.3.1 점 끌기 — 꼬리를 늘리면 길어짐", () => {
  const a = flat({ decay: 0.2 });
  const b = P.setKnob(a, "decay", 0.7);
  assert.equal(render(b).length - render(a).length, 24000);
});

test("D1.3.3.2 3초 한계 — 더 끌어도 3초", () => {
  const p = P.setKnob(flat({ attack: 1, sustain: 1.5 }), "decay", 2);
  assert.equal(p.decay, 0.5);
  assert.equal(render(p).length, 3 * 48000);
  assert.equal(P.lengthOf(P.newParams({ attack: 1, sustain: 2, decay: 2 })), 3);
});

test("D1.3.3.3 최소 길이 — 모두 0이면 0.02초", () => {
  assert.equal(P.lengthOf(P.newParams({ attack: 0, sustain: 0, decay: 0 })), 0.02);
  let p = flat({ attack: 0, decay: 0 });
  p = P.setKnob(p, "sustain", 0);
  assert.equal(P.lengthOf(p), 0.02);
  assert.equal(render(p).length, 960);
});

// ── D1.3.4 걸러내기
const noisy = (patch) => render(flat({ wave: "noise", pitch: 4000, ...patch }), 3);

test("D1.3.4.1 먹먹함 — 1000Hz 위 세기가 줄어듦", () => {
  const high = (v) => band(noisy({ lowpass: v }), 1500, 12000, 250);
  assert.ok(high(100) < high(50) && high(50) < high(0));
});

test("D1.3.4.2 얇게 — 200Hz 아래 세기가 줄어듦", () => {
  const low = (v) => band(noisy({ highpass: v }), 40, 200, 10);
  assert.ok(low(100) < low(50) * 0.5 && low(50) < low(0));
});

test("D1.3.4.3 잡음 0 — 잡음 없는 원래 소리", () => {
  assert.deepEqual(render(flat({ noise: 0 }), 1), render(flat({ noise: 0 }), 2));
});

test("D1.3.4.4 잡음 100 — 잡음만", () => {
  const a = render(flat({ noise: 100, pitch: 200, wave: "sine" }), 5);
  assert.deepEqual(render(flat({ noise: 100, pitch: 900, wave: "square" }), 5), a);
});

test("D1.3.4.5 빈 소리 경고 — 둘 다 100이면 문구", () => {
  assert.equal(silentWarning(render(flat({ pitch: 700, lowpass: 100, highpass: 100 }))), "들리는 소리가 없어요");
  assert.equal(silentWarning(render(flat({ pitch: 700 }))), null);
});

test("D1.3.4.6 양 끝 — 0과 100에서 튐·오류 없음", () => {
  for (const wave of P.WAVE_IDS) {
    for (const lowpass of [0, 100]) {
      for (const highpass of [0, 100]) {
        const s = render(flat({ wave, lowpass, highpass, noise: lowpass, volume: 100 }));
        assert.ok(valid(s));
        assert.ok(s[0] === 0 && Math.abs(s.at(-1)) < 1e-6);
      }
    }
  }
});

// ── D1.3.5 되돌리기·견주기
test("D1.3.5.1 한 끌기 한 걸음", () => {
  let ed = E.startDrag(E.openEditor(sound));
  for (let v = 500; v < 900; v += 20) ed = E.turn(ed, "pitch", v);
  ed = E.undoEdit(E.stopDrag(ed));
  assert.equal(E.current(ed).params.pitch, sound.params.pitch);
  assert.equal(E.canUndo(ed), false);
});

test("D1.3.5.2 100번 — 101번째 앞은 못 감", () => {
  let ed = E.openEditor(sound);
  for (let i = 1; i <= 101; i++) ed = E.turn(ed, "pitch", 500 + i);
  let n = 0;
  while (E.canUndo(ed)) { ed = E.undoEdit(ed); n++; }
  assert.equal(n, 100);
  assert.equal(E.current(ed).params.pitch, 501);
});

test("D1.3.5.3 바꾸기 전 — 누르면 옛 소리, 떼면 지금 값", () => {
  const ed = E.turn(E.openEditor(sound), "pitch", 900);
  assert.equal(E.compareSound(ed, true).params.pitch, 440);
  assert.equal(E.compareSound(ed, false).params.pitch, 900);
  assert.equal(E.compareSound(E.markNamed(ed), true).params.pitch, 900);
});

const loud = P.newParams({ wave: "square", pitch: 300, highpass: 60, volume: 100 });

test("D1.3.5.4 깨짐 표시 — 최고값을 넘으면", () => {
  assert.ok(peak(render(loud)) > 1);
  assert.ok(isClipping(render(loud)));
  assert.ok(!isClipping(render(flat({}))));
});

test("D1.3.5.5 크기 맞추기 — 최고 -1 dBTP 아래", () => {
  const ed = E.fit(E.openEditor({ params: loud, seed: 1 }));
  assert.ok(truePeak(render(E.current(ed).params)) <= dbToLinear(-1));
  assert.ok(rms(render(E.current(ed).params)) > 0);
  assert.equal(encodeWAV(render(E.current(ed).params)).length, 44 + render(loud).length * 2);
});

test("D1.3.5.6 꺼짐 — 바꾼 게 없으면 되돌리기 꺼짐", () => {
  const ed = E.openEditor(sound);
  assert.equal(E.canUndo(ed), false);
  assert.equal(E.canUndo(E.turn(ed, "pitch", sound.params.pitch)), false);
  assert.equal(E.canRedo(E.undoEdit(E.turn(ed, "pitch", 900))), true);
});
