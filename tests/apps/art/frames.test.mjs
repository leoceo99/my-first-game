// C2.2 프레임 애니메이션 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/C-art/C2.2.md
// 화면이 있어야 하는 잎(C2.2.2.5 붓 반응)은 화면을 만든 뒤 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as F from "../../../docs/apps/art/frames.js";
import * as P from "../../../docs/apps/art/pixel.js";
import * as S from "../../../docs/apps/art/sheet.js";
import { pixel } from "./helpers.mjs";

const draw = (anim, i, x, y, c = 1) => F.putPicture(anim, i, P.paint(F.frameToPicture(anim, i), [[x, y]], c));
function animOf(n) {
  let a = F.newAnimation(8, 8);
  for (let i = 1; i < n; i++) a = F.addFrame(a).anim;
  for (let i = 0; i < n; i++) a = draw(a, i, i % 8, Math.floor(i / 8) % 8, (i % 15) + 1);
  return a;
}
const ids = (a) => a.frames.map((f) => f.id);

// ── C2.2.1 프레임 줄
test("C2.2.1.1 더하기·복제 — 복제한 장의 그림·시간이 같음", () => {
  let a = F.setDuration(animOf(2), 0, 120);
  const r = F.duplicateFrame(a, 0);
  assert.equal(r.anim.frames.length, 3);
  assert.deepEqual(r.anim.frames[1].layers[0].cells, a.frames[0].layers[0].cells);
  assert.equal(r.anim.frames[1].duration, 120);
  assert.notEqual(r.anim.frames[1].id, a.frames[0].id);
  assert.equal(F.addFrame(a).anim.frames.length, 3);
});

test("C2.2.1.2 순서 끌기 — 재생 순서가 바뀜", () => {
  const a = animOf(3);
  const b = F.moveFrame(a, 2, 0);
  assert.deepEqual(ids(b), [ids(a)[2], ids(a)[0], ids(a)[1]]);
  assert.equal(b.frames[F.frameAt(b, 0).index].id, ids(a)[2]);
});

test("C2.2.1.3 시간 — 120ms를 정하면 그 장만 120ms", () => {
  const b = F.setDuration(animOf(3), 1, 120);
  assert.deepEqual(b.frames.map((f) => f.duration), [100, 120, 100]);
});

test("C2.2.1.4 최소 시간 — 0 입력 → 20", () => {
  assert.equal(F.setDuration(animOf(1), 0, 0).frames[0].duration, 20);
});

test("C2.2.1.5 256 한계 — 257번째 안 만들어짐", () => {
  let a = F.newAnimation(2, 2);
  for (let i = 1; i < 256; i++) a = F.addFrame(a).anim;
  const r = F.addFrame(a);
  assert.equal(r.ok, false);
  assert.equal(r.anim.frames.length, 256);
  assert.equal(F.duplicateFrame(a, 0).ok, false);
});

test("C2.2.1.6 한 장 지키기 — 마지막 장은 안 지워짐", () => {
  assert.equal(F.removeFrame(animOf(1), 0).ok, false);
  const a = F.addTag(animOf(3), "걷기", 1, 2).anim;
  assert.deepEqual(F.removeFrame(a, 0).anim.tags[0], { name: "걷기", from: 0, to: 1, dir: "forward", repeat: 0 });
  const only = F.addTag(animOf(3), "한장", 1, 1).anim;
  assert.equal(F.removeFrame(only, 1).anim.tags.length, 0);
});

// ── C2.2.2 겹쳐 보기
test("C2.2.2.1 색 — 앞은 파랑, 뒤는 빨강", () => {
  const a = animOf(3);
  const [prev, next] = F.onionFrames(a, 1);
  const p = pixel(F.onionImage(a, prev), 0, 0);
  const n = pixel(F.onionImage(a, next), 2, 0);
  assert.ok(p[2] > p[0] && p[3] > 0 && p[3] < 255);
  assert.ok(n[0] > n[2] && n[3] > 0 && n[3] < 255);
});

test("C2.2.2.2 장 수 — 3을 고르면 세 장까지", () => {
  const g = F.onionFrames(animOf(10), 5, { before: 3, after: 9 });
  assert.deepEqual(g.map((x) => x.index), [4, 3, 2, 6, 7, 8]);
  assert.ok(g[0].alpha > g[1].alpha && g[1].alpha > g[2].alpha);
});

test("C2.2.2.3 저장 안 섞임 — 시트에 겹친 색이 없음", () => {
  const a = animOf(3);
  const before = a.frames.map((f) => [...f.layers[0].cells]);
  F.onionFrames(a, 1).forEach((g) => F.onionImage(a, g));
  assert.deepEqual(a.frames.map((f) => [...f.layers[0].cells]), before);
  const used = new Set(a.palette.colors.slice(0, 3));
  const { sheets } = S.packSheet(S.framesFromAnimation(a));
  for (let i = 0; i < sheets[0].data.length; i += 4) {
    const [r, g, b, al] = sheets[0].data.slice(i, i + 4);
    if (al) assert.ok(al === 255 && used.has(`#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`));
  }
});

