// 사운드실 D1.1 소리 틀 — 바탕 단추 11개, 더 많은 틀 18개, 장르 추천, 기본 일곱 소리.
// 나뭇가지: design/plan/branches/D-sound/D1.1.md, D1.5.md
// 틀 값: 숫자/글 = 그대로, [낮게, 높게] = 그 사이에서 뽑기, { pick: [...] } = 하나 고르기.
// 모두 직접 만든 값이에요(남의 소리·값을 가져오지 않았어요).
import { rng, mixSeed } from "./rng.js";
import { KNOBS, newParams } from "./params.js";
import { render, isAudible, limit } from "./synth.js";

const pick = (...list) => ({ pick: list });
const cat = (id, name, ranges) => ({ id, name, ranges });

export const CATEGORIES = [
  cat("coin", "동전", { wave: "square", pitch: [800, 1400], jumpTime: [0.05, 0.1], jumpSemis: [3, 12], sustain: [0.03, 0.12], decay: [0.1, 0.3] }),
  cat("laser", "레이저", { wave: pick("square", "sawtooth"), duty: [0.2, 0.5], pitch: [900, 2400], slide: [-48, -30], sustain: [0.05, 0.12], decay: [0.08, 0.25] }),
  cat("explosion", "폭발", { wave: "noise", pitch: [60, 500], slide: [-30, -5], sustain: [0.1, 0.3], decay: [0.4, 1.2], lowpass: [20, 60], volume: [60, 80] }),
  cat("powerup", "힘 얻기", { wave: pick("square", "triangle"), pitch: [300, 700], slide: [15, 40], vibDepth: [0.3, 1], vibRate: [8, 20], sustain: [0.15, 0.4], decay: [0.15, 0.4] }),
  cat("hit", "맞음", { wave: pick("noise", "square", "sawtooth"), pitch: [120, 500], slide: [-48, -24], sustain: [0.02, 0.08], decay: [0.08, 0.22], noise: [30, 70] }),
  cat("jump", "점프", { wave: "square", duty: [0.3, 0.6], pitch: [220, 500], slide: [24, 48], sustain: [0.08, 0.18], decay: [0.08, 0.2] }),
  cat("select", "선택음", { wave: pick("square", "triangle", "sine"), pitch: [500, 1200], sustain: [0.04, 0.1], decay: [0.02, 0.08] }),
  cat("synth", "신스", { wave: pick("square", "sawtooth", "triangle"), duty: [0.2, 0.8], pitch: [110, 660], vibDepth: [0, 0.8], vibRate: [3, 12], attack: [0.01, 0.15], sustain: [0.2, 0.6], decay: [0.2, 0.6] }),
  cat("tone", "톤", { wave: "sine", pitch: [220, 1760], attack: [0.01, 0.03], sustain: [0.2, 0.5], decay: [0.05, 0.15] }),
  cat("click", "클릭", { wave: pick("square", "triangle"), pitch: [900, 3000], sustain: [0.01, 0.02], decay: [0.01, 0.03] }),
  cat("random", "무작위", { wave: pick("square", "sawtooth", "triangle", "sine", "noise"), duty: [0.1, 0.9], pitch: [80, 2000], slide: [-40, 40], jumpTime: [0, 0.3], jumpSemis: [-12, 12], vibDepth: [0, 1], vibRate: [1, 30], attack: [0, 0.1], sustain: [0.05, 0.4], decay: [0.05, 0.6], lowpass: [0, 40], highpass: [0, 30], noise: [0, 30] }),
];
export const categoryById = (id) => CATEGORIES.find((c) => c.id === id);

export const GROUPS = ["총", "마법", "타격"];
const t = (id, name, group, category, patch) => ({ id, name, group, category, ranges: { ...categoryById(category).ranges, ...patch } });

// C7.5 이펙트 틀과 겹치는 순간은 같은 낱말(총구 불꽃·칼 베기·폭발·보호막·치유·번개·불 공·얼음).
export const TEMPLATES = [
  t("gun-small", "작은 총", "총", "laser", { wave: "noise", pitch: [700, 1500], noise: [40, 70], sustain: [0.02, 0.05], decay: [0.05, 0.12] }),
  t("gun-big", "큰 총", "총", "explosion", { pitch: [200, 700], sustain: [0.04, 0.1], decay: [0.2, 0.5], lowpass: [10, 30] }),
  t("reload", "장전", "총", "click", { wave: "square", pitch: [180, 500], jumpTime: [0.06, 0.12], jumpSemis: [5, 12], sustain: [0.08, 0.16], noise: [30, 60] }),
  t("machine-gun", "기관총", "총", "hit", { wave: "noise", vibDepth: [1, 2], vibRate: [20, 30], sustain: [0.3, 0.6] }),
  t("muzzle", "총구 불꽃", "총", "hit", { wave: "noise", pitch: [1000, 2500], sustain: [0.01, 0.03], decay: [0.03, 0.09] }),
  t("laser-gun", "광선총", "총", "laser", {}),
  t("heal", "치유", "마법", "powerup", { wave: "sine", slide: [8, 20], sustain: [0.3, 0.5] }),
  t("fireball", "불 공", "마법", "explosion", { pitch: [150, 400], slide: [-10, 15], attack: [0.05, 0.15], sustain: [0.2, 0.4] }),
  t("ice", "얼음", "마법", "powerup", { wave: "triangle", pitch: [1500, 2800], slide: [-12, 4], vibDepth: [0.5, 1.5], vibRate: [20, 30] }),
  t("lightning", "번개", "마법", "explosion", { pitch: [1500, 4000], slide: [-48, -20], sustain: [0.05, 0.15], lowpass: 0, highpass: [20, 50] }),
  t("summon", "소환", "마법", "synth", { slide: [6, 18], attack: [0.2, 0.5] }),
  t("shield", "보호막", "마법", "synth", { wave: "triangle", pitch: [200, 500], vibDepth: [0.5, 1.2], vibRate: [10, 20] }),
  t("punch", "주먹", "타격", "hit", { wave: "sine", pitch: [90, 220], noise: [20, 40], lowpass: [30, 60], volume: [60, 90] }),
  t("slash", "칼 베기", "타격", "hit", { wave: "noise", pitch: [2000, 4000], attack: [0.02, 0.06], highpass: [30, 60] }),
  t("block", "막기", "타격", "hit", { wave: "square", pitch: [500, 900], slide: [-10, 0], noise: [10, 30] }),
  t("kick", "발차기", "타격", "hit", { wave: "sine", pitch: [70, 160], decay: [0.12, 0.28], volume: [60, 90] }),
  t("blunt", "둔기", "타격", "hit", { wave: "triangle", pitch: [60, 140], lowpass: [30, 60], volume: [60, 90] }),
  t("blast", "폭발", "타격", "explosion", { sustain: [0.05, 0.2], decay: [0.3, 0.8] }),
];
export const templateById = (id) => TEMPLATES.find((x) => x.id === id);
export const templatesByGroup = () => GROUPS.map((group) => ({ group, items: TEMPLATES.filter((x) => x.group === group) }));

