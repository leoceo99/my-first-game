// 기획실 A2.6 게임과 이어짐 — 게임이 읽는 표, 실행 중 넣기, 쓰는 곳, 안 쓰는 것. 화면·엔진 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/A-design/A2.6.md
// 쓰는 곳 자료(sources) = [{ kind: "code", file, text } | { kind: "block", name, reads: [{table,row,col}] }
//                        | { kind: "doc", name, text }]  (문서의 조각은 [[표.줄.칸]])
import { getTable, getCol, findRowsByName, rowName, nameColumn, displayValue, same } from "./tables.js";
import { similarName, formulaUses } from "./formula.js";
import { gameData } from "./rules.js";

/**
 * 실행 한 번. read(표, 줄, 칸)은 메모리의 값을 읽고, update(project)는 바뀐 칸만 넣어요.
 * 같은 칸의 알림은 한 실행에 한 번.
 */
export function createSession(project) {
  let data = gameData(project);
  const log = [], seen = new Set(), listeners = new Set();
  const note = (notices) => {
    for (const n of notices) if (!seen.has(n.key)) { seen.add(n.key); log.push(n); }
  };
  note(data.notices);
  const rowsOf = (table) => data.tables[table] ?? [];
  const rowOf = (table, row) => rowsOf(table).find((r) => r.name === row) ?? rowsOf(table).find((r) => r.id === row);
  return {
    notices: log,
    rows: rowsOf,
    read: (table, row, col) => rowOf(table, row)?.values[col],
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    update(next) {
      const fresh = gameData(next);
      const changes = [], rebuild = [];
      for (const [table, rows] of Object.entries(fresh.tables)) {
        const old = new Map(rowsOf(table).map((r) => [r.id, r]));
        for (const row of rows) {
          const before = old.get(row.id);
          old.delete(row.id);
          for (const [col, value] of Object.entries(row.values)) {
            if (!before || !same(before.values[col], value)) changes.push({ table, rowId: row.id, col, value });
          }
        }
        if (old.size) rebuild.push(table);
      }
      data = fresh;
      note(fresh.notices);
      if (changes.length) for (const fn of listeners) fn(changes);
      return { changes, needsRestart: rebuild };
    },
  };
}

// ── A2.6.1 · A2.6.3 코드에서 읽는 곳 찾기 ────────────────────

const NAME = "[\\p{L}_][\\p{L}\\p{N}_]*";
const STR = "\"[^\"\\n]*\"|'[^'\\n]*'";
const DATA = new RegExp(`(?<![\\p{L}\\p{N}_.])data(?:\\.(${NAME})|\\[\\s*(${STR})\\s*\\])(?:(?:\\.(${NAME})|\\[\\s*(${STR}|[^\\]\\[\\n]+?)\\s*\\])(?:\\.(${NAME}))?)?`, "gud");
const C_CALL = new RegExp(`(?<![\\p{L}\\p{N}_.])data\\(\\s*"([^"]*)"\\s*,\\s*"([^"]*)"\\s*,\\s*"([^"]*)"\\s*\\)`, "gud");
const LOOP = new RegExp(`for\\s+(${NAME})\\s+in\\s+data(?:\\.(${NAME})|\\[\\s*(${STR})\\s*\\])\\s*:`, "gu");

const unquote = (s) => (s && /^["']/.test(s) ? s.slice(1, -1) : s);
const lineOf = (text, at) => text.slice(0, at).split("\n").length;

/** 코드 한 덩이에서 표를 읽는 곳. row=null이면 표의 모든 줄(돌기·변수로 읽기). */
function codeReads(text) {
  const out = [];
  const add = (at, table, row, col, spans) =>
    out.push({ at, line: lineOf(text, at), table, row, col: col ?? null, spans });
  for (const m of text.matchAll(DATA)) {
    const table = m[1] ?? unquote(m[2]);
    const literal = m[3] ?? (m[4] && /^["']/.test(m[4]) ? unquote(m[4]) : null);
    add(m.index, table, literal, m[5], { col: m.indices[5] });
  }
  for (const m of text.matchAll(C_CALL)) add(m.index, m[1], m[2], m[3], { col: m.indices[3] });
  for (const m of text.matchAll(LOOP)) {
    const table = m[2] ?? unquote(m[3]);
    const use = new RegExp(`(?<![\\p{L}\\p{N}_.])${m[1]}\\.(${NAME})`, "gud");
    for (const u of text.slice(m.index + m[0].length).matchAll(use)) {
      const offset = m.index + m[0].length;
      add(offset + u.index, table, null, u[1], { col: u.indices[1].map((i) => i + offset) });
    }
  }
  return out;
}

const docReads = (text) => [...text.matchAll(/\[\[([^\].]+)\.([^\].]+)\.([^\]]+)\]\]/g)]
  .map((m) => ({ line: lineOf(text, m.index), table: m[1], row: m[2], col: m[3] }));

const readsOf = (source) => (source.kind === "code" ? codeReads(source.text)
  : source.kind === "block" ? source.reads : docReads(source.text));

/** 쓰는 곳: [{ kind, name, line, table, row, col, label }] */
export function findUsages(sources, tableName, col) {
  const kinds = { code: "코드", block: "블록", doc: "문서" };
  return sources.flatMap((source) => readsOf(source)
    .filter((u) => u.table === tableName && (col === undefined || u.col === col))
    .map((u) => {
      const name = source.file ?? source.name;
      const line = u.line ?? null;
      return { kind: source.kind, name, line, table: u.table, row: u.row, col: u.col, label: `${kinds[source.kind]} ${name}${line && source.kind === "code" ? ` ${line}` : ""}` };
    }));
}

export function usageSummary(usages) {
  return usages.length ? `쓰는 곳 ${usages.length}` : "아직 아무 데서도 안 써요";
}

/** 칸 이름을 바꿀 때 "같이 바꾸기": 코드·블록·문서의 이름도 바꿔요. */
export function renameInSources(sources, tableName, from, to) {
  return sources.map((source) => {
    if (source.kind === "block") {
      return { ...source, reads: source.reads.map((r) => (r.table === tableName && r.col === from ? { ...r, col: to } : r)) };
    }
    if (source.kind === "doc") {
      const text = source.text.replace(/\[\[([^\].]+)\.([^\].]+)\.([^\]]+)\]\]/g, (all, t, r, c) =>
        (t === tableName && c === from ? `[[${t}.${r}.${to}]]` : all));
      return { ...source, text };
    }
    const spans = codeReads(source.text).filter((u) => u.table === tableName && u.col === from)
      .map((u) => u.spans.col).sort((a, b) => b[0] - a[0]);
    let text = source.text;
    for (const [start, end] of spans) text = text.slice(0, start) + to + text.slice(end);
    return { ...source, text };
  });
}

