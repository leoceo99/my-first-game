// C2.4 타일 세트 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/C-art/C2.4.md
// A5 지도 편집·게임 화면이 있어야 하는 잎(C2.4.3.5, C2.4.4.4, C2.4.6.1~3)은 나중에 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/art/tiles.js";
import * as P from "../../../docs/apps/art/pixel.js";
import { newPalette } from "../../../docs/apps/art/palette.js";

function setOf(n, size = 16) {
  let set = T.newTileSet(size);
  for (let i = 0; i < n; i++) set = T.addTile(set, P.paint(P.newPicture(size, size), [[i % size, 0]], 1)).set;
  return set;
}
const look = (set, map) => T.resolveMap(map, set).map((r) => r.map((t) => t && (t.missing ? "빈" : [...t.pic.layers[0].cells])));

// ── C2.4.1 타일 칸
test("C2.4.1.1 크기 — 16·32·48·64만 고를 수 있음", () => {
  for (const s of [16, 32, 48, 64]) assert.equal(T.newTileSet(s).size, s);
  for (const s of [8, 24, 128]) assert.throws(() => T.newTileSet(s));
  assert.equal(T.newTileSet().size, 16);
});

test("C2.4.1.2 복제 — 픽셀·속성이 같은 칸이 생김", () => {
  let set = T.markTiles(setOf(1), [1], { collision: "full", kind: "ground" });
  set = T.addValue(set, 1, "다침", 10).set;
  const r = T.duplicateTile(set, 1);
  const [a, b] = r.set.tiles;
  assert.equal(b.id, 2);
  assert.deepEqual(b.pic.layers[0].cells, a.pic.layers[0].cells);
  assert.notEqual(b.pic.layers[0].cells, a.pic.layers[0].cells);
  assert.deepEqual([b.collision, b.kind, b.values], ["full", "ground", { 다침: 10 }]);
});

test("C2.4.1.3 번호 유지 — 자리를 바꿔도 지도 모습이 같음", () => {
  const set = setOf(3);
  const map = [[1, 2, 3, 0]];
  const moved = T.moveTile(set, 2, 0);
  assert.deepEqual(moved.tiles.map((t) => t.id), [3, 1, 2]);
  assert.deepEqual(look(moved, map), look(set, map));
});

test("C2.4.1.4 다른 크기 막기 — 세트에 섞이지 않음", () => {
  const set = setOf(1);
  const r = T.addTile(set, P.newPicture(32, 32));
  assert.equal(r.reason, "한 세트는 한 크기만 써요. 새 세트를 만들까요?");
  assert.equal(r.set.tiles.length, 1);
  assert.equal(T.addTileFrame(set, 1, P.newPicture(32, 32)).ok, false);
});

test("C2.4.1.5 쓰는 칸 빼기 — 알림이 뜨고 지도는 빈 칸 표시", () => {
  const set = setOf(2);
  const scenes = [{ name: "1-1 들판", setId: set.id, map: [[1, 2]] }];
  const r = T.removeTile(set, 2, scenes);
  assert.match(r.notice, /1-1 들판/);
  assert.equal(T.resolveMap(scenes[0].map, r.set)[0][1].missing, true);
  assert.equal(T.addTile(r.set).id, 3); // 지운 번호는 다시 안 써요
});

// ── C2.4.2 이어 보기
const PAL = newPalette(["#000000", "#292929", "#242424"]);
const tileRows = (top, bottom) => {
  let pic = P.fill(P.newPicture(16, 16, { palette: PAL }), 0, 0, 1);
  pic = P.paint(pic, P.linePoints(0, 0, 15, 0), top);
  return P.paint(pic, P.linePoints(0, 15, 15, 15), bottom);
};

test("C2.4.2.1 8×8 — 64개가 같은 그림", () => {
  const img = P.composite(tileRows(2, 3));
  const view = P.tiledView(img, 8);
  assert.equal(view.width, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      assert.equal(view.data[(y * 128 + x) * 4], img.data[((y % 16) * 16 + (x % 16)) * 4]);
    }
  }
});

test("C2.4.2.2 복사본 그리기 — 원래 칸이 바뀜", () => {
  const pic = P.newPicture(16, 16);
  const after = P.paint(pic, [P.wrapPoint(pic, 16 * 5 + 3, 16 * 7 + 2)], 4);
  assert.equal(P.getCell(after, 3, 2), 4);
});

