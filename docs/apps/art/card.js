// 아트실 C2.6 카드 그림 틀 — 자리·값 잇기·틀 갈래·미리 보기 검사. 화면 없이 돌아요.
// 나뭇가지: design/plan/branches/C-art/C2.6.md
// 틀 = { id, name, width, height, image, slots: [{ id, type, x, y, w, h, size, lines, field, show, icon }], mark }
// 카드 = 데이터 표의 한 줄 { 칸 이름: 값 }. 글자 너비는 measure(글, 크기)로 받아요(화면에서는 canvas).
// 함수는 입력을 바꾸지 않고 새 값을 돌려줘요.
import { newId } from "./pixel.js";

export const CARD_W = 750;
export const CARD_H = 1050;
export const MAX_SLOTS = 24;
export const MIN_FONT = 12;
export const MAX_ICONS = 10;
export const SLOT_TYPES = ["art", "name", "cost", "kind", "effect"];

export const newFrameTemplate = (name = "보통", { width = CARD_W, height = CARD_H } = {}) =>
  ({ id: newId("k"), name, width, height, image: null, slots: [], mark: name });

// ── C2.6.1 틀 그리기 ─────────────────────────────────────────

/** 비율이 5:7과 다르면 물어요. 고르기 전에는 바꾸지 않아요. */
export function placeImage(frame, image, choice) {
  const differs = Math.abs(image.width / image.height - frame.width / frame.height) > 0.005;
  if (differs && !choice) return { frame, ask: "비율이 5:7과 달라요. 늘릴까요, 여백을 둘까요?" };
  return { frame: { ...frame, image, fit: differs ? choice : "stretch" }, ask: null };
}

/** 9칸 늘임: 모서리는 그대로, 변·가운데만 늘려요. img = RGBA, m = 모서리 두께. */
export function nineSlice(img, m, width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  const map = (v, out, src) => {
    if (v < m) return v;
    if (v >= out - m) return src - (out - v);
    return m + Math.floor(((v - m) * (src - 2 * m)) / (out - 2 * m));
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (map(y, height, img.height) * img.width + map(x, width, img.width)) * 4;
      data.set(img.data.subarray(s, s + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

// ── C2.6.2 자리 놓기 ─────────────────────────────────────────

const inFrame = (frame, r) => {
  const w = Math.max(1, Math.min(frame.width, r.w));
  const h = Math.max(1, Math.min(frame.height, r.h));
  return { w, h, x: Math.max(0, Math.min(frame.width - w, r.x)), y: Math.max(0, Math.min(frame.height - h, r.y)) };
};

/** 끌어 그린 네모가 자리. 틀 밖이면 안으로 당겨요. */
export function addSlot(frame, type, from, to, extra = {}) {
  if (frame.slots.length >= MAX_SLOTS) return { ok: false, reason: "자리는 24개까지예요", frame };
  if (!SLOT_TYPES.includes(type)) throw new Error(`모르는 자리: ${type}`);
  const rect = inFrame(frame, { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) });
  const slot = { id: newId("o"), type, size: 48, lines: 1, field: null, show: "text", icon: null, ...rect, ...extra };
  return { ok: true, slot, frame: { ...frame, slots: [...frame.slots, slot] } };
}

/** 화살표 1칸(Shift 10칸), Delete로 빼기. */
export function slotKey(frame, slotId, key, { shift = false } = {}) {
  if (key === "Delete") return { ...frame, slots: frame.slots.filter((s) => s.id !== slotId) };
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (!step) return frame;
  const n = shift ? 10 : 1;
  return { ...frame, slots: frame.slots.map((s) => (s.id === slotId ? { ...s, ...inFrame(frame, { ...s, x: s.x + step[0] * n, y: s.y + step[1] * n }) } : s)) };
}

/** 어림 너비: 한글 등은 크기만큼, 영문·숫자는 0.55배. */
export const roughMeasure = (text, size) => [...text].reduce((n, c) => n + (c.charCodeAt(0) < 128 ? size * 0.55 : size), 0);

function countLines(text, width, size, measure) {
  let lines = 0;
  for (const para of String(text).split("\n")) {
    let line = "";
    lines++;
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, size) <= width) { line = next; continue; }
      if (line) lines++;
      line = "";
      for (const ch of word) {
        if (line && measure(line + ch, size) > width) { lines++; line = ""; }
        line += ch;
      }
    }
  }
  return lines;
}

