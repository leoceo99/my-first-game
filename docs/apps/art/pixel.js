// 아트실 C2.1 픽셀 그림 — 칸 도구·층·대칭·테두리·확대. 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/C-art/C2.1.md
// 그림 = { id, w, h, palette, layers: [{ id, name, cells: Uint8Array(w*h), visible, locked, blend }] }
// layers[0]이 맨 아래. 함수는 그림을 바꾸지 않고 새 그림을 돌려줘요(바뀐 층 배열만 복사).
import { newPalette, colorIndex, hexToRgb, nearestIndex, rgbToHex } from "./palette.js";

export const DEFAULT_SIZE = 32;
export const MAX_SIZE = 512;
export const MAX_LAYERS = 16;
export const BLENDS = ["normal", "multiply", "screen"];
export const MAX_BRUSH = 8;
export const ZOOM_MIN = 100;
export const ZOOM_MAX = 3200;
export const GRID_MIN_ZOOM = 400;

let seq = 0;
export const newId = (p = "c") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export function newLayer(w, h, name = "층 1") {
  return { id: newId("l"), name, cells: new Uint8Array(w * h), visible: true, locked: false, blend: "normal" };
}

export function newPicture(w = DEFAULT_SIZE, h = DEFAULT_SIZE, { palette = newPalette() } = {}) {
  const bad = (n) => !Number.isInteger(n) || n < 1 || n > MAX_SIZE;
  if (bad(w) || bad(h)) throw new Error("256까지는 픽셀 그림, 더 크면 C1 원화로 그려 보세요 (최대 512칸)");
  return { id: newId("p"), w, h, palette, layers: [newLayer(w, h)] };
}

const inside = (pic, x, y) => x >= 0 && y >= 0 && x < pic.w && y < pic.h;
export const getCell = (pic, x, y, layer = 0) => (inside(pic, x, y) ? pic.layers[layer].cells[y * pic.w + x] : 0);