test("C2.4.2.3 경고 선 — 16%면 뜨고 14%면 없음", () => {
  assert.equal(T.seamCheck(tileRows(2, 1)).warnings.length, 1);
  assert.equal(T.seamCheck(tileRows(3, 1)).warnings.length, 0);
});

test("C2.4.2.4 방향 — 어느 가장자리인지 글에 나옴", () => {
  assert.match(T.seamCheck(tileRows(2, 1)).warnings[0], /^위·아래 이음 색 차이 16%/);
  const side = P.rotatePicture(tileRows(2, 1));
  assert.match(T.seamCheck(side).warnings[0], /^왼쪽·오른쪽/);
});

test("C2.4.2.5 장식 타일 — 투명 가장자리는 경고 없음", () => {
  const pic = P.paint(P.newPicture(16, 16), [[0, 0], [7, 7]], 9);
  assert.deepEqual(T.seamCheck(pic).warnings, []);
});

// ── C2.4.3 자동 이어짐
const fullRule = (ways) => {
  let rule = T.addRule(T.newTileSet(), { ways }).rule;
  T.ruleShapes(ways).forEach((m, i) => { rule = T.setSlot(rule, m, i + 1); });
  return rule;
};
let state = 7;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const randomGrid = () => Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => random() < 0.6));
/** 시험용으로 따로 셈한 이웃 모양. */
function expected(grid, x, y, ways) {
  const on = (dx, dy) => (grid[y + dy]?.[x + dx] ? 1 : 0);
  const [n, e, s, w] = [on(0, -1), on(1, 0), on(0, 1), on(-1, 0)];
  let m = n + 2 * e + 4 * s + 8 * w;
  if (ways === 8) m += 16 * (n & e & on(1, -1)) + 32 * (s & e & on(1, 1)) + 64 * (s & w & on(-1, 1)) + 128 * (n & w & on(-1, -1));
  return m;
}
function checkShapes(ways) {
  const rule = fullRule(ways);
  const shapes = T.ruleShapes(ways);
  for (let k = 0; k < 100; k++) {
    const grid = randomGrid();
    T.autoTile(rule, grid).forEach((row, y) => row.forEach((id, x) => {
      assert.equal(id, grid[y][x] ? shapes.indexOf(expected(grid, x, y, ways)) + 1 : 0);
    }));
  }
}

test("C2.4.3.1 16칸 — 정한 모양 100개가 모두 정한 칸", () => {
  assert.equal(T.ruleShapes(4).length, 16);
  checkShapes(4);
});

test("C2.4.3.2 47칸 — 안쪽 모서리도 맞는 칸", () => {
  assert.equal(T.ruleShapes(8).length, 47);
  checkShapes(8);
  const grid = [[1, 1, 0], [1, 1, 1], [1, 1, 1]].map((r) => r.map(Boolean)); // 오른위만 빔
  assert.equal(T.neighborMask(grid, 1, 1, 8), 255 - 16);
});

test("C2.4.3.3 무작위 — 다시 열어도 같은 그림", () => {
  let rule = fullRule(4);
  rule = T.setSlot(rule, 15, [20, 21, 22]);
  const grid = Array.from({ length: 12 }, () => Array(12).fill(true));
  const first = T.autoTile(rule, grid);
  assert.deepEqual(T.autoTile(JSON.parse(JSON.stringify(rule)), grid), first);
  const inner = new Set(first.slice(1, -1).flatMap((r) => r.slice(1, -1)));
  assert.equal(inner.size, 3);
});

test("C2.4.3.4 빈 자리 수 — 표의 빈 칸 수와 같음", () => {
  let rule = T.addRule(T.newTileSet(), { ways: 8 }).rule;
  for (const m of T.ruleShapes(8).slice(0, 35)) rule = T.setSlot(rule, m, 1);
  assert.equal(T.emptySlots(rule).length, 12);
  assert.equal(T.emptyNotice(rule), "빈 자리 12칸 — 노란 칸을 채워 주세요");
  assert.equal(T.autoTile(T.addRule(T.newTileSet()).rule, [[true]])[0][0], "missing");
  let set = T.newTileSet();
  for (let i = 0; i < 8; i++) set = T.addRule(set).set;
  assert.equal(T.addRule(set).ok, false);
});

