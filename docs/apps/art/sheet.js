// 아트실 C2.7 묶기 — 시트 배치·이름표(JSON)·가져오기·조각 상자·크기 확인. 화면 없이 돌아요.
// 나뭇가지: design/plan/branches/C-art/C2.7.md
// 장 = { name, image: RGBA, duration, pivot, slices: { 조각 이름: { x, y, w, h } } }, 태그는 frames.js와 같아요.
// 함수는 입력을 바꾸지 않아요.
import { frameImage, freeName, play } from "./frames.js";

export const MAX_SHEET = 4096;
export const MAX_SHEET_FRAMES = 1024;
export const MAX_SLICES = 32;
export const SLICE_KINDS = {
  hurt: { label: "맞는 곳", color: "#2979ff" },
  hit: { label: "때리는 곳", color: "#ff1744" },
  socket: { label: "소켓 점", color: "#ffea00" },
};

/** 애니(frames.js) → 시트에 넣을 장 목록. 겹쳐 보기 색은 들어가지 않아요. */
export const framesFromAnimation = (anim) => anim.frames.map((f, i) => ({
  name: `장 ${i}`, image: frameImage(anim, i), duration: f.duration, pivot: f.pivot, slices: f.slices ?? {},
}));

// ── C2.7.1 시트 만들기 ───────────────────────────────────────

const pow2Up = (n) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

/** 줄 채우기 배치. 한 장에 안 들어가면 여러 장으로 나눠요. */
export function packSheet(frames, { padding = 1, extrude = 1, pow2 = false, max = MAX_SHEET } = {}) {
  if (frames.length > MAX_SHEET_FRAMES) return { ok: false, reason: "장은 1024개까지예요" };
  const pad = Math.max(0, Math.min(4, padding));
  // 장 크기가 다르면 가장 큰 장에 맞추고 아래 중앙으로(가운데 점 보정).
  const w = Math.max(...frames.map((f) => f.image.width));
  const h = Math.max(...frames.map((f) => f.image.height));
  const cw = w + 2 * extrude;
  const ch = h + 2 * extrude;
  if (cw > max || ch > max) return { ok: false, reason: "장이 시트보다 커요" };
  const maxCols = Math.floor((max + pad) / (cw + pad));
  const maxRows = Math.floor((max + pad) / (ch + pad));
  const perSheet = maxCols * maxRows;
  const sheets = [];
  const placed = [];
  for (let s = 0; s * perSheet < frames.length; s++) {
    const n = Math.min(perSheet, frames.length - s * perSheet);
    const cols = Math.min(maxCols, Math.max(Math.ceil(n / maxRows), Math.ceil(Math.sqrt((n * ch) / cw))));
    const rows = Math.ceil(n / cols);
    let width = cols * (cw + pad) - pad;
    let height = rows * (ch + pad) - pad;
    if (pow2) [width, height] = [pow2Up(width), pow2Up(height)];
    sheets.push({ width, height, data: new Uint8ClampedArray(width * height * 4) });
    for (let i = 0; i < n; i++) {
      const src = frames[s * perSheet + i];
      const x = (i % cols) * (cw + pad) + extrude;
      const y = Math.floor(i / cols) * (ch + pad) + extrude;
      const ox = Math.floor((w - src.image.width) / 2);
      const oy = h - src.image.height;
      blit(sheets[s], src.image, x + ox, y + oy);
      extrudeEdges(sheets[s], x, y, w, h, extrude);
      const pivot = src.pivot && { x: src.pivot.x + ox, y: src.pivot.y + oy };
      const slices = Object.fromEntries(Object.entries(src.slices ?? {}).map(([k, r]) => [k, { ...r, x: r.x + ox, y: r.y + oy }]));
      placed.push({ ...src, pivot, slices, sheet: s, x, y, w, h });
    }
  }
  return {
    ok: true, sheets, frames: placed, stamp: stampOf(frames),
    message: sheets.length > 1
      ? `한 장에 다 안 들어가서 ${sheets.length}장으로 나눴어요`
      : `시트를 만들었어요 (${sheets[0].width}×${sheets[0].height}, 장 ${frames.length}개)`,
  };
}

function blit(dst, src, x, y) {
  for (let j = 0; j < src.height; j++) {
    dst.data.set(src.data.subarray(j * src.width * 4, (j + 1) * src.width * 4), ((y + j) * dst.width + x) * 4);
  }
}

function extrudeEdges(sheet, x, y, w, h, n) {
  for (let j = -n; j < h + n; j++) {
    for (let i = -n; i < w + n; i++) {
      if (i >= 0 && j >= 0 && i < w && j < h) continue;
      const s = ((y + Math.max(0, Math.min(h - 1, j))) * sheet.width + x + Math.max(0, Math.min(w - 1, i))) * 4;
      sheet.data.set(sheet.data.subarray(s, s + 4), ((y + j) * sheet.width + x + i) * 4);
    }
  }
}