/** 틀 값 범위에서 씨앗으로 값 묶음 하나. 지금 판에 없는 손잡이는 건너뛰어요. */
export function fromRanges(ranges, seed) {
  const r = rng(seed);
  const patch = {};
  for (const [key, spec] of Object.entries(ranges)) {
    if (key !== "wave" && !KNOBS[key]) continue;
    if (Array.isArray(spec)) patch[key] = spec[0] + r() * (spec[1] - spec[0]);
    else if (spec && typeof spec === "object") patch[key] = spec.pick[Math.floor(r() * spec.pick.length)];
    else patch[key] = spec;
  }
  return newParams(patch);
}

/** 단추 한 번: 바탕 갈래 id 또는 틀 id + 씨앗 → { category, preset, params, seed }. 늘 들리는 소리. */
export function generate(id, seed) {
  const template = templateById(id);
  const source = template ?? categoryById(id);
  if (!source) throw new Error(`모르는 틀이에요: ${id}`);
  for (let i = 0; ; i++) {
    const s = i === 0 ? seed >>> 0 : mixSeed(seed, i);
    const params = fromRanges(source.ranges, mixSeed(id, s));
    if (i >= 50 || isAudible(render(params, s))) {
      return { category: template ? template.category : source.id, preset: template ? template.id : null, params, seed: s };
    }
  }
}

// ── D1.1.3 장르 추천 ───────────────────────────────────────────

export const MAX_RECOMMEND = 4;
export const GENRE_SOUNDS = {
  platformer: ["jump", "coin", "hit"],
  fighting: ["punch", "kick", "slash", "block"],
  novel: ["select", "click"],
  puzzle: ["select", "powerup"],
};

/** 장르(또는 장르 틀의 "소리 추천" 목록) → 최대 4개. 없으면 빈 목록(줄을 숨김). */
export function recommend(genre) {
  const list = Array.isArray(genre) ? genre : (GENRE_SOUNDS[genre] ?? []);
  return list.map((id) => templateById(id) ?? categoryById(id)).filter(Boolean).slice(0, MAX_RECOMMEND);
}

// ── D1.5.1 기본 일곱 소리 ───────────────────────────────────────
// 지금 엔진(docs/js/game/view.js)의 소리를 손잡이 값으로 비슷하게 옮긴 것. 원래 이름을 부르면 엔진 소리가 그대로 나요.

const builtin = (name, label, category, patch) =>
  Object.freeze({ name, label, category, seed: 1, params: Object.freeze(newParams(patch)), approx: true });

export const BUILTINS = Object.freeze([
  builtin("coin", "동전", "coin", { pitch: 988, jumpTime: 0.08, jumpSemis: 5, sustain: 0.08, decay: 0.25, volume: 25 }),
  builtin("jump", "점프", "jump", { pitch: 300, slide: 48, sustain: 0.05, decay: 0.17, volume: 25 }),
  builtin("hit", "맞음", "hit", { wave: "noise", pitch: 180, slide: -48, noise: 50, lowpass: 30, sustain: 0.02, decay: 0.16, volume: 40 }),
  builtin("boom", "폭발", "explosion", { wave: "noise", pitch: 500, slide: -48, lowpass: 55, sustain: 0.05, decay: 0.65, volume: 60 }),
  builtin("laser", "레이저", "laser", { wave: "sawtooth", pitch: 1400, slide: -48, sustain: 0.02, decay: 0.16, volume: 18 }),
  builtin("powerup", "힘 얻기", "powerup", { pitch: 523, slide: 45, sustain: 0.21, decay: 0.12, volume: 25 }),
  builtin("click", "클릭", "click", { pitch: 1800, sustain: 0.01, decay: 0.02, volume: 15 }),
]);
export const builtinByName = (name) => BUILTINS.find((b) => b.name === name);
export const BUILTIN_LOCKED = "기본 소리는 바꿀 수 없어요. 복사해서 고쳐 보세요";
export const APPROX_NOTICE = "비슷하게 옮겼어요";

export const bakeBuiltin = (name) => {
  const b = builtinByName(name);
  return b ? limit(render(b.params, b.seed)).samples : null;
};