test("C2.2.2.4 첫 장 — 반복 태그가 없으면 앞 겹침 없음", () => {
  const a = animOf(4);
  assert.deepEqual(F.onionFrames(a, 0).map((g) => g.side), ["next"]);
  const looped = F.addTag(a, "걷기", 0, 3).anim;
  assert.deepEqual(F.onionFrames(looped, 0, { loopTag: "걷기" }).map((g) => g.index), [3, 1]);
});

// ── C2.2.3 태그
test("C2.2.3.1 태그 만들기 — 고른 구간에 띠", () => {
  const r = F.addTag(animOf(8), "공격", 7, 5);
  assert.deepEqual([r.tag.from, r.tag.to, r.tag.name], [5, 7, "공격"]);
});

test("C2.2.3.2 왔다갔다 — 1·2·3·2 순서로 재생", () => {
  const a = F.addTag(animOf(3), "숨", 0, 2, { dir: "pingpong" }).anim;
  assert.deepEqual([0, 100, 200, 300, 400].map((ms) => F.frameAt(a, ms, { tag: "숨" }).index), [0, 1, 2, 1, 0]);
  const b = F.addTag(animOf(3), "뒤", 0, 2, { dir: "reverse" }).anim;
  assert.deepEqual(F.tagSequence(b, "뒤"), [2, 1, 0]);
});

test("C2.2.3.3 겹침 — 두 태그가 같은 장을 가져도 됨", () => {
  let a = F.addTag(animOf(6), "걷기", 0, 3).anim;
  const r = F.addTag(a, "뛰기", 2, 5);
  assert.equal(r.ok, true);
  assert.equal(r.anim.tags.length, 2);
});

test("C2.2.3.4 이름으로 재생 — play(\"걷기\")가 그 구간을 돌림", () => {
  const a = F.addTag(animOf(6), "걷기", 2, 4).anim;
  const p = F.play(a, "걷기");
  assert.deepEqual(p.sequence, [2, 3, 4]);
  assert.equal(p.at(300).index, 2);
  assert.throws(() => F.play(a, "날기"), /없는 동작/);
});

test("C2.2.3.5 이름 겹침 — 번호가 붙음", () => {
  const a = F.addTag(animOf(3), "걷기", 0, 1).anim;
  const r = F.addTag(a, "걷기", 1, 2);
  assert.equal(r.tag.name, "걷기 2");
  assert.equal(r.renamed, true);
});

test("C2.2.3.6 32 한계 — 33번째 안 만들어짐", () => {
  let a = animOf(2);
  for (let i = 0; i < 32; i++) a = F.addTag(a, `t${i}`, 0, 1).anim;
  const r = F.addTag(a, "넘침", 0, 1);
  assert.equal(r.ok, false);
  assert.equal(r.anim.tags.length, 32);
});

// ── C2.2.4 미리 재생
test("C2.2.4.1 시간 지키기 — 1초짜리 태그가 1초(±1프레임)", () => {
  const a = F.addTag(animOf(10), "걷기", 0, 9, { repeat: 1 }).anim;
  assert.equal(F.frameAt(a, 999, { tag: "걷기" }).done, false);
  assert.equal(F.frameAt(a, 1000, { tag: "걷기" }).done, true);
  // 느린 화면(250ms마다 그림)에서도 늘어지지 않고 장을 건너뜀
  assert.deepEqual([0, 250, 500, 750].map((t) => F.frameAt(a, t, { tag: "걷기" }).index), [0, 2, 5, 7]);
});

test("C2.2.4.2 속도 — 0.5배면 두 배 시간", () => {
  const a = F.addTag(animOf(5), "x", 0, 4, { repeat: 1 }).anim;
  assert.equal(F.frameAt(a, 999, { tag: "x", speed: 0.5 }).done, false);
  assert.equal(F.frameAt(a, 1000, { tag: "x", speed: 0.5 }).done, true);
  assert.equal(F.frameAt(a, 200, { tag: "x", speed: 0.5 }).index, 1);
});

test("C2.2.4.3 구간 재생 — 고른 태그 장만 나옴", () => {
  const a = F.addTag(animOf(8), "x", 3, 5).anim;
  const seen = new Set(Array.from({ length: 100 }, (_, i) => F.frameAt(a, i * 37, { tag: "x" }).index));
  assert.deepEqual([...seen].sort(), [3, 4, 5]);
});

test("C2.2.4.4 느림 표시 — 억지로 느리게 하면 표시가 뜸", () => {
  assert.equal(F.slowNotice(Array(10).fill(1000 / 30)), null);
  assert.equal(F.slowNotice(Array(10).fill(1000 / 15)), "재생 15fps / 목표 30");
});

