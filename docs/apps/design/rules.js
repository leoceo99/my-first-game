// 기획실 A2.2 검사 규칙 — 칸 규칙·줄 규칙·틀린 칸·막기 정도·게임 쪽 지킴, 그리고 값을 넣는 하나뿐인 길.
// 나뭇가지: design/plan/branches/A-design/A2.2.md
// 칸 규칙 = { range: {min,max,warn}, required: {warn}, unique: {warn}, length: {min,max,warn} }
// "참조가 살아 있음"·"자산이 있음"·"목록 안"은 늘 켜져 있고 막기로 고정이에요.
import {
  getTable, getCol, getRow, putTable, parseValue, isEmpty, same, rowName, emptyValue, replaceWhere,
  updateColumn, removeColumn,
} from "./tables.js";
import { createCalc, compileFormula, formulaText, formulaUses } from "./formula.js";

export const MAX_ROW_RULES = 20;
export const ASK_OVER = 10;

/** 칸 종류에 걸 수 있는 규칙만. */
export function rulesFor(column) {
  const t = column.type;
  const list = [];
  if (["int", "number", "time"].includes(t)) list.push("range");
  if (["text", "longtext"].includes(t)) list.push("length");
  if (t !== "bool" && t !== "formula") list.push("required");
  if (["text", "int", "number", "textkey", "ref", "asset"].includes(t)) list.push("unique");
  return list;
}

const label = (column) => column.label || column.name;
/** 받침에 맞춰 "은/는", "을/를". */
const josa = (word, withFinal, without) => {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (c >= 0 && c < 11172 && c % 28 === 0 ? without : withFinal);
};

function indexOfRows(project) {
  const cache = new Map();
  return (tableId) => {
    let set = cache.get(tableId);
    if (!set) cache.set(tableId, (set = new Set(getTable(project, tableId)?.rows.map((r) => r.id))));
    return set;
  };
}

/** 값 하나의 문제들(겹침 빼고). */
function valueProblems(column, value, ctx) {
  const out = [];
  const add = (rule, message, warn) => out.push({ rule, message, level: warn ? "warn" : "block" });
  const r = column.rules ?? {};
  if (isEmpty(value)) {
    if (r.required) add("required", `${josa(label(column), "을", "를")} 채워야 해요`, r.required.warn);
    return out;
  }
  if (r.range && typeof value === "number") {
    const { min, max, warn } = r.range;
    if (min !== undefined && value < min) add("range", `${josa(label(column), "은", "는")} ${min} 이상이에요`, warn);
    if (max !== undefined && value > max) add("range", `${josa(label(column), "은", "는")} ${max} 이하예요`, warn);
  }
  if (r.length && typeof value === "string") {
    const { min = 0, max = Infinity, warn } = r.length;
    const n = [...value].length;
    if (n < min || n > max) add("length", `${min}~${max === Infinity ? "" : max}글자로 써요`, warn);
  }
  if (column.type === "select" && !column.options.includes(value)) add("option", "목록에 없는 값이에요");
  if (column.type === "multiselect" && !value.every((v) => column.options.includes(v))) add("option", "목록에 없는 값이에요");
  if (column.type === "ref" || column.type === "reflist") {
    const alive = ctx.alive(column.refTable);
    if (![value].flat().every((id) => alive.has(id))) add("ref", "가리키던 줄이 없어요");
  }
  if (column.type === "asset" && !ctx.assets.has(value)) add("asset", "자산을 찾을 수 없어요");
  if (column.type === "group") {
    for (const item of value) {
      for (const inner of column.columns) {
        for (const p of valueProblems(inner, item[inner.name], ctx)) {
          out.push({ ...p, rule: "group", message: `${inner.name}: ${p.message}` });
        }
      }
    }
  }
  return out;
}

/**
 * 표의 틀린 칸. [{ rowId, col, rule, message, level }] — 줄 차례, 칸 차례.
 * level: "block"(빨강) | "warn"(노랑).
 */
