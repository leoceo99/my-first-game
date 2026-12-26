// C2.7 묶기 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/C-art/C2.7.md
// C6.6 판정 상자 화면이 있어야 하는 잎(C2.7.4.3)은 나중에 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../docs/apps/art/sheet.js";
import { solid, pixel } from "./helpers.mjs";

const COLORS = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255]];
const framesOf = (n, w = 8, h = 8) => Array.from({ length: n }, (_, i) => ({
  name: `장 ${i}`, image: solid(w, h, COLORS[i % 3]), duration: 100 + i * 10, pivot: { x: w / 2, y: h - 1 }, slices: {},
}));
const overlap = (a, b) => a.sheet === b.sheet && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const TAGS = [{ name: "걷기", from: 0, to: 2, dir: "pingpong", repeat: 2 }];
/** 시트 JSON과 PNG(푼 RGBA). */
function exported(frames = framesOf(4), tags = TAGS) {
  const packed = S.packSheet(frames);
  return { packed, png: packed.sheets[0], ...S.toSheetJSON(packed, tags) };
}

// ── C2.7.1 시트 만들기
test("C2.7.1.1 만들기 — 모든 장이 겹치지 않고 들어감", () => {
  const p = S.packSheet(framesOf(24));
  assert.equal(p.frames.length, 24);
  for (const [i, a] of p.frames.entries()) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= p.sheets[0].width && a.y + a.h <= p.sheets[0].height);
    for (const b of p.frames.slice(i + 1)) assert.ok(!overlap(a, b));
    assert.deepEqual(pixel(p.sheets[0], a.x, a.y), COLORS[i % 3]);
  }
  assert.match(p.message, /시트를 만들었어요 \(\d+×\d+, 장 24개\)/);
});

test("C2.7.1.2 번짐 막기 — 확대해도 옆 장 색이 안 섞임", () => {
  const p = S.packSheet(framesOf(6), { padding: 0 });
  p.frames.forEach((f, i) => {
    for (let y = -1; y <= f.h; y++) for (let x = -1; x <= f.w; x++) assert.deepEqual(pixel(p.sheets[0], f.x + x, f.y + y), COLORS[i % 3]);
  });
});

test("C2.7.1.3 2의 배수 — 켜면 가로·세로가 2의 거듭제곱", () => {
  const { width, height } = S.packSheet(framesOf(5, 9, 7), { pow2: true }).sheets[0];
  for (const n of [width, height]) assert.equal(n & (n - 1), 0);
});

test("C2.7.1.4 나누기 — 4096을 넘으면 시트 2장", () => {
  const image = { width: 2000, height: 2000, data: new Uint8ClampedArray(16000000) };
  const p = S.packSheet(Array.from({ length: 5 }, () => ({ image, duration: 100 })));
  assert.equal(p.sheets.length, 2);
  assert.ok(p.sheets.every((s) => s.width <= 4096 && s.height <= 4096));
  assert.deepEqual(p.frames.map((f) => f.sheet), [0, 0, 0, 0, 1]);
  assert.match(p.message, /2장으로 나눴어요/);
  assert.equal(S.packSheet(framesOf(1025, 1, 1)).ok, false);
});

test("C2.7.1.5 다시 만들기 — 그림을 고치면 저장 때 새로 묶임", () => {
  const frames = framesOf(3);
  const sheet = S.packSheet(frames);
  assert.equal(S.rebuildIfChanged(sheet, frames), sheet);
  const edited = [{ ...frames[0], image: solid(8, 8, [1, 2, 3, 255]) }, ...frames.slice(1)];
  const next = S.rebuildIfChanged(sheet, edited);
  assert.notEqual(next, sheet);
  assert.deepEqual(pixel(next.sheets[0], next.frames[0].x, next.frames[0].y), [1, 2, 3, 255]);
});

// ── C2.7.2 이름표
test("C2.7.2.1 Aseprite 모양 — 같은 칸 이름으로 읽힘", () => {
  const { json } = exported();
  assert.deepEqual(Object.keys(json), ["frames", "meta"]);
  for (const k of ["filename", "frame", "rotated", "trimmed", "spriteSourceSize", "sourceSize", "duration"]) assert.ok(k in json.frames[0], k);
  assert.deepEqual(Object.keys(json.frames[0].frame), ["x", "y", "w", "h"]);
  for (const k of ["image", "size", "frameTags", "slices"]) assert.ok(k in json.meta, k);
});

