// C2.1 픽셀 그림 — 잎 하나 = 시험 하나. 시험 이름 앞의 번호가 잎 번호예요.
// 나뭇가지: design/plan/branches/C-art/C2.1.md
// 화면·저장이 있어야 하는 잎(C2.1.3.5 원래 크기 창, C2.1.6.5 게임 미리보기 반영)은 화면을 만든 뒤 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import * as P from "../../../docs/apps/art/pixel.js";
import * as Pal from "../../../docs/apps/art/palette.js";
import * as H from "../../../docs/apps/art/history.js";
import { encodePNG } from "../../../docs/apps/art/png.js";
import { picOf, rowsOf, count, solid, pixel } from "./helpers.mjs";

// ── C2.1.1 칸 도구
test("C2.1.1.1 연필 — 누른 칸 하나만 바뀜", () => {
  const a = P.newPicture(8, 8);
  const b = P.pencil(a, [[3, 4]], 2);
  assert.equal(count(b.layers[0].cells, 2), 1);
  assert.equal(P.getCell(b, 3, 4), 2);
  assert.equal(count(a.layers[0].cells, 0), 64); // 원본 그대로
});

test("C2.1.1.2 빠른 끌기 — 지나간 선에 빈 칸이 없음", () => {
  const b = P.pencil(P.newPicture(32, 32), [[0, 0], [31, 11], [5, 30]], 1);
  const pts = P.strokePoints([[0, 0], [31, 11], [5, 30]]);
  const seen = new Set(["0,0"]);
  const stack = [[0, 0]];
  while (stack.length) {
    const [x, y] = stack.pop();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const k = `${x + dx},${y + dy}`;
        if (!seen.has(k) && P.getCell(b, x + dx, y + dy)) { seen.add(k); stack.push([x + dx, y + dy]); }
      }
    }
  }
  assert.equal(seen.size, pts.length);
  assert.ok(seen.has("31,11") && seen.has("5,30"));
});

test("C2.1.1.3 채우기 — 이어진 같은 색 칸만 바뀜", () => {
  const a = picOf(["..1..", "..1..", "11...", "...1."]);
  assert.deepEqual(rowsOf(P.fill(a, 0, 0, 2)), ["221..", "221..", "11...", "...1."]);
  assert.deepEqual(rowsOf(P.fill(a, 4, 0, 3)), ["..133", "..133", "11333", "33313"]);
});

test("C2.1.1.4 선·네모·원 — 떼기 전에는 미리보기, 뗀 뒤에 칠해짐", () => {
  const a = P.newPicture(9, 9);
  for (const kind of ["line", "rect", "ellipse"]) {
    const s = P.dragShape(P.startShape(kind, 1, 1), 7, 7);
    assert.ok(P.shapePreview(s).length > 0);
    assert.equal(count(a.layers[0].cells, 1), 0);
    assert.equal(count(P.commitShape(a, s, 1).layers[0].cells, 1), P.shapePreview(s).length);
  }
  assert.equal(P.rectPoints(1, 1, 3, 3).length, 8);
  assert.equal(P.rectPoints(1, 1, 3, 3, { fill: true }).length, 9);
  assert.ok(!P.ellipsePoints(0, 0, 8, 8).some(([x, y]) => x === 0 && y === 0));
});

test("C2.1.1.5 번짐 없음 — 저장한 PNG에 반투명 가장자리가 없음", () => {
  const a = P.commitShape(P.newPicture(16, 16), P.dragShape(P.startShape("ellipse", 1, 1, { fill: true }), 14, 14), 9);
  const png = encodePNG(P.composite(a));
  assert.deepEqual([...png.slice(0, 4)], [137, 80, 78, 71]);
  const len = new DataView(png.buffer, 33).getUint32(0);
  const raw = inflateSync(png.slice(41, 41 + len));
  const alphas = new Set();
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) alphas.add(raw[y * 65 + 1 + x * 4 + 3]);
  assert.deepEqual([...alphas].sort((p, q) => p - q), [0, 255]);
});

test("C2.1.1.6 키보드 찍기 — 마우스 없이 화살표+Space로 그림", () => {
  let s = { pic: P.newPicture(8, 8), x: 0, y: 0, index: 1 };
  for (const k of ["ArrowRight", "ArrowDown", " ", "ArrowRight", " ", "ArrowUp", "ArrowUp"]) s = P.cursorKey(s, k);
  assert.equal(count(s.pic.layers[0].cells, 1), 2);
  assert.equal(P.getCell(s.pic, 1, 1), 1);
  assert.equal(P.getCell(s.pic, 2, 1), 1);
  assert.equal(s.y, 0);
});

