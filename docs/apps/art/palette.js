// 아트실 C2.1.2 팔레트 · C2.1.5 색 바꾸기 — 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/C-art/C2.1.md
// 팔레트 = { colors: ["#rrggbb"], locked }. 칸의 색 번호 0은 빈 칸, n은 colors[n-1].
// 함수는 입력을 바꾸지 않고 새 값을 돌려줘요.

export const MAX_COLORS = 64;
export const DEFAULT_COLORS = [
  "#000000", "#1d2b53", "#7e2553", "#008751", "#ab5236", "#5f574f", "#c2c3c7", "#fff1e8",
  "#ff004d", "#ffa300", "#ffec27", "#00e436", "#29adff", "#83769c", "#ff77a8", "#ffccaa",
];

export const newPalette = (colors = DEFAULT_COLORS, locked = false) => ({ colors: colors.slice(0, MAX_COLORS).map(normalizeHex), locked });

export function normalizeHex(hex) {
  const m = String(hex).trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) throw new Error(`모르는 색: ${hex}`);
  return `#${m[1].toLowerCase()}`;
}

export const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const rgbToHex = (r, g, b) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** 가장 가까운 팔레트 색의 번호(1부터). 팔레트가 비면 0. */
export function nearestIndex(colors, hex) {
  const [r, g, b] = hexToRgb(hex);
  let best = 0;
  let bestD = Infinity;
  colors.forEach((c, i) => {
    const [r2, g2, b2] = hexToRgb(c);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestD) { best = i + 1; bestD = d; }
  });
  return best;
}

/** 색 더하기. 65번째는 { ok:false, reason:"full" }. */
export function addColor(palette, hex) {
  const c = normalizeHex(hex);
  const at = palette.colors.indexOf(c);
  if (at >= 0) return { ok: true, palette, index: at + 1 };
  if (palette.colors.length >= MAX_COLORS) return { ok: false, reason: "full", palette };
  return { ok: true, palette: { ...palette, colors: [...palette.colors, c] }, index: palette.colors.length + 1 };
}

/**
 * 칠할 색 → 번호. 잠겼거나 가득 차면 가장 가까운 팔레트 색, 아니면 팔레트에 더해요.
 * 돌려주는 값: { palette, index, replaced }
 */
export function colorIndex(palette, hex) {
  const c = normalizeHex(hex);
  const at = palette.colors.indexOf(c);
  if (at >= 0) return { palette, index: at + 1, replaced: false };
  if (!palette.locked) {
    const r = addColor(palette, c);
    if (r.ok) return { palette: r.palette, index: r.index, replaced: false };
  }
  return { palette, index: nearestIndex(palette.colors, c), replaced: true };
}

/** 프로젝트 팔레트(C1.6)에서 끌어오기 — 값을 복사해요. */
export function importColors(palette, colors) {
  let next = palette;
  let skipped = 0;
  for (const c of colors) {
    const r = addColor(next, c);
    if (r.ok) next = r.palette; else skipped++;
  }
  return { palette: next, skipped };
}

const mapLayers = (pic, fn) => pic.layers.map((l, li) => {
  let changed = false;
  const cells = l.cells.slice();
  for (let i = 0; i < cells.length; i++) {
    const v = fn(cells[i], li, i);
    if (v !== cells[i]) { cells[i] = v; changed = true; }
  }
  return changed ? { ...l, cells } : l;
});

/** 색 빼기. 쓴 칸이 있으면 { ok:false, reason:"in-use" } — replace:true면 가까운 색으로 바꿔요. */
export function removeColor(pic, index, { replace = false } = {}) {
  const { colors } = pic.palette;
  const used = pic.layers.reduce((n, l) => n + l.cells.reduce((m, v) => m + (v === index ? 1 : 0), 0), 0);
  if (used && !replace) return { ok: false, reason: "in-use", used, pic };
  if (used && colors.length === 1) return { ok: false, reason: "last", used, pic };
  const rest = colors.filter((_, i) => i !== index - 1);
  const to = used ? nearestIndex(rest, colors[index - 1]) : 0;
  const layers = mapLayers(pic, (v) => (v === index ? to : v > index ? v - 1 : v));
  return { ok: true, used, pic: { ...pic, palette: { ...pic.palette, colors: rest }, layers } };
}

// ── C2.1.5 색 바꾸기 ─────────────────────────────────────────

/**
 * 정확히 같은 색 번호만 바꿔요. scope: "all"(그림 전체) · "layer" · "selection"(고른 곳, 지금 층).
 * 돌려주는 값: { pic, count, message }
 */
export function replaceColor(pic, from, to, { scope = "all", layer = 0, selection = null } = {}) {
  if (from === to || to < 0 || to > pic.palette.colors.length) return { pic, count: 0, message: "바꿀 칸이 없어요" };
  let count = 0;
  const layers = mapLayers(pic, (v, li, i) => {
    if (v !== from) return v;
    if (scope !== "all" && li !== layer) return v;
    if (scope === "selection" && !selection?.[i]) return v;
    if (pic.layers[li].locked) return v;
    count++;
    return to;
  });
  if (!count) return { pic, count, message: "바꿀 칸이 없어요" };
  return { pic: { ...pic, layers }, count, message: `${count}칸이 바뀌어요` };
}

/** 팔레트 바꿔 끼우기: 같은 순서끼리. 새 팔레트가 적으면 남는 색은 그대로. 원래 그림은 안 바뀌어요. */
export function swapPalette(pic, colors) {
  const next = colors.map(normalizeHex);
  const merged = pic.palette.colors.map((c, i) => next[i] ?? c);
  const kept = Math.max(0, pic.palette.colors.length - next.length);
  return { pic: { ...pic, palette: { ...pic.palette, colors: merged } }, kept };
}
