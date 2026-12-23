// 기획실 A10.1 글 모음 · A10.2 번역 표 — 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/A-design/A10.1.md, A10.2.md
// 글 모음 = { sourceLang, languages: [언어], entries: [글], translations: {언어: {글id: 번역}},
//             removed: {언어: {…}}, hidden: [괜찮음], nextId, rev }
// 글 = { id, key, kind, source, memo, limit, noTranslate, manualKey }
// 번역 = { text, ok, src(번역할 때의 원문) }
// 상태(빔·초벌·확인·원문 바뀜)는 저장하지 않고 번역과 원문에서 계산해요.
// 함수는 글 모음을 바꾸지 않고 새 글 모음을 돌려줘요(되돌리기 = 앞 글 모음).

import { breakage, charCount, format, isBlank, pluralCells } from "./message.js";

export const KEY_MAX = 100;
export const MEMO_MAX = 300;
export const LIMIT_MAX = 2000;
export const CELL_MAX = 2000;
export const MAX_LANGUAGES = 30;
export const KEEP_DAYS = 30;
const DAY = 86400000;

export const LANGUAGE_NAMES = {
  ko: "한국어", en: "English", ja: "日本語", "zh-Hans": "简体中文", "zh-Hant": "繁體中文",
  es: "Español", fr: "Français", de: "Deutsch", it: "Italiano", pt: "Português", ru: "Русский",
  vi: "Tiếng Việt", th: "ไทย", id: "Bahasa Indonesia",
  ar: "العربية", he: "עברית", fa: "فارسی", ur: "اردو",
};
const RTL = new Set(["ar", "he", "fa", "ur"]); // 4차까지 고를 수 없어요
const CODE_RE = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2})?$/;

export const languageInfo = (code) => ({
  code, name: LANGUAGE_NAMES[code] ?? code, dir: RTL.has(code.split("-")[0]) ? "rtl" : "ltr",
  hidden: false, inBuild: true,
});

export function createBank({ sourceLang = "ko" } = {}) {
  return {
    sourceLang, languages: [languageInfo(sourceLang)], entries: [],
    translations: {}, removed: {}, hidden: [], nextId: 1, rev: 0,
  };
}

const bump = (bank, patch) => ({ ...bank, ...patch, rev: bank.rev + 1 });
export const entryById = (bank, id) => bank.entries.find((e) => e.id === id);
export const entryByKey = (bank, key) => bank.entries.find((e) => e.key === key);

// ── A10.1.1 키 ───────────────────────────────────────────────

export const isValidKey = (key) => key.length <= KEY_MAX && /^[a-z0-9_]+(\.[a-z0-9_]+)*$/.test(key);

const KINDS = ["ui", "dlg", "card", "tbl", "code"];
const PLACE_WORD = { ui: "screen", dlg: "talk", card: "card", tbl: "table", code: "file" };

/** 저절로 붙는 키(겹침은 안 봐요). 한글 이름은 번호 꼴(ui.screen3.button1). */
export function baseKey({ kind = "ui", path, place, part, placeNo = 1, partType = "text", partNo = 1 }) {
  if (!KINDS.includes(kind)) throw new Error(`모르는 글 종류: ${kind}`);
  const seg = (v, fallback) => {
    const s = String(v ?? "").toLowerCase();
    return /^[a-z0-9_]+$/.test(s) ? s : fallback;
  };
  const parts = path ?? [
    seg(place, `${PLACE_WORD[kind]}${placeNo}`),
    seg(part, `${seg(partType, "text")}${partNo}`),
  ];
  return [kind, ...parts.map((p, i) => seg(p, `item${i + 1}`))].join(".").slice(0, KEY_MAX);
}

function freeKey(taken, base) {
  let key = base;
  for (let n = 2; taken.has(key); n++) {
    const tail = `_${n}`;
    key = base.slice(0, KEY_MAX - tail.length) + tail;
  }
  return key;
}

const newEntry = (id, key, spec) => ({
  id, key, kind: spec.kind ?? "ui", source: spec.source ?? "",
  memo: (spec.memo ?? "").slice(0, MEMO_MAX), limit: spec.limit ?? null,
  noTranslate: !!spec.noTranslate, manualKey: !!spec.key,
});