test("C2.1.1 도구: 지우개·연필 크기·잠긴 층·크기 한도", () => {
  const a = P.pencil(P.newPicture(8, 8), [[2, 2]], 1, { size: 3 });
  assert.equal(count(a.layers[0].cells, 1), 9);
  assert.equal(count(P.eraser(a, [[2, 2]]).layers[0].cells, 1), 8);
  const locked = P.setLayerProps(a, 0, { locked: true });
  assert.equal(P.pencil(locked, [[0, 0]], 2), locked);
  assert.equal(P.lockNotice(locked, 0), "잠긴 층이에요");
  assert.throws(() => P.newPicture(513, 8), /픽셀 그림/);
  assert.equal(P.newPicture().w, 32);
});

test("C2.1.1 도구: 고르기·옮기기·뒤집기·돌리기", () => {
  const a = picOf(["12.", "...", "..."]);
  const sel = P.selectRect(a, 0, 0, 0, 0);
  assert.deepEqual(rowsOf(P.moveSelection(a, sel, 2, 2).pic), [".2.", "...", "..1"]);
  assert.equal(count(P.selectLasso(a, [[0, 0], [2, 0], [2, 2], [0, 2]]), 1), 9);
  assert.deepEqual(rowsOf(P.flipPicture(a)), [".21", "...", "..."]);
  assert.deepEqual(rowsOf(P.flipPicture(a, "y")), ["...", "...", "12."]);
  assert.deepEqual(rowsOf(P.rotatePicture(a)), ["..1", "..2", "..."]);
  assert.deepEqual(rowsOf(P.rotatePicture(P.rotatePicture(a), -1)), rowsOf(a));
});

// ── C2.1.2 팔레트
test("C2.1.2.1 색 고르기 — 누른 색으로 찍힘", () => {
  const a = P.newPicture(4, 4);
  const b = P.paintColor(a, [[1, 1]], "#29adff");
  assert.deepEqual(pixel(P.composite(b), 1, 1), [0x29, 0xad, 0xff, 255]);
  assert.equal(a.palette.colors.length, 16);
});

test("C2.1.2.2 잠금 — 어떤 방법으로도 팔레트 밖 색 칸이 0", () => {
  const palette = Pal.newPalette(["#000000", "#ffffff"], true);
  let a = P.newPicture(4, 4, { palette });
  a = P.paintColor(a, [[0, 0]], "#fe0101");
  a = P.pasteImage(a, solid(2, 2, [200, 200, 200, 255]), 1, 1).pic;
  a = P.paint(a, [[3, 3]], 7); // 없는 번호는 무시
  a = P.fill(a, 3, 0, 9);
  a = P.addLayer(a).pic;
  a = P.setLayerProps(a, 1, { blend: "multiply" });
  a = P.paintColor(a, [[1, 1]], "#808080", { layer: 1 });
  assert.equal(a.palette.colors.length, 2);
  for (const l of a.layers) assert.ok(l.cells.every((v) => v <= 2));
  const img = P.composite(a);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const [r, g, b, al] = pixel(img, x, y);
      if (al) assert.ok(["#000000", "#ffffff"].includes(Pal.rgbToHex(r, g, b)));
    }
  }
});

test("C2.1.2.3 붙여넣기 바꿈 — 바꾼 칸 수가 알림과 같음", () => {
  const a = P.newPicture(4, 4, { palette: Pal.newPalette(["#000000", "#ffffff"], true) });
  const img = solid(3, 2, [10, 10, 10, 255]);
  img.data.set([255, 255, 255, 255], 0);
  const r = P.pasteImage(a, img, 0, 0);
  assert.equal(r.replaced, 5);
  assert.equal(r.notice, "5칸을 가장 가까운 색으로 바꿨어요");
});

test("C2.1.2.4 끌어오기 — 프로젝트 색이 같은 값으로 들어옴", () => {
  const project = ["#123456", "#ABCDEF"];
  const r = Pal.importColors(Pal.newPalette(["#000000"]), project);
  assert.deepEqual(r.palette.colors, ["#000000", "#123456", "#abcdef"]);
  project[0] = "#999999"; // 복사라서 안 바뀜
  assert.equal(r.palette.colors[1], "#123456");
});

test("C2.1.2.5 64 한계 — 65번째는 안 만들어짐", () => {
  let p = Pal.newPalette([]);
  for (let i = 0; i < 64; i++) p = Pal.addColor(p, Pal.rgbToHex(i, 0, 0)).palette;
  const r = Pal.addColor(p, "#ffffff");
  assert.equal(r.ok, false);
  assert.equal(r.palette.colors.length, 64);
});