/** 넘치면 12까지 줄이고, 그래도 넘치면 overflow. */
export function fitText(slot, text, measure = roughMeasure) {
  const fits = (size) => {
    const lines = countLines(text, slot.w, size, measure);
    return lines <= slot.lines && lines * size * 1.2 <= slot.h;
  };
  for (let size = slot.size; size >= MIN_FONT; size--) if (fits(size)) return { size, overflow: false };
  return { size: Math.min(slot.size, MIN_FONT), overflow: true };
}

// ── C2.6.3 값 잇기 ───────────────────────────────────────────

export const bindSlot = (frame, slotId, field, props = {}) =>
  ({ ...frame, slots: frame.slots.map((s) => (s.id === slotId ? { ...s, ...props, field } : s)) });

/** 자리 하나에 그릴 것. state: "unbound" · "broken"(빨강) · "ok" · "no-art" */
export function slotContent(slot, card, columns, { measure, translate = (v) => v } = {}) {
  if (!slot.field) return { state: "unbound" };
  if (!columns.includes(slot.field)) return { state: "broken", message: "칸이 지워졌어요. 다시 골라 주세요" };
  const value = card[slot.field] ?? "";
  if (slot.type === "art") return value ? { state: "ok", art: value } : { state: "no-art" };
  if (slot.show === "icon") {
    const n = Math.max(0, Math.floor(Number(value) || 0));
    return n > MAX_ICONS ? { state: "ok", icons: [slot.icon], text: String(n) } : { state: "ok", icons: Array(n).fill(slot.icon) };
  }
  const text = String(translate(value));
  return { state: "ok", text, ...fitText(slot, text, measure) };
}

export const cardsWithoutArt = (frame, cards, columns) => cards
  .filter((c) => frame.slots.some((s) => s.type === "art" && slotContent(s, c, columns).state === "no-art"));

// ── C2.6.4 틀 갈래 ───────────────────────────────────────────

/** rules = [{ field, value, frameId }] — 위에서부터 처음 맞는 틀, 없으면 기본 틀. */
export function frameFor(card, { frames, rules, defaultId, back = null }, { flipped = false } = {}) {
  if (flipped) return { back };
  const hit = rules.find((r) => card[r.field] === r.value && frames.some((f) => f.id === r.frameId));
  return frames.find((f) => f.id === (hit?.frameId ?? defaultId));
}

/** 색만으로 구분하지 않기: 모양·글 표시(mark)가 겹치는 틀 이름들. */
export function sameMarkFrames(frames) {
  return frames.filter((f) => !f.mark || frames.some((g) => g !== f && g.mark === f.mark)).map((f) => f.name);
}

// ── C2.6.5 미리 보기 ─────────────────────────────────────────

export const SAMPLE_CARD = { name: "견본 카드", cost: 1, kind: "주문", effect: "적에게 1 피해", art: "" };

export const previewCards = (cards) => (cards.length ? cards : [SAMPLE_CARD]);

export function longestCard(cards, field = "effect") {
  return previewCards(cards).reduce((a, b) => ([...String(b[field] ?? "")].length > [...String(a[field] ?? "")].length ? b : a));
}

/** 넘치는 카드 목록. translate로 다른 언어 글을 넣어 다시 검사해요. */
export function overflowCards(cards, style, columns, opts = {}) {
  const list = previewCards(cards).filter((c) => frameFor(c, style).slots
    .some((s) => slotContent(s, c, columns, opts).overflow));
  return { cards: list, message: list.length ? `넘치는 카드 ${list.length}장` : "모두 잘 들어가요" };
}
