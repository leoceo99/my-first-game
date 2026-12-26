// 아트실 C2.5 인물 표정 세트 — 층·표정·깜빡임과 입·자리·벌. 화면 없이 돌아요.
// 나뭇가지: design/plan/branches/C-art/C2.5.md
// 인물 = { name, base: 그림, layers: [{ id, group, name, image: { width, height, data? }, x, y }],
//          expressions: [{ id, name, on: [층 id], noBlink }], outfits: [{ name, swap: { 층 id: 그림 } }], blink, mouth }
// 함수는 입력을 바꾸지 않고 새 값을 돌려줘요.
import { newId } from "./pixel.js";

export const MAX_EXPRESSIONS = 24;
export const MAX_PORTRAIT_LAYERS = 32;
export const MAX_OUTFITS = 8;
export const MAX_NAME = 20;
export const MAX_BYTES = 20 * 1024 * 1024;
export const GROUPS = ["눈", "입", "눈썹", "볼", "옷"];
export const BLINK_FRAME_MS = 20;
export const MOUTH_PER_SEC = 8;

export function newPortrait(name, base) {
  return { name, base, layers: [], expressions: [], outfits: [{ name: "기본", swap: {} }], blink: null, mouth: null };
}

// ── C2.5.1 바탕과 층 ─────────────────────────────────────────

export function addPortraitLayer(p, group, name, image, { x = 0, y = 0 } = {}) {
  if (p.layers.length >= MAX_PORTRAIT_LAYERS) return { ok: false, reason: "층은 32장까지예요", portrait: p };
  const layer = { id: newId("y"), group, name, image, x, y };
  return { ok: true, id: layer.id, portrait: { ...p, layers: [...p.layers, layer] } };
}

export const groupLayers = (p) => p.layers.reduce((g, l) => ({ ...g, [l.group]: [...(g[l.group] ?? []), l] }), {});

export const portraitBytes = (p) => [p.base, ...p.layers.map((l) => l.image), ...p.outfits.flatMap((o) => Object.values(o.swap))]
  .reduce((n, img) => n + img.width * img.height * 4, 0);

export const sizeNotice = (p) => (portraitBytes(p) > MAX_BYTES ? "인물이 커요. 줄여 저장할까요?" : null);

/** 고른 표정·벌에서 보이는 층(벌에서 안 바꾼 층은 기본 벌 그림). */
export function visibleLayers(p, expressionName, outfitName = "기본") {
  const ex = p.expressions.find((e) => e.name === expressionName);
  const swap = p.outfits.find((o) => o.name === outfitName)?.swap ?? {};
  return p.layers.filter((l) => !ex || ex.on.includes(l.id)).map((l) => ({ ...l, image: swap[l.id] ?? l.image }));
}

/** 바탕 위에 층을 얹은 RGBA. */
export function renderPortrait(p, layers) {
  const out = { width: p.base.width, height: p.base.height, data: new Uint8ClampedArray(p.base.data) };
  for (const l of layers) {
    for (let j = 0; j < l.image.height; j++) {
      for (let i = 0; i < l.image.width; i++) {
        const [x, y] = [l.x + i, l.y + j];
        if (x < 0 || y < 0 || x >= out.width || y >= out.height) continue;
        const s = (j * l.image.width + i) * 4;
        const d = (y * out.width + x) * 4;
        const a = l.image.data[s + 3] / 255;
        if (!a) continue;
        for (let k = 0; k < 3; k++) out.data[d + k] = l.image.data[s + k] * a + out.data[d + k] * (1 - a);
        out.data[d + 3] = Math.max(out.data[d + 3], l.image.data[s + 3]);
      }
    }
  }
  return out;
}

// ── C2.5.2 이름 붙인 표정 ────────────────────────────────────

const freeExpressionName = (p, name, selfId) => {
  const used = p.expressions.filter((e) => e.id !== selfId).map((e) => e.name);
  const base = (name ?? "").trim().slice(0, MAX_NAME);
  if (base && !used.includes(base)) return base;
  for (let n = base ? 2 : p.expressions.length + 1; ; n++) {
    const next = base ? `${base.slice(0, MAX_NAME - 3)} ${n}` : `표정 ${n}`;
    if (!used.includes(next)) return next;
  }
};

