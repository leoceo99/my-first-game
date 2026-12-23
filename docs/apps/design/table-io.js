// 기획실 A2.7 주고받기 — CSV·탭 글·JSON 내보내기와 가져오기, 참조·자산을 이름으로 잇기.
// 나뭇가지: design/plan/branches/A-design/A2.7.md (엑셀 파일은 xlsx.js)
import {
  getTable, getCol, putTable, createTable, addColumn, appendRows, parseValue, displayValue,
  nameColumn, tableToJSON, isEmpty, same, MAX_COLUMNS, MAX_ROWS,
} from "./tables.js";
import { createCalc } from "./formula.js";
import { commit } from "./rules.js";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

// ── 글 파일 ──────────────────────────────────────────────────

/** 첫 줄에서 가장 많이 나온 구분자(따옴표 밖). */
export function detectDelimiter(text) {
  const count = { ",": 0, "\t": 0, ";": 0 };
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "\n") break;
    else if (!quoted && ch in count) count[ch]++;
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
}

/** 따옴표 안의 구분자·줄바꿈·"" 를 그대로 읽어요. BOM은 떼요. */
export function parseDelimited(input, delimiter) {
  const text = input.replace(/^\uFEFF/, "");
  const d = delimiter ?? detectDelimiter(text);
  const rows = [];
  let row = [], cell = "", quoted = false, i = 0;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === d) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) rows.push([...row, cell]);
  return rows;
}

