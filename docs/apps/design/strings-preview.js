// 기획실 A10.5 언어 바꿔 보기 — 실행 중 바꾸기 · 가짜 긴 말 · 키 보기 · 빠진 번역.
// 나뭇가지: design/plan/branches/A-design/A10.5.md
// 가짜 긴 말·키 보기·빠짐 표시는 만드는 중에만 있고 출시 게임(release)에는 없어요.

import { format, literalText, stripEffects } from "./message.js";
import { resolveEntry, targetLanguages } from "./strings.js";

export const PSEUDO_RATE = 0.4;

/** 글자 부분 길이의 40%(적어도 2자). */
export const pseudoPad = (literal) => Math.max(2, Math.ceil([...stripEffects(literal)].length * PSEUDO_RATE));

export const pseudo = (text, literal = text) => `[${text}${"~".repeat(pseudoPad(literal))}]`;

/**
 * 화면의 글 하나. item = { key, values? } 또는 { text }(글 모음에 없는 바로 쓴 글)
 * options = { lang, mode: "normal"|"pseudo"|"keys", showMissing, release }
 * 돌려주는 값: { text, mark: null | "missing" | "broken" | "unlisted" }
 */
export function renderItem(bank, item, { lang = bank.sourceLang, mode = "normal", showMissing = true, release = false } = {}) {
  const view = release ? "normal" : mode;
  const marking = !release && showMissing;
  const entry = item.key === undefined ? undefined : bank.entries.find((e) => e.key === item.key);
  if (!entry) return { text: item.text ?? item.key, mark: view === "keys" ? "unlisted" : null };
  const values = item.values ?? {};
  if (view === "keys") {
    const list = Object.values(values);
    return { text: list.length ? `${entry.key}(${list.join(", ")})` : entry.key, mark: null };
  }
  if (view === "pseudo") {
    const text = format(entry.source, values, { lang: bank.sourceLang }).text;
    return { text: pseudo(text, literalText(entry.source)), mark: null };
  }
  const r = resolveEntry(bank, entry, lang);
  const f = format(r.message, values, { lang: r.lang });
  const mark = r.fallback ?? (f.usedOther ? "missing" : null);
  return { text: f.text, mark: marking ? mark : null };
}

/** 화면 하나의 글 모두 + 빠진 번역 띠. */
export function renderView(bank, items, options) {
  const out = items.map((it) => renderItem(bank, it, options));
  const missingCount = out.filter((x) => x.mark === "missing").length;
  return {
    items: out,
    missingCount,
    banner: missingCount ? `빠진 번역 ${missingCount}개가 이 화면에 있어요` : null,
  };
}

/** 언어 바꾸기: 게임 상태는 그대로, 대화 중이면 지금 줄을 처음부터. */
export function switchLanguage(session, lang) {
  return {
    ...session,
    lang,
    ...(session.dialog && { dialog: { ...session.dialog, shown: 0 } }),
  };
}

/** Ctrl+Alt+L: 다음 언어. 만드는 중에는 가짜 긴 말도 차례에 있어요. */
export function nextLanguage(bank, current, { release = false } = {}) {
  const cycle = [bank.sourceLang, ...targetLanguages(bank), ...(release ? [] : ["pseudo"])];
  return cycle[(cycle.indexOf(current) + 1) % cycle.length];
}

const DEV_SHORTCUTS = { "Ctrl+Alt+L": "next-language", "Ctrl+Alt+K": "keys", "Ctrl+Alt+M": "missing" };
export const shortcutAction = (combo, { release = false } = {}) => (release ? null : DEV_SHORTCUTS[combo] ?? null);
