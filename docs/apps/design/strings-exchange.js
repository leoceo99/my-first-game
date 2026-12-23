// 기획실 A10.6 주고받기 — CSV 내보내기·가져오기·상태 정하기. (XLIFF는 2차)
// 나뭇가지: design/plan/branches/A-design/A10.6.md
// 파일 고르기·저장은 화면 쪽이 하고, 여기는 글(문자열)만 다뤄요.

import { breakage, isBlank } from "./message.js";
import { CELL_MAX, filterByState, setTranslations, translatable, translationOf } from "./strings.js";

export const BOM = "\uFEFF";
export const HEADERS = ["키", "원문", "메모", "한계"];
export const MAX_BYTES = 10 * 1024 * 1024;
export const DEFAULT_IMPORT_STATE = "draft";

// ── CSV ──────────────────────────────────────────────────────

/** 표 프로그램이 식으로 읽지 않게 앞에 ' 를 붙여요. 가져올 때 떼요. */
export const guardFormula = (v) => (/^'*[=+\-@]/.test(v) ? `'${v}` : v);
export const unguardFormula = (v) => (/^'+[=+\-@]/.test(v) ? v.slice(1) : v);

const csvCell = (v) => (/[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (rows) => rows.map((r) => r.map((v) => csvCell(String(v))).join(",")).join("\r\n") + "\r\n";

/** 따옴표가 안 닫히면 null. */
export function parseCsv(text) {
  const s = text.startsWith(BOM) ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (quoted) return null;
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v !== ""));
}

/** 파일 바이트 → 글. UTF-8이 아니면 { ok:false, reason:"encoding" } — 저장 방식을 고르게. */
export function decodeCsv(bytes, encoding = "utf-8") {
  if (bytes.length > MAX_BYTES) return { ok: false, reason: "too-big" };
  try {
    return { ok: true, text: new TextDecoder(encoding, { fatal: true }).decode(bytes) };
  } catch {
    return { ok: false, reason: "encoding" };
  }
}

// ── A10.6.1 내보내기 ─────────────────────────────────────────

const WHAT = { empty: ["empty"], review: ["draft", "changed"], all: null };

export const exportName = (game, lang, date) => `${game}_번역_${lang}_${date}.csv`;

/** options = { langs, what: "empty"|"review"|"all", ids?(그 화면의 글) } */
export function exportCsv(bank, { langs, what = "all", ids } = {}) {
  const picked = WHAT[what] && new Set(langs.flatMap((l) => filterByState(bank, l, WHAT[what])));
  const only = ids && new Set(ids);
  const list = translatable(bank).filter((e) => (!picked || picked.has(e.id)) && (!only || only.has(e.id)));
  if (!list.length) return { ok: false, message: "내보낼 글이 없어요", count: 0 };
  const rows = [[...HEADERS, ...langs]];
  for (const e of list) {
    rows.push([
      e.key, guardFormula(e.source), guardFormula(e.memo), e.limit ?? "",
      ...langs.map((l) => guardFormula(translationOf(bank, e.id, l)?.text ?? "")),
    ]);
  }
  return { ok: true, text: BOM + toCsv(rows), count: list.length };
}

// ── A10.6.2 · A10.6.3 가져오기 ───────────────────────────────

/** 이름이 같으면 저절로 짝지어요. { key, source, langs: {언어: 칸 번호} } */
export function guessMapping(bank, header) {
  const find = (...names) => header.findIndex((h) => names.includes(h.trim()));
  const langs = {};
  for (const l of bank.languages) {
    if (l.code === bank.sourceLang) continue;
    const i = find(l.code, l.name);
    if (i >= 0) langs[l.code] = i;
  }
  return { key: find("키", "key"), source: find("원문", "source"), langs };
}

/**
 * 미리보기(글 모음은 안 바뀌어요).
 * 돌려주는 값: { ok, plan: {언어: [{id,text,ok,src}]}, added, changed, same, unknown, broken, duplicates, total }
 */
export function previewImport(bank, csv, { mapping, state = DEFAULT_IMPORT_STATE } = {}) {
  const fail = { ok: false, message: "이 파일을 읽을 수 없어요. CSV인지 확인해 주세요" };
  if (csv.length > MAX_BYTES) return fail;
  const rows = parseCsv(csv);
  if (!rows?.length) return fail;
  const [header, ...body] = rows;
  const map = mapping ?? guessMapping(bank, header);
  if (map.key < 0 || !Object.keys(map.langs).length) return fail;

  const byKey = new Map(bank.entries.map((e) => [e.key, e]));
  const last = new Map();
  const duplicates = [];
  const unknown = [];
  for (const r of body) {
    const key = r[map.key].trim();
    if (!byKey.has(key)) { unknown.push(key); continue; }
    if (last.has(key)) duplicates.push(key);
    last.set(key, r); // 같은 키 두 줄은 뒤의 것
  }

  const out = { ok: true, plan: {}, added: 0, changed: 0, same: 0, unknown, broken: [], duplicates };
  const read = (r, i) => unguardFormula(r[i] ?? "").replace(/\r\n/g, "\n");
  for (const [lang, col] of Object.entries(map.langs)) {
    out.plan[lang] = [];
    for (const [key, r] of last) {
      const e = byKey.get(key);
      const text = read(r, col);
      if (isBlank(text)) continue; // 빈 칸은 기존 번역을 지우지 않아요
      if (e.noTranslate) continue;
      const old = translationOf(bank, e.id, lang)?.text;
      if (old === text) { out.same++; continue; }
      const problems = breakage(e.source, text);
      if (!problems.length && [...text].length > CELL_MAX) problems.push({ message: `${CELL_MAX}자를 넘어요` });
      if (problems.length) { out.broken.push({ key, lang, message: problems[0].message }); continue; }
      // 파일의 원문을 기억하면, 지금 원문과 다를 때 "원문 바뀜"이 돼요.
      const src = (map.source >= 0 && read(r, map.source)) || e.source;
      out.plan[lang].push({ id: e.id, text, ok: state === "ok", src });
      if (old === undefined) out.added++;
      else out.changed++;
    }
  }
  out.total = out.added + out.changed;
  return out;
}

/** [n줄 넣기]. 돌려주는 값: { bank, count, undo } — undo가 넣기 전 글 모음(Ctrl+Z 한 번). */
export function applyImport(bank, preview) {
  let next = bank;
  for (const [lang, items] of Object.entries(preview.plan)) {
    if (items.length) next = setTranslations(next, lang, items);
  }
  return { bank: next, count: preview.total, undo: bank };
}

/** 마지막 고름 기억(저장은 화면 쪽). */
export const rememberImportState = (settings, state) => ({ ...settings, importState: state });
export const importStateOf = (settings = {}) => settings.importState ?? DEFAULT_IMPORT_STATE;
