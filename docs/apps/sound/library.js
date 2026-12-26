// 사운드실 D1 효과음 목록 — 만들기·이전·최근·별표·이름·남기기·찾는 차례·구워 두기. 화면·저장 장치 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/D-sound/D1.1.md, D1.2.md, D1.5.md
// 효과음 = { id, name, category, preset, params, seed, locks, star, assetId, aliases, layers|null }
// 목록 = { seq, effects, events: [{ name, sounds, pick, avoidRepeat }], recent, strength }
// 함수는 목록을 바꾸지 않고 새 목록을 돌려줘요.
import { normalizeParams } from "./params.js";
import { render, limit } from "./synth.js";
import { mixSeed } from "./rng.js";
import { generate, BUILTINS, builtinByName, bakeBuiltin, APPROX_NOTICE, categoryById } from "./presets.js";
import { mixLayers } from "./layers.js";
import { fromText } from "./text.js";
import { DEFAULT_STRENGTH } from "./shake.js";

// ── 지금 만드는 소리 (D1.1.1) ──────────────────────────────────

export const MAX_PREV = 20;
export const EMPTY_GUIDE = "단추를 눌러 첫 소리를 만들어 보세요";
export const LEAVE_ASK = "방금 만든 소리를 저장할까요? [저장] [버리기]";

export const newSession = (seed = 1) => ({ seed, count: 0, made: {}, current: null, prev: [], dirty: false });

const show = (s, sound) => ({
  ...s,
  current: sound,
  prev: s.current ? [...s.prev, s.current].slice(-MAX_PREV) : s.prev,
  dirty: true,
});

/** 바탕 단추·틀 한 번 누르기. 누를 때마다 새 소리. */
export function press(s, id) {
  const count = s.count + 1;
  const made = generate(id, mixSeed(s.seed, count));
  const nth = (s.made[made.category] ?? 0) + 1;
  const label = categoryById(made.category).name.replaceAll(" ", "_");
  const sound = { ...made, name: `${label}_${nth}` };
  return show({ ...s, count, made: { ...s.made, [made.category]: nth } }, sound);
}

export const goPrev = (s) => (s.prev.length ? { ...s, current: s.prev.at(-1), prev: s.prev.slice(0, -1), dirty: true } : s);
export const markSaved = (s) => ({ ...s, dirty: false });
export const leaveAsk = (s) => (s.dirty ? LEAVE_ASK : null);

/** 글 붙여넣기 — 틀린 글이면 지금 소리는 그대로. */
export function paste(s, text) {
  const r = fromText(text);
  if (!r.ok) return { session: s, notice: r.notice };
  return { session: show(s, { name: "붙여넣은_소리", ...r.sound }), notice: r.notice };
}

/** 효과음 하나를 게임용 샘플로(늘 -1 dBTP 아래). */
export const bakeSound = (e) => (e.layers?.length ? mixLayers(e.layers).samples : limit(render(e.params, e.seed)).samples);

// ── 목록 ──────────────────────────────────────────────────

export const newLibrary = () => ({ seq: 0, effects: [], events: [], recent: [], strength: DEFAULT_STRENGTH });
export const serialize = (lib) => JSON.stringify(lib);
export const deserialize = (text) => ({ ...newLibrary(), ...JSON.parse(text) });

export const MAX_NAME = 64;
export const SPACE_NOTICE = "빈칸은 쓸 수 없어요. `_`를 써 보세요";
export const DUP_NOTICE = "같은 이름의 소리가 있어요";
export const BUILTIN_NAME_NOTICE = "내 소리가 먼저 나요";

/** D5.1.1 이름 규칙: 우리말·영어·숫자·_ , 점 3개까지, 64자, 빈칸 없음. */
export function nameError(name) {
  if (!name) return "이름을 적어 주세요";
  if (/\s/.test(name)) return SPACE_NOTICE;
  if (name.length > MAX_NAME) return "이름은 64자까지예요";
  if (!/^[\p{L}\p{N}_]+(\.[\p{L}\p{N}_]+){0,3}$/u.test(name)) return "이름에는 글자·숫자·_ 와 점(3개까지)만 써요";
  return null;
}

export const findByName = (lib, name) =>
  lib.effects.find((e) => e.name === name) ?? lib.effects.find((e) => e.aliases.includes(name)) ?? null;
export const findById = (lib, id) => lib.effects.find((e) => e.id === id) ?? null;

const taken = (lib, name, exceptId) => lib.effects.some((e) => e.id !== exceptId && e.name === name);

