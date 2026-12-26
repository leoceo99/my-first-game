// C2.3 2D 뼈대 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/C-art/C2.3.md
// 게임 실행부·화면이 있어야 하는 잎(C2.3.3.6 게임과 같음, C2.3.6.6 30fps)은 나중에 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as K from "../../../docs/apps/art/skeleton.js";
import * as M from "../../../docs/apps/art/pose.js";
import * as H from "../../../docs/apps/art/history.js";
import { picOf } from "./helpers.mjs";

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);
const BLOBS = picOf(["11....22", "11....22", "........", "...33...", "...33..."]);
const all = [[0, 0], [7, 0], [7, 4], [0, 4]];

/** 어깨(0,0) → 팔꿈치(10,0) → 손(20,0) */
function arm() {
  let c = K.newCharacter();
  const up = K.addBone(c, { x: 0, y: 0 }, { x: 10, y: 0 });
  const low = K.addBone(up.char, { x: 10, y: 0 }, { x: 20, y: 0 }, { parent: up.bone.id });
  return { c: low.char, up: up.bone.id, low: low.bone.id };
}

// ── C2.3.1 조각 나누기
test("C2.3.1.1 올가미 조각 — 두른 안의 픽셀만 조각", () => {
  const r = K.addPart(K.newCharacter(), BLOBS, [[0, 0], [1, 0], [1, 1], [0, 1]], "머리");
  assert.equal(r.part.cells.filter((v) => v).length, 4);
  assert.ok(r.part.cells.every((v) => v === 0 || v === 1));
  assert.equal(K.addPart(r.char, BLOBS, [[3, 0], [4, 0], [4, 1]]).reason, "그림이 없는 곳이에요");
});

test("C2.3.1.2 자동 윤곽 — 떨어진 그림 3덩어리 → 조각 3개", () => {
  assert.equal(K.autoParts(K.newCharacter(), BLOBS).char.parts.length, 3);
});

test("C2.3.1.3 순서 — 앞 조각이 위에 그려짐", () => {
  const pic = picOf(["1"]);
  let c = K.addPart(K.newCharacter(), pic, [[0, 0]], "뒤").char;
  c = K.addPart(c, picOf(["2"]), [[0, 0]], "앞").char;
  assert.equal(K.drawParts(c, 1)[0], 2);
  assert.equal(K.drawParts(K.movePart(c, 1, 0), 1)[0], 1);
});

test("C2.3.1.4 원본 유지 — 원래 그림이 그대로", () => {
  const before = [...BLOBS.layers[0].cells];
  K.addPart(K.newCharacter(), BLOBS, all);
  K.autoParts(K.newCharacter(), BLOBS);
  assert.deepEqual([...BLOBS.layers[0].cells], before);
});

test("C2.3.1.5 40 한계 — 41번째 안 만들어짐", () => {
  let c = K.newCharacter();
  for (let i = 0; i < 40; i++) c = K.addPart(c, BLOBS, all).char;
  const r = K.addPart(c, BLOBS, all);
  assert.equal(r.ok, false);
  assert.equal(r.char.parts.length, 40);
  assert.equal(K.autoParts(c, BLOBS).char.parts.length, 40);
});

// ── C2.3.2 뼈 넣기
test("C2.3.2.1 뼈 그리기 — 끈 두 점이 시작·끝", () => {
  const { c } = arm();
  const r = K.addBone(c, { x: 3, y: 4 }, { x: 6, y: 8 });
  const w = K.worldBones(r.char)[r.bone.id];
  [w.x, w.y, w.tipX, w.tipY].forEach((v, i) => near(v, [3, 4, 6, 8][i]));
  assert.equal(r.bone.name, "뼈 3");
});

test("C2.3.2.2 부모 이어짐 — 부모를 돌리면 자식도 돎", () => {
  const { c, up, low } = arm();
  const w = K.worldBones(c, { [up]: { angle: 90 } })[low];
  [w.x, w.y, w.tipX, w.tipY].forEach((v, i) => near(v, [0, 10, 0, 20][i]));
});

test("C2.3.2.3 순환 막기 — 거꾸로 잇기가 안 됨", () => {
  const { c, up, low } = arm();
  const r = K.setParent(c, up, low);
  assert.equal(r.reason, "자기 아래 뼈는 부모가 될 수 없어요");
  assert.equal(r.char, c);
  assert.equal(K.setParent(c, up, up).ok, false);
  const free = K.setParent(c, low, null).char;
  near(K.worldBones(free)[low].x, 10);
});

