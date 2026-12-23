// 기획실 A10.7 글씨체 — 언어별 짝 · 글자 검사 · 라이선스. (글자만 담기는 3차)
// 나뭇가지: design/plan/branches/A-design/A10.7.md
// 글씨체 = { id, name, license: "OFL"|…|null, covers: [[첫 코드, 끝 코드]] }
// covers는 글씨체 파일에서 읽어 넘겨요. 아래 기본 묶음의 범위는 어림값이에요.

import { literalText, stripEffects } from "./message.js";
import { targetLanguages, translationOf } from "./strings.js";

const LATIN = [[0x20, 0x7e], [0xa0, 0x17f], [0x2000, 0x206f]];
const CJK_MARKS = [[0x3000, 0x303f], [0xff00, 0xffef]];
const HANGUL = [[0x1100, 0x11ff], [0x3130, 0x318f], [0xac00, 0xd7a3]];
const KANA = [[0x3040, 0x30ff]];
const HAN = [[0x4e00, 0x9fff]];

export const BASE_FONTS = [
  { id: "galmuri", name: "Galmuri", license: "OFL", covers: [...LATIN, ...HANGUL, ...KANA, ...CJK_MARKS] },
  { id: "noto-kr", name: "Noto Sans KR", license: "OFL", covers: [...LATIN, ...HANGUL, ...CJK_MARKS] },
  { id: "noto-jp", name: "Noto Sans JP", license: "OFL", covers: [...LATIN, ...KANA, ...HAN, ...CJK_MARKS] },
  { id: "noto-sc", name: "Noto Sans SC", license: "OFL", covers: [...LATIN, ...HAN, ...CJK_MARKS] },
  { id: "press-start", name: "Press Start 2P", license: "OFL", covers: LATIN },
];

export const SLOTS = ["title", "body"];
const BASE_PAIRS = {
  ko: { title: "galmuri", body: "noto-kr" },
  en: { title: "press-start", body: "noto-kr" },
  ja: { title: "galmuri", body: "noto-jp" },
  "zh-Hans": { title: "noto-sc", body: "noto-sc" },
};
const DEFAULT_PAIR = { title: "noto-kr", body: "noto-kr" };
export const basePair = (lang) => ({ ...(BASE_PAIRS[lang] ?? DEFAULT_PAIR) });

// ── A10.7.1 언어별 짝 ────────────────────────────────────────

/** pairs = { 테마id: { 언어: { title, body, manual: {…} } } } — 빈 언어만 저절로 채워요. */
export function fillPairs(pairs, theme, langs) {
  const mine = { ...pairs[theme] };
  for (const lang of langs) mine[lang] ??= { ...basePair(lang), manual: {} };
  return { ...pairs, [theme]: mine };
}

export function setPair(pairs, theme, lang, slot, fontId) {
  const filled = fillPairs(pairs, theme, [lang]);
  const cur = filled[theme][lang];
  const next = { ...cur, [slot]: fontId, manual: { ...cur.manual, [slot]: true } };
  return { ...filled, [theme]: { ...filled[theme], [lang]: next } };
}

/** 테마를 바꾸면 짝도 바뀌되, 손으로 바꾼 것은 남겨요. themePairs = 새 테마의 기본 짝. */
export function changeTheme(pairs, from, to, themePairs = {}) {
  const next = {};
  for (const [lang, cur] of Object.entries(pairs[from] ?? {})) {
    const base = { ...basePair(lang), ...themePairs[lang], manual: cur.manual };
    for (const slot of SLOTS) if (cur.manual[slot]) base[slot] = cur[slot];
    next[lang] = base;
  }
  return { ...pairs, [to]: next };
}

/** 지금 쓸 글씨체. 짝이 없거나 지워졌으면 기본 짝(replaced=true). */
export function fontFor(pairs, theme, lang, slot, fonts = BASE_FONTS) {
  const id = pairs[theme]?.[lang]?.[slot] ?? basePair(lang)[slot];
  const found = fonts.find((f) => f.id === id);
  if (found) return { font: found, replaced: false };
  return { font: BASE_FONTS.find((f) => f.id === basePair(lang)[slot]), replaced: true };
}

