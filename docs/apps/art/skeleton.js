// 아트실 C2.3 2D 뼈대 — 조각·뼈·그물과 무게·IK. 화면 없이 돌아요.
// 나뭇가지: design/plan/branches/C-art/C2.3.md (C2.3.1~C2.3.4)
// 캐릭터 = { parts: [조각], bones: [뼈], iks: [] }. parts 앞쪽이 화면 앞.
// 뼈 = { id, name, parent, x, y, angle(도), length } — 부모 기준 값(기본 자세).
// 자세 = { [뼈 id]: { angle?, x?, y?, scale? } } — 기본 자세에 더하는 값(scale은 곱).
// 함수는 입력을 바꾸지 않고 새 값을 돌려줘요.
import { newId, selectLasso } from "./pixel.js";

export const MAX_BONES = 64;
export const MAX_PARTS = 40;
export const MAX_VERTICES = 200;
export const MAX_CHAR_VERTICES = 2000;
export const MAX_INFLUENCES = 4;

export const newCharacter = () => ({ parts: [], bones: [], iks: [] });

// ── C2.3.1 조각 나누기 ───────────────────────────────────────

function makePart(pic, mask, name, layer) {
  const cells = pic.layers[layer].cells.map((v, i) => (mask[i] ? v : 0));
  let x0 = pic.w, y0 = pic.h, x1 = -1, y1 = -1;
  cells.forEach((v, i) => {
    if (!v) return;
    const x = i % pic.w;
    const y = Math.floor(i / pic.w);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  });
  if (x1 < 0) return null;
  return { id: newId("t"), name, cells, width: pic.w, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, bone: null, mesh: null };
}

const tooMany = (char) => ({ ok: false, reason: "조각은 40개까지예요", char });

/** 올가미로 두른 안의 칸만 조각으로. 원본 그림은 안 바뀌어요. */
export function addPart(char, pic, polygon, name, { layer = 0 } = {}) {
  if (char.parts.length >= MAX_PARTS) return tooMany(char);
  const part = makePart(pic, selectLasso(pic, polygon), name ?? `조각 ${char.parts.length + 1}`, layer);
  if (!part) return { ok: false, reason: "그림이 없는 곳이에요", char };
  return { ok: true, part, char: { ...char, parts: [part, ...char.parts] } };
}

/** 자동 윤곽: 떨어진 덩어리(8방향)마다 조각 하나. */
export function autoParts(char, pic, { layer = 0 } = {}) {
  const { cells } = pic.layers[layer];
  const seen = new Uint8Array(cells.length);
  const parts = [...char.parts];
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i] || seen[i]) continue;
    if (parts.length >= MAX_PARTS) return { ok: false, reason: "조각은 40개까지예요", char: { ...char, parts } };
    const mask = new Uint8Array(cells.length);
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const k = stack.pop();
      mask[k] = 1;
      const x = k % pic.w;
      const y = Math.floor(k / pic.w);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          const n = ny * pic.w + nx;
          if (nx >= 0 && ny >= 0 && nx < pic.w && ny < pic.h && cells[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
        }
      }
    }
    parts.push(makePart(pic, mask, `조각 ${parts.length + 1}`, layer));
  }
  return { ok: true, char: { ...char, parts } };
}

export function movePart(char, from, to) {
  const parts = [...char.parts];
  parts.splice(to, 0, ...parts.splice(from, 1));
  return { ...char, parts };
}

/** 그리는 차례: 뒤 조각부터(앞 조각이 위에). */
export function drawParts(char, size) {
  const out = new Uint8Array(size);
  for (let i = char.parts.length - 1; i >= 0; i--) {
    char.parts[i].cells.forEach((v, k) => { if (v) out[k] = v; });
  }
  return out;
}

// ── C2.3.2 뼈 넣기 ───────────────────────────────────────────

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
export const wrapAngle = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
export const getBone = (char, id) => char.bones.find((b) => b.id === id);

/** 모든 뼈의 화면 자리: { [id]: { x, y, angle, scale, tipX, tipY } } */
export function worldBones(char, pose = {}) {
  const out = {};
  const visit = (b) => {
    if (out[b.id]) return out[b.id];
    const p = b.parent ? visit(getBone(char, b.parent)) : { x: 0, y: 0, angle: 0, scale: 1 };
    const d = pose[b.id] ?? {};
    const lx = (b.x + (d.x ?? 0)) * p.scale;
    const ly = (b.y + (d.y ?? 0)) * p.scale;
    const c = Math.cos(rad(p.angle));
    const s = Math.sin(rad(p.angle));
    const x = p.x + lx * c - ly * s;
    const y = p.y + lx * s + ly * c;
    const angle = p.angle + b.angle + (d.angle ?? 0);
    const scale = p.scale * (d.scale ?? 1);
    out[b.id] = { x, y, angle, scale, tipX: x + Math.cos(rad(angle)) * b.length * scale, tipY: y + Math.sin(rad(angle)) * b.length * scale };
    return out[b.id];
  };
  char.bones.forEach(visit);
  return out;
}