export function checkTable(project, tableKey, calc) {
  const table = getTable(project, tableKey);
  const ctx = { alive: indexOfRows(project), assets: new Set(project.assets.map((a) => a.id)) };
  const found = new Map();
  const add = (rowId, col, problem) => {
    const key = `${rowId}|${col}`;
    if (!found.has(key)) found.set(key, []);
    found.get(key).push({ rowId, col, ...problem });
  };
  for (const column of table.columns) {
    if (column.type === "formula") continue;
    const unique = column.rules?.unique;
    const counts = new Map();
    if (unique) {
      for (const row of table.rows) {
        const v = row.values[column.name];
        if (!isEmpty(v)) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
    }
    for (const row of table.rows) {
      const v = row.values[column.name];
      for (const p of valueProblems(column, v, ctx)) add(row.id, column.name, p);
      if (unique && counts.get(v) > 1) {
        add(row.id, column.name, {
          rule: "unique", level: unique.warn ? "warn" : "block",
          message: `같은 ${josa(label(column), "이", "가")} ${counts.get(v)}줄 있어요`,
        });
      }
    }
  }
  const formulas = table.columns.filter((c) => c.type === "formula");
  const rowRules = table.rowRules.filter((r) => !r.off);
  if (formulas.length || rowRules.length) {
    calc ??= createCalc(project);
    for (const column of formulas) {
      if (!calc.blocked.has(`${table.id}.${column.id}`)) continue;
      for (const row of table.rows) {
        add(row.id, column.name, { rule: "cycle", level: "block", message: "이 칸은 고리 때문에 계산하지 않아요" });
      }
    }
  }
  for (const rule of rowRules) {
    const used = ruleColumns(project, table, rule);
    for (const row of table.rows) {
      if (used.some((c) => c.type !== "formula" && isEmpty(row.values[c.name]))) continue;
      if (calc.run(table.id, row.id, rule.expr).value !== false) continue;
      const message = rule.message || `줄 규칙에 맞지 않아요: ${formulaText(project, table.id, rule.expr)}`;
      for (const c of used) add(row.id, c.name, { rule: rule.id, level: rule.level, message });
    }
  }
  const order = new Map(table.columns.map((c, i) => [c.name, i]));
  const rowOrder = new Map(table.rows.map((r, i) => [r.id, i]));
  return [...found.values()].flat()
    .sort((a, b) => rowOrder.get(a.rowId) - rowOrder.get(b.rowId) || order.get(a.col) - order.get(b.col));
}

const ruleColumns = (project, table, rule) => [...new Set(formulaUses(project, table.id, rule.expr)
  .filter((u) => u.tableId === table.id && !u.rowId).map((u) => u.colId))]
  .map((id) => table.columns.find((c) => c.id === id));

/** 틀린 칸 목록(칸마다 하나). 빨강 먼저 정도를 합쳐요. */
export function errorCells(errors) {
  const cells = new Map();
  for (const e of errors) {
    const key = `${e.rowId}|${e.col}`;
    const cell = cells.get(key) ?? { rowId: e.rowId, col: e.col, level: "warn", messages: [] };
    if (e.level === "block") cell.level = "block";
    cell.messages.push(e.message);
    cells.set(key, cell);
  }
  return [...cells.values()];
}

export function errorSummary(errors) {
  const cells = errorCells(errors);
  const red = cells.filter((c) => c.level === "block").length;
  const yellow = cells.length - red;
  return { red, yellow, text: [red && `틀린 칸 ${red}`, yellow && `살펴볼 칸 ${yellow}`].filter(Boolean).join(" · ") };
}

/** 칸 하나의 표시: null 또는 { mark: "⚠", color, messages }. 색만이 아니라 모양도 함께. */
export function cellMark(errors, rowId, col) {
  const cell = errorCells(errors.filter((e) => e.rowId === rowId && e.col === col))[0];
  return cell ? { mark: "⚠", color: cell.level === "block" ? "빨강" : "노랑", messages: cell.messages } : null;
}

/** F8 / Shift+F8. current = errorCells의 번호(-1이면 처음). shownRows에 없으면 hidden=true. */
export function nextError(errors, current = -1, dir = 1, shownRows) {
  const cells = errorCells(errors);
  if (!cells.length) return null;
  const index = current < 0 && dir < 0 ? cells.length - 1 : (current + dir + cells.length) % cells.length;
  const cell = cells[index];
  const hidden = !!shownRows && !shownRows.includes(cell.rowId);
  return { index, ...cell, hidden, ...(hidden && { notice: "거른 줄이에요" }) };
}

// ── 마지막 맞던 값 ───────────────────────────────────────────

/**
 * 바꾼 뒤 부르면, 맞다가 틀려진 칸의 앞 값을 표의 good에 남겨요(표 파일에 함께 저장).
 * 표의 정의가 바뀐 경우(규칙을 새로 건 때)는 앞 값을 '맞던 값'으로 치지 않아요.
 */
export function commit(before, after) {
  let project = after;
  for (const table of after.tables) {
    const old = before.tables.find((t) => t.id === table.id);
    if (!old || old === table) continue;
    const now = new Set(checkTable(after, table.id).map((e) => `${e.rowId}|${e.col}`));
    const sameDef = old.columns === table.columns && old.rowRules === table.rowRules;
    const was = sameDef && now.size ? new Set(checkTable(before, old.id).map((e) => `${e.rowId}|${e.col}`)) : null;
    const oldRows = new Map(old.rows.map((r) => [r.id, r]));
    const rows = new Map(table.rows.map((r) => [r.id, r]));
    const good = {};
    for (const key of now) {
      const [rowId, col] = key.split("|");
      if (getCol(table, col).type === "formula") continue;
      const kept = table.good[rowId];
      if (kept && col in kept) (good[rowId] ??= {})[col] = kept[col];
      else if (was && !was.has(key) && oldRows.has(rowId) && rows.has(rowId)) {
        (good[rowId] ??= {})[col] = oldRows.get(rowId).values[col] ?? null;
      }
    }
    if (!same(good, table.good)) project = putTable(project, { ...table, good });
  }
  return project;
}

// ── 값을 넣는 길 ─────────────────────────────────────────────

/**
 * 여러 칸을 한 번에. changes = [{ rowId, col, input }]
 * 칸 종류에 안 맞는 값은 들어가지 않아요(blankBad면 빈칸으로). { project, failed, changed }
 */
export function writeCells(project, tableKey, changes, { blankBad = false } = {}) {
  const table = getTable(project, tableKey);
  const edits = new Map(), failed = [];
  for (const { rowId, col, input } of changes) {
    const column = col === "id" ? null : getCol(table, col);
    if (!column) {
      failed.push({ rowId, col, input, message: col === "id" ? "id는 저절로 정해져요. 바꿀 수 없어요" : `'${col}' 칸이 없어요` });
      continue;
    }
    const r = parseValue(column, input, { project });
    if (!r.ok) {
      failed.push({ rowId, col: column.name, input, message: r.message });
      if (!blankBad || column.type === "formula") continue;
    }
    if (!edits.has(rowId)) edits.set(rowId, {});
    edits.get(rowId)[column.name] = r.ok ? r.value : null;
  }
  let changed = 0;
  const rows = table.rows.map((row) => {
    const patch = edits.get(row.id);
    if (!patch || Object.entries(patch).every(([k, v]) => same(row.values[k], v))) return row;
    changed++;
    return { ...row, values: { ...row.values, ...patch } };
  });
  if (!changed) return { project, failed, changed };
  return { project: commit(project, putTable(project, { ...table, rows })), failed, changed };
}

export function setCell(project, tableKey, rowId, col, input) {
  const r = writeCells(project, tableKey, [{ rowId, col, input }]);
  return { ok: !r.failed.length, project: r.project, message: r.failed[0]?.message };
}

/** 켜기/끄기 칸에서 Space. */
export function toggleBool(project, tableKey, rowId, col) {
  const row = getRow(getTable(project, tableKey), rowId);
  return setCell(project, tableKey, rowId, col, !row.values[col]).project;
}

/** 코드에서 바꾸기: 막기 규칙을 어기면 바뀌지 않아요. */
export function writeFromCode(project, tableKey, rowId, col, value) {
  const r = setCell(project, tableKey, rowId, col, value);
  if (!r.ok) return r;
  const hit = checkTable(r.project, tableKey).find((e) => e.rowId === rowId && e.col === col && e.level === "block");
  return hit ? { ok: false, project, message: hit.message } : r;
}

// ── 규칙 걸기 ────────────────────────────────────────────────

function ruleError(column, rules) {
  for (const kind of Object.keys(rules)) {
    if (!rulesFor(column).includes(kind)) {
      return ["ref", "asset"].includes(kind) ? "이 규칙은 늘 막기예요" : `이 칸에는 걸 수 없는 규칙이에요: ${kind}`;
    }
    const { min, max } = rules[kind] ?? {};
    if (min !== undefined && max !== undefined && min > max) return "최소가 최대보다 커요";
  }
  return null;
}

/** 걸기 전에: 지금 틀린 줄 수. 10개를 넘으면 물어봐요. */
export function previewRules(project, tableKey, col, rules) {
  const table = getTable(project, tableKey);
  const column = getCol(table, col);
  const message = ruleError(column, rules);
  if (message) return { ok: false, message };
  const tried = putTable(project, {
    ...table, rowRules: [], columns: replaceWhere(table.columns, (c) => c.id === column.id, (c) => ({ ...c, rules })),
  });
  const hit = checkTable(tried, table.id).filter((e) => e.col === column.name && Object.hasOwn(rules, e.rule));
  const badRows = new Set(hit.map((e) => e.rowId)).size;
  const ask = badRows > ASK_OVER;
  return {
    ok: true, badRows, ask, preselect: ask ? "warn" : "block",
    ...(ask && { message: `지금 틀린 줄 ${badRows}개, 그래도 걸까요?` }),
  };
}

export function setRules(project, tableKey, col, rules) {
  const table = getTable(project, tableKey);
  const column = getCol(table, col);
  const message = ruleError(column, rules);
  if (message) return { ok: false, project, message };
  const columns = replaceWhere(table.columns, (c) => c.id === column.id, (c) => ({ ...c, rules }));
  return { ok: true, project: commit(project, putTable(project, { ...table, columns })) };
}

export function addRowRule(project, tableKey, text, { message = "", level = "block" } = {}) {
  const table = getTable(project, tableKey);
  if (table.rowRules.length >= MAX_ROW_RULES) return { ok: false, project, message: `줄 규칙은 ${MAX_ROW_RULES}개까지예요` };
  const c = compileFormula(project, table.id, text);
  if (!c.ok) return { ok: false, project, message: c.message };
  if (c.type !== "bool") return { ok: false, project, message: "식의 결과가 참/거짓이 아니에요" };
  let n = 1;
  while (table.rowRules.some((r) => r.id === `r${n}`)) n++;
  const rule = { id: `r${n}`, expr: c.stored, message, level };
  return { ok: true, rule, project: commit(project, putTable(project, { ...table, rowRules: [...table.rowRules, rule] })) };
}

/** 칸을 지워요. 그 칸을 쓰던 줄 규칙은 끄고 알려요. */
export function deleteColumn(project, tableKey, col) {
  const table = getTable(project, tableKey);
  const column = getCol(table, col);
  const notices = [];
  const rowRules = table.rowRules.map((rule) => {
    if (rule.off || !ruleColumns(project, table, rule).some((c) => c.id === column.id)) return rule;
    notices.push(`'${column.name}'이 없어져 규칙을 껐어요`);
    return { ...rule, off: true };
  });
  return { project: commit(project, putTable(project, { ...removeColumn(table, col), rowRules })), notices };
}

/** 칸 설정 저장. 기본값이 규칙을 어기면 막아요. */
export function saveColumn(project, tableKey, col, patch) {
  const table = getTable(project, tableKey);
  const r = updateColumn(table, col, patch, { project });
  if (!r.ok) return { ok: false, project, message: r.message };
  if (!isEmpty(r.column.default) && r.column.type !== "formula") {
    const ctx = { alive: indexOfRows(project), assets: new Set(project.assets.map((a) => a.id)) };
    const hit = valueProblems(r.column, r.column.default, ctx).find((p) => p.level === "block");
    if (hit) return { ok: false, project, message: hit.message };
  }
  return { ok: true, project: putTable(project, r.table) };
}

// ── A2.2.5 게임 쪽 지킴 ──────────────────────────────────────

/**
 * 게임이 읽는 값. 막기 규칙을 어긴 칸은 마지막 맞던 값(없으면 기본값),
 * 맞던 값 없이 필수·겹침을 어긴 줄은 넣지 않아요. 계산은 이 값들로 해요.
 * { tables: { 표이름: [{ id, name, values }] }, notices: [{ key, text, tableId, rowId, col }] }
 */
export function gameData(project) {
  const notices = [];
  const tables = project.tables.map((table) => {
    const errors = checkTable(project, table.id).filter((e) => e.level === "block");
    const byRow = new Map();
    for (const e of errors) {
      if (!byRow.has(e.rowId)) byRow.set(e.rowId, []);
      byRow.get(e.rowId).push(e);
    }
    const rows = [];
    for (const row of table.rows) {
      const bads = byRow.get(row.id);
      if (!bads) { rows.push(row); continue; }
      const kept = table.good[row.id] ?? {};
      if (bads.some((e) => (e.rule === "required" || e.rule === "unique") && !(e.col in kept))) {
        notices.push({
          key: `${table.id}.${row.id}`, tableId: table.id, rowId: row.id,
          text: `${table.name} 표의 ${rowName(table, row)} 줄은 틀려서 게임에 넣지 않았어요`,
        });
        continue;
      }
      const values = { ...row.values };
      for (const col of new Set(bads.map((e) => e.col))) {
        const column = getCol(table, col);
        if (column.type === "formula") continue;
        const had = col in kept;
        values[col] = had ? kept[col] : column.default;
        const shown = values[col] ?? "빈칸";
        notices.push({
          key: `${table.id}.${row.id}.${col}`, tableId: table.id, rowId: row.id, col,
          text: had ? `${table.name} 표 ${rowName(table, row)}.${col}이 틀려서 ${shown}을 그대로 써요`
            : `맞던 값이 없어서 기본값 ${shown}을 써요`,
        });
      }
      rows.push({ ...row, values });
    }
    return { ...table, rows };
  });
  const safe = { ...project, tables };
  const calc = createCalc(safe);
  const alive = indexOfRows(safe);
  const assets = new Set(project.assets.map((a) => a.id));
  const out = {};
  for (const table of tables) {
    out[table.name] = table.rows.map((row) => {
      const values = {};
      for (const column of table.columns) {
        let v = row.values[column.name];
        if (column.type === "formula") {
          const r = calc.get(table.id, row.id, column.id);
          v = r.error ? 0 : r.value;
        }
        if (column.type === "ref" && !alive(column.refTable).has(v)) v = null;
        if (column.type === "reflist") v = (v ?? []).filter((id) => alive(column.refTable).has(id));
        if (column.type === "asset" && !assets.has(v)) v = null;
        values[column.name] = v ?? emptyValue(column);
      }
      return { id: row.id, name: rowName(table, row), values };
    });
  }
  return { tables: out, notices };
}