export function toDelimited(rows, delimiter = ",", newline = "\r\n") {
  const quote = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return s.includes(delimiter) || /["\r\n]/.test(s) || s.startsWith("\uFEFF") ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(quote).join(delimiter)).join(newline);
}

/** 바이트 → 글. 글자가 깨지면 garbled=true(글자 꼴 고르기). */
export function decodeText(bytes, encoding = "utf-8") {
  const text = new TextDecoder(encoding).decode(bytes);
  const garbled = text.includes("\uFFFD");
  return { text, garbled, ...(garbled && { message: "글자가 깨져 보여요", choices: ["UTF-8", "EUC-KR"] }) };
}

// ── 내보내기 ─────────────────────────────────────────────────

/** 첫 줄은 "id"와 칸 이름. 계산 칸은 값, 참조·자산은 이름. rowIds를 주면 그 줄만("지금 보기만"). */
export function exportMatrix(project, tableKey, { rowIds } = {}) {
  const table = getTable(project, tableKey);
  const calc = createCalc(project);
  const byId = new Map(table.rows.map((r) => [r.id, r]));
  const rows = rowIds ? rowIds.map((id) => byId.get(id)) : table.rows;
  const cell = (row, c) => {
    if (c.type === "formula") {
      const r = calc.get(table.id, row.id, c.id);
      return r.error ? r.error : r.value ?? "";
    }
    const v = row.values[c.name];
    if (isEmpty(v)) return "";
    return ["int", "number", "time"].includes(c.type) && typeof v === "number" ? v : displayValue(project, c, v);
  };
  return [["id", ...table.columns.map((c) => c.name)], ...rows.map((r) => [r.id, ...table.columns.map((c) => cell(r, c))])];
}

/** = 로 시작하는 글은 앞에 ' 를 붙여 엑셀이 식으로 읽지 않게. */
const guard = (v) => (typeof v === "string" && /^'*=/.test(v) ? `'${v}` : v);
const unguard = (v) => (typeof v === "string" && /^'+=/.test(v) ? v.slice(1) : v);

/** UTF-8 + BOM. */
export const exportCSV = (project, tableKey, options) =>
  `\uFEFF${toDelimited(exportMatrix(project, tableKey, options).map((r) => r.map(guard)))}\r\n`;
export const exportJSON = (project, tableKey) => tableToJSON(getTable(project, tableKey));

// ── 가져오기 ─────────────────────────────────────────────────

/** 짝짓기: 지난번 짝 → 같은 이름. 못 찾으면 null(가져오지 않음). */
export function autoMap(headers, table, remembered = {}) {
  const names = new Set(["id", ...table.columns.filter((c) => c.type !== "formula").map((c) => c.name)]);
  return Object.fromEntries(headers.map((h) => {
    if (h in remembered && (remembered[h] === null || names.has(remembered[h]))) return [h, remembered[h]];
    return [h, names.has(h.trim()) ? h.trim() : null];
  }));
}

/** 새 표의 칸 종류 짐작: 모두 정수면 정수, 그 밖은 글. */
export function guessType(values) {
  const filled = values.filter((v) => v !== "" && v !== null && v !== undefined);
  if (filled.length && filled.every((v) => /^[+-]?\d+$/.test(String(v).trim()))) return "int";
  return filled.some((v) => String(v).length > 200) ? "longtext" : "text";
}

const safeName = (header, taken) => {
  let name = header.trim().replace(/[^\p{L}\p{N}_]+/gu, "_").slice(0, 40) || "칸";
  if (/^\p{N}/u.test(name) || name === "id") name = `_${name}`;
  let out = name, n = 2;
  while (taken.has(out)) out = `${name}_${n++}`;
  return out;
};

/** 이름(또는 id) → [id…] */
function lookupOf(project, column) {
  const map = new Map();
  const add = (name, id) => map.set(name, [...(map.get(name) ?? []), id]);
  if (column.type === "asset") {
    const fits = project.assets.filter((a) => !column.assetKind || a.kind === column.assetKind);
    fits.forEach((a) => add(a.name, a.id));
    fits.forEach((a) => { if (!map.has(a.id)) map.set(a.id, [a.id]); });
  } else {
    const target = getTable(project, column.refTable);
    if (target) {
      const c = nameColumn(target);
      target.rows.forEach((r) => add(c ? r.values[c.name] : r.id, r.id));
      target.rows.forEach((r) => { if (!map.has(r.id)) map.set(r.id, [r.id]); });
    }
  }
  return map;
}

const isLink = (c) => ["ref", "reflist", "asset"].includes(c.type);
const splitList = (s) => s.split(/(?<!\\);/).map((x) => x.replace(/\\;/g, ";")).filter((x) => x !== "");

/** 참조·자산 글을 id로. 못 찾거나 골라야 하면 글을 그대로 남겨요(빨간 칸). */
function linker(project, choices, report) {
  const cache = new Map();
  return (column, raw) => {
    let map = cache.get(column);
    if (!map) cache.set(column, (map = lookupOf(project, column)));
    const one = (name) => {
      if (choices[name]) return choices[name];
      const ids = map.get(name) ?? [];
      if (ids.length === 1) return ids[0];
      if (!ids.length) report.notFound.set(name, (report.notFound.get(name) ?? 0) + 1);
      else {
        const a = report.ambiguous.get(name) ?? { name, options: ids, count: 0 };
        report.ambiguous.set(name, { ...a, count: a.count + 1 });
      }
      return name;
    };
    return column.type === "reflist" ? splitList(raw).map(one) : one(raw);
  };
}

const linkReport = (report) => {
  const notFound = [...report.notFound.keys()];
  const ambiguous = [...report.ambiguous.values()]
    .map((a) => ({ ...a, message: `이름이 둘이에요: ${a.name} (${a.count}칸)` }));
  return { notFound, ambiguous };
};

/**
 * matrix(첫 줄 = 칸 이름)를 표에 넣어요. 되돌리기는 돌려받은 project를 한 걸음으로 기록하면 돼요.
 * mode: "new"(새 표) | "append"(줄 더하기) | "overwrite"(같은 id 덮어쓰기)
 * mapping: { 파일 칸: 표 칸 이름 | "id" | null | { create: 새 칸 이름 } }
 */
export function importTable(project, { matrix, tableKey, mode = "append", mapping, name = "가져온 표", choices = {}, fileName } = {}) {
  const stop = (message) => ({ ok: false, project, message });
  if (!matrix?.length) return stop("이 파일은 읽을 수 없어요");
  const [headers, ...body] = matrix;
  const lines = body.filter((r) => r.some((v) => v !== "" && v !== null && v !== undefined));
  if (headers.length > MAX_COLUMNS + 1) return stop(`칸은 ${MAX_COLUMNS}개까지예요`);
  if (lines.length > MAX_ROWS) return stop("줄은 5만 개까지예요");

  let next = project, table;
  let map = mapping;
  if (mode === "new") {
    const made = createTable(project, name, { columns: [] });
    next = made.project;
    table = made.table;
    map = {};
    const taken = new Set();
    headers.forEach((h, i) => {
      if (h === "id") { map[h] = "id"; return; }
      const column = safeName(h, taken);
      taken.add(column);
      table = addColumn(table, { name: column, type: guessType(lines.map((r) => r[i])) }).table;
      map[h] = column;
    });
  } else {
    table = getTable(project, tableKey);
    map ??= autoMap(headers, table, table.importMaps[fileName]);
    for (const [h, target] of Object.entries(map)) {
      if (!target?.create) continue;
      const i = headers.indexOf(h);
      const column = safeName(target.create, new Set(table.columns.map((c) => c.name)));
      const r = addColumn(table, { name: column, type: guessType(lines.map((l) => l[i])) }, { project });
      if (!r.ok) return stop(r.message);
      table = r.table;
      map = { ...map, [h]: column };
    }
    if (table.rows.length + (mode === "append" ? lines.length : 0) > MAX_ROWS) return stop("줄은 5만 개까지예요");
  }

  const idAt = headers.findIndex((h) => map[h] === "id");
  if (mode === "overwrite" && idAt < 0) return stop("파일에 id 칸이 없어서 덮어쓸 수 없어요");
  const pairs = headers.map((h, i) => ({ i, column: map[h] && map[h] !== "id" ? getCol(table, map[h]) : null }))
    .filter((p) => p.column && p.column.type !== "formula");

  const notices = [];
  let records = lines.map((line) => ({ line, id: idAt < 0 ? undefined : String(line[idAt] ?? "") || undefined }));
  if (mode === "overwrite") {
    const last = new Map();
    for (const rec of records) {
      if (rec.id && last.has(rec.id)) notices.push(`파일에 같은 id가 둘이라 뒤의 것을 썼어요: ${rec.id}`);
      last.set(rec.id ?? rec, rec);
    }
    records = [...last.values()];
  }

  // 먼저 줄을 만들고(자기 표를 가리키는 참조도 이을 수 있게), 그다음 값을 넣어요.
  const existing = new Set(table.rows.map((r) => r.id));
  const fresh = records.filter((r) => !(mode === "overwrite" && existing.has(r.id)));
  const nameAt = pairs.find((p) => p.column.name === nameColumn(table)?.name)?.i;
  const appended = appendRows(table, fresh.map((r) => ({
    id: r.id, values: nameAt === undefined ? {} : { [nameColumn(table).name]: unguard(r.line[nameAt]) || null },
  })));
  table = appended.table;
  fresh.forEach((r, k) => { r.rowId = appended.rows[k].id; });
  const withRows = putTable(next, table);

  const report = { notFound: new Map(), ambiguous: new Map() };
  const link = linker(withRows, choices, report);
  const failed = [];
  const patches = new Map();
  for (const rec of records) {
    const rowId = rec.rowId ?? rec.id;
    const values = {};
    for (const { i, column } of pairs) {
      const raw = unguard(rec.line[i] ?? "");
      if (raw === "") { values[column.name] = null; continue; }
      if (isLink(column)) { values[column.name] = link(column, String(raw)); continue; }
      const r = parseValue(column, raw, { project: withRows });
      if (!r.ok) failed.push({ rowId, col: column.name, input: raw, message: r.message });
      values[column.name] = r.ok ? r.value : null;
    }
    patches.set(rowId, values);
  }
  let updated = 0;
  const added = new Set(fresh.map((r) => r.rowId));
  const rows = table.rows.map((row) => {
    const patch = patches.get(row.id);
    if (!patch) return row;
    const values = { ...row.values, ...patch };
    if (!added.has(row.id)) {
      if (Object.keys(patch).every((k) => same(row.values[k], values[k]))) return row;
      updated++;
    }
    return { ...row, values };
  });
  const importMaps = fileName ? { ...table.importMaps, [fileName]: map } : table.importMaps;
  const done = putTable(withRows, { ...table, rows, importMaps });
  const { notFound, ambiguous } = linkReport(report);
  const bad = failed.length + notFound.length + ambiguous.reduce((n, a) => n + a.count, 0);
  return {
    ok: true, project: commit(withRows, done), tableId: table.id, mapping: map,
    added: added.size, updated, failed, notFound, ambiguous, notices,
    summary: `새 줄 ${added.size} · 바뀌는 줄 ${updated}`,
    message: `${added.size + updated}줄을 가져왔어요. 틀린 칸 ${bad}`,
  };
}

/** [다시 잇기]: 글로 남은 참조·자산을 다시 이름으로 찾아요. */
export function relink(project, tableKey, choices = {}) {
  const table = getTable(project, tableKey);
  const report = { notFound: new Map(), ambiguous: new Map() };
  const link = linker(project, choices, report);
  const columns = table.columns.filter(isLink);
  const rows = table.rows.map((row) => {
    const values = { ...row.values };
    for (const column of columns) {
      const v = values[column.name];
      if (isEmpty(v)) continue;
      values[column.name] = column.type === "reflist" ? link(column, v.map((x) => x.replace(/;/g, "\\;")).join(";")) : link(column, v);
    }
    return same(values, row.values) ? row : { ...row, values };
  });
  return { project: commit(project, putTable(project, { ...table, rows })), ...linkReport(report) };
}

/** 가져오기 창의 미리보기 5줄. */
export const previewImport = (project, options) => {
  const r = importTable(project, options);
  if (!r.ok) return r;
  const matrix = exportMatrix(r.project, r.tableId);
  return { ...r, project, preview: matrix.slice(0, 1).concat(matrix.slice(-r.added || matrix.length).slice(0, 5)) };
};