/** 화면의 점 → 부모 뼈 기준 값. */
function toLocal(world, parent, x, y) {
  const p = parent ? world[parent] : { x: 0, y: 0, angle: 0 };
  const c = Math.cos(rad(-p.angle));
  const s = Math.sin(rad(-p.angle));
  const dx = x - p.x;
  const dy = y - p.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c, parentAngle: p.angle };
}

/** 시작점에서 끝점으로 끌어 뼈를 그려요. */
export function addBone(char, start, end, { parent = null, name } = {}) {
  if (char.bones.length >= MAX_BONES) return { ok: false, reason: "뼈는 64개까지예요", char };
  const used = char.bones.map((b) => b.name);
  let n = char.bones.length + 1;
  while (used.includes(`뼈 ${n}`)) n++;
  const local = toLocal(worldBones(char), parent, start.x, start.y);
  const bone = {
    id: newId("b"), name: name && !used.includes(name) ? name : `뼈 ${n}`, parent,
    x: local.x, y: local.y, angle: wrapAngle(deg(Math.atan2(end.y - start.y, end.x - start.x)) - local.parentAngle),
    length: Math.hypot(end.x - start.x, end.y - start.y),
  };
  return { ok: true, bone, char: { ...char, bones: [...char.bones, bone] } };
}

const descends = (char, id, ancestor) => {
  for (let b = getBone(char, id); b; b = getBone(char, b.parent)) if (b.id === ancestor) return true;
  return false;
};

/** 부모 바꾸기. 화면 자리는 그대로. 자기 아래 뼈는 부모가 될 수 없어요. */
export function setParent(char, id, parent) {
  if (parent && descends(char, parent, id)) return { ok: false, reason: "자기 아래 뼈는 부모가 될 수 없어요", char };
  const world = worldBones(char);
  const me = world[id];
  const local = toLocal(world, parent, me.x, me.y);
  const bones = char.bones.map((b) => (b.id === id
    ? { ...b, parent, x: local.x, y: local.y, angle: wrapAngle(me.angle - local.parentAngle) } : b));
  return { ok: true, char: { ...char, bones } };
}

export const attachPart = (char, partId, boneId) => ({ ...char, parts: char.parts.map((p) => (p.id === partId ? { ...p, bone: boneId } : p)) });

/** 기본 자세의 점이 지금 자세에서 가는 자리(뼈 하나를 따를 때). */
export function followBone(rest, posed, [x, y]) {
  const a = rad(posed.angle - rest.angle);
  const k = posed.scale / rest.scale;
  const dx = (x - rest.x) * k;
  const dy = (y - rest.y) * k;
  return [posed.x + dx * Math.cos(a) - dy * Math.sin(a), posed.y + dx * Math.sin(a) + dy * Math.cos(a)];
}

// ── C2.3.3 메시와 무게 ───────────────────────────────────────

/** 조각 상자에 점 count개짜리 그물. 200점을 넘으면 줄이기 안내. */
export function autoMesh(part, count) {
  if (count > MAX_VERTICES) return { ok: false, reason: "꼭짓점이 너무 많아요", action: "단순하게 줄이기", part };
  const { x, y, w, h } = part.box;
  const n = Math.max(4, Math.round(count));
  const rows = Math.max(2, Math.min(Math.floor(n / 2), Math.round(Math.sqrt((n * h) / w))));
  const vertices = [];
  const lines = [];
  for (let r = 0; r < rows; r++) {
    const cols = Math.floor(n / rows) + (r < n % rows ? 1 : 0);
    lines.push(Array.from({ length: cols }, (_, c) => vertices.push([x + (w * c) / (cols - 1), y + (h * r) / (rows - 1)]) - 1));
  }
  const triangles = [];
  for (let r = 0; r + 1 < rows; r++) {
    const [a, b] = [lines[r], lines[r + 1]];
    let i = 0;
    let j = 0;
    while (i + 1 < a.length || j + 1 < b.length) {
      const down = i + 1 >= a.length || (j + 1 < b.length && vertices[b[j + 1]][0] <= vertices[a[i + 1]][0]);
      triangles.push([a[i], b[j], down ? b[j + 1] : a[i + 1]]);
      if (down) j++; else i++;
    }
  }
  return { ok: true, part: { ...part, mesh: { vertices, triangles, weights: vertices.map(() => ({})) } } };
}

export const vertexTotal = (char) => char.parts.reduce((n, p) => n + (p.mesh?.vertices.length ?? 0), 0);

/** 무게를 큰 것 4개만 남기고 합 1(=100%)로 맞춰요. */
export function normalizeWeights(weights) {
  const top = Object.entries(weights).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, MAX_INFLUENCES);
  const sum = top.reduce((n, [, v]) => n + v, 0);
  return sum ? Object.fromEntries(top.map(([k, v]) => [k, v / sum])) : {};
}