test("C2.2.4.5 한 장 넘기기 — . 한 번에 다음 장", () => {
  const a = animOf(3);
  assert.equal(F.stepFrame(a, 0, "."), 1);
  assert.equal(F.stepFrame(a, 0, ","), 2);
});

// ── C2.2.5 장마다 설정
test("C2.2.5.1 가운데 점 — 게임에서 그 점이 캐릭터 자리에 옴", () => {
  const a = F.setPivot(animOf(1), 0, 3, 6);
  const o = F.drawOrigin(a.frames[0], { x: 100, y: 50 });
  assert.deepEqual([o.x + 3, o.y + 6], [100, 50]);
  assert.deepEqual(F.newAnimation(32, 32).frames[0].pivot, { x: 16, y: 31 });
});

test("C2.2.5.2 여러 장 시간 — 4장 골라 80을 넣으면 모두 80", () => {
  const a = F.setDuration(animOf(5), [0, 1, 2, 3], 80);
  assert.deepEqual(a.frames.map((f) => f.duration), [80, 80, 80, 80, 100]);
});

test("C2.2.5.3 층 보임 — 장마다 다르게 저장됨", () => {
  const a = F.setLayerVisible(animOf(2), 1, 0, false);
  assert.deepEqual(a.frames.map((f) => f.layers[0].visible), [true, false]);
  assert.equal(pixel(F.frameImage(a, 1), 1, 0)[3], 0);
});

test("C2.2.5.4 링크 — 한 장을 고치면 링크된 장이 같이 바뀜", () => {
  let a = F.linkCels(animOf(4), 0, 0, 2);
  assert.equal(F.linkNotice(a, 1, 0), "3장이 함께 바뀌어요");
  a = draw(a, 1, 7, 7, 5);
  assert.deepEqual(a.frames.map((f) => f.layers[0].cells[63]), [5, 5, 5, 0]);
});

test("C2.2.5.5 링크 풀기 — 그 장만 바뀜", () => {
  let a = F.unlinkCel(F.linkCels(animOf(3), 0, 0, 2), 1, 0);
  a = draw(a, 1, 7, 7, 5);
  assert.deepEqual(a.frames.map((f) => f.layers[0].cells[63]), [0, 5, 0]);
});

// ── C2.2.6 다시 쓰기
function walking() {
  let a = F.setPivot(F.setPivot(animOf(3), 0, 2, 7), 1, 5, 6);
  return F.addTag(a, "걷기_오른", 0, 2).anim;
}

test("C2.2.6.1 거울 — 새 장이 원본의 좌우 반전과 차이 0", () => {
  const a = walking();
  const r = F.mirrorTag(a, "걷기_오른", "걷기_왼");
  assert.equal(r.anim.frames.length, 6);
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(r.anim.frames[3 + i].layers[0].cells, P.flipCells(a.frames[i].layers[0].cells, 8, 8, "x"));
  }
  assert.deepEqual([r.tag.name, r.tag.from, r.tag.to], ["걷기_왼", 3, 5]);
});

test("C2.2.6.2 가운데 점 — 뒤집은 뒤에도 발 위치가 같음", () => {
  const r = F.mirrorTag(walking(), "걷기_오른").anim;
  const pos = { x: 40, y: 40 };
  for (let i = 0; i < 3; i++) {
    const [src, dst] = [r.frames[i], r.frames[3 + i]];
    assert.equal(dst.pivot.x, 7 - src.pivot.x);
    assert.equal(dst.pivot.y, src.pivot.y);
    assert.equal(F.drawOrigin(dst, pos).y, F.drawOrigin(src, pos).y);
  }
});

test("C2.2.6.3 상자 뒤집기 — 조각 상자가 대칭 자리", () => {
  const a = walking();
  a.frames[0].slices = { 주먹: { x: 5, y: 2, w: 2, h: 2 }, 손: { x: 1, y: 3, w: 1, h: 1 } };
  const m = F.mirrorTag(a, "걷기_오른").anim.frames[3].slices;
  assert.deepEqual(m.주먹, { x: 1, y: 2, w: 2, h: 2 });
  assert.equal(m.손.x, 6);
});

test("C2.2.6.4 한도 — 넘으면 아무것도 안 만들어짐", () => {
  let a = F.newAnimation(2, 2);
  for (let i = 1; i < 200; i++) a = F.addFrame(a).anim;
  a = F.addTag(a, "긴", 0, 99).anim;
  const r = F.mirrorTag(a, "긴");
  assert.equal(r.ok, false);
  assert.equal(r.anim, a);
});

test("C2.2.6.5 원본 유지 — 원래 태그는 그대로", () => {
  const a = walking();
  const r = F.mirrorTag(a, "걷기_오른").anim;
  assert.deepEqual(r.tags[0], a.tags[0]);
  assert.deepEqual(r.frames.slice(0, 3), a.frames);
});
