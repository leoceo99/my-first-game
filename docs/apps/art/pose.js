// 아트실 C2.3.5 자세와 키 · C2.3.6 이름 붙은 동작. 화면 없이 돌아요.
// 동작 = { name, length(초), loop, blend(초), tracks: { [뼈 id]: [{ t, value: {angle?,x?,y?,scale?}, curve }] } }
// 되돌리기는 history.js를 써요. 함수는 입력을 바꾸지 않고 새 값을 돌려줘요.
import { wrapAngle } from "./skeleton.js";

export const TICK = 1 / 60;
export const MAX_LENGTH = 30;
export const MAX_MOTIONS = 32;
export const DEFAULT_BLEND = 0.15;
export const CURVES = ["smooth", "linear", "step"];

export const newMotion = (name = "새 동작", { length = 1, loop = true, blend = DEFAULT_BLEND } = {}) =>
  ({ name, length, loop, blend, tracks: {} });

export const snapTime = (t) => Math.round(t / TICK) * TICK;

/** K: 시간 t에 키(◆). 30초를 넘으면 못 찍어요. */
export function setKey(motion, boneId, t, value, curve = "smooth") {
  if (!CURVES.includes(curve)) throw new Error(`모르는 곡선: ${curve}`);
  const at = snapTime(t);
  if (at < 0 || at > MAX_LENGTH + 1e-9) return { ok: false, reason: "동작은 30초까지예요", motion };
  const track = [...(motion.tracks[boneId] ?? []).filter((k) => Math.abs(k.t - at) > TICK / 2), { t: at, value: { ...value }, curve }]
    .sort((a, b) => a.t - b.t);
  return { ok: true, motion: { ...motion, length: Math.max(motion.length, at), tracks: { ...motion.tracks, [boneId]: track } } };
}

export function removeKey(motion, boneId, t) {
  const track = (motion.tracks[boneId] ?? []).filter((k) => Math.abs(k.t - snapTime(t)) > TICK / 2);
  return { ...motion, tracks: { ...motion.tracks, [boneId]: track } };
}

const FIELDS = { angle: 0, x: 0, y: 0, scale: 1 };

function mix(a, b, k) {
  const out = {};
  for (const [f, base] of Object.entries(FIELDS)) {
    if (a?.[f] === undefined && b?.[f] === undefined) continue;
    const from = a?.[f] ?? base;
    const diff = (b?.[f] ?? base) - from;
    out[f] = from + (f === "angle" ? wrapAngle(diff) : diff) * k;
  }
  return out;
}

function sampleTrack(track, t) {
  let i = track.findIndex((k) => k.t > t + 1e-9);
  if (i === -1) return { ...track.at(-1).value };
  if (i === 0) return { ...track[0].value };
  const a = track[i - 1];
  const b = track[i];
  let k = (t - a.t) / (b.t - a.t);
  if (a.curve === "step") k = 0;
  else if (a.curve === "smooth") k = k * k * (3 - 2 * k);
  return mix(a.value, b.value, k);
}

/** 시간 t의 자세. 반복이면 끝에서 처음으로, 한 번만이면 마지막 자세에서 멈춰요. */
export function poseAt(motion, t) {
  const time = motion.loop && t >= motion.length ? t % motion.length : Math.min(t, motion.length);
  return Object.fromEntries(Object.entries(motion.tracks)
    .filter(([, tr]) => tr.length)
    .map(([id, tr]) => [id, sampleTrack(tr, time)]));
}

/** 거울 복사: pairs = [[왼팔 id, 오른팔 id]] — 각도와 x를 뒤집어 옮겨요. */
export function mirrorPose(pose, pairs) {
  const flip = (v) => ({
    ...v,
    ...(v.angle !== undefined && { angle: -v.angle }),
    ...(v.x !== undefined && { x: -v.x }),
  });
  const out = { ...pose };
  for (const [from, to] of pairs) if (pose[from]) out[to] = flip(pose[from]);
  return out;
}

/** 동작 더하기. 33번째는 안 만들고, 같은 이름은 번호를 붙여요. */
export function addMotion(list, name, opts) {
  if (list.length >= MAX_MOTIONS) return { ok: false, reason: "동작은 32개까지예요", list };
  let free = name;
  for (let n = 2; list.some((m) => m.name === free); n++) free = `${name} ${n}`;
  return { ok: true, list: [...list, newMotion(free, opts)] };
}

/** from 자세에서 to 동작으로 섞기. elapsed = 바꾼 뒤 지난 시간(초). */
export function blendPose(fromPose, to, elapsed) {
  const target = poseAt(to, elapsed);
  const span = Math.max(0, Math.min(1, to.blend));
  const k = span ? Math.min(1, elapsed / span) : 1;
  const ids = new Set([...Object.keys(fromPose), ...Object.keys(target)]);
  return Object.fromEntries([...ids].map((id) => [id, mix(fromPose[id], target[id], k)]));
}