function segmentDistance([px, py], b) {
  const dx = b.tipX - b.x;
  const dy = b.tipY - b.y;
  const t = Math.max(0, Math.min(1, ((px - b.x) * dx + (py - b.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - b.x - t * dx, py - b.y - t * dy);
}

/** 자동 무게: 뼈 선에 가까울수록 크게. */
export function autoWeights(char, part) {
  const world = worldBones(char);
  const weights = part.mesh.vertices.map((v) => normalizeWeights(Object.fromEntries(
    char.bones.map((b) => [b.id, 1 / (segmentDistance(v, world[b.id]) + 0.5) ** 4]),
  )));
  return { ...part, mesh: { ...part.mesh, weights } };
}

/** 무게 붓: 원 안의 점이 고른 뼈를 더(빼기면 덜) 따라요. */
export function paintWeight(part, boneId, [cx, cy], radius, strength = 0.5, { subtract = false } = {}) {
  const weights = part.mesh.weights.map((w, i) => {
    const [x, y] = part.mesh.vertices[i];
    if (Math.hypot(x - cx, y - cy) > radius) return w;
    const now = w[boneId] ?? 0;
    const want = subtract ? now * (1 - strength) : now + (1 - now) * strength;
    const rest = Object.entries(w).filter(([k]) => k !== boneId);
    const sum = rest.reduce((n, [, v]) => n + v, 0);
    const others = rest.map(([k, v]) => [k, sum ? (v / sum) * (1 - want) : 0]);
    return normalizeWeights(Object.fromEntries([...others, [boneId, want]]));
  });
  return { ...part, mesh: { ...part.mesh, weights } };
}

/** 뼈 하나의 무게를 직접. 5번째 뼈가 들어오면 가장 작은 것이 빠져요. */
export const setWeight = (part, vertex, boneId, value) => ({
  ...part,
  mesh: { ...part.mesh, weights: part.mesh.weights.map((w, i) => (i === vertex ? normalizeWeights({ ...w, [boneId]: value }) : w)) },
});

/** 자세를 준 그물 꼭짓점 자리. 미리 보기와 게임이 이 함수를 같이 써요. */
export function skin(char, part, pose) {
  const rest = worldBones(char);
  const posed = worldBones(char, pose);
  return part.mesh.vertices.map((v, i) => {
    const entries = Object.entries(part.mesh.weights[i]);
    if (!entries.length) return part.bone ? followBone(rest[part.bone], posed[part.bone], v) : [...v];
    return entries.reduce((acc, [id, w]) => {
      const [x, y] = followBone(rest[id], posed[id], v);
      return [acc[0] + x * w, acc[1] + y * w];
    }, [0, 0]);
  });
}

// ── C2.3.4 IK ────────────────────────────────────────────────

export function addIK(char, boneIds, { bend = 1, strength = 1 } = {}) {
  if (boneIds.length > 2) return { ok: false, reason: "3개 뼈는 아직 안 돼요", char };
  if (boneIds.length === 2 && getBone(char, boneIds[1]).parent !== boneIds[0]) return { ok: false, reason: "이어진 두 뼈를 골라 주세요", char };
  const ik = { id: newId("i"), bones: [...boneIds], bend, strength };
  return { ok: true, ik, char: { ...char, iks: [...char.iks, ik] } };
}

/** 끝이 target을 따라가도록 자세를 고쳐요. 뼈 길이는 안 늘어나요. */
export function solveIK(char, ik, target, pose = {}) {
  if (ik.strength <= 0) return pose;
  const world = worldBones(char, pose);
  const [a, b] = ik.bones.map((id) => getBone(char, id));
  const root = world[a.id];
  const next = { ...pose };
  const turn = (bone, delta) => {
    const d = next[bone.id] ?? {};
    next[bone.id] = { ...d, angle: (d.angle ?? 0) + wrapAngle(delta) * ik.strength };
  };
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const toTarget = deg(Math.atan2(dy, dx));
  if (!b) {
    turn(a, toTarget - root.angle);
    return next;
  }
  const child = world[b.id];
  const l1 = Math.hypot(child.x - root.x, child.y - root.y);
  const l2 = b.length * child.scale;
  const dist = Math.max(Math.abs(l1 - l2), Math.min(l1 + l2, Math.hypot(dx, dy) || 1e-6));
  const cos = (v) => deg(Math.acos(Math.max(-1, Math.min(1, v))));
  const upper = toTarget - ik.bend * cos((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist || 1));
  const inner = ik.bend * (180 - cos((l1 * l1 + l2 * l2 - dist * dist) / (2 * l1 * l2 || 1)));
  // 아래 뼈의 시작이 윗뼈 끝이 아닐 수 있어서 시작점 방향으로 맞춰요.
  const jointDir = deg(Math.atan2(child.y - root.y, child.x - root.x));
  turn(a, upper - jointDir);
  turn(b, inner - wrapAngle(child.angle - jointDir));
  return next;
}