/** 장 내용이 바뀌었는지 보는 값(FNV). */
export function stampOf(frames) {
  let h = 2166136261;
  const mix = (v) => { h = Math.imul(h ^ v, 16777619) >>> 0; };
  for (const f of frames) {
    mix(f.image.width); mix(f.image.height);
    for (const v of f.image.data) mix(v);
    for (const c of JSON.stringify([f.duration, f.pivot, f.slices])) mix(c.charCodeAt(0));
  }
  return h;
}

/** 저장 때: 그림이 바뀌었으면 새로 묶어요. */
export const rebuildIfChanged = (sheet, frames, opts) => (sheet.stamp === stampOf(frames) ? sheet : packSheet(frames, opts));

// ── C2.7.2 이름표(JSON) ──────────────────────────────────────

/** 영문·한글·숫자·밑줄만. 나머지는 밑줄로. */
export const safeName = (name) => String(name).replace(/[^A-Za-z0-9가-힣ㄱ-ㅎㅏ-ㅣ_]/g, "_");

/** Aseprite 시트 JSON(배열 꼴) 모양. */
export function toSheetJSON(packed, tags = [], { image = "sheet.png", kinds = {} } = {}) {
  const used = [];
  const notices = [];
  const frameTags = tags.map((t) => {
    const safe = safeName(t.name);
    if (safe !== t.name) notices.push(`쓸 수 없는 글자를 밑줄로 바꿨어요: ${safe}`);
    const name = freeName(safe, used).replace(/ /g, "_");
    if (name !== safe) notices.push("같은 태그 이름이 있어 번호를 붙였어요");
    used.push(name);
    return { name, from: t.from, to: t.to, direction: t.dir ?? "forward", ...(t.repeat && { repeat: String(t.repeat) }) };
  });
  const names = [...new Set(packed.frames.flatMap((f) => Object.keys(f.slices ?? {})))];
  const slices = names.map((name) => ({
    name,
    color: SLICE_KINDS[kinds[name]]?.color,
    data: kinds[name] ?? "",
    keys: packed.frames.flatMap((f, i) => {
      const r = f.slices?.[name];
      return r ? [{ frame: i, bounds: { x: r.x, y: r.y, w: r.w ?? 1, h: r.h ?? 1 }, ...(f.pivot && { pivot: { x: f.pivot.x - r.x, y: f.pivot.y - r.y } }) }] : [];
    }),
  }));
  const frames = packed.frames.map((f, i) => ({
    filename: f.name ?? `장 ${i}`,
    frame: { x: f.x, y: f.y, w: f.w, h: f.h },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w: f.w, h: f.h },
    sourceSize: { w: f.w, h: f.h },
    duration: f.duration,
    ...(f.pivot && { pivot: f.pivot }),
    ...(packed.sheets.length > 1 && { sheet: f.sheet }),
  }));
  const size = { w: packed.sheets[0].width, h: packed.sheets[0].height };
  return { json: { frames, meta: { app: "bulssi", image, format: "RGBA8888", size, scale: "1", frameTags, slices } }, notices };
}

// ── C2.7.3 가져오기 ──────────────────────────────────────────

const KNOWN = {
  root: ["frames", "meta"],
  frame: ["filename", "frame", "rotated", "trimmed", "spriteSourceSize", "sourceSize", "duration", "pivot", "sheet"],
  meta: ["app", "version", "image", "format", "size", "scale", "frameTags", "slices", "layers"],
};

/**
 * Aseprite 시트 JSON(해시·배열) + PNG를 푼 RGBA(png). 실패하면 아무것도 안 만들어요.
 * 돌려주는 값: { ok, asset?: { frames, tags, sliceNames, kinds }, unknown, reason }
 */