/** 여러 글을 한 번에. spec = { kind, place, part, source, memo, limit, noTranslate, key? } */
export function addStrings(bank, specs) {
  const taken = new Set(bank.entries.map((e) => e.key));
  const added = [];
  let nextId = bank.nextId;
  for (const spec of specs) {
    if (spec.key && !isValidKey(spec.key)) throw new Error(`키가 될 수 없어요: ${spec.key}`);
    const key = freeKey(taken, spec.key ?? baseKey(spec));
    taken.add(key);
    added.push(newEntry(`s${nextId++}`, key, spec));
  }
  return { bank: bump(bank, { entries: [...bank.entries, ...added], nextId }), added };
}

export function addString(bank, spec) {
  const r = addStrings(bank, [spec]);
  return { bank: r.bank, id: r.added[0].id, key: r.added[0].key };
}

const patchEntry = (bank, id, patch) =>
  bump(bank, { entries: bank.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });

/** 원문 고치기. 키·속 id는 그대로. */
export const setSource = (bank, id, source) =>
  (entryById(bank, id)?.source === source ? bank : patchEntry(bank, id, { source }));

/** 키 손으로 바꾸기. 번역은 속 id에 붙어 있어 안 끊겨요. */
export function renameKey(bank, id, key) {
  if (!isValidKey(key)) return { ok: false, reason: "bad-key", message: "키에는 영어 소문자, 숫자, 점, 밑줄만 쓸 수 있어요", bank };
  const other = entryByKey(bank, key);
  if (other && other.id !== id) return { ok: false, reason: "taken", message: `'${key}'는 이미 있어요`, bank };
  const from = entryById(bank, id).key;
  return { ok: true, from, to: key, bank: patchEntry(bank, id, { key, manualKey: true }) };
}

/** 부품을 복제하면 새 키(번역은 따라가요). */
export function duplicateString(bank, id) {
  const e = entryById(bank, id);
  const taken = new Set(bank.entries.map((x) => x.key));
  const newId = `s${bank.nextId}`;
  const copy = { ...e, id: newId, key: freeKey(taken, e.key), manualKey: false };
  const translations = Object.fromEntries(Object.entries(bank.translations)
    .map(([lang, map]) => [lang, map[id] ? { ...map, [newId]: { ...map[id] } } : map]));
  const next = bump(bank, { entries: [...bank.entries, copy], translations, nextId: bank.nextId + 1 });
  return { bank: next, id: newId, key: copy.key };
}

// ── A10.1.5 메모 ─────────────────────────────────────────────

export function setNote(bank, id, { memo, limit, noTranslate } = {}) {
  const patch = {};
  if (memo !== undefined) patch.memo = memo.slice(0, MEMO_MAX);
  if (limit !== undefined) {
    if (limit !== null && !(Number.isInteger(limit) && limit >= 1 && limit <= LIMIT_MAX)) {
      throw new Error(`글자 수 한계는 1~${LIMIT_MAX} 또는 없음이에요`);
    }
    patch.limit = limit;
  }
  if (noTranslate !== undefined) patch.noTranslate = !!noTranslate;
  return patchEntry(bank, id, patch);
}

export function limitStatus(entry, text) {
  const count = charCount(text);
  const over = entry.limit !== null && count > entry.limit;
  return { count, limit: entry.limit, over, label: entry.limit === null ? `${count}자` : `${count}/${entry.limit}자` };
}

// ── A10.2.1 언어 칸 ──────────────────────────────────────────

export const canRemoveLanguage = (bank, code) =>
  code !== bank.sourceLang && bank.languages.some((l) => l.code === code);

export function addLanguage(bank, code, { now = Date.now() } = {}) {
  if (!CODE_RE.test(code)) return { ok: false, reason: "bad-code", bank };
  if (bank.languages.some((l) => l.code === code)) return { ok: false, reason: "exists", bank };
  const info = languageInfo(code);
  if (info.dir === "rtl") return { ok: false, reason: "rtl", message: "이 언어는 아직 넣을 수 없어요", bank };
  if (bank.languages.length >= MAX_LANGUAGES) return { ok: false, reason: "too-many", bank };
  const { [code]: old, ...removed } = bank.removed;
  const restored = !!old && now - old.at <= KEEP_DAYS * DAY;
  return {
    ok: true,
    restored,
    bank: bump(bank, {
      languages: [...bank.languages, restored ? old.language : info],
      translations: { ...bank.translations, [code]: restored ? old.translations : {} },
      removed,
    }),
  };
}