test("C2.3.2.4 조각 붙이기 — 뼈를 돌리면 조각이 따라 돎", () => {
  const { c, up } = arm();
  const withPart = K.addPart(c, BLOBS, all, "팔").char;
  const attached = K.attachPart(withPart, withPart.parts[0].id, up);
  const part = K.autoMesh(attached.parts[0], 4).part;
  const moved = K.skin(attached, part, { [up]: { angle: 90 } });
  part.mesh.vertices.forEach(([x, y], i) => { near(moved[i][0], -y); near(moved[i][1], x); });
});

test("C2.3.2.5 64 한계 — 65번째 안 만들어짐", () => {
  let c = K.newCharacter();
  for (let i = 0; i < 64; i++) c = K.addBone(c, { x: 0, y: i }, { x: 1, y: i }).char;
  const r = K.addBone(c, { x: 0, y: 0 }, { x: 1, y: 0 });
  assert.equal(r.ok, false);
  assert.equal(r.char.bones.length, 64);
});

// ── C2.3.3 메시와 무게
const bigPart = () => K.addPart(K.newCharacter(), picOf(Array(16).fill("1".repeat(32))), [[0, 0], [31, 0], [31, 15], [0, 15]]).part;
const weighted = () => {
  const { c, up, low } = arm();
  return { c, up, low, part: K.autoWeights(c, K.autoMesh(bigPart(), 60).part) };
};

test("C2.3.3.1 자동 그물 — 정한 점 수 ±10% 안", () => {
  for (const n of [10, 23, 60, 137, 200]) {
    const { mesh } = K.autoMesh(bigPart(), n).part;
    assert.ok(Math.abs(mesh.vertices.length - n) <= n * 0.1, `${n}: ${mesh.vertices.length}`);
    assert.equal(new Set(mesh.triangles.flat()).size, mesh.vertices.length);
  }
});

test("C2.3.3.2 자동 무게 — 모든 점의 합 100%", () => {
  for (const w of weighted().part.mesh.weights) near(Object.values(w).reduce((a, b) => a + b, 0), 1);
});

test("C2.3.3.3 무게 붓 — 칠한 점이 고른 뼈를 더 따름", () => {
  const { part, low } = weighted();
  const at = part.mesh.vertices[0];
  const after = K.paintWeight(part, low, at, 0.1, 0.5);
  assert.ok(after.mesh.weights[0][low] > (part.mesh.weights[0][low] ?? 0));
  near(Object.values(after.mesh.weights[0]).reduce((a, b) => a + b, 0), 1);
  assert.deepEqual(after.mesh.weights.at(-1), part.mesh.weights.at(-1));
  const less = K.paintWeight(after, low, at, 0.1, 0.5, { subtract: true });
  assert.ok(less.mesh.weights[0][low] < after.mesh.weights[0][low]);
});

test("C2.3.3.4 점마다 4뼈 — 5번째 뼈는 가장 작은 것이 빠짐", () => {
  let part = K.autoMesh(bigPart(), 4).part;
  part.mesh.weights[0] = { a: 0.4, b: 0.3, c: 0.2, d: 0.1 };
  part = K.setWeight(part, 0, "e", 0.25);
  assert.deepEqual(Object.keys(part.mesh.weights[0]).sort(), ["a", "b", "c", "e"]);
  near(Object.values(part.mesh.weights[0]).reduce((a, b) => a + b, 0), 1);
});

test("C2.3.3.5 200점 한계 — 넘으면 줄이기 안내", () => {
  const r = K.autoMesh(bigPart(), 201);
  assert.equal(r.ok, false);
  assert.equal(r.action, "단순하게 줄이기");
});

// ── C2.3.4 IK
function ikSetup(opts) {
  const a = arm();
  const r = K.addIK(a.c, [a.up, a.low], opts);
  return { ...a, c: r.char, ik: r.ik };
}

test("C2.3.4.1 따라옴 — 타깃을 옮기면 끝이 타깃 1픽셀 안", () => {
  const { c, ik, low } = ikSetup();
  for (const t of [{ x: 12, y: 8 }, { x: -5, y: 9 }, { x: 3, y: -15 }, { x: 14, y: 14 }]) {
    const w = K.worldBones(c, K.solveIK(c, ik, t))[low];
    assert.ok(Math.hypot(w.tipX - t.x, w.tipY - t.y) <= 1);
  }
});

test("C2.3.4.2 꺾임 방향 — 뒤집으면 팔꿈치가 반대쪽", () => {
  const { c, ik, low } = ikSetup();
  const t = { x: 12, y: 0 };
  const a = K.worldBones(c, K.solveIK(c, ik, t))[low];
  const b = K.worldBones(c, K.solveIK(c, { ...ik, bend: -1 }, t))[low];
  assert.ok(a.y * b.y < 0);
  near(a.y, -b.y);
});