test("C2.1.2 팔레트: 쓰는 색 빼기는 먼저 묻고, 바꾸면 가까운 색으로", () => {
  const a = picOf(["12"], { palette: Pal.newPalette(["#000000", "#111111", "#ffffff"]) });
  assert.equal(Pal.removeColor(a, 1).reason, "in-use");
  const r = Pal.removeColor(a, 1, { replace: true });
  assert.deepEqual(rowsOf(r.pic), ["11"]);
  assert.equal(r.pic.palette.colors.length, 2);
});

// ── C2.1.3 확대와 격자
test("C2.1.3.1 확대 한계 — 3200%에서 더 안 커짐", () => {
  assert.equal(P.clampZoom(6400), 3200);
  assert.equal(P.clampZoom(50), 100);
});

test("C2.1.3.2 번짐 0 — 2·3·4배에서 가장 가까운 칸 방식", () => {
  const img = P.composite(picOf(["1.9", ".a."]));
  for (const n of [2, 3, 4]) {
    const big = P.scaleNearest(img, n);
    assert.equal(big.width, 3 * n);
    for (let y = 0; y < big.height; y++) {
      for (let x = 0; x < big.width; x++) assert.deepEqual(pixel(big, x, y), pixel(img, Math.floor(x / n), Math.floor(y / n)));
    }
  }
});

test("C2.1.3.3 격자 — 선이 칸 경계에 맞음", () => {
  assert.deepEqual(P.gridLines(3, 2, 800).x, [0, 8, 16, 24]);
  assert.deepEqual(P.gridLines(3, 2, 800).y, [0, 8, 16]);
  assert.deepEqual(P.gridLines(3, 2, 300).x, []);
});

test("C2.1.3.4 이어 보기 — 가장자리를 그리면 옆 복사본에 바로 보임", () => {
  const a = P.newPicture(4, 4);
  const b = P.paint(a, [P.wrapPoint(a, 11, 5)], 9); // 복사본 위에 찍기
  assert.equal(P.getCell(b, 3, 1), 9);
  const view = P.tiledView(P.composite(b), 3);
  for (const x of [3, 7, 11]) for (const y of [1, 5, 9]) assert.equal(pixel(view, x, y)[3], 255);
});

// ── C2.1.4 대칭과 테두리
test("C2.1.4.1 세로 대칭 — 뒤집어 겹치면 차이 0", () => {
  const b = P.pencil(P.newPicture(8, 8), [[0, 0], [2, 5]], 1, { symmetry: "vertical" });
  assert.deepEqual(P.flipPicture(b).layers[0].cells, b.layers[0].cells);
  const c = P.pencil(P.newPicture(8, 8), [[1, 2]], 1, { symmetry: "both" });
  assert.equal(count(c.layers[0].cells, 1), 4);
});

test("C2.1.4.2 홀수 넓이 — 가운데 칸은 한 번만 칠해짐", () => {
  const pic = P.newPicture(5, 5);
  assert.deepEqual(P.symmetryPoints(pic, [[2, 1]], "vertical"), [[2, 1]]);
  assert.equal(P.symmetryPoints(pic, [[2, 2]], "both").length, 1);
});

test("C2.1.4.3 테두리 — 색 칸에 닿은 빈 칸만 정한 색", () => {
  const a = picOf([".....", ".....", "..1..", ".....", "....."]);
  assert.deepEqual(rowsOf(P.outline(a, 2)), [".....", "..2..", ".212.", "..2..", "....."]);
  const b = picOf([".....", ".111.", ".111.", ".111.", "....."]);
  assert.deepEqual(rowsOf(P.outline(b, 2, { side: "inside" })), [".....", ".222.", ".212.", ".222.", "....."]);
  assert.deepEqual(rowsOf(P.innerShadow(b, 3, { from: "top" })), [".....", ".333.", ".111.", ".111.", "....."]);
});

test("C2.1.4.4 되돌리기 — 한 번에 테두리가 사라짐", () => {
  const a = picOf(["...", ".1.", "..."]);
  let h = H.record(H.newHistory(a), P.outline(a, 2));
  h = H.undo(h);
  assert.deepEqual(rowsOf(h.present), rowsOf(a));
  assert.equal(h.past.length, 0);
});

test("C2.1.4.5 가장자리 안내 — 끝에 닿은 그림에서 뜸", () => {
  assert.match(P.outlineNotice(picOf(["1..", "...", "..."])), /가장자리/);
  assert.equal(P.outlineNotice(picOf(["...", ".1.", "..."])), null);
});

