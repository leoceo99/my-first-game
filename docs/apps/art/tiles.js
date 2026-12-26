// 아트실 C2.4 타일 세트 — 칸·이어 보기·자동 이어짐·부딪힘·움직이는 타일·쓰는 곳. 화면 없이 돌아요.
// 나뭇가지: design/plan/branches/C-art/C2.4.md
// 세트 = { id, size, nextId, tiles: [칸], rules: [규칙] }, 칸 = { id, name, pic, collision, kind, values, frames, frameMs }
// 지도(A5)는 칸 id를 가리켜요. 함수는 입력을 바꾸지 않고 새 값을 돌려줘요.
import { newPicture, newId, composite } from "./pixel.js";

export const TILE_SIZES = [16, 32, 48, 64];
export const DEFAULT_TILE = 16;
export const MAX_TILES = 1024;
export const MAX_RULES = 8;
export const MAX_VALUES = 8;
export const MAX_TILE_FRAMES = 8;
export const DEFAULT_TILE_MS = 150;
export const SEAM_LIMIT = 0.15;
export const COLLISIONS = ["none", "full", "half-top", "half-bottom", "slope-left", "slope-right"];
export const KINDS = ["ground", "water", "spike", "ladder"];

export function newTileSet(size = DEFAULT_TILE, name = "타일 세트") {
  if (!TILE_SIZES.includes(size)) throw new Error("타일 칸은 16·32·48·64픽셀이에요");
  return { id: newId("s"), name, size, nextId: 1, tiles: [], rules: [] };
}

const newTile = (id, pic) => ({ id, name: "", pic, collision: "none", kind: null, values: {}, frames: [], frameMs: DEFAULT_TILE_MS });
export const getTile = (set, id) => set.tiles.find((t) => t.id === id);
const patchTile = (set, id, patch) => ({ ...set, tiles: set.tiles.map((t) => (t.id === id ? { ...t, ...patch } : t)) });

const clonePic = (pic) => ({ ...pic, id: newId("p"), layers: pic.layers.map((l) => ({ ...l, cells: l.cells.slice() })) });

// ── C2.4.1 타일 칸 ───────────────────────────────────────────

/** 칸 더하기. 번호(id)는 한 번 주면 안 바뀌어요. */
export function addTile(set, pic = newPicture(set.size, set.size)) {
  if (set.tiles.length >= MAX_TILES) return { ok: false, reason: "한 세트는 1024칸까지예요", set };
  if (pic.w !== set.size || pic.h !== set.size) return { ok: false, reason: "한 세트는 한 크기만 써요. 새 세트를 만들까요?", set };
  const tile = newTile(set.nextId, pic);
  return { ok: true, id: tile.id, set: { ...set, nextId: set.nextId + 1, tiles: [...set.tiles, tile] } };
}

export function duplicateTile(set, id) {
  const src = getTile(set, id);
  const r = addTile(set, clonePic(src.pic));
  if (!r.ok) return r;
  const { pic, id: newTileId } = getTile(r.set, r.id);
  const copy = { ...src, id: newTileId, pic, values: { ...src.values }, frames: src.frames.map(clonePic) };
  return { ...r, set: patchTile(r.set, r.id, copy) };
}

/** 시트에서 자리 바꾸기 — 순서만 바뀌고 번호는 그대로. */
export function moveTile(set, from, to) {
  const tiles = [...set.tiles];
  tiles.splice(to, 0, ...tiles.splice(from, 1));
  return { ...set, tiles };
}

/** 이 세트를 쓰는 장면. 장면 = { name, setId, map: [[칸 id 또는 0]] } */
export const scenesUsing = (scenes, setId, tileId) => scenes
  .filter((s) => s.setId === setId && (tileId === undefined || s.map.some((r) => r.includes(tileId))))
  .map((s) => s.name);

export function removeTile(set, id, scenes = []) {
  const used = scenesUsing(scenes, set.id, id);
  const notice = used.length ? `이 칸을 쓰는 곳: ${used.join(", ")}` : null;
  return { set: { ...set, tiles: set.tiles.filter((t) => t.id !== id) }, notice };
}