export function addExpression(p, name, on) {
  if (p.expressions.length >= MAX_EXPRESSIONS) return { ok: false, reason: "표정은 24개까지예요", portrait: p };
  const ex = { id: newId("e"), name: freeExpressionName(p, name), on: [...on], noBlink: false };
  return { ok: true, expression: ex, portrait: { ...p, expressions: [...p.expressions, ex] } };
}

/** 이름을 바꾸면 대본(줄 = { character, expression })의 이름도 함께 바꿔요. */
export function renameExpression(p, oldName, newName, script = []) {
  const ex = p.expressions.find((e) => e.name === oldName);
  if (!ex) return { portrait: p, script };
  const name = freeExpressionName(p, newName, ex.id);
  return {
    portrait: { ...p, expressions: p.expressions.map((e) => (e === ex ? { ...e, name } : e)) },
    script: script.map((l) => (l.character === p.name && l.expression === oldName ? { ...l, expression: name } : l)),
  };
}

// ── C2.5.3 눈 깜빡임 · 입 움직임 ─────────────────────────────

/** 다음 깜빡임까지(ms): 2~6초. */
export const blinkInterval = (random = Math.random) => 2000 + random() * 4000;

/** 깜빡임 시작에서 ms 뒤의 눈 층 id. blink = { open, half, closed }. 안 정했으면 null. */
export function blinkLayer(p, expressionName, ms) {
  if (!p.blink) return null;
  if (p.expressions.find((e) => e.name === expressionName)?.noBlink) return null;
  const seq = [p.blink.open, p.blink.half, p.blink.closed, p.blink.half, p.blink.open];
  return seq[Math.max(0, Math.min(seq.length - 1, Math.floor(ms / BLINK_FRAME_MS)))];
}

/** 말하기: mouth = [닫, 벌, 크게]. 글이 나오는 동안 초당 8번 바뀌고 다 나오면 닫아요. */
export function mouthLayer(p, ms, typing) {
  if (!p.mouth?.length) return null;
  if (!typing) return p.mouth[0];
  return p.mouth[Math.floor((ms * MOUTH_PER_SEC) / 1000) % p.mouth.length];
}

// ── C2.5.4 크기와 자리 ───────────────────────────────────────

export const SLOTS = { left: 0.25, center: 0.5, right: 0.75 };

/** 발 중앙(아래 중앙)이 기준. 화면 안 네모와 알림. */
export function placePortrait(p, screen, slot = "center", { scale = 100, floor = screen.height } = {}) {
  const k = Math.max(10, Math.min(200, scale)) / 100;
  const width = p.base.width * k;
  const height = p.base.height * k;
  const x = screen.width * SLOTS[slot] - width / 2;
  const y = floor - height;
  const out = x < 0 || y < 0 || x + width > screen.width || floor > screen.height;
  return { x, y, width, height, notice: out ? (y < 0 ? "머리가 화면 밖으로 나가요" : "인물이 화면 밖으로 나가요") : null };
}

// ── C2.5.5 같은 인물 여러 벌 ─────────────────────────────────

export function addOutfit(p, name) {
  if (p.outfits.length >= MAX_OUTFITS) return { ok: false, reason: "벌은 8개까지예요", portrait: p };
  return { ok: true, portrait: { ...p, outfits: [...p.outfits, { name, swap: {} }] } };
}

export const swapOutfitLayer = (p, outfit, layerId, image) => ({
  ...p,
  outfits: p.outfits.map((o) => (o.name === outfit ? { ...o, swap: { ...o.swap, [layerId]: image } } : o)),
});

/** 기본 벌의 층 그림 고치기 — 안 바꾼 벌은 따라 바뀌어요. */
export const setLayerImage = (p, layerId, image) => ({ ...p, layers: p.layers.map((l) => (l.id === layerId ? { ...l, image } : l)) });

/** 표정 이름은 모든 벌이 함께 써요. */
export const expressionNames = (p) => p.expressions.map((e) => e.name);