export function removeLanguage(bank, code, { now = Date.now() } = {}) {
  if (!canRemoveLanguage(bank, code)) return { ok: false, reason: "source", bank };
  const { [code]: translations = {}, ...rest } = bank.translations;
  const language = bank.languages.find((l) => l.code === code);
  const count = Object.keys(translations).length;
  return {
    ok: true,
    count,
    message: `${language.name} 번역 ${count}개도 함께 빠져요`,
    bank: bump(bank, {
      languages: bank.languages.filter((l) => l.code !== code),
      translations: rest,
      removed: { ...bank.removed, [code]: { language, translations, at: now } },
    }),
  };
}

/** 칸 숨기기({hidden}) · 빌드에 넣기({inBuild}) */
export function setLanguage(bank, code, { hidden, inBuild }) {
  const patch = { ...(hidden !== undefined && { hidden }), ...(inBuild !== undefined && { inBuild }) };
  return bump(bank, { languages: bank.languages.map((l) => (l.code === code ? { ...l, ...patch } : l)) });
}

export const targetLanguages = (bank) => bank.languages.map((l) => l.code).filter((c) => c !== bank.sourceLang);

/** 언어 하나 = 파일 하나(0-5 병합이 쉽게). 쓰기는 저장 쪽이 해요. */
export function languageFiles(bank) {
  const files = {};
  for (const l of bank.languages) {
    files[`strings/${l.code}.json`] = l.code === bank.sourceLang
      ? { language: l, entries: bank.entries }
      : { language: l, translations: bank.translations[l.code] ?? {} };
  }
  return files;
}

// ── A10.2.2 · A10.2.3 번역과 상태 ────────────────────────────

export const STATES = ["empty", "draft", "ok", "changed"];
export const STATE_MARKS = {
  empty: { mark: "○", label: "빔", color: "gray" },
  draft: { mark: "◐", label: "초벌", color: "yellow" },
  ok: { mark: "✔", label: "확인", color: "green" },
  changed: { mark: "▲", label: "원문 바뀜", color: "orange" },
};

export const translationOf = (bank, id, lang) => bank.translations[lang]?.[id];

/** 복수 꼴은 other 칸이 비면 "빔"이에요(A10.2.4). */
function isEmptyText(entry, text, lang) {
  if (isBlank(text)) return true;
  const cells = pluralCells(text, lang, entry.source);
  return !!cells && isBlank(cells.cells.other);
}

function stateFor(entry, t, lang) {
  if (!t || isEmptyText(entry, t.text, lang)) return "empty";
  if (t.src !== entry.source) return "changed";
  return t.ok ? "ok" : "draft";
}

export const stateOf = (bank, id, lang) => stateFor(entryById(bank, id), translationOf(bank, id, lang), lang);

/** 언어 하나의 번역 여러 칸을 한 번에 바꿔요. items = [{id, text, ok, src?}] — 글이 비면 지워요. */
export function setTranslations(bank, lang, items) {
  const map = { ...(bank.translations[lang] ?? {}) };
  const byId = new Map(bank.entries.map((e) => [e.id, e]));
  for (const { id, text, ok = true, src } of items) {
    if (isBlank(text)) delete map[id];
    else map[id] = { text, ok, src: src ?? byId.get(id).source };
  }
  return bump(bank, { translations: { ...bank.translations, [lang]: map } });
}

/** 칸 쓰기: 사람이 쓰면 "확인". 2000자를 넘으면 안 들어가요. 통째로 비우면 "빔". */
export function setTranslation(bank, id, lang, text, { ok = true } = {}) {
  if ([...text].length > CELL_MAX) return { ok: false, reason: "too-long", bank };
  return { ok: true, bank: setTranslations(bank, lang, [{ id, text, ok }]) };
}

/** [그대로 확인] — 번역 글은 그대로, 지금 원문 기준으로 ✔. */
export function confirmTranslation(bank, id, lang) {
  const t = translationOf(bank, id, lang);
  if (!t) return bank;
  return setTranslations(bank, lang, [{ id, text: t.text, ok: true }]);
}