/** 지도 그릴 값: 0은 안 칠함, 없어진 세트·칸은 { missing: true }(빈 칸 표시). */
export const resolveMap = (map, set) => map.map((row) => row.map((id) => {
  if (!id) return null;
  return (set && getTile(set, id)) || { missing: true };
}));

// ── C2.4.2 이어 보기 ─────────────────────────────────────────

/** 가장자리 한 줄 차이(0~1). 둘 다 빈 칸이면 0, 한쪽만 비면 1. */
export function seamCheck(pic) {
  const { data, width: w, height: h } = composite(pic);
  const at = (x, y) => (y * w + x) * 4;
  const measure = (pairs) => {
    let sum = 0;
    let clear = 0;
    for (const [a, b] of pairs) {
      const [ea, eb] = [data[a + 3] === 0, data[b + 3] === 0];
      clear += ea + eb;
      if (ea !== eb) sum += 1;
      else if (!ea) sum += (Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2])) / 765;
    }
    return { diff: sum / pairs.length, decoration: clear >= pairs.length };
  };
  const leftRight = measure(Array.from({ length: h }, (_, y) => [at(0, y), at(w - 1, y)]));
  const topBottom = measure(Array.from({ length: w }, (_, x) => [at(x, 0), at(x, h - 1)]));
  const warnings = [["위·아래", topBottom], ["왼쪽·오른쪽", leftRight]]
    .filter(([, m]) => !m.decoration && m.diff > SEAM_LIMIT)
    .map(([name, m]) => `${name} 이음 색 차이 ${Math.round(m.diff * 100)}%`);
  return { topBottom: topBottom.diff, leftRight: leftRight.diff, warnings };
}

// ── C2.4.3 자동 이어짐 ───────────────────────────────────────
// 이웃 비트: 위1 오른쪽2 아래4 왼쪽8, 모서리: 오른위16 오른아래32 왼아래64 왼위128

const SIDES = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]];
const CORNERS = [[1, -1, 16, 1 | 2], [1, 1, 32, 4 | 2], [-1, 1, 64, 4 | 8], [-1, -1, 128, 1 | 8]];

/** 모서리는 닿은 두 변이 모두 있을 때만 셈해요 → 8방향은 47가지. */
export const normalizeMask = (mask) => CORNERS.reduce((m, [, , bit, need]) => ((m & need) === need ? m : m & ~bit), mask);

export const ruleShapes = (ways) => (ways === 4
  ? Array.from({ length: 16 }, (_, i) => i)
  : [...new Set(Array.from({ length: 256 }, (_, i) => normalizeMask(i)))].sort((a, b) => a - b));

export function addRule(set, { ways = 4, name = "규칙", seed = 1 } = {}) {
  if (set.rules.length >= MAX_RULES) return { ok: false, reason: "규칙은 8개까지예요", set };
  if (ways !== 4 && ways !== 8) throw new Error("4방향 16칸이나 8방향 47칸만 있어요");
  const rule = { id: newId("r"), name, ways, seed, slots: {} };
  return { ok: true, rule, set: { ...set, rules: [...set.rules, rule] } };
}

/** 자리(이웃 모양)에 칸 넣기. 여러 칸이면 무작위 변형. */
export const setSlot = (rule, mask, tileIds) => ({ ...rule, slots: { ...rule.slots, [mask]: [tileIds].flat() } });

export const emptySlots = (rule) => ruleShapes(rule.ways).filter((m) => !rule.slots[m]?.length);

export function emptyNotice(rule) {
  const n = emptySlots(rule).length;
  return n ? `빈 자리 ${n}칸 — 노란 칸을 채워 주세요` : null;
}

export function neighborMask(grid, x, y, ways) {
  const on = (dx, dy) => Boolean(grid[y + dy]?.[x + dx]);
  let mask = 0;
  for (const [dx, dy, bit] of SIDES) if (on(dx, dy)) mask |= bit;
  if (ways === 4) return mask;
  for (const [dx, dy, bit] of CORNERS) if (on(dx, dy)) mask |= bit;
  return normalizeMask(mask);
}

/** 칸 위치로 정하는 무작위 수 — 다시 열어도 같아요. */
export function positionHash(x, y, seed = 1) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 칠한 판(참/거짓) → 칸 id 판. 칠 안 한 곳은 0, 자리가 비면 "missing"(분홍 칸). */
export const autoTile = (rule, grid) => grid.map((row, y) => row.map((v, x) => {
  if (!v) return 0;
  const list = rule.slots[neighborMask(grid, x, y, rule.ways)];
  return list?.length ? list[positionHash(x, y, rule.seed) % list.length] : "missing";
}));