// ── C2.4.4 부딪힘과 종류
/** 바닥 한 줄 위에 칸 하나. */
function level(collision) {
  let set = setOf(2);
  set = T.markTiles(set, [1], { collision: "full" });
  set = T.markTiles(set, [2], { collision });
  return { set, map: [[0, 0, 2, 0], [1, 1, 1, 1]] };
}

test("C2.4.4.1 꽉참 — 캐릭터가 통과 못 함", () => {
  const { set, map } = level("full");
  assert.deepEqual(T.walk(set, map, { x: 4, y: 15 }, 60), { x: 31, y: 15 });
});

test("C2.4.4.2 경사 — 캐릭터가 비탈을 걸어 오름", () => {
  const { set, map } = level("slope-right");
  const r = T.walk(set, map, { x: 4, y: 15 }, 43);
  assert.equal(r.x, 47);
  assert.ok(r.y <= 0);
});

test("C2.4.4.3 여러 칸 — 6칸에 한 번에 붙음", () => {
  const set = T.markTiles(setOf(8), [1, 2, 3, 4, 5, 6], { collision: "half-top", kind: "spike" });
  assert.equal(set.tiles.filter((t) => t.kind === "spike" && t.collision === "half-top").length, 6);
  assert.throws(() => T.markTiles(set, [1], { collision: "둥글게" }));
});

test("C2.4.4.5 내 값 — 게임 규칙에서 읽힘", () => {
  let set = T.addValue(setOf(1), 1, "다침", 10).set;
  assert.equal(T.tileValue(JSON.parse(JSON.stringify({ ...set, tiles: set.tiles.map((t) => ({ ...t, pic: null })) })), 1, "다침"), 10);
  assert.equal(T.addValue(set, 1, "다침", 3).ok, false);
  for (let i = 0; i < 7; i++) set = T.addValue(set, 1, `값${i}`, i).set;
  assert.equal(T.addValue(set, 1, "아홉", 1).ok, false);
});

// ── C2.4.5 움직이는 타일
const moving = (n) => {
  let set = setOf(1);
  for (let i = 1; i < n; i++) set = T.addTileFrame(set, 1, P.paint(P.newPicture(16, 16), [[i, 1]], 2)).set;
  return set;
};

test("C2.4.5.1 재생 — 지도에서 장이 돌아감", () => {
  const t = T.getTile(moving(4), 1);
  assert.deepEqual([0, 150, 300, 450, 600].map((ms) => T.tileFrameIndex(t, ms)), [0, 1, 2, 3, 0]);
  assert.equal(T.tilePicture(t, 150), t.frames[1]);
});

test("C2.4.5.2 박자 — 이웃 물 칸이 같은 장", () => {
  const set = moving(3);
  const [[a, b]] = T.resolveMap([[1, 1]], set);
  for (const ms of [0, 170, 999]) assert.equal(T.tilePicture(a, ms), T.tilePicture(b, ms));
});

test("C2.4.5.3 8장 한계 — 9번째 안 만들어짐", () => {
  const set = moving(8);
  const r = T.addTileFrame(set, 1);
  assert.equal(r.reason, "장은 8개까지예요");
  assert.equal(T.getTile(r.set, 1).frames.length, 8);
});

test("C2.4.5.4 멈춘 칸 — 1장이면 표시가 사라짐", () => {
  const set = T.removeTileFrame(moving(2), 1, 0);
  assert.equal(T.isAnimated(T.getTile(set, 1)), false);
  assert.equal(P.getCell(T.getTile(set, 1).pic, 1, 1), 2);
});

test("C2.4.5.5 부딪힘 — 장이 바뀌어도 부딪힘은 같음", () => {
  const set = T.markTiles(moving(3), [1], { collision: "full" });
  assert.ok(T.pointSolid(set, [[1]], 8, 8));
  assert.equal(T.getTile(set, 1).collision, "full");
});

// ── C2.4.6 세트 보내기
test("C2.4.6.4 쓰는 곳 — 세트에 장면 이름이 보임", () => {
  const set = setOf(1);
  const scenes = [{ name: "들판", setId: set.id, map: [[1]] }, { name: "동굴", setId: "다른", map: [[1]] }];
  assert.deepEqual(T.scenesUsing(scenes, set.id), ["들판"]);
});

test("C2.4.6.5 지우기 — 지도가 깨지지 않고 빈 칸", () => {
  const r = T.resolveMap([[1, 0], [0, 2]], null);
  assert.deepEqual(r, [[{ missing: true }, null], [null, { missing: true }]]);
});
