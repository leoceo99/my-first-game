// D1.4 층 섞기 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/D-sound/D1.4.md
// 게임·D2·화면이 있어야 하는 잎(D1.4.3.4, D1.4.4.6)은 그것을 만든 뒤 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as Y from "../../../docs/apps/sound/layers.js";
import * as L from "../../../docs/apps/sound/library.js";
import * as H from "../../../docs/apps/art/history.js";
import { generate, CATEGORIES } from "../../../docs/apps/sound/presets.js";
import { newParams } from "../../../docs/apps/sound/params.js";
import { render, truePeak, dbToLinear, SAMPLE_RATE } from "../../../docs/apps/sound/synth.js";
import { toInt16 } from "../../../docs/apps/sound/wav.js";
import { freqOf } from "./helpers.mjs";

const tone = { params: newParams({ wave: "sine", pitch: 400, sustain: 0.2, decay: 0, volume: 40 }), seed: 1 };
const one = [Y.newLayer(tone, "음")];
const two = Y.addLayer(one, generate("hit", 2), "맞음");
const id = (layers, i) => layers[i].id;
const mix = (layers, o) => Y.mixLayers(layers, o).samples;
const wavSamples = (wav) => Array.from({ length: (wav.length - 44) / 2 }, (_, i) => new DataView(wav.buffer).getInt16(44 + i * 2, true));

// ── D1.4.1 층 더하기
test("D1.4.1.1 층 더하기 — 줄 +1, 합친 파형 바뀜", () => {
  assert.equal(two.length, 2);
  assert.notDeepEqual(mix(two), mix(one));
});

test("D1.4.1.2 4층 한계", () => {
  let ls = two;
  while (Y.canAdd(ls)) ls = Y.addLayer(ls, tone);
  assert.equal(ls.length, 4);
  assert.equal(Y.addLayer(ls, tone), ls);
});

test("D1.4.1.3 사본 — 원본을 지워도 합친 소리가 같음", () => {
  const r = L.saveEffect(L.newLibrary(), "원본", generate("coin", 1));
  const ls = Y.addLayer(one, r.effect);
  const before = mix(ls);
  const lib = L.deleteEffect(r.lib, r.effect.id);
  r.effect.params.pitch = 100;
  assert.equal(lib.effects.length, 0);
  assert.deepEqual(mix(ls), before);
});

test("D1.4.1.4 마지막 층 — 뺄 수 없음", () => {
  assert.equal(Y.canRemove(one), false);
  assert.equal(Y.removeLayer(one, id(one, 0)), one);
});

test("D1.4.1.5 빼기 되돌리기", () => {
  const h = H.record(H.newHistory(two), Y.removeLayer(two, id(two, 1)));
  assert.equal(h.present.length, 1);
  assert.equal(H.undo(h).present, two);
});

test("D1.4.1.6 틀에서 고르기 — 새 값이 층으로", () => {
  const a = generate("jump", 1);
  const b = generate("jump", 2);
  const ls = Y.addLayer(Y.addLayer(one, a), b);
  assert.deepEqual(ls[1].params, a.params);
  assert.notDeepEqual(ls[1].params, ls[2].params);
});

// ── D1.4.2 층 값
test("D1.4.2.1 늦춤 — 80ms 뒤 시작", () => {
  const s = mix(Y.setLayer(one, id(one, 0), { delay: 80 }));
  const at = 0.08 * SAMPLE_RATE;
  assert.ok(s.subarray(0, at).every((v) => v === 0));
  assert.ok(s.subarray(at, at + 200).some((v) => v !== 0));
});

test("D1.4.2.2 높이 — +12면 한 옥타브 위", () => {
  const s = mix(Y.setLayer(one, id(one, 0), { pitch: 12 }));
  assert.ok(Math.abs(freqOf(s, 0.01, 0.19) - 800) < 8);
});

test("D1.4.2.3 끄기 — 끈 층은 구운 파일에 없음", () => {
  const off = Y.setLayer(two, id(two, 1), { on: false });
  assert.deepEqual(Y.bake(off).wav, Y.bake(one).wav);
});

test("D1.4.2.4 혼자 — 그 층만 들리고 저장은 전체", () => {
  const solo = Y.setLayer(two, id(two, 0), { solo: true });
  assert.deepEqual(mix(solo, { solo: true }), mix(one));
  assert.deepEqual(Y.bake(solo).wav, Y.bake(two).wav);
});

