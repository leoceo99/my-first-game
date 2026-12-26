// 사운드실 D1.1.5 글로 주고받기 — 값 묶음 ↔ 짧은 글. 글은 값으로만 읽고 실행하지 않아요.
// 꼴: sfx1:갈래:씨앗(36진):손잡이=값,...~     층이 있으면 층마다 한 줄, 줄 뒤에 |g80,d80,h-5,off,solo
//     첫 줄 앞 "sfx1/3:" 은 층이 3줄이라는 뜻(잘린 글을 알아보려고).
import { ALL_KEYS, KNOBS, KNOB_KEYS, WAVE_IDS, checkParams } from "./params.js";
import { newLayer, layerValues, MAX_LAYERS } from "./layers.js";

export const VERSION = 1;
export const BAD_TEXT = "소리 글이 아니에요";
export const NEWER_TEXT = "더 새 불씨에서 만든 글이에요. 불씨를 새로 고친 뒤 다시 해 보세요";
export const CLAMPED_TEXT = "범위를 넘은 값은 끝값으로 맞췄어요";

const SHORT = {
  wave: "w", duty: "u", pitch: "p", slide: "s", jumpTime: "jt", jumpSemis: "js", vibDepth: "vd", vibRate: "vr",
  attack: "a", sustain: "h", decay: "d", volume: "v", lowpass: "lp", highpass: "hp", noise: "n",
};
const LONG = Object.fromEntries(ALL_KEYS.map((k) => [SHORT[k], k]));

const body = (params) =>
  [`w=${params.wave}`, ...KNOB_KEYS.filter((k) => params[k] !== KNOBS[k].def).map((k) => `${SHORT[k]}=${params[k]}`)].join(",");

const line = (category, preset, s) => `${category}${preset ? `@${preset}` : ""}:${(s.seed >>> 0).toString(36)}:${body(s.params)}`;

/** sound = { category, preset?, params, seed, layers? } → 글. */
export function toText(sound) {
  const { category, preset, layers } = sound;
  if (!layers?.length) return `sfx${VERSION}:${line(category, preset, sound)}~`;
  const lines = layers.map((l) => {
    const tail = [`g${l.gain}`, `d${l.delay}`, `h${l.pitch}`, ...(l.on ? [] : ["off"]), ...(l.solo ? ["solo"] : [])];
    return `${line(category, preset, l)}|${tail.join(",")}~`;
  });
  return `sfx${VERSION}/${lines.length}:${lines.join("\n")}`;
}

function parseLine(text, notes) {
  const m = /^([a-z]+)(?:@([a-z-]+))?:([0-9a-z]{1,7}):([^:|~]+)(?:\|([^:|~]*))?~$/.exec(text);
  if (!m) return null;
  const [, category, preset = null, seed36, pairs, tail] = m;
  const input = {};
  for (const pair of pairs.split(",")) {
    const [short, value, extra] = pair.split("=");
    const key = LONG[short];
    if (!key || !value || extra !== undefined) return null;
    if (key === "wave") {
      if (!WAVE_IDS.includes(value)) return null;
      input.wave = value;
    } else {
      if (!Number.isFinite(Number(value))) return null;
      input[key] = Number(value);
    }
  }
  const { params, clamped } = checkParams(input);
  if (clamped.length) notes.clamped = true;
  const sound = { category, preset, params, seed: parseInt(seed36, 36) >>> 0 };
  if (tail === undefined) return sound;
  const layer = { on: true, solo: false };
  for (const item of tail.split(",")) {
    const t = /^([gdh])(-?\d+(?:\.\d+)?)$/.exec(item);
    if (t) layer[{ g: "gain", d: "delay", h: "pitch" }[t[1]]] = Number(t[2]);
    else if (item === "off") layer.on = false;
    else if (item === "solo") layer.solo = true;
    else return null;
  }
  return { ...sound, layer: { ...layer, ...layerValues(layer) } };
}

/** 글 → { ok, sound, notice }. 틀린 글이면 ok=false — 지금 소리는 그대로 두세요. */
export function fromText(text) {
  const bad = { ok: false, notice: BAD_TEXT };
  const m = /^sfx(\d+)(?:\/(\d+))?:([\s\S]*)$/.exec(String(text).trim());
  if (!m) return bad;
  if (Number(m[1]) > VERSION) return { ok: false, notice: NEWER_TEXT };
  if (Number(m[1]) !== VERSION) return bad;
  const count = m[2] === undefined ? null : Number(m[2]);
  const lines = m[3].split(/\r?\n/).map((s) => s.trim());
  if (lines.length !== (count ?? 1) || (count !== null && (count < 1 || count > MAX_LAYERS))) return bad;
  const notes = {};
  const parsed = lines.map((l) => parseLine(l, notes));
  if (parsed.some((p) => !p || Boolean(p.layer) !== (count !== null))) return bad;
  const { layer, ...first } = parsed[0];
  const sound = count === null
    ? first
    : { ...first, layers: parsed.map((p, i) => ({ ...newLayer(p, `층 ${i + 1}`), ...p.layer })) };
  return { ok: true, sound, notice: notes.clamped ? CLAMPED_TEXT : null };
}
