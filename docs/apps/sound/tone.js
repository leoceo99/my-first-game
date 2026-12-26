// 사운드실 D1.5.3 tone 가져오기 · D1.5.4 코드 복사. 코드는 글로만 읽고 실행하지 않아요.
// 나뭇가지: design/plan/branches/D-sound/D1.5.md
import { checkParams, KNOBS } from "./params.js";

export const TONE_DEFAULTS = { seconds: 0.15, wave: "square", volume: 0.3, to: null }; // docs/py/game.py 의 기본값
export const TONE_WAVES = ["sine", "square", "sawtooth", "triangle"];
export const TONE_FAIL = "tone 줄을 읽지 못했어요. 예: game.tone(440, 0.2)";
export const TONE_CLAMPED = "범위를 넘은 값은 끝값으로 맞췄어요";
const ORDER = ["freq", "seconds", "wave", "volume", "to"];

/** "game.tone(440, 0.2, "square", 0.5, 880)" → { freq, seconds, wave, volume, to } 또는 null. */
export function parseTone(line) {
  const m = /^\s*(?:game\s*(?:\.|::)\s*)?tone\s*\(([^()]*)\)\s*;?\s*(?:(?:#|\/\/).*)?$/.exec(String(line));
  if (!m) return null;
  const values = { ...TONE_DEFAULTS };
  const args = m[1].split(",").map((a) => a.trim());
  if (args.at(-1) === "") args.pop();
  if (args.length > ORDER.length) return null;
  for (const [i, arg] of args.entries()) {
    const named = /^([a-z]+)\s*=\s*(.+)$/.exec(arg);
    const key = named ? named[1] : ORDER[i];
    const raw = named ? named[2] : arg;
    if (!ORDER.includes(key)) return null;
    if (key === "wave") {
      const w = /^(["'])([a-z]+)\1$/.exec(raw);
      if (!w || !TONE_WAVES.includes(w[2])) return null;
      values.wave = w[2];
    } else {
      if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(raw)) return null;
      values[key] = Number(raw);
    }
  }
  return values.freq > 0 ? values : null;
}

/** 다섯 값 → 손잡이 값. 끝 높이는 미끄러짐으로, 초는 크기 곡선 길이로. */
export function toneToSound({ freq, seconds = 0.15, wave = "square", volume = 0.3, to = null }) {
  const attack = Math.min(0.01, seconds);
  const input = {
    wave,
    pitch: freq,
    slide: to > 0 && seconds > 0 ? (12 * Math.log2(to / freq)) / seconds : 0,
    attack,
    sustain: 0,
    decay: Math.round((seconds - attack) * 100) / 100,
    volume: volume * 100,
  };
  // 반올림 오차로 "범위 밖"이 뜨지 않게, 정말 넘은 것만 알려요.
  const over = Object.entries(input).some(([k, v]) => KNOBS[k] && (v < KNOBS[k].min - 1e-9 || v > KNOBS[k].max + 1e-9));
  const { params } = checkParams(input);
  const clamped = over || seconds > 3 || seconds < 0.02;
  return { sound: { category: "tone", preset: null, params, seed: 1 }, notice: clamped ? TONE_CLAMPED : null };
}

export function importTone(line) {
  const values = parseTone(line);
  return values ? { ok: true, ...toneToSound(values) } : { ok: false, notice: TONE_FAIL };
}

// ── D1.5.4 코드 복사 ───────────────────────────────────────────

export const LANGS = ["python", "cpp"];

export const callLine = (name, lang) => (lang === "cpp" ? `game::sound(${JSON.stringify(name)});` : `game.sound(${JSON.stringify(name)})`);

/** 저장한 이름이 있어야 켜져요. 게임이 쓰는 말이 먼저. */
export function copyMenu(name, gameLang = "python") {
  if (!name) return { enabled: false, items: [] };
  const first = LANGS.includes(gameLang) ? gameLang : "python";
  return { enabled: true, items: [first, ...LANGS.filter((l) => l !== first)].map((lang) => ({ lang, line: callLine(name, lang) })) };
}
