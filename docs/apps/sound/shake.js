// 사운드실 D1.2 흔들기 — 씨앗을 받는 결정적 난수로 비슷한 소리 8개. 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/D-sound/D1.2.md
// 흔들기 결과는 지금 소리를 바꾸지 않고, 남기지 않으면 저장하지 않아요.
import { rng, mixSeed } from "./rng.js";
import { ALL_KEYS, KNOBS, KNOB_KEYS, WAVE_IDS, normalizeParams } from "./params.js";
import { render, isAudible } from "./synth.js";

export const COUNT = 8;
export const STRENGTHS = [
  { id: "weak", label: "약", amount: 0.1 },
  { id: "mid", label: "중", amount: 0.25 },
  { id: "strong", label: "강", amount: 0.5 },
];
export const DEFAULT_STRENGTH = "weak";
export const WAVE_CHANCE = 0.15; // 강에서만 가끔 모양이 바뀜
export const MAX_PAST_BATCHES = 3;
const strengthOf = (id) => STRENGTHS.find((s) => s.id === id) ?? STRENGTHS[0];

/** ←/→ 로 세 칸만 오가요. */
export function stepStrength(id, dir) {
  const i = STRENGTHS.indexOf(strengthOf(id));
  return STRENGTHS[Math.min(2, Math.max(0, i + Math.sign(dir)))].id;
}

// 높이는 귀에 고른 눈금(로그)에서 재요.
const toScale = (key, v) => (KNOBS[key].log ? Math.log(v) : v);
const fromScale = (key, v) => (KNOBS[key].log ? Math.exp(v) : v);

/** 값 범위의 ±amount 안에서, 범위 끝에서는 안쪽으로만. */
function jitter(key, v, amount, r) {
  const k = KNOBS[key];
  const lo = toScale(key, k.min);
  const hi = toScale(key, k.max);
  const d = (hi - lo) * amount;
  const x = toScale(key, v);
  const a = Math.max(lo, x - d);
  const b = Math.min(hi, x + d);
  return fromScale(key, a + r() * (b - a));
}

/** 값 묶음 하나를 흔들어요. */
export function shakeOne(params, { strength = DEFAULT_STRENGTH, locks = [], seed = 1 } = {}) {
  const s = strengthOf(strength);
  const r = rng(seed);
  const next = { ...params };
  for (const key of KNOB_KEYS) {
    const v = jitter(key, params[key], s.amount, r);
    if (!locks.includes(key)) next[key] = v;
  }
  if (s.id === "strong" && !locks.includes("wave") && r() < WAVE_CHANCE) {
    const others = WAVE_IDS.filter((w) => w !== params.wave);
    next.wave = others[Math.floor(r() * others.length)];
  }
  const out = normalizeParams(next);
  // 길이 3초 맞추기가 잠근 값을 건드리면 되돌리고, 안 잠근 값에서 덜어요.
  for (const key of locks) if (key in params) out[key] = params[key];
  let over = out.attack + out.sustain + out.decay - 3;
  for (const key of ["decay", "sustain", "attack"]) {
    if (over <= 0 || locks.includes(key)) continue;
    const cut = Math.min(over, out[key]);
    out[key] = Math.round((out[key] - cut) * 100) / 100;
    over -= cut;
  }
  return out;
}

export const allLocked = (locks) => ALL_KEYS.every((k) => locks.includes(k));
export const ALL_LOCKED_NOTICE = "흔들 값이 없어요 — 자물쇠를 하나 푸세요";
export const NO_SOURCE_NOTICE = "먼저 소리를 하나 만들어 보세요";

/** 흔들기 8개. source = { params, seed }. 안 들리는 결과는 버리고 다시 만들어요. */
export function shake(source, { strength = DEFAULT_STRENGTH, locks = [], seed = 1 } = {}) {
  const record = { seed: seed >>> 0, strength: strengthOf(strength).id, locks: [...locks] };
  if (!source) return { ...record, items: [], notice: NO_SOURCE_NOTICE };
  if (allLocked(locks)) return { ...record, items: [], notice: ALL_LOCKED_NOTICE };
  const items = [];
  for (let tries = 0; items.length < COUNT && tries < COUNT * 40; tries++) {
    const s = mixSeed(seed, tries);
    const params = shakeOne(source.params, { strength, locks, seed: s });
    if (isAudible(render(params, s))) items.push({ params, seed: s });
  }
  return { ...record, items, notice: items.length ? null : "들리는 소리가 없어요" };
}

/** 숫자키 "1"~"8" → 칸. 없으면 null. */
export const itemByKey = (batch, key) => (/^[1-8]$/.test(key) ? (batch.items[Number(key) - 1] ?? null) : null);

// ── D1.2.3 자물쇠 ───────────────────────────────────────────

export const toggleLock = (locks, key) =>
  !ALL_KEYS.includes(key) ? locks : locks.includes(key) ? locks.filter((k) => k !== key) : [...locks, key];

/** 접힌 "더 보기" 속에 잠근 값이 있으면 제목에 자물쇠. */
export const moreTitle = (locks) => (locks.some((k) => KNOBS[k]?.more) ? "더 보기 🔒" : "더 보기");

// ── D1.2.5 되돌아가기 (메모리에만) ───────────────────────────────

export const newBatches = (sourceId = null) => ({ sourceId, list: [], at: -1 });

export function pushBatch(box, batch) {
  if (!batch.items.length) return box;
  const list = [...box.list, batch].slice(-(MAX_PAST_BATCHES + 1));
  return { ...box, list, at: list.length - 1 };
}

export const currentBatch = (box) => box.list[box.at] ?? null;
export const canPrev = (box) => box.at > 0;
export const canNext = (box) => box.at < box.list.length - 1;
export const prevBatch = (box) => (canPrev(box) ? { ...box, at: box.at - 1 } : box);
export const nextBatch = (box) => (canNext(box) ? { ...box, at: box.at + 1 } : box);
export const batchLabel = (box) => (box.list.length ? `묶음 ${box.at + 1} / ${box.list.length}` : "");
export const openSource = (box, sourceId) => (box.sourceId === sourceId ? box : newBatches(sourceId));