test("D1.4.2.5 늦춤 끝값 — 1500은 1000, 10ms 단위", () => {
  assert.equal(Y.setLayer(one, id(one, 0), { delay: 1500 })[0].delay, 1000);
  assert.equal(Y.setLayer(one, id(one, 0), { delay: 84 })[0].delay, 80);
});

test("D1.4.2.6 모두 끔 — 문구, 저장 안 됨", () => {
  const off = two.map((l) => ({ ...l, on: false }));
  assert.deepEqual(Y.bake(off), { ok: false, notice: "들리는 층이 없어요" });
});

// ── D1.4.3 한 소리로 저장
test("D1.4.3.1 미리 듣기와 같음 — 구운 파일의 표본", () => {
  const ls = Y.setLayer(two, id(two, 1), { delay: 50, gain: 60 });
  assert.deepEqual(Int16Array.from(wavSamples(Y.bake(ls).wav)), Int16Array.from(mix(ls), toInt16));
});

test("D1.4.3.2 최고값 — 4층 조합 모두 -1 dBTP 아래", () => {
  const ceiling = dbToLinear(-1);
  for (let n = 0; n < 30; n++) {
    let ls = [Y.newLayer(generate(CATEGORIES[n % 11].id, n), "0")];
    for (let i = 1; i < 4; i++) ls = Y.addLayer(ls, generate(CATEGORIES[(n + i * 3) % 11].id, n + i), String(i));
    ls = ls.map((l) => ({ ...l, params: { ...l.params, volume: 100 } }));
    assert.ok(truePeak(mix(ls)) <= ceiling, `조합 ${n}`);
  }
});

test("D1.4.3.3 층 유지 — 다시 열면 층 수·값 같음", () => {
  const ls = Y.setLayer(two, id(two, 1), { delay: 80, pitch: -5, gain: 60 });
  const r = L.saveEffect(L.newLibrary(), "타격_01", { ...generate("hit", 2), layers: ls });
  assert.deepEqual(L.deserialize(L.serialize(r.lib)).effects[0].layers, ls);
});

test("D1.4.3.5 길이 — 늦춤 1000ms + 3초 층이면 4초", () => {
  const long = [Y.newLayer({ params: newParams({ sustain: 2, decay: 1 }), seed: 1 }, "긴")];
  assert.equal(Y.bake(Y.setLayer(long, id(long, 0), { delay: 1000 })).seconds, 4);
});

test("D1.4.3.6 낮춤 알림 — 넘칠 때만", () => {
  assert.equal(Y.bake(one).notice, null);
  const loud = Y.newLayer({ params: newParams({ volume: 100 }), seed: 1 }, "큰");
  assert.equal(Y.bake([loud, { ...loud, id: "y2" }]).notice, "합친 소리가 커서 조금 낮췄어요");
});

// ── D1.4.4 D2로 넘기기 (사본 만들기까지)
const saved = L.saveEffect(L.newLibrary(), "타격", { ...generate("hit", 2), layers: two });
const copy = () => L.handoffCopy(saved.lib, saved.effect.id);

test("D1.4.4.1 사본 — 같은 파형", () => {
  assert.deepEqual(copy().samples, mix(two));
});

test("D1.4.4.2 원본 유지 — 사본을 잘라도 원래 효과음이 같음", () => {
  const before = L.serialize(saved.lib);
  copy().samples.fill(0);
  assert.equal(L.serialize(saved.lib), before);
  assert.deepEqual(copy().samples, mix(two));
});

test("D1.4.4.3 이름 — _다듬기", () => {
  assert.equal(copy().name, "타격_다듬기");
});

test("D1.4.4.4 번호 — 두 번 넘기면 둘째에 번호", () => {
  assert.equal(L.handoffCopy(saved.lib, saved.effect.id, ["타격_다듬기"]).name, "타격_다듬기_2");
});

test("D1.4.4.5 저장 먼저 — 저장 안 한 소리는 이름부터", () => {
  assert.deepEqual(L.handoffCopy(saved.lib, null), { ok: false, askName: true });
});

test("D1.4 층 글 왕복 — 4층도 층마다 한 줄, 잘리면 안내", async () => {
  const { toText, fromText } = await import("../../../docs/apps/sound/text.js");
  let ls = Y.addLayer(Y.addLayer(two, tone), tone);
  ls = Y.setLayer(ls, id(ls, 2), { delay: 120, pitch: -5, gain: 40, on: false });
  const text = toText({ category: "hit", layers: ls });
  assert.equal(text.split("\n").length, 4);
  const r = fromText(text);
  assert.deepEqual(mix(r.sound.layers), mix(ls));
  assert.equal(fromText(text.split("\n").slice(0, 2).join("\n")).ok, false);
});