/** 여러 줄 붙여 넣기: 고른 칸(startId)부터 보이는 차례(order)로 한 줄에 한 칸. */
export function pasteCells(bank, lang, order, startId, pasted) {
  const lines = pasted.replace(/\r/g, "").replace(/\n$/, "").split("\n");
  const from = order.indexOf(startId);
  const items = lines.slice(0, order.length - from).map((text, i) => ({ id: order[from + i], text }));
  return { bank: setTranslations(bank, lang, items), count: items.length };
}

/** 번역 표의 줄(원문·메모·한계와 언어 칸). */
export function tableRows(bank) {
  const langs = targetLanguages(bank);
  return bank.entries.map((e) => ({
    id: e.id, key: e.key, source: e.source, memo: e.memo, limit: e.limit, noTranslate: e.noTranslate,
    cells: Object.fromEntries(langs.map((lang) => {
      const t = translationOf(bank, e.id, lang);
      return [lang, { text: t?.text ?? "", state: stateFor(e, t, lang) }];
    })),
  }));
}

export const translatable = (bank) => bank.entries.filter((e) => !e.noTranslate && !isBlank(e.source));

/** 상태 거르기. 예: ["changed"] */
export function filterByState(bank, lang, states) {
  const map = bank.translations[lang] ?? {};
  return translatable(bank).filter((e) => states.includes(stateFor(e, map[e.id], lang))).map((e) => e.id);
}

// ── A10.2.4 복수 꼴 칸 ───────────────────────────────────────

/** 번역 칸을 언어에 필요한 꼴로. 원문이 복수 꼴이 아니면 null. */
export function pluralCellsOf(bank, id, lang) {
  const e = entryById(bank, id);
  return pluralCells(translationOf(bank, id, lang)?.text ?? "", lang, e.source);
}

// ── A10.2.5 진행 ─────────────────────────────────────────────

export function progress(bank, lang) {
  const map = bank.translations[lang] ?? {};
  const count = { total: 0, ok: 0, draft: 0, empty: 0, changed: 0 };
  for (const e of translatable(bank)) {
    count.total++;
    count[stateFor(e, map[e.id], lang)]++;
  }
  const percent = count.total ? Math.floor((count.ok * 100) / count.total) : 0;
  return {
    ...count,
    percent,
    label: count.total
      ? `확인 ${count.ok} · 초벌 ${count.draft} · 빔 ${count.empty} · 원문 바뀜 ${count.changed}`
      : "번역할 글이 아직 없어요",
  };
}

export const remaining = (bank, lang) => filterByState(bank, lang, ["empty", "draft", "changed"]);

// ── 게임에서 글 꺼내기 ───────────────────────────────────────

/**
 * 그 언어에서 실제로 쓸 글 꼴. 빠졌거나 깨진 번역은 원문으로.
 * 돌려주는 값: { message, lang, fallback: null | "missing" | "broken" }
 */
export function resolveEntry(bank, entry, lang) {
  const source = { message: entry.source, lang: bank.sourceLang };
  if (lang === bank.sourceLang || entry.noTranslate) return { ...source, fallback: null };
  const t = translationOf(bank, entry.id, lang);
  if (!t || isEmptyText(entry, t.text, lang)) return { ...source, fallback: "missing" };
  if (breakage(entry.source, t.text).length) return { ...source, fallback: "broken" };
  return { message: t.text, lang, fallback: null };
}

/** 게임 코드의 글("키"). 모르는 키는 키를 그대로 돌려줘요. */
export function translator(bank, lang) {
  const byKey = new Map(bank.entries.map((e) => [e.key, e]));
  return (key, values = {}) => {
    const e = byKey.get(key);
    if (!e) return key;
    const r = resolveEntry(bank, e, lang);
    return format(r.message, values, { lang: r.lang }).text;
  };
}

/** 빌드에 넣을 글: 넣기로 한 언어만. 빠짐·깨짐은 원문. */
export function buildStrings(bank) {
  const out = {};
  for (const l of bank.languages.filter((x) => x.inBuild || x.code === bank.sourceLang)) {
    out[l.code] = Object.fromEntries(bank.entries.map((e) => [e.key, resolveEntry(bank, e, l.code).message]));
  }
  return out;
}