/** 저장. 돌려주는 값: { ok, lib, effect, notice } */
export function saveEffect(lib, name, sound) {
  const error = nameError(name) ?? (taken(lib, name) ? DUP_NOTICE : null);
  if (error) return { ok: false, lib, effect: null, notice: error };
  const seq = lib.seq + 1;
  const effect = {
    id: `s${seq}`,
    name,
    category: sound.category,
    preset: sound.preset ?? null,
    params: normalizeParams(sound.params),
    seed: sound.seed >>> 0,
    locks: [...(sound.locks ?? [])],
    star: sound.star ?? false,
    assetId: null,
    aliases: [],
    layers: sound.layers ? sound.layers.map((l) => ({ ...l, params: { ...l.params } })) : null,
  };
  // 새 이름이 다른 소리의 별명이었다면 별명은 거둬요.
  const effects = lib.effects.map((e) => (e.aliases.includes(name) ? { ...e, aliases: e.aliases.filter((a) => a !== name) } : e));
  return { ok: true, lib: { ...lib, seq, effects: [...effects, effect] }, effect, notice: builtinByName(name) ? BUILTIN_NAME_NOTICE : null };
}

export const updateEffect = (lib, id, patch) => ({
  ...lib,
  effects: lib.effects.map((e) => (e.id === id ? { ...e, ...patch, id, name: e.name, aliases: e.aliases } : e)),
});

/** 이름 바꾸기 — 옛 이름은 별명으로 남아요. */
export function renameEffect(lib, id, name) {
  const e = findById(lib, id);
  if (!e || e.name === name) return { ok: Boolean(e), lib, notice: null };
  const error = nameError(name) ?? (taken(lib, name, id) ? DUP_NOTICE : null);
  if (error) return { ok: false, lib, notice: error };
  const effects = lib.effects.map((x) => {
    if (x.id === id) return { ...x, name, aliases: [...x.aliases.filter((a) => a !== name), x.name] };
    return x.aliases.includes(name) ? { ...x, aliases: x.aliases.filter((a) => a !== name) } : x;
  });
  return { ok: true, lib: { ...lib, effects }, notice: builtinByName(name) ? BUILTIN_NAME_NOTICE : null };
}

/** 창고에서 지우기 — 최근 목록에서도 빠져요. */
export const deleteEffect = (lib, id) => ({
  ...lib,
  effects: lib.effects.filter((e) => e.id !== id),
  recent: lib.recent.filter((r) => r.effectId !== id),
});

/** 겹치지 않는 이름: 이름, 이름_2, 이름_3 … */
export function freeName(lib, base) {
  if (!taken(lib, base)) return base;
  let i = 2;
  while (taken(lib, `${base}_${i}`)) i++;
  return `${base}_${i}`;
}

// ── D1.1.4 최근·즐겨찾기 ───────────────────────────────────────

export const MAX_RECENT = 20;
export const MAX_STARS = 100;
export const RECENT_EMPTY = "아직 만든 소리가 없어요";
export const STAR_FULL = "즐겨찾기는 100개까지예요";

// 별표한 것은 20개를 넘어도 남아요.
function trimRecent(list) {
  let plain = 0;
  return list.filter((r) => r.star || ++plain <= MAX_RECENT);
}

/** 방금 만든 소리를 목록 맨 앞에. */
export function addRecent(lib, sound, effectId = null) {
  const seq = lib.seq + 1;
  const entry = {
    id: `r${seq}`, effectId, name: sound.name, category: sound.category, preset: sound.preset ?? null,
    params: sound.params, seed: sound.seed, star: false,
  };
  return { ...lib, seq, recent: trimRecent([entry, ...lib.recent]) };
}

export function toggleStar(lib, id) {
  const r = lib.recent.find((x) => x.id === id);
  if (!r) return { lib, notice: null };
  if (!r.star && lib.recent.filter((x) => x.star).length >= MAX_STARS) return { lib, notice: STAR_FULL };
  const recent = trimRecent(lib.recent.map((x) => (x.id === id ? { ...x, star: !x.star } : x)));
  const effects = lib.effects.map((e) => (e.id === r.effectId ? { ...e, star: !r.star } : e));
  return { lib: { ...lib, recent, effects }, notice: null };
}

export const favorites = (lib) => lib.recent.filter((r) => r.star);
/** 목록에서만 빼요. 저장한 효과음은 남아요. */
export const removeRecent = (lib, id) => ({ ...lib, recent: lib.recent.filter((r) => r.id !== id) });
export const recentNotice = (lib) => (lib.recent.length ? null : RECENT_EMPTY);

// ── D1.2.4 남기기 ───────────────────────────────────────────

export const MAX_EVENT_SOUNDS = 32;
export const KEEP_DUP = "같은 이름이 있어요. [번호 이어 붙이기] [다른 이름]";

const pad = (n) => String(n).padStart(2, "0");