// ── A10.7.2 글자 검사 ────────────────────────────────────────

export const covers = (font, ch) => {
  const c = ch.codePointAt(0);
  return font.covers.some(([a, b]) => c >= a && c <= b);
};
const EMOJI = /\p{Extended_Pictographic}/u;
const DIGITS = "0123456789.,:+-%×/";

/**
 * 그 언어 글(빠진 것은 원문) + 숫자·기호 + 아이템 이름(extra)에서 글씨체에 없는 글자.
 * 돌려주는 값: { missing: [{ char, keys }], emoji: [글자], label }
 */
export function missingGlyphs(bank, lang, font, extra = []) {
  const where = new Map();
  const emoji = new Set();
  const scan = (text, key) => {
    for (const ch of text) {
      if (/[\s\uFE0F\u200D]/.test(ch) || covers(font, ch)) continue;
      if (EMOJI.test(ch)) { emoji.add(ch); continue; }
      if (!where.has(ch)) where.set(ch, new Set());
      if (key) where.get(ch).add(key);
    }
  };
  for (const e of bank.entries) {
    const t = e.noTranslate ? undefined : translationOf(bank, e.id, lang);
    scan(stripEffects(literalText(t?.text || e.source)), e.key);
  }
  for (const text of [DIGITS, ...extra]) scan(text);
  const missing = [...where].map(([char, keys]) => ({ char, keys: [...keys] }));
  return { missing, emoji: [...emoji], label: missing.length ? `없는 글자 ${missing.length}` : "글자가 다 있어요" };
}

/** 글을 글씨체별 조각으로. 없는 글자는 기본 글씨체로, 그래도 없으면 tofu. */
export function glyphRuns(text, font, fallbacks = BASE_FONTS) {
  const runs = [];
  for (const ch of text) {
    const use = covers(font, ch) || /\s/.test(ch) ? font : fallbacks.find((f) => covers(f, ch));
    const id = use?.id ?? null;
    const last = runs[runs.length - 1];
    if (last && last.fontId === id) last.text += ch;
    else runs.push({ fontId: id, text: ch, tofu: !use && !EMOJI.test(ch) });
  }
  return runs;
}

// ── A10.7.4 라이선스 ─────────────────────────────────────────

const OPEN = new Set(["OFL", "상업 허용"]);
export const LICENSE_LABEL = { ok: "넣어도 됨", ref: "참고만", unknown: "모름" };

/** 허락을 직접 적으면(permission) 넣어도 돼요. */
export function licenseStatus(font) {
  if (OPEN.has(font.license) || font.permission?.trim()) return "ok";
  return font.license ? "ref" : "unknown";
}

/** 게임에 실제로 쓰는 글씨체만(빌드에 넣는 언어). */
export function usedFonts(bank, pairs, theme, fonts = BASE_FONTS) {
  const built = [bank.sourceLang, ...targetLanguages(bank)
    .filter((c) => bank.languages.find((l) => l.code === c).inBuild)];
  const used = new Map();
  for (const lang of built) {
    for (const slot of SLOTS) {
      const { font } = fontFor(pairs, theme, lang, slot, fonts);
      used.set(font.id, font);
    }
  }
  return [...used.values()];
}

/** 내보내기 전 검사: "참고만·모름"은 막아요. */
export function fontExportCheck(used) {
  const problems = used.filter((f) => licenseStatus(f) !== "ok").map((f) => ({
    fontId: f.id,
    message: `'${f.name}'는 게임에 넣을 수 있는지 몰라요. 내보내기 전에 정해 주세요`,
  }));
  return { blocked: problems.length > 0, problems };
}

export const fontCredits = (used) => used.map((f) => `${f.name} — ${f.permission?.trim() || f.license}`).join("\n");