test("C2.7.2.2 시간 — 장 시간이 JSON과 같음", () => {
  assert.deepEqual(exported().json.frames.map((f) => f.duration), [100, 110, 120, 130]);
});

test("C2.7.2.3 태그 — 구간·방향·반복이 들어감", () => {
  assert.deepEqual(exported().json.meta.frameTags, [{ name: "걷기", from: 0, to: 2, direction: "pingpong", repeat: "2" }]);
});

test("C2.7.2.4 이름 겹침 — 번호가 붙음", () => {
  const r = exported(framesOf(2), [{ name: "걷기", from: 0, to: 0 }, { name: "걷기", from: 1, to: 1 }, { name: "왼 팔!", from: 0, to: 1 }]);
  assert.deepEqual(r.json.meta.frameTags.map((t) => t.name), ["걷기", "걷기_2", "왼_팔_"]);
  assert.ok(r.notices.includes("같은 태그 이름이 있어 번호를 붙였어요"));
});

test("C2.7.2.5 게임 — play(\"걷기\")가 그 장들을 돌림", () => {
  const { json, png } = exported();
  const p = S.playSheet(S.importSheet(JSON.stringify(json), png).asset, "걷기");
  assert.deepEqual(p.sequence, [0, 1, 2, 1]);
  assert.equal(p.at(100).index, 1);
});

// ── C2.7.3 가져오기
test("C2.7.3.1 해시 — 예제를 가져와 장 수가 같음", () => {
  const { json, png } = exported();
  const hash = { ...json, frames: Object.fromEntries(json.frames.map(({ filename, ...f }) => [filename, f])) };
  const r = S.importSheet(JSON.stringify(hash), png);
  assert.equal(r.asset.frames.length, 4);
});

test("C2.7.3.2 배열 — 배열 꼴도 같은 결과", () => {
  const { json, png } = exported();
  const hash = { ...json, frames: Object.fromEntries(json.frames.map(({ filename, ...f }) => [filename, f])) };
  const a = S.importSheet(JSON.stringify(json), png);
  assert.deepEqual(a.asset, S.importSheet(JSON.stringify(hash), png).asset);
  assert.deepEqual(a.asset.frames[1].image.data, framesOf(4)[1].image.data);
});

test("C2.7.3.3 태그·조각 — 이름이 그대로", () => {
  const frames = framesOf(3);
  frames[1].slices = { 손: { x: 1, y: 2, w: 1, h: 1 } };
  const { json, png } = exported(frames);
  const { asset } = S.importSheet(JSON.stringify(json), png);
  assert.deepEqual(asset.tags.map((t) => t.name), ["걷기"]);
  assert.deepEqual(asset.sliceNames, ["손"]);
  assert.deepEqual(asset.frames[1].slices.손, { x: 1, y: 2, w: 1, h: 1 });
});

test("C2.7.3.4 PNG 없음 — 안내가 뜸", () => {
  assert.equal(S.importSheet(JSON.stringify(exported().json), null).reason, "짝이 되는 PNG도 함께 놓아 주세요");
});

test("C2.7.3.5 깨진 파일 — 자산이 안 생김", () => {
  const { json, png } = exported();
  for (const text of ["{\"frames\": [", "{}", "null"]) assert.equal(S.importSheet(text, png).asset, null);
  const small = S.importSheet(JSON.stringify(json), solid(4, 4));
  assert.equal(small.asset, null);
  assert.equal(small.reason, "그림과 이름표가 안 맞아요");
});

test("C2.7.3.6 모르는 칸 — 목록에 보이고 가져와짐", () => {
  const { json, png } = exported();
  json.meta.새칸 = 1;
  const r = S.importSheet(JSON.stringify(json), png);
  assert.equal(r.ok, true);
  assert.deepEqual(r.unknown, ["새칸"]);
});

// ── C2.7.4 조각 상자
const SIZE = { w: 8, h: 8 };