// ── C2.4.4 부딪힘과 종류 ─────────────────────────────────────

/** 고른 칸들에 한 번에 붙여요. */
export function markTiles(set, ids, { collision, kind }) {
  if (collision !== undefined && !COLLISIONS.includes(collision)) throw new Error(`모르는 부딪힘: ${collision}`);
  if (kind !== undefined && kind !== null && !KINDS.includes(kind)) throw new Error(`모르는 종류: ${kind}`);
  const patch = { ...(collision !== undefined && { collision }), ...(kind !== undefined && { kind }) };
  return { ...set, tiles: set.tiles.map((t) => (ids.includes(t.id) ? { ...t, ...patch } : t)) };
}

export function addValue(set, id, name, value) {
  const { values } = getTile(set, id);
  if (name in values) return { ok: false, reason: "같은 값 이름이 있어요", set };
  if (Object.keys(values).length >= MAX_VALUES) return { ok: false, reason: "값은 8개까지예요", set };
  return { ok: true, set: patchTile(set, id, { values: { ...values, [name]: value } }) };
}

/** 게임 규칙에서 읽기. */
export const tileValue = (set, id, name) => getTile(set, id)?.values[name];

/** 칸 안 (lx, ly)가 막혔는지. slope-right는 오른쪽이 높은 비탈(◢). */
export function solidAt(collision, lx, ly, size) {
  switch (collision) {
    case "full": return true;
    case "half-top": return ly < size / 2;
    case "half-bottom": return ly >= size / 2;
    case "slope-right": return ly >= size - 1 - lx;
    case "slope-left": return ly >= lx;
    default: return false;
  }
}

export function pointSolid(set, map, px, py) {
  const tx = Math.floor(px / set.size);
  const ty = Math.floor(py / set.size);
  const tile = getTile(set, map[ty]?.[tx]);
  return Boolean(tile) && solidAt(tile.collision, px - tx * set.size, py - ty * set.size, set.size);
}

/** 간단 검사: 발 점 하나를 1픽셀씩 옆으로. 한 칸 높이 1픽셀 턱은 올라가요. */
export function walk(set, map, pos, dx) {
  let { x, y } = pos;
  const step = Math.sign(dx);
  for (let i = 0; i < Math.abs(dx); i++) {
    if (!pointSolid(set, map, x + step, y)) x += step;
    else if (!pointSolid(set, map, x + step, y - 1)) { x += step; y -= 1; }
    else break;
  }
  return { x, y };
}

// ── C2.4.5 움직이는 타일 ─────────────────────────────────────

export function addTileFrame(set, id, pic) {
  const t = getTile(set, id);
  const frames = t.frames.length ? t.frames : [t.pic];
  if (frames.length >= MAX_TILE_FRAMES) return { ok: false, reason: "장은 8개까지예요", set };
  if (pic && (pic.w !== set.size || pic.h !== set.size)) return { ok: false, reason: "한 세트는 한 크기만 써요. 새 세트를 만들까요?", set };
  return { ok: true, set: patchTile(set, id, { frames: [...frames, pic ?? clonePic(frames.at(-1))] }) };
}

/** 장이 하나로 줄면 멈춘 칸으로 돌아가요. */
export function removeTileFrame(set, id, at) {
  const t = getTile(set, id);
  const frames = t.frames.filter((_, i) => i !== at);
  if (frames.length >= 2) return patchTile(set, id, { frames });
  return patchTile(set, id, { frames: [], pic: frames[0] ?? t.pic });
}

export const isAnimated = (tile) => tile.frames.length >= 2;

/** 지도 시계(ms) 기준 — 같은 시간이면 같은 종류 타일은 같은 장. */
export const tileFrameIndex = (tile, clock) => (isAnimated(tile) ? Math.floor(clock / tile.frameMs) % tile.frames.length : 0);
export const tilePicture = (tile, clock) => (isAnimated(tile) ? tile.frames[tileFrameIndex(tile, clock)] : tile.pic);