const setLayer = (pic, i, patch) => ({ ...pic, layers: pic.layers.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

/** 여러 칸에 색 번호를 찍어요(지우개는 0). 잠긴 층이면 그대로. */
export function paint(pic, points, index, { layer = 0, selection = null } = {}) {
  const l = pic.layers[layer];
  if (l.locked || index < 0 || index > pic.palette.colors.length) return pic;
  let cells = null;
  for (const [x, y] of points) {
    if (!inside(pic, x, y)) continue;
    const i = y * pic.w + x;
    if (selection && !selection[i]) continue;
    if ((cells ?? l.cells)[i] === index) continue;
    cells ??= l.cells.slice();
    cells[i] = index;
  }
  return cells ? setLayer(pic, layer, { cells }) : pic;
}

/** 색(#rrggbb)으로 찍기 — 팔레트가 잠겨 있으면 가장 가까운 팔레트 색이 돼요. */
export function paintColor(pic, points, hex, opts) {
  const r = colorIndex(pic.palette, hex);
  return paint(r.palette === pic.palette ? pic : { ...pic, palette: r.palette }, points, r.index, opts);
}

export const lockNotice = (pic, layer) => (pic.layers[layer].locked ? "잠긴 층이에요" : null);

// ── C2.1.1 칸 도구 ───────────────────────────────────────────

/** 두 칸 사이를 빈 틈 없이 잇는 계단(브레젠험). */
export function linePoints(x0, y0, x1, y1) {
  const pts = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    pts.push([x, y]);
    if (x === x1 && y === y1) return pts;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

export function rectPoints(x0, y0, x1, y1, { fill = false } = {}) {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  const pts = [];
  for (let y = ay; y <= by; y++) {
    for (let x = ax; x <= bx; x++) if (fill || x === ax || x === bx || y === ay || y === by) pts.push([x, y]);
  }
  return pts;
}

/** 끈 네모에 꼭 맞는 원(타원). */
export function ellipsePoints(x0, y0, x1, y1, { fill = false } = {}) {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  const cx = (ax + bx) / 2;
  const cy = (ay + by) / 2;
  const rx = (bx - ax + 1) / 2;
  const ry = (by - ay + 1) / 2;
  const on = (x, y) => x >= ax && x <= bx && y >= ay && y <= by && ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const pts = [];
  for (let y = ay; y <= by; y++) {
    for (let x = ax; x <= bx; x++) {
      if (on(x, y) && (fill || !on(x - 1, y) || !on(x + 1, y) || !on(x, y - 1) || !on(x, y + 1))) pts.push([x, y]);
    }
  }
  return pts;
}

export const SHAPES = { line: linePoints, rect: rectPoints, ellipse: ellipsePoints };

/** 연필 크기(1~8칸)만큼 넓혀요. */
export function brushPoints(points, size = 1) {
  const n = Math.max(1, Math.min(MAX_BRUSH, size));
  if (n === 1) return points;
  const from = -Math.floor((n - 1) / 2);
  const out = new Map();
  for (const [x, y] of points) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.set(`${x + from + i},${y + from + j}`, [x + from + i, y + from + j]);
  }
  return [...out.values()];
}

/** 끌기 지나간 자리: 띄엄띄엄 온 점 사이를 이어요. */
export function strokePoints(samples, { size = 1 } = {}) {
  const out = new Map();
  samples.forEach(([x, y], i) => {
    const [px, py] = samples[i - 1] ?? [x, y];
    for (const p of linePoints(px, py, x, y)) out.set(`${p[0]},${p[1]}`, p);
  });
  return brushPoints([...out.values()], size);
}

export const pencil = (pic, samples, index, opts = {}) =>
  paint(pic, symmetryPoints(pic, strokePoints(samples, opts), opts.symmetry), index, opts);
export const eraser = (pic, samples, opts) => pencil(pic, samples, 0, opts);

/** 모양 도구: 끄는 동안은 preview(그림은 그대로), 떼면 commit. */
export function startShape(kind, x, y, { fill = false } = {}) {
  return { kind, x0: x, y0: y, x1: x, y1: y, fill };
}
export const dragShape = (s, x, y) => ({ ...s, x1: x, y1: y });
export const shapePreview = (s) => SHAPES[s.kind](s.x0, s.y0, s.x1, s.y1, { fill: s.fill });
export const commitShape = (pic, s, index, opts = {}) =>
  paint(pic, symmetryPoints(pic, shapePreview(s), opts.symmetry), index, opts);

/** 이어진(4방향) 같은 색 칸들. */
export function regionAt(pic, x, y, layer = 0) {
  if (!inside(pic, x, y)) return [];
  const { cells } = pic.layers[layer];
  const want = cells[y * pic.w + x];
  const seen = new Uint8Array(cells.length);
  const stack = [[x, y]];
  const out = [];
  seen[y * pic.w + x] = 1;
  while (stack.length) {
    const [cx, cy] = stack.pop();
    out.push([cx, cy]);
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      if (!inside(pic, nx, ny)) continue;
      const i = ny * pic.w + nx;
      if (!seen[i] && cells[i] === want) { seen[i] = 1; stack.push([nx, ny]); }
    }
  }
  return out;
}

export const fill = (pic, x, y, index, opts = {}) => paint(pic, regionAt(pic, x, y, opts.layer ?? 0), index, opts);

/** 키보드 그리기: 화살표로 칸 커서, Space로 찍기. state = { pic, x, y, index } */
export function cursorKey(state, key, { layer = 0 } = {}) {
  const { pic, x, y, index } = state;
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (step) {
    const clamp = (v, n) => Math.max(0, Math.min(n - 1, v));
    return { ...state, x: clamp(x + step[0], pic.w), y: clamp(y + step[1], pic.h) };
  }
  if (key === " " || key === "Space") return { ...state, pic: paint(pic, [[x, y]], index, { layer }) };
  return state;
}

// ── 고르기 · 옮기기 · 뒤집기 · 돌리기 ────────────────────────

/** 고른 곳 = Uint8Array(w*h). 사각 고르기. */
export function selectRect(pic, x0, y0, x1, y1) {
  const sel = new Uint8Array(pic.w * pic.h);
  for (const [x, y] of rectPoints(x0, y0, x1, y1, { fill: true })) if (inside(pic, x, y)) sel[y * pic.w + x] = 1;
  return sel;
}

/** 자유 고르기(올가미): 칸 가운데가 다각형 안이거나 둘레 선 위면 고른 칸. */
export function selectLasso(pic, polygon) {
  const sel = new Uint8Array(pic.w * pic.h);
  for (let y = 0; y < pic.h; y++) {
    for (let x = 0; x < pic.w; x++) {
      let hit = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [xi, yi] = polygon[i];
        const [xj, yj] = polygon[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      if (hit) sel[y * pic.w + x] = 1;
    }
  }
  polygon.forEach(([x0, y0], i) => {
    const [x1, y1] = polygon[(i + 1) % polygon.length];
    for (const [x, y] of linePoints(x0, y0, x1, y1)) if (inside(pic, x, y)) sel[y * pic.w + x] = 1;
  });
  return sel;
}

/** 고른 칸 옮기기(지금 층). 밖으로 나간 칸은 사라져요. */
export function moveSelection(pic, sel, dx, dy, { layer = 0 } = {}) {
  const src = pic.layers[layer].cells;
  if (pic.layers[layer].locked) return { pic, selection: sel };
  const cells = src.map((v, i) => (sel[i] ? 0 : v));
  const selection = new Uint8Array(sel.length);
  for (let i = 0; i < src.length; i++) {
    if (!sel[i]) continue;
    const x = (i % pic.w) + dx;
    const y = Math.floor(i / pic.w) + dy;
    if (!inside(pic, x, y)) continue;
    selection[y * pic.w + x] = 1;
    if (src[i]) cells[y * pic.w + x] = src[i];
  }
  return { pic: setLayer(pic, layer, { cells }), selection };
}

/** 칸 배열 좌우(axis "x") · 상하("y") 뒤집기. */
export function flipCells(cells, w, h, axis = "x") {
  const out = new Uint8Array(cells.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[y * w + x] = cells[(axis === "y" ? h - 1 - y : y) * w + (axis === "x" ? w - 1 - x : x)];
  }
  return out;
}

export const flipPicture = (pic, axis = "x") => ({
  ...pic,
  layers: pic.layers.map((l) => ({ ...l, cells: flipCells(l.cells, pic.w, pic.h, axis) })),
});

/** 90도 돌리기(dir 1 = 시계 방향). 가로·세로가 바뀌어요. */
export function rotatePicture(pic, dir = 1) {
  const { w, h } = pic;
  const layers = pic.layers.map((l) => {
    const cells = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const nx = dir > 0 ? h - 1 - y : y;
        const ny = dir > 0 ? x : w - 1 - x;
        cells[ny * h + nx] = l.cells[y * w + x];
      }
    }
    return { ...l, cells };
  });
  return { ...pic, w: h, h: w, layers };
}