test("C2.7.4.1 놓기 — 조각이 JSON에 들어감", () => {
  const r = S.setSlice(framesOf(2), "주먹", { x: 7, y: -3, w: 3, h: 2 }, 0, SIZE);
  const { json } = S.toSheetJSON(S.packSheet(r.frames), [], { kinds: { 주먹: "hit" } });
  const [slice] = json.meta.slices;
  assert.deepEqual([slice.name, slice.data, slice.color], ["주먹", "hit", "#ff1744"]);
  assert.deepEqual(slice.keys[0].bounds, { x: 5, y: 0, w: 3, h: 2 }); // 장 안으로
  let frames = framesOf(1);
  for (let i = 0; i < 32; i++) frames = S.setSlice(frames, `s${i}`, { x: 0, y: 0 }, 0, SIZE).frames;
  assert.equal(S.setSlice(frames, "넘침", { x: 0, y: 0 }, 0, SIZE).ok, false);
});

test("C2.7.4.2 장마다 — 3번 장에서 옮기면 3번부터 그 자리(이전 장은 그대로)", () => {
  let frames = S.setSlice(framesOf(5), "손", { x: 1, y: 1 }, 0, SIZE).frames;
  frames = S.setSlice(frames, "손", { x: 4, y: 1 }, 2, SIZE).frames;
  assert.deepEqual(frames.map((f) => f.slices.손.x), [1, 1, 4, 4, 4]);
});

test("C2.7.4.4 소켓 — 그 점에 무기가 붙어 따라감", () => {
  let frames = S.setSlice(framesOf(2), "손", { x: 6, y: 3 }, 0, SIZE).frames;
  frames = S.setSlice(frames, "손", { x: 2, y: 3 }, 1, SIZE).frames;
  const pos = { x: 100, y: 100 };
  assert.deepEqual(S.socketPosition(frames[0], "손", pos), { x: 102, y: 96 });
  assert.deepEqual(S.socketPosition(frames[1], "손", pos), { x: 98, y: 96 });
  assert.equal(S.socketPosition(frames[0], "발", pos), null);
});

test("C2.7.4.5 색·글 — 종류가 색과 글자로 함께 보임", () => {
  const badges = ["hurt", "hit", "socket"].map(S.sliceBadge);
  assert.deepEqual(badges.map((b) => b.label), ["맞는 곳", "때리는 곳", "소켓 점"]);
  assert.equal(new Set(badges.map((b) => b.color)).size, 3);
});

// ── C2.7.5 크기 확인
test("C2.7.5.1 메모리 계산 — 1024×1024 → 4MB", () => {
  assert.equal(S.megabytes(S.memoryBytes(1024, 1024)), "4.0MB");
});

test("C2.7.5.2 신호등 — 예산 81%면 주의", () => {
  assert.equal(S.budgetLight(81, 100).text, "주의");
  assert.equal(S.budgetLight(80, 100).text, "좋음");
  assert.equal(S.budgetLight(101, 100).text, "넘음");
});

test("C2.7.5.3 글자 함께 — 색 옆에 글이 있음", () => {
  for (const b of [10, 90, 200]) {
    const r = S.budgetLight(b, 100);
    assert.ok(r.color && r.text);
  }
});

const padded = () => framesOf(4, 64, 64).map((f) => {
  const data = new Uint8ClampedArray(64 * 64 * 4);
  for (let y = 40; y < 64; y++) for (let x = 20; x < 44; x++) data.set([9, 9, 9, 255], (y * 64 + x) * 4);
  return { ...f, image: { ...f.image, data } };
});

test("C2.7.5.4 줄이기 — 원본 장 그림이 그대로", () => {
  const frames = padded();
  const before = frames.map((f) => [...f.image.data]);
  const small = S.trimFrames(frames);
  assert.deepEqual([small[0].image.width, small[0].image.height], [24, 24]);
  assert.deepEqual(small[0].pivot, { x: 12, y: 23 });
  assert.deepEqual(frames.map((f) => [...f.image.data]), before);
});

test("C2.7.5.5 권유 값 — 줄인 뒤 실제 크기가 말한 값 ±5%", () => {
  const frames = padded();
  const advice = S.trimAdvice(frames);
  const real = S.packSheet(S.trimFrames(frames)).sheets.reduce((n, s) => n + s.data.length, 0);
  assert.ok(Math.abs(real - advice.after) <= advice.after * 0.05);
  assert.ok(advice.saved > 0);
  assert.match(advice.message, /빈 곳을 자르면 .*MB 줄어요/);
});
