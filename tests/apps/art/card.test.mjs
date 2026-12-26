// C2.6 카드 그림 틀 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/C-art/C2.6.md
// 화면·시간 재기가 있어야 하는 잎(C2.6.1.4, C2.6.1.5, C2.6.3.3, C2.6.5.3)은 화면을 만든 뒤 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../../../docs/apps/art/card.js";
import { solid, pixel } from "./helpers.mjs";

const COLUMNS = ["name", "cost", "effect", "art", "rarity"];
const make = (type, extra = {}, size = { x: 400, y: 200 }) =>
  C.addSlot(C.newFrameTemplate(), type, { x: 0, y: 0 }, size, extra);
const effectFrame = (extra) => make("effect", { field: "effect", size: 40, lines: 2, ...extra }).frame;

// ── C2.6.1 틀
test("C2.6.1.1 기본 크기 — 새 틀이 750×1050", () => {
  const f = C.newFrameTemplate();
  assert.deepEqual([f.width, f.height], [750, 1050]);
});

test("C2.6.1.2 비율 묻기 — 다른 비율 그림에서 뜸", () => {
  const f = C.newFrameTemplate();
  const r = C.placeImage(f, { width: 800, height: 800 });
  assert.match(r.ask, /5:7/);
  assert.equal(r.frame.image, null);
  assert.equal(C.placeImage(f, { width: 800, height: 800 }, "pad").frame.fit, "pad");
  assert.equal(C.placeImage(f, { width: 500, height: 700 }).ask, null);
});

test("C2.6.1.3 9칸 — 늘여도 모서리 픽셀이 같음", () => {
  const img = solid(8, 8, [1, 1, 1, 255]);
  for (let i = 0; i < 64; i++) img.data[i * 4] = i;
  const big = C.nineSlice(img, 3, 30, 20);
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 3; x++) {
      assert.deepEqual(pixel(big, x, y), pixel(img, x, y));
      assert.deepEqual(pixel(big, 27 + x, 17 + y), pixel(img, 5 + x, 5 + y));
      assert.deepEqual(pixel(big, 27 + x, y), pixel(img, 5 + x, y));
      assert.deepEqual(pixel(big, x, 17 + y), pixel(img, x, 5 + y));
    }
  }
});

// ── C2.6.2 자리
test("C2.6.2.1 자리 놓기 — 끈 네모가 자리", () => {
  const r = C.addSlot(C.newFrameTemplate(), "name", { x: 300, y: 90 }, { x: 100, y: 40 });
  assert.deepEqual([r.slot.x, r.slot.y, r.slot.w, r.slot.h], [100, 40, 200, 50]);
  const out = C.addSlot(C.newFrameTemplate(), "art", { x: 700, y: -50 }, { x: 900, y: 150 }).slot;
  assert.deepEqual([out.x, out.y], [550, 0]);
});

test("C2.6.2.2 줄이기 — 긴 글은 작아지고 12픽셀 아래로는 안 감", () => {
  const slot = { w: 200, h: 100, size: 48, lines: 2 };
  assert.equal(C.fitText(slot, "가").size, 48); // 짧은 글은 그대로
  const long = C.fitText(slot, "가나다라 ".repeat(5));
  assert.ok(long.size < 48 && long.size >= 12 && !long.overflow);
  assert.equal(C.fitText(slot, "가".repeat(500)).size, 12);
});

test("C2.6.2.3 넘침 경고 — 12픽셀로도 넘치면 표시", () => {
  assert.equal(C.fitText({ w: 100, h: 40, size: 20, lines: 2 }, "가".repeat(17)).overflow, true);
  assert.equal(C.fitText({ w: 100, h: 40, size: 20, lines: 2 }, "가".repeat(16)).overflow, false);
});

test("C2.6.2.4 24 한계 — 25번째 안 만들어짐", () => {
  let f = C.newFrameTemplate();
  for (let i = 0; i < 24; i++) f = C.addSlot(f, "name", { x: 0, y: 0 }, { x: 9, y: 9 }).frame;
  const r = C.addSlot(f, "name", { x: 0, y: 0 }, { x: 9, y: 9 });
  assert.equal(r.ok, false);
  assert.equal(r.frame.slots.length, 24);
});

test("C2.6.2.5 키보드 옮기기 — 마우스 없이 자리를 옮김", () => {
  const { frame, slot } = make("name");
  let f = C.slotKey(frame, slot.id, "ArrowRight");
  f = C.slotKey(f, slot.id, "ArrowDown", { shift: true });
  assert.deepEqual([f.slots[0].x, f.slots[0].y], [1, 10]);
  assert.equal(C.slotKey(f, slot.id, "Delete").slots.length, 0);
});