test("C2.1 되돌리기: 한 번 끌기 = 한 번, 100번까지, 다시 하기", () => {
  let h = H.beginDrag(H.newHistory(P.newPicture(8, 8)));
  for (let x = 0; x < 5; x++) h = H.record(h, P.paint(h.present, [[x, 0]], 1));
  h = H.endDrag(h);
  assert.equal(h.past.length, 1);
  h = H.undo(h);
  assert.equal(count(h.present.layers[0].cells, 1), 0);
  assert.equal(count(H.redo(h).present.layers[0].cells, 1), 5);
  let n = H.newHistory(0);
  for (let i = 1; i <= 150; i++) n = H.record(n, i);
  assert.equal(n.past.length, 100);
  for (let i = 0; i < 200; i++) n = H.undo(n);
  assert.equal(n.present, 50);
});

// ── C2.1.5 색 바꾸기
test("C2.1.5.1 전체 바꾸기 — 옛 색 칸이 0", () => {
  let a = P.addLayer(picOf(["11.2"])).pic;
  a = P.paint(a, [[2, 0]], 1, { layer: 1 });
  const r = Pal.replaceColor(a, 1, 9);
  for (const l of r.pic.layers) assert.equal(count(l.cells, 1), 0);
  assert.equal(r.count, 3);
});

test("C2.1.5.2 범위 — 고른 곳 밖은 그대로", () => {
  const a = picOf(["1111"]);
  const r = Pal.replaceColor(a, 1, 2, { scope: "selection", selection: P.selectRect(a, 0, 0, 1, 0) });
  assert.deepEqual(rowsOf(r.pic), ["2211"]);
});

test("C2.1.5.3 칸 수 — 알림 수와 바뀐 수가 같음", () => {
  const a = picOf(["1.1", "111"]);
  const r = Pal.replaceColor(a, 1, 3);
  assert.equal(count(r.pic.layers[0].cells, 3), 5);
  assert.equal(r.message, "5칸이 바뀌어요");
  assert.equal(Pal.replaceColor(a, 7, 3).message, "바꿀 칸이 없어요");
});

test("C2.1.5.4 팔레트 끼우기 — 순서대로 색이 바뀜", () => {
  const a = picOf(["123"]);
  const r = Pal.swapPalette(a, ["#111111", "#222222"]);
  assert.deepEqual(r.pic.palette.colors.slice(0, 3), ["#111111", "#222222", a.palette.colors[2]]);
  assert.equal(r.kept, 14);
  assert.deepEqual(pixel(P.composite(r.pic), 1, 0), [0x22, 0x22, 0x22, 255]);
});

test("C2.1.5.5 새 자산 저장 — 원래 그림은 그대로", () => {
  const a = picOf(["12"]);
  const before = JSON.stringify([a.palette, [...a.layers[0].cells]]);
  Pal.swapPalette(a, ["#ff0000"]);
  Pal.replaceColor(a, 1, 2);
  assert.equal(JSON.stringify([a.palette, [...a.layers[0].cells]]), before);
});

// ── C2.1.6 층
test("C2.1.6.1 층 더하기 — 위에 빈 층", () => {
  const r = P.addLayer(picOf(["1"]));
  assert.equal(r.pic.layers.length, 2);
  assert.equal(r.pic.layers[1].cells[0], 0);
  assert.deepEqual(P.moveLayer(r.pic, 1, 0).layers.map((l) => l.name), ["층 2", "층 1"]);
});

test("C2.1.6.2 16 한계 — 17번째 안 만들어짐", () => {
  let a = P.newPicture(2, 2);
  for (let i = 0; i < 15; i++) a = P.addLayer(a).pic;
  const r = P.addLayer(a);
  assert.equal(r.ok, false);
  assert.equal(r.pic.layers.length, 16);
});

test("C2.1.6.3 섞기 셋 — 다른 방식은 목록에 없음", () => {
  assert.deepEqual(P.BLENDS, ["normal", "multiply", "screen"]);
  assert.throws(() => P.setLayerProps(P.newPicture(2, 2), 0, { blend: "overlay" }));
});

test("C2.1.6.4 잠금 색 — 합쳐도 팔레트 밖 색 0", () => {
  const palette = Pal.newPalette(["#808080", "#ffffff", "#000000"], true);
  for (const blend of P.BLENDS) {
    let a = P.addLayer(picOf(["1"], { palette })).pic;
    a = P.setLayerProps(P.paint(a, [[0, 0]], 1, { layer: 1 }), 1, { blend });
    const [r, g, b] = pixel(P.composite(a), 0, 0);
    assert.ok(palette.colors.includes(Pal.rgbToHex(r, g, b)));
  }
});
