// 아트실 C2.2 프레임 애니메이션 — 장 줄·겹쳐 보기·태그·재생·장마다 설정·거울 복사. 화면 없이 돌아요.
// 나뭇가지: design/plan/branches/C-art/C2.2.md
// 애니 = { w, h, palette, frames: [장], tags: [{ name, from, to, dir, repeat }] } (from·to는 장 번호, 0부터)
// 장 = { id, duration(ms), pivot: {x,y}, layers: [{ name, cells, visible, link }], slices: {} }
// 함수는 입력을 바꾸지 않고 새 애니를 돌려줘요.
import { newPicture, newId, composite, flipCells } from "./pixel.js";

export const MAX_FRAMES = 256;
export const MAX_TAGS = 32;
export const DEFAULT_DURATION = 100;
export const MIN_DURATION = 20;
export const DURATIONS = [40, 60, 80, 100, 120, 200];
export const SPEEDS = [0.25, 0.5, 1, 2];
export const TAG_DIRS = ["forward", "reverse", "pingpong"];

const copyLayers = (layers) => layers.map((l) => ({ ...l, cells: l.cells.slice(), link: null }));

export function newFrame(w, h, layerNames = ["층 1"]) {
  return {
    id: newId("f"), duration: DEFAULT_DURATION, pivot: { x: Math.floor(w / 2), y: h - 1 },
    layers: layerNames.map((name) => ({ name, cells: new Uint8Array(w * h), visible: true, link: null })),
  };
}

export function newAnimation(w = 32, h = 32, opts) {
  const pic = newPicture(w, h, opts);
  return { w, h, palette: pic.palette, frames: [newFrame(w, h)], tags: [] };
}

/** 장 하나를 C2.1 칸 도구로 그릴 수 있는 그림으로. */
export function frameToPicture(anim, i) {
  const f = anim.frames[i];
  return {
    id: f.id, w: anim.w, h: anim.h, palette: anim.palette,
    layers: f.layers.map((l, j) => ({ id: `${f.id}-${j}`, name: l.name, cells: l.cells, visible: l.visible, locked: false, blend: l.blend ?? "normal" })),
  };
}

/** 그린 그림을 장에 되돌려 넣기. 링크된 칸은 같은 링크의 장이 모두 바뀌어요. */
export function putPicture(anim, i, pic) {
  const linked = new Map();
  anim.frames[i].layers.forEach((l, j) => {
    if (l.link && pic.layers[j].cells !== l.cells) linked.set(l.link, pic.layers[j].cells);
  });
  const frames = anim.frames.map((f, k) => ({
    ...f,
    layers: f.layers.map((l, j) => {
      if (k === i) return { ...l, cells: pic.layers[j].cells };
      return l.link && linked.has(l.link) ? { ...l, cells: linked.get(l.link) } : l;
    }),
  }));
  return { ...anim, palette: pic.palette, frames };
}

export const frameImage = (anim, i) => composite(frameToPicture(anim, i));

// ── C2.2.1 프레임 줄 ─────────────────────────────────────────

/** at 앞에 장이 끼면 태그 구간도 함께 밀려요. */
const shiftForInsert = (tags, at, n) => tags.map((t) => ({
  ...t,
  from: t.from >= at ? t.from + n : t.from,
  to: t.to >= at ? t.to + n : t.to,
}));

function insertFrame(anim, at, frame) {
  if (anim.frames.length >= MAX_FRAMES) return { ok: false, reason: "장은 256개까지예요", anim };
  const frames = [...anim.frames.slice(0, at), frame, ...anim.frames.slice(at)];
  return { ok: true, anim: { ...anim, frames, tags: shiftForInsert(anim.tags, at, 1) }, index: at };
}

export const addFrame = (anim, after = anim.frames.length - 1) =>
  insertFrame(anim, after + 1, newFrame(anim.w, anim.h, anim.frames[0].layers.map((l) => l.name)));

export function duplicateFrame(anim, i) {
  const f = anim.frames[i];
  return insertFrame(anim, i + 1, { ...f, id: newId("f"), pivot: { ...f.pivot }, layers: copyLayers(f.layers), slices: f.slices && { ...f.slices } });
}

/** 마지막 한 장은 안 지워요. 구간의 장이 모두 사라진 태그는 지워요. */
export function removeFrame(anim, i) {
  if (anim.frames.length <= 1) return { ok: false, reason: "last", anim };
  const tags = anim.tags
    .map((t) => ({ ...t, from: t.from > i ? t.from - 1 : t.from, to: t.to >= i ? t.to - 1 : t.to }))
    .filter((t) => t.to >= t.from);
  return { ok: true, anim: { ...anim, frames: anim.frames.filter((_, k) => k !== i), tags } };
}