// ── C2.6.3 값 잇기
test("C2.6.3.1 값 채움 — 데이터 이름이 카드에 보임", () => {
  const { frame, slot } = make("name");
  const f = C.bindSlot(frame, slot.id, "name");
  assert.equal(C.slotContent(f.slots[0], { name: "불덩이" }, COLUMNS).text, "불덩이");
  assert.equal(C.slotContent(slot, { name: "x" }, COLUMNS).state, "unbound");
});

test("C2.6.3.2 아이콘 반복 — 비용 3이면 아이콘 3개", () => {
  const { slot } = make("cost", { field: "cost", show: "icon", icon: "💧" });
  assert.deepEqual(C.slotContent(slot, { cost: 3 }, COLUMNS).icons, ["💧", "💧", "💧"]);
  const many = C.slotContent(slot, { cost: 14 }, COLUMNS);
  assert.deepEqual([many.icons.length, many.text], [1, "14"]);
});

test("C2.6.3.4 끊김 — 칸을 지우면 빨간 자리", () => {
  const { slot } = make("name", { field: "name" });
  assert.equal(C.slotContent(slot, {}, ["cost"]).state, "broken");
});

test("C2.6.3.5 그림 없음 — 목록에 그 카드가 나옴", () => {
  const { frame } = make("art", { field: "art" });
  const cards = [{ name: "a", art: "a.png" }, { name: "b", art: "" }];
  assert.deepEqual(C.cardsWithoutArt(frame, cards, COLUMNS).map((c) => c.name), ["b"]);
});

// ── C2.6.4 틀 갈래
const frames = ["보통", "전설", "영웅"].map((n) => C.newFrameTemplate(n));
const style = {
  frames, defaultId: frames[0].id, back: "뒷면.png",
  rules: [{ field: "rarity", value: "전설", frameId: frames[1].id }, { field: "kind", value: "주문", frameId: frames[2].id }],
};

test("C2.6.4.1 갈아 끼우기 — 전설 카드만 전설 틀", () => {
  assert.equal(C.frameFor({ rarity: "전설" }, style).name, "전설");
  assert.equal(C.frameFor({ rarity: "보통" }, style).name, "보통");
});

test("C2.6.4.2 차례 — 둘 다 맞으면 위의 것", () => {
  assert.equal(C.frameFor({ rarity: "전설", kind: "주문" }, style).name, "전설");
  assert.equal(C.frameFor({ rarity: "전설", kind: "주문" }, { ...style, rules: [...style.rules].reverse() }).name, "영웅");
});

test("C2.6.4.3 기본 틀 — 맞는 것이 없을 때", () => {
  assert.equal(C.frameFor({}, style).id, frames[0].id);
});

test("C2.6.4.4 뒷면 — 뒤집으면 뒷면 그림", () => {
  assert.equal(C.frameFor({}, style, { flipped: true }).back, "뒷면.png");
});

test("C2.6.4.5 색만 아님 — 희귀도마다 모양이나 글 표시가 다름", () => {
  assert.deepEqual(C.sameMarkFrames(frames), []);
  assert.deepEqual(C.sameMarkFrames([frames[0], { ...frames[1], mark: "보통" }]), ["보통", "전설"]);
});

// ── C2.6.5 미리 보기
const tight = effectFrame({ lines: 1, size: 20 });
const tightStyle = { frames: [tight], rules: [], defaultId: tight.id };
const cards = [{ name: "a", effect: "짧다" }, { name: "b", effect: "아주 긴 효과 글 ".repeat(20) }, { name: "c", effect: "중간 글" }];

test("C2.6.5.1 가장 긴 글 — 효과 글자 수가 가장 많은 카드가 뜸", () => {
  assert.equal(C.longestCard(cards).name, "b");
});

test("C2.6.5.2 넘침 목록 — 넘치는 카드와 수가 정확", () => {
  const r = C.overflowCards(cards, tightStyle, COLUMNS);
  assert.deepEqual(r.cards.map((c) => c.name), ["b"]);
  assert.equal(r.message, "넘치는 카드 1장");
  assert.equal(C.overflowCards([cards[0]], tightStyle, COLUMNS).message, "모두 잘 들어가요");
});

test("C2.6.5.4 언어 바꾸기 — 번역 글로 다시 검사", () => {
  const translate = (v) => (v === "짧다" ? "a very long translated sentence ".repeat(10) : v);
  const r = C.overflowCards(cards, tightStyle, COLUMNS, { translate });
  assert.deepEqual(r.cards.map((c) => c.name), ["a", "b"]);
});

test("C2.6.5.5 빈 표 — 견본 카드가 보임", () => {
  assert.deepEqual(C.previewCards([]), [C.SAMPLE_CARD]);
  assert.equal(C.longestCard([]).name, "견본 카드");
});