// ── C2.1.3 확대와 격자 ───────────────────────────────────────

export const clampZoom = (percent) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(percent)));

/** 격자 선의 화면 좌표. 400% 아래에서는 숨겨요. */
export function gridLines(w, h, percent) {
  const z = clampZoom(percent) / 100;
  if (percent < GRID_MIN_ZOOM) return { x: [], y: [] };
  return { x: Array.from({ length: w + 1 }, (_, i) => i * z), y: Array.from({ length: h + 1 }, (_, i) => i * z) };
}

/** 가장 가까운 칸 방식 확대. img = { width, height, data(RGBA) } */
export function scaleNearest(img, n) {
  const width = img.width * n;
  const height = img.height * n;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const s = (Math.floor(y / n) * img.width + Math.floor(x / n)) * 4;
      data.set(img.data.subarray(s, s + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** 이어 보기: 그림을 nx×ny번 반복한 모습. */
export function tiledView(img, n = 3) {
  const width = img.width * n;
  const height = img.height * n;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = (y % img.height) * img.width * 4;
    for (let i = 0; i < n; i++) data.set(img.data.subarray(row, row + img.width * 4), (y * width + i * img.width) * 4);
  }
  return { width, height, data };
}

/** 이어 보기의 아무 복사본 좌표 → 원래 칸 좌표. */
export const wrapPoint = (pic, x, y) => [((x % pic.w) + pic.w) % pic.w, ((y % pic.h) + pic.h) % pic.h];

// ── C2.1.4 대칭과 테두리 ─────────────────────────────────────

/** mode: null · "vertical"(세로 축, 좌우) · "horizontal" · "both". 가운데 칸은 한 번만. */
export function symmetryPoints(pic, points, mode) {
  if (!mode) return points;
  const out = new Map();
  for (const [x, y] of points) {
    const xs = mode === "horizontal" ? [x] : [x, pic.w - 1 - x];
    const ys = mode === "vertical" ? [y] : [y, pic.h - 1 - y];
    for (const a of xs) for (const b of ys) out.set(`${a},${b}`, [a, b]);
  }
  return [...out.values()];
}

const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** 한 칸 테두리. outside면 색 칸에 닿은 빈 칸, 아니면 빈 칸(그림 밖 포함 안 함)에 닿은 색 칸. */
export function outline(pic, index, { layer = 0, side = "outside" } = {}) {
  const pts = [];
  for (let y = 0; y < pic.h; y++) {
    for (let x = 0; x < pic.w; x++) {
      const filled = getCell(pic, x, y, layer) !== 0;
      if (filled === (side === "outside")) continue;
      const touch = NEAR.some(([dx, dy]) => inside(pic, x + dx, y + dy) && (getCell(pic, x + dx, y + dy, layer) !== 0) !== filled);
      if (touch) pts.push([x, y]);
    }
  }
  return paint(pic, pts, index, { layer });
}

/** 안쪽 그림자: from 방향("top"·"bottom"·"left"·"right") 쪽이 비어 있는 색 칸 한 줄. */
export function innerShadow(pic, index, { layer = 0, from = "top" } = {}) {
  const [dx, dy] = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[from];
  const pts = [];
  for (let y = 0; y < pic.h; y++) {
    for (let x = 0; x < pic.w; x++) {
      if (getCell(pic, x, y, layer) && !getCell(pic, x + dx, y + dy, layer)) pts.push([x, y]);
    }
  }
  return paint(pic, pts, index, { layer });
}

export function outlineNotice(pic, { layer = 0 } = {}) {
  const touches = pic.layers[layer].cells.some((v, i) => {
    const x = i % pic.w;
    const y = Math.floor(i / pic.w);
    return v && (x === 0 || y === 0 || x === pic.w - 1 || y === pic.h - 1);
  });
  return touches ? "가장자리 칸에는 테두리가 안 생겨요. 그림을 넓힐까요?" : null;
}

// ── C2.1.6 층 ────────────────────────────────────────────────

/** 맨 위에 빈 층. 17번째는 안 만들어요. */
export function addLayer(pic, name) {
  if (pic.layers.length >= MAX_LAYERS) return { ok: false, reason: "층은 16장까지예요", pic };
  const layer = newLayer(pic.w, pic.h, name ?? `층 ${pic.layers.length + 1}`);
  return { ok: true, pic: { ...pic, layers: [...pic.layers, layer] } };
}

export function removeLayer(pic, i) {
  if (pic.layers.length <= 1) return pic;
  return { ...pic, layers: pic.layers.filter((_, j) => j !== i) };
}

export function moveLayer(pic, from, to) {
  const layers = [...pic.layers];
  layers.splice(to, 0, ...layers.splice(from, 1));
  return { ...pic, layers };
}

export function setLayerProps(pic, i, props) {
  if (props.blend !== undefined && !BLENDS.includes(props.blend)) throw new Error(`모르는 섞기: ${props.blend}`);
  return setLayer(pic, i, props);
}

const blendOne = (mode, top, under) =>
  (mode === "multiply" ? (top * under) / 255 : mode === "screen" ? 255 - ((255 - top) * (255 - under)) / 255 : top);

/** 보이는 층을 합친 RGBA. 칸은 있거나(255) 없거나(0). 팔레트가 잠기면 합친 색도 팔레트 색. */
export function composite(pic) {
  const data = new Uint8ClampedArray(pic.w * pic.h * 4);
  const rgb = pic.palette.colors.map(hexToRgb);
  for (const l of pic.layers) {
    if (!l.visible) continue;
    for (let i = 0; i < l.cells.length; i++) {
      const c = rgb[l.cells[i] - 1];
      if (!c) continue;
      const p = i * 4;
      for (let k = 0; k < 3; k++) data[p + k] = data[p + 3] ? blendOne(l.blend, c[k], data[p + k]) : c[k];
      data[p + 3] = 255;
    }
  }
  if (pic.palette.locked) {
    for (let p = 0; p < data.length; p += 4) {
      if (!data[p + 3]) continue;
      const n = nearestIndex(pic.palette.colors, rgbToHex(data[p], data[p + 1], data[p + 2]));
      data.set(rgb[n - 1], p);
    }
  }
  return { width: pic.w, height: pic.h, data };
}

/**
 * RGBA 그림을 지금 층에 붙여넣기. 반투명은 반(128)을 기준으로 있음/없음.
 * 돌려주는 값: { pic, replaced(가까운 색으로 바꾼 칸 수), notice }
 */
export function pasteImage(pic, img, x = 0, y = 0, { layer = 0 } = {}) {
  if (pic.layers[layer].locked) return { pic, replaced: 0, notice: "잠긴 층이에요" };
  let palette = pic.palette;
  let replaced = 0;
  const cells = pic.layers[layer].cells.slice();
  for (let j = 0; j < img.height; j++) {
    for (let i = 0; i < img.width; i++) {
      const p = (j * img.width + i) * 4;
      if (img.data[p + 3] < 128 || !inside(pic, x + i, y + j)) continue;
      const r = colorIndex(palette, rgbToHex(img.data[p], img.data[p + 1], img.data[p + 2]));
      palette = r.palette;
      if (r.replaced) replaced++;
      cells[(y + j) * pic.w + x + i] = r.index;
    }
  }
  const next = setLayer({ ...pic, palette }, layer, { cells });
  return { pic: next, replaced, notice: replaced ? `${replaced}칸을 가장 가까운 색으로 바꿨어요` : null };
}