test("C2.3.4.3 닿지 않음 — 뼈 길이가 그대로", () => {
  const { c, ik, up, low } = ikSetup();
  const w = K.worldBones(c, K.solveIK(c, ik, { x: 0, y: 100 }));
  near(Math.hypot(w[up].tipX - w[up].x, w[up].tipY - w[up].y), 10);
  near(Math.hypot(w[low].tipX - w[low].x, w[low].tipY - w[low].y), 10);
  near(w[low].tipX, 0);
  near(w[low].tipY, 20);
});

test("C2.3.4.4 세기 0 — 타깃을 옮겨도 뼈가 그대로", () => {
  const { c, ik } = ikSetup({ strength: 0 });
  assert.deepEqual(K.worldBones(c, K.solveIK(c, ik, { x: 0, y: 9 })), K.worldBones(c));
});

test("C2.3.4.5 3뼈 막기 — 만들어지지 않고 안내", () => {
  const { c, up, low } = arm();
  const r = K.addIK(c, [up, low, low]);
  assert.equal(r.reason, "3개 뼈는 아직 안 돼요");
  assert.equal(r.char.iks.length, 0);
});

// ── C2.3.5 자세와 키
const keyed = (curve) => {
  const a = M.setKey(M.newMotion("걷기", { loop: false }), "b", 0, { angle: 0 }, curve).motion;
  return M.setKey(a, "b", 1, { angle: 90 }, curve).motion;
};

test("C2.3.5.1 키 찍기 — K를 누른 시간에 ◆", () => {
  const m = M.setKey(M.newMotion(), "b", 0.5, { angle: 30 }).motion;
  assert.deepEqual(m.tracks.b.map((k) => [k.t, k.value.angle]), [[0.5, 30]]);
  assert.equal(M.setKey(m, "b", 0.5, { angle: 40 }).motion.tracks.b.length, 1);
});

test("C2.3.5.2 사이 자세 — 0°와 90° 사이 중간은 45°(일정 곡선)", () => {
  near(M.poseAt(keyed("linear"), 0.5).b.angle, 45);
});

test("C2.3.5.3 계단 — 다음 키까지 값이 그대로", () => {
  const m = keyed("step");
  near(M.poseAt(m, 0.99).b.angle, 0);
  near(M.poseAt(m, 1).b.angle, 90);
});

test("C2.3.5.4 거울 복사 — 왼팔 자세가 오른팔에 대칭", () => {
  const p = M.mirrorPose({ L: { angle: 40, x: 3, y: 2 } }, [["L", "R"]]);
  assert.deepEqual(p.R, { angle: -40, x: -3, y: 2 });
});

test("C2.3.5.5 30초 한계 — 그 뒤에는 키를 못 찍음", () => {
  assert.equal(M.setKey(M.newMotion(), "b", 30, { angle: 1 }).ok, true);
  const r = M.setKey(M.newMotion(), "b", 30.1, { angle: 1 });
  assert.equal(r.ok, false);
  assert.deepEqual(r.motion.tracks, {});
});

test("C2.3.5.6 되돌리기 — 키 지운 것이 돌아옴", () => {
  const m = keyed("linear");
  let h = H.record(H.newHistory(m), M.removeKey(m, "b", 1));
  assert.equal(h.present.tracks.b.length, 1);
  h = H.undo(h);
  assert.equal(h.present.tracks.b.length, 2);
});

// ── C2.3.6 이름 붙은 동작
test("C2.3.6.1 동작 더하기 — 이름으로 목록에 생김", () => {
  const r = M.addMotion([], "걷기");
  assert.deepEqual(r.list.map((m) => m.name), ["걷기"]);
  assert.equal(M.addMotion(r.list, "걷기").list[1].name, "걷기 2");
  assert.equal(r.list[0].blend, 0.15);
});

test("C2.3.6.2 반복 — 끝에서 처음으로 이어짐", () => {
  const m = { ...keyed("linear"), loop: true };
  near(M.poseAt(m, 1.25).b.angle, M.poseAt(m, 0.25).b.angle);
});

test("C2.3.6.3 한 번만 — 마지막 자세에서 멈춤", () => {
  near(M.poseAt(keyed("linear"), 5).b.angle, 90);
});

test("C2.3.6.4 섞기 — 0.15초 동안 두 자세 사이 값", () => {
  const to = M.setKey(M.newMotion("공격"), "b", 0, { angle: 100 }).motion;
  const from = { b: { angle: 0 } };
  near(M.blendPose(from, to, 0).b.angle, 0);
  near(M.blendPose(from, to, 0.075).b.angle, 50);
  near(M.blendPose(from, to, 0.15).b.angle, 100);
});

test("C2.3.6.5 32 한계 — 33번째 안 만들어짐", () => {
  let list = [];
  for (let i = 0; i < 32; i++) list = M.addMotion(list, `동작 ${i}`).list;
  const r = M.addMotion(list, "넘침");
  assert.equal(r.ok, false);
  assert.equal(r.list.length, 32);
});