export function moveFrame(anim, from, to) {
  const frames = [...anim.frames];
  frames.splice(to, 0, ...frames.splice(from, 1));
  return { ...anim, frames };
}

export function setDuration(anim, indexes, ms) {
  const list = [indexes].flat();
  const duration = Math.max(MIN_DURATION, Math.round(Number(ms) || 0));
  return { ...anim, frames: anim.frames.map((f, i) => (list.includes(i) ? { ...f, duration } : f)) };
}

// ── C2.2.2 앞뒤 겹쳐 보기 ────────────────────────────────────

const PREV_TINT = [0, 90, 255];
const NEXT_TINT = [255, 40, 40];

/** 겹쳐 보일 장 목록. 반복 태그 안에서는 끝에서 처음으로 돌아요. 가까운 장이 더 진해요. */
export function onionFrames(anim, i, { before = 1, after = 1, loopTag = null } = {}) {
  const tag = loopTag && anim.tags.find((t) => t.name === loopTag && !t.repeat);
  const [lo, hi] = tag ? [tag.from, tag.to] : [0, anim.frames.length - 1];
  const out = [];
  for (const [side, n, step, tint] of [["prev", before, -1, PREV_TINT], ["next", after, 1, NEXT_TINT]]) {
    const count = Math.max(0, Math.min(3, n));
    let k = i;
    for (let d = 1; d <= count; d++) {
      k += step;
      if (k < lo || k > hi) {
        if (!tag) break;
        k = step > 0 ? lo : hi;
      }
      if (k === i) break;
      out.push({ index: k, side, distance: d, tint, alpha: 0.5 / d });
    }
  }
  return out;
}

/** 겹쳐 보기 한 겹의 RGBA(파랑·빨강 옅게). 보기 전용 — 애니는 안 바뀌어요. */
export function onionImage(anim, ghost) {
  const img = frameImage(anim, ghost.index);
  for (let p = 0; p < img.data.length; p += 4) {
    if (!img.data[p + 3]) continue;
    img.data.set(ghost.tint, p);
    img.data[p + 3] = Math.round(255 * ghost.alpha);
  }
  return img;
}

// ── C2.2.3 태그 ──────────────────────────────────────────────

export function freeName(name, used) {
  if (!used.includes(name)) return name;
  for (let n = 2; ; n++) if (!used.includes(`${name} ${n}`)) return `${name} ${n}`;
}

export function addTag(anim, name, from, to, { dir = "forward", repeat = 0 } = {}) {
  if (anim.tags.length >= MAX_TAGS) return { ok: false, reason: "태그는 32개까지예요", anim };
  if (!TAG_DIRS.includes(dir)) throw new Error(`모르는 방향: ${dir}`);
  const clamp = (v) => Math.max(0, Math.min(anim.frames.length - 1, v));
  const tag = {
    name: freeName(name, anim.tags.map((t) => t.name)),
    from: clamp(Math.min(from, to)), to: clamp(Math.max(from, to)), dir, repeat,
  };
  return { ok: true, anim: { ...anim, tags: [...anim.tags, tag] }, tag, renamed: tag.name !== name };
}

/** 태그 한 바퀴의 장 번호 차례. 왔다갔다는 양 끝을 두 번 보이지 않아요. */
export function tagSequence(anim, name) {
  const t = anim.tags.find((x) => x.name === name)
    ?? { from: 0, to: anim.frames.length - 1, dir: "forward" };
  const seq = [];
  for (let i = t.from; i <= t.to; i++) seq.push(i);
  if (t.dir === "reverse") return seq.reverse();
  if (t.dir === "pingpong") return [...seq, ...seq.slice(1, -1).reverse()];
  return seq;
}

// ── C2.2.4 미리 재생 ─────────────────────────────────────────

/**
 * 재생 시작에서 elapsed ms 뒤에 보일 장. 시간으로 계산하니까 화면이 느리면 장을 건너뛰어요.
 * 돌려주는 값: { index, done }
 */
export function frameAt(anim, elapsed, { tag = null, speed = 1 } = {}) {
  const seq = tagSequence(anim, tag);
  const total = seq.reduce((n, i) => n + anim.frames[i].duration, 0);
  const repeat = anim.tags.find((t) => t.name === tag)?.repeat ?? 0;
  let t = elapsed * speed;
  if (repeat && t >= total * repeat) return { index: seq.at(-1), done: true };
  t %= total;
  for (const i of seq) {
    if (t < anim.frames[i].duration) return { index: i, done: false };
    t -= anim.frames[i].duration;
  }
  return { index: seq.at(-1), done: false };
}