/** 표시한 칸(items)을 이름_01… 로 저장하고, group 이면 같은 이름의 소리 이벤트에 묶어요. */
export function keepShaken(lib, name, items, { category, preset = null, group = true, append = false } = {}) {
  const fail = (notice) => ({ ok: false, lib, saved: [], notice });
  const error = nameError(name);
  if (error) return fail(error);
  if (!items.length) return fail("남길 칸에 표시하세요");
  const numbers = lib.effects
    .map((e) => (e.name.startsWith(`${name}_`) ? e.name.slice(name.length + 1) : ""))
    .filter((s) => /^\d+$/.test(s))
    .map(Number);
  if (numbers.length && !append) return fail(KEEP_DUP);
  let n = Math.max(0, ...numbers);
  let next = lib;
  const saved = [];
  for (const item of items) {
    const r = saveEffect(next, `${name}_${pad(++n)}`, { category, preset, params: item.params, seed: item.seed });
    if (!r.ok) return fail(r.notice);
    next = r.lib;
    saved.push(r.effect);
  }
  let over = 0;
  if (group) {
    const old = next.events.find((ev) => ev.name === name) ?? { name, sounds: [], pick: "random", avoidRepeat: 1 };
    const room = Math.max(0, MAX_EVENT_SOUNDS - old.sounds.length);
    over = Math.max(0, saved.length - room);
    const sounds = [...old.sounds, ...saved.slice(0, room).map((e) => ({ effectId: e.id, volume: 100, chance: 1 }))];
    const event = { ...old, sounds };
    const has = next.events.some((ev) => ev.name === name);
    next = { ...next, events: has ? next.events.map((ev) => (ev.name === name ? event : ev)) : [...next.events, event] };
  }
  const notice = over
    ? `${saved.length}개를 저장했어요. 소리 이름에는 32개까지라 ${over}개는 저장만 했어요`
    : `${saved.length}개를 저장했어요`;
  return { ok: true, lib: next, saved, notice };
}

// ── D1.4.4 D2로 넘기기 (사본) ───────────────────────────────────

export const HANDOFF_NOTICE = "사본을 만들어 파형 편집에서 열었어요. 원래 소리는 그대로예요";

/** 저장한 효과음의 구운 사본 { name, samples }. 저장 전이면 이름부터 물어요. */
export function handoffCopy(lib, id, existing = []) {
  const e = findById(lib, id);
  if (!e) return { ok: false, askName: true };
  const base = `${e.name}_다듬기`;
  let name = base;
  for (let i = 2; existing.includes(name) || taken(lib, name); i++) name = `${base}_${i}`;
  return { ok: true, name, samples: bakeSound(e).slice(), notice: HANDOFF_NOTICE };
}

// ── D1.5 엔진 소리와 맞추기 ─────────────────────────────────────

/** 기본 소리를 내 것으로 복사 — 새 효과음이 생기고 기본 소리는 안 바뀌어요. */
export function copyBuiltin(lib, name) {
  const b = builtinByName(name);
  if (!b) return { ok: false, lib, effect: null, notice: "기본 소리를 골라 주세요" };
  const r = saveEffect(lib, freeName(lib, `${b.name}_내것`), { category: b.category, params: { ...b.params }, seed: b.seed });
  return { ...r, notice: b.approx ? APPROX_NOTICE : r.notice };
}

export const builtinLabels = () => BUILTINS.map((b) => `${b.name} ${b.label}`);

const looksLikeFile = (name) => name.includes("/") || /\.(wav|mp3|ogg|m4a)$/i.test(name);

/** game.sound(이름) 찾는 차례: 소리 이름(D5) → 내 효과음(별명 포함) → 기본 소리 → 파일 주소. 없어도 던지지 않아요. */
export function resolveSound(lib, name) {
  const event = lib.events.find((ev) => ev.name === name);
  if (event) return { kind: "event", event };
  const effect = findByName(lib, name);
  if (effect) return { kind: "effect", effect };
  const b = builtinByName(name);
  if (b) return { kind: "builtin", builtin: b };
  if (looksLikeFile(name)) return { kind: "file", url: name };
  return { kind: "missing", notice: `없는 소리: ${name}` };
}

// ── D1.5.5 구워 두기 ───────────────────────────────────────────

export const MAX_BANK_BYTES = 10 * 1024 * 1024; // 16비트로 셈해요
export const BANK_FULL = "효과음이 10MB를 넘어요 — 덜 쓰는 것은 부를 때 구워요";

const signature = (e) => JSON.stringify([e.params, e.seed, e.layers]);

/** 파형 창고. get 은 안 구운 것은 바로 굽고, 값이 바뀐 것은 다시 구워요. */
export function createBank(maxBytes = MAX_BANK_BYTES) {
  const cache = new Map();
  let bytes = 0;
  const bank = {
    notice: null,
    get bytes() { return bytes; },
    has: (id) => cache.has(id),
    get(lib, name) {
      const found = resolveSound(lib, name);
      if (found.kind === "builtin") return bakeBuiltin(name);
      if (found.kind !== "effect") return null;
      const e = found.effect;
      const sig = signature(e);
      const hit = cache.get(e.id);
      if (hit?.sig === sig) return hit.samples;
      if (hit) {
        bytes -= hit.samples.length * 2;
        cache.delete(e.id);
      }
      const samples = bakeSound(e);
      if (bytes + samples.length * 2 <= maxBytes) {
        cache.set(e.id, { sig, samples });
        bytes += samples.length * 2;
      } else bank.notice = BANK_FULL;
      return samples;
    },
    prepare(lib, names = lib.effects.map((e) => e.name)) {
      for (const name of names) bank.get(lib, name);
      return bank;
    },
  };
  return bank;
}