/** 코드의 없는 이름: [{ line, message }] */
export function checkCode(project, text) {
  const errors = [];
  for (const use of codeReads(text)) {
    const hint = (name, names) => {
      const s = similarName(name, names);
      return s ? ` — '${s}'인가요?` : "";
    };
    const table = getTable(project, use.table);
    if (!table || table.name !== use.table) {
      errors.push({ line: use.line, message: `'${use.table}' 표가 없어요${hint(use.table, project.tables.map((t) => t.name))}` });
      continue;
    }
    if (use.row && !findRowsByName(table, use.row).length && !table.rows.some((r) => r.id === use.row)) {
      errors.push({ line: use.line, message: `${table.name} 표에 '${use.row}' 줄이 없어요${hint(use.row, table.rows.map((r) => rowName(table, r)))}` });
    }
    if (use.col && !table.columns.some((c) => c.name === use.col)) {
      errors.push({ line: use.line, message: `${table.name} 표에 '${use.col}' 칸이 없어요${hint(use.col, table.columns.map((c) => c.name))}` });
    }
  }
  return errors;
}

/** 자동 완성: 커서 앞 글 → [{ label, type?, value? }] */
export function complete(project, before) {
  const col = before.match(new RegExp(`data(?:\\.(${NAME})|\\[(${STR})\\])(?:\\[(${STR})\\]|\\.(${NAME}))\\.([\\p{L}\\p{N}_]*)$`, "u"));
  if (col) {
    const table = getTable(project, col[1] ?? unquote(col[2]));
    if (!table) return [];
    const name = col[4] ?? unquote(col[3]);
    const row = findRowsByName(table, name)[0];
    return table.columns.filter((c) => c.name.startsWith(col[5])).map((c) => ({
      label: c.name, type: c.type, ...(row && c.type !== "formula" && { value: displayValue(project, c, row.values[c.name]) }),
    }));
  }
  const row = before.match(new RegExp(`data(?:\\.(${NAME})|\\[(${STR})\\])\\[["']([^"'\\]]*)$`, "u"));
  if (row) {
    const table = getTable(project, row[1] ?? unquote(row[2]));
    return table ? table.rows.map((r) => ({ label: rowName(table, r) })).filter((x) => x.label.startsWith(row[3])) : [];
  }
  const t = before.match(/(?<![\p{L}\p{N}_.])data\.([\p{L}\p{N}_]*)$/u);
  return t ? project.tables.filter((x) => x.name.startsWith(t[1])).map((x) => ({ label: x.name })) : [];
}

// ── A2.6.4 안 쓰는 것 ────────────────────────────────────────

/** 코드·블록·문서·식·참조 어디에도 없는 칸과 줄. "이름"·id는 빼요. 아무것도 지우지 않아요. */
export function findUnused(project, sources) {
  const usedCols = new Set(), usedRows = new Set(), wholeTables = new Set();
  for (const source of sources) {
    for (const u of readsOf(source)) {
      const table = getTable(project, u.table);
      if (!table) continue;
      if (u.col) usedCols.add(`${table.id}.${getCol(table, u.col)?.id}`);
      if (u.row) for (const r of [...findRowsByName(table, u.row), { id: u.row }]) usedRows.add(`${table.id}.${r.id}`);
      else wholeTables.add(table.id);
    }
  }
  for (const table of project.tables) {
    const exprs = [...table.columns.filter((c) => c.type === "formula").map((c) => c.formula), ...table.rowRules.map((r) => r.expr)];
    for (const expr of exprs) {
      for (const u of formulaUses(project, table.id, expr)) {
        usedCols.add(`${u.tableId}.${u.colId}`);
        if (u.rowId) usedRows.add(`${u.tableId}.${u.rowId}`);
      }
    }
    for (const column of table.columns.filter((c) => c.refTable)) {
      for (const row of table.rows) {
        for (const id of [row.values[column.name]].flat()) usedRows.add(`${column.refTable}.${id}`);
      }
    }
  }
  const cols = [], rows = [];
  for (const table of project.tables) {
    for (const c of table.columns) {
      if (c.name !== nameColumn(table)?.name && !usedCols.has(`${table.id}.${c.id}`)) cols.push({ table: table.name, col: c.name });
    }
    if (wholeTables.has(table.id)) continue;
    for (const r of table.rows) if (!usedRows.has(`${table.id}.${r.id}`)) rows.push({ table: table.name, rowId: r.id });
  }
  return { cols, rows, message: `안 쓰는 칸 ${cols.length} · 줄 ${rows.length}` };
}