export function importSheet(jsonText, png) {
  const fail = (reason) => ({ ok: false, reason, asset: null });
  if (!png) return fail("짝이 되는 PNG도 함께 놓아 주세요");
  let data;
  try { data = JSON.parse(jsonText); } catch { return fail("열 수 없는 파일이에요: JSON이 깨졌어요"); }
  if (!data?.frames || typeof data.frames !== "object") return fail("열 수 없는 파일이에요: 장 목록이 없어요");
  const list = Array.isArray(data.frames) ? data.frames : Object.entries(data.frames).map(([filename, f]) => ({ filename, ...f }));
  if (!list.length || list.length > MAX_SHEET_FRAMES) return fail("열 수 없는 파일이에요: 장 수가 맞지 않아요");
  const bad = (r) => !r || ![r.x, r.y, r.w, r.h].every(Number.isInteger) || r.x < 0 || r.y < 0 || r.w < 1 || r.h < 1
    || r.x + r.w > png.width || r.y + r.h > png.height;
  if (list.some((f) => bad(f.frame))) return fail("그림과 이름표가 안 맞아요");
  const unknown = new Set();
  const note = (obj, kind) => Object.keys(obj ?? {}).forEach((k) => { if (!KNOWN[kind].includes(k)) unknown.add(k); });
  note(data, "root");
  note(data.meta, "meta");
  list.forEach((f) => note(f, "frame"));
  const slices = data.meta?.slices ?? [];
  const frames = list.map((f, i) => {
    const { x, y, w, h } = f.frame;
    const image = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    for (let j = 0; j < h; j++) {
      const s = ((y + j) * png.width + x) * 4;
      image.data.set(png.data.subarray(s, s + w * 4), j * w * 4);
    }
    const own = {};
    for (const sl of slices) {
      const key = [...(sl.keys ?? [])].filter((k) => k.frame <= i).sort((a, b) => a.frame - b.frame).at(-1);
      if (key) own[sl.name] = { ...key.bounds };
    }
    return { name: f.filename, image, duration: f.duration ?? 100, pivot: f.pivot ?? { x: Math.floor(w / 2), y: h - 1 }, slices: own };
  });
  const tags = (data.meta?.frameTags ?? []).map((t) => ({ name: t.name, from: t.from, to: t.to, dir: t.direction ?? "forward", repeat: Number(t.repeat ?? 0) }));
  const kinds = Object.fromEntries(slices.filter((s) => SLICE_KINDS[s.data]).map((s) => [s.name, s.data]));
  return { ok: true, unknown: [...unknown], asset: { frames, tags, sliceNames: slices.map((s) => s.name), kinds } };
}

/** 게임에서 이름으로 재생. */
export const playSheet = (asset, name) => play({ frames: asset.frames, tags: asset.tags }, name);

// ── C2.7.4 조각 상자 ─────────────────────────────────────────

/**
 * 조각 네모(점은 w=h=1)를 장 from부터 끝까지 놓아요. 다른 장에서 옮기면 그 장부터 바뀌어요.
 * 장 밖이면 안으로 당겨요. size = { w, h }
 */
export function setSlice(frames, name, rect, from, size) {
  const names = new Set(frames.flatMap((f) => Object.keys(f.slices ?? {})));
  if (!names.has(name) && names.size >= MAX_SLICES) return { ok: false, reason: "조각은 32개까지예요", frames };
  const w = Math.max(1, Math.min(size.w, Math.round(rect.w ?? 1)));
  const h = Math.max(1, Math.min(size.h, Math.round(rect.h ?? 1)));
  const r = { w, h, x: Math.max(0, Math.min(size.w - w, Math.round(rect.x))), y: Math.max(0, Math.min(size.h - h, Math.round(rect.y))) };
  return { ok: true, frames: frames.map((f, i) => (i < from ? f : { ...f, slices: { ...f.slices, [name]: { ...r } } })) };
}

/** 소켓 점에 붙는 것의 게임 자리(가운데 점 기준). */
export function socketPosition(frame, name, pos) {
  const s = frame.slices?.[name];
  return s ? { x: pos.x - frame.pivot.x + s.x, y: pos.y - frame.pivot.y + s.y } : null;
}

export const sliceBadge = (kind) => SLICE_KINDS[kind];

// ── C2.7.5 크기 확인 ─────────────────────────────────────────

export const memoryBytes = (width, height) => width * height * 4;
export const megabytes = (bytes) => `${(bytes / 1048576).toFixed(1)}MB`;

/** 신호등: 예산의 80% 넘으면 주의, 100% 넘으면 넘음. 색과 글을 함께. */
export function budgetLight(bytes, budget) {
  const r = bytes / budget;
  if (r > 1) return { color: "red", text: "넘음" };
  if (r > 0.8) return { color: "yellow", text: "주의" };
  return { color: "green", text: "좋음" };
}

/** 모든 장에 공통인 빈 둘레를 잘라낸 새 장 목록(원본은 그대로). */
export function trimFrames(frames) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (const { image } of frames) {
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        if (!image.data[(y * image.width + x) * 4 + 3]) continue;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
  }
  if (x1 < 0) return frames;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  return frames.map((f) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h && y0 + j < f.image.height; j++) {
      const s = ((y0 + j) * f.image.width + x0) * 4;
      data.set(f.image.data.subarray(s, s + Math.min(w, f.image.width - x0) * 4), j * w * 4);
    }
    const move = (p) => p && { ...p, x: p.x - x0, y: p.y - y0 };
    return { ...f, image: { width: w, height: h, data }, pivot: move(f.pivot), slices: Object.fromEntries(Object.entries(f.slices ?? {}).map(([k, v]) => [k, move(v)])) };
  });
}

/** "빈 곳을 자르면 …MB 줄어요" — 실제로 묶어 본 크기로 말해요. */
export function trimAdvice(frames, opts) {
  const size = (p) => p.sheets.reduce((n, s) => n + memoryBytes(s.width, s.height), 0);
  const before = size(packSheet(frames, opts));
  const after = size(packSheet(trimFrames(frames), opts));
  const saved = before - after;
  return { before, after, saved, message: saved > 0 ? `빈 곳을 자르면 ${megabytes(saved)} 줄어요` : null };
}