/** 게임처럼 이름으로 재생: play(anim, "걷기").at(ms) */
export function play(anim, name, { speed = 1 } = {}) {
  if (name !== undefined && !anim.tags.some((t) => t.name === name)) throw new Error(`없는 동작: ${name}`);
  return { sequence: tagSequence(anim, name), at: (ms) => frameAt(anim, ms, { tag: name, speed }) };
}

/** 그린 간격(ms)들로 느림 표시. 목표의 90% 아래면 글, 아니면 null. */
export function slowNotice(intervals, target = 30) {
  if (!intervals.length) return null;
  const fps = (1000 * intervals.length) / intervals.reduce((a, b) => a + b, 0);
  return fps < target * 0.9 ? `재생 ${Math.round(fps)}fps / 목표 ${target}` : null;
}

/** "," "." 한 장씩 넘기기. */
export function stepFrame(anim, index, key, { tag = null } = {}) {
  if (key !== "." && key !== ",") return index;
  const seq = tagSequence(anim, tag);
  const at = Math.max(0, seq.indexOf(index));
  return seq[(at + (key === "." ? 1 : seq.length - 1)) % seq.length];
}

// ── C2.2.5 장마다 설정 ───────────────────────────────────────

const patchFrame = (anim, i, patch) => ({ ...anim, frames: anim.frames.map((f, k) => (k === i ? { ...f, ...patch } : f)) });

export const setPivot = (anim, i, x, y) => patchFrame(anim, i, { pivot: { x: Math.round(x), y: Math.round(y) } });

/** 게임에서 장 그림의 왼쪽 위 자리: 가운데 점이 캐릭터 자리에 와요. */
export const drawOrigin = (frame, pos) => ({ x: pos.x - frame.pivot.x, y: pos.y - frame.pivot.y });

export const setLayerVisible = (anim, i, layer, visible) =>
  patchFrame(anim, i, { layers: anim.frames[i].layers.map((l, j) => (j === layer ? { ...l, visible } : l)) });

/** from~to 장의 layer 칸을 from 장의 그림으로 링크해요. */
export function linkCels(anim, layer, from, to) {
  const link = newId("k");
  const { cells } = anim.frames[from].layers[layer];
  const frames = anim.frames.map((f, k) => (k < from || k > to ? f
    : { ...f, layers: f.layers.map((l, j) => (j === layer ? { ...l, cells, link } : l)) }));
  return { ...anim, frames };
}

export const unlinkCel = (anim, i, layer) => patchFrame(anim, i, {
  layers: anim.frames[i].layers.map((l, j) => (j === layer ? { ...l, cells: l.cells.slice(), link: null } : l)),
});

export function linkNotice(anim, i, layer) {
  const { link } = anim.frames[i].layers[layer];
  const n = link ? anim.frames.filter((f) => f.layers[layer].link === link).length : 0;
  return n > 1 ? `${n}장이 함께 바뀌어요` : null;
}

// ── C2.2.6 다시 쓰기 ─────────────────────────────────────────

/** 장 하나를 좌우로 뒤집어요. 가운데 점·조각 상자도 함께 대칭 자리로. */
export function mirrorFrame(anim, f) {
  const slices = f.slices && Object.fromEntries(Object.entries(f.slices).map(([k, s]) => [k, { ...s, x: anim.w - s.x - (s.w ?? 1) }]));
  return {
    ...f, id: newId("f"), slices,
    pivot: { x: anim.w - 1 - f.pivot.x, y: f.pivot.y },
    layers: f.layers.map((l) => ({ ...l, cells: flipCells(l.cells, anim.w, anim.h, "x"), link: null })),
  };
}

/** 태그를 거울 복사해 뒤에 새 장·새 태그로. 한도를 넘으면 아무것도 안 만들어요. */
export function mirrorTag(anim, name, newName = `${name}_거울`) {
  const tag = anim.tags.find((t) => t.name === name);
  if (!tag) return { ok: false, reason: "no-tag", anim };
  const count = tag.to - tag.from + 1;
  if (anim.frames.length + count > MAX_FRAMES) return { ok: false, reason: "장이 256개를 넘어요", anim };
  if (anim.tags.length >= MAX_TAGS) return { ok: false, reason: "태그는 32개까지예요", anim };
  const copies = anim.frames.slice(tag.from, tag.to + 1).map((f) => mirrorFrame(anim, f));
  const next = { ...anim, frames: [...anim.frames, ...copies] };
  return addTag(next, newName, anim.frames.length, anim.frames.length + count - 1, { dir: tag.dir, repeat: tag.repeat });
}
