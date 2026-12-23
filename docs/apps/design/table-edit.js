// 기획실 A2.4 편집 — 칸 이동·고르기·복사·붙이기·채우기·한꺼번에 고치기·줄 다루기·되돌리기. 화면 없이 돌아요.
// 나뭇가지: design/plan/branches/A-design/A2.4.md
// 화면의 순서는 rowIds(보이는 줄 id)와 cols(보이는 칸 이름)로 받아요.
import {
  getTable, getCol, getRow, putTable, appendRows, displayValue, parseNumber, isEmpty, nameColumn, freeName, rowName,
} from "./tables.js";
import { commit, writeCells } from "./rules.js";
import { parseDelimited, toDelimited } from "./table-io.js";

export const MAX_PASTE_CELLS = 10000;
export const HISTORY_STEPS = 200;
export const KEEP_DELETED_MS = 30 * 24 * 60 * 60 * 1000;

// ── A2.4.1 칸 이동 ───────────────────────────────────────────

/** 고치지 않을 때의 이동. size = { rows, cols, page } */
export function moveCursor(pos, key, size, { shift = false, ctrl = false } = {}) {
  const { rows, cols, page = 20 } = size;
  let { row, col } = pos;
  const clamp = (v, n) => Math.max(0, Math.min(n - 1, v));
  switch (key) {
    case "ArrowUp": row = ctrl ? 0 : row - 1; break;
    case "ArrowDown": row = ctrl ? rows - 1 : row + 1; break;
    case "ArrowLeft": col = ctrl ? 0 : col - 1; break;
    case "ArrowRight": col = ctrl ? cols - 1 : col + 1; break;
    case "Home": col = 0; break;
    case "End": col = cols - 1; break;
    case "PageUp": row -= page; break;
    case "PageDown": row += page; break;
    case "Enter": row += shift ? -1 : 1; break;
    case "Tab":
      if (!shift) {
        if (col < cols - 1) col++;
        else if (row < rows - 1) { row++; col = 0; }
      } else if (col > 0) col--;
      else if (row > 0) { row--; col = cols - 1; }
      break;
    default: return pos;
  }
  return { row: clamp(row, rows), col: clamp(col, cols) };
}

/**
 * 칸 하나의 고치기 상태. draft가 null이면 고르기만 한 상태.
 * 돌려주는 값: { state, commit?(넣을 글), move?(이동 키), notice? }
 */
export function editorKey(state, key, { composing = false, readonly = false } = {}) {
  const { value = "", draft = null } = state;
  const editing = draft !== null;
  const blocked = { state, notice: "이 칸은 직접 고칠 수 없어요" };
  // 한글을 조합하는 중의 Enter는 글자 마무리만 해요.
  if (composing && key === "Enter") return { state };
  if (key === "F2") return readonly ? blocked : { state: { value, draft: String(value) } };
  if (key === "Escape") return { state: { value, draft: null } };
  if (key === "Enter" || key === "Tab") {
    return { state: { value: editing ? draft : value, draft: null }, ...(editing && { commit: draft }), move: key };
  }
  if (key === "Delete" && !editing) return readonly ? blocked : { state: { value: "", draft: null }, commit: "" };
  if (key === "Backspace" && editing) return { state: { value, draft: draft.slice(0, -1) } };
  if ([...key].length === 1) return readonly ? blocked : { state: { value, draft: (draft ?? "") + key } };
  return { state };
}

// ── A2.4.2 고르기 ────────────────────────────────────────────

/** 고르기 = { anchor, focus, extra: [{row, col}] } (줄·칸 번호) */
export const select = (row, col) => ({ anchor: { row, col }, focus: { row, col }, extra: [] });
export const extendTo = (sel, row, col) => ({ ...sel, focus: { row, col } });
export const selectColumn = (col, size) => ({ anchor: { row: 0, col }, focus: { row: size.rows - 1, col }, extra: [] });
export const selectRow = (row, size) => ({ anchor: { row, col: 0 }, focus: { row, col: size.cols - 1 }, extra: [] });
export const selectAll = (size) => ({ anchor: { row: 0, col: 0 }, focus: { row: size.rows - 1, col: size.cols - 1 }, extra: [] });
export const addCell = (sel, row, col) => ({ ...sel, extra: [...sel.extra, { row, col }] });

/** 고른 칸들 [{ rowId, col }] — 보이는 줄·칸만. */
export function selectedCells(sel, rowIds, cols) {
  const out = new Map();
  const add = (y, x) => {
    if (rowIds[y] !== undefined && cols[x] !== undefined) out.set(`${y}|${x}`, { rowId: rowIds[y], col: cols[x] });
  };
  const { anchor, focus } = sel;
  for (let y = Math.min(anchor.row, focus.row); y <= Math.max(anchor.row, focus.row); y++) {
    for (let x = Math.min(anchor.col, focus.col); x <= Math.max(anchor.col, focus.col); x++) add(y, x);
  }
  for (const c of sel.extra) add(c.row, c.col);
  return [...out.values()];
}

/** "12칸 · 합 1440 · 평균 120". 숫자 칸만 셈하고, 빈칸은 평균에서 빼요. */
export function selectionStats(project, tableKey, cells) {
  const table = getTable(project, tableKey);
  const rows = new Map(table.rows.map((r) => [r.id, r]));
  let sum = 0, n = 0, numeric = true;
  for (const { rowId, col } of cells) {
    if (!["int", "number", "time"].includes(getCol(table, col).type)) { numeric = false; continue; }
    const v = rows.get(rowId).values[col];
    if (typeof v === "number") { sum += v; n++; }
  }
  const out = { count: cells.length, text: `${cells.length}칸` };
  if (numeric && n) {
    out.sum = Math.round(sum * 1e6) / 1e6;
    out.average = Math.round((sum / n) * 1e6) / 1e6;
    out.text += ` · 합 ${out.sum} · 평균 ${out.average}`;
  }
  return out;
}

// ── A2.4.3 복사·붙이기 ───────────────────────────────────────

/** 네모 범위를 탭으로 나뉜 글로(엑셀·구글 시트와 같은 꼴). */
export function copyRange(project, tableKey, rowIds, cols) {
  const table = getTable(project, tableKey);
  return toDelimited(rowIds.map((id) => {
    const row = getRow(table, id);
    return cols.map((c) => (c === "id" ? id : displayValue(project, getCol(table, c), row.values[c])));
  }), "\t", "\n");
}

/**
 * at = { row, col }부터 붙여요. size = 고른 범위(복사한 것의 배수면 되풀이).
 * 안 맞는 칸은 빈칸 + failed, 줄이 모자라면 새 줄. id·계산 칸에는 붙지 않아요.
 */
export function paste(project, tableKey, text, { rowIds, cols, at = { row: 0, col: 0 }, size } = {}) {
  let table = getTable(project, tableKey);
  rowIds ??= table.rows.map((r) => r.id);
  cols ??= table.columns.map((c) => c.name);
  const block = parseDelimited(text, "\t");
  if (!block.length) return { ok: false, project, failed: [], message: "붙일 것이 없어요" };
  const width = Math.max(...block.map((r) => r.length));
  const times = (picked, n) => (picked && picked % n === 0 ? picked : n);
  const height = times(size?.rows, block.length);
  const wide = times(size?.cols, width);
  if (height * wide > MAX_PASTE_CELLS) return { ok: false, project, failed: [], message: "한 번에 1만 칸까지 붙일 수 있어요" };

  const targets = [...rowIds];
  const need = at.row + height - targets.length;
  let base = project, addedRows = 0;
  if (need > 0) {
    const r = appendRows(table, Array.from({ length: need }, () => ({})));
    if (!r.ok) return { ok: false, project, failed: [], message: r.message };
    table = r.table;
    base = putTable(project, table);
    targets.push(...r.rows.map((x) => x.id));
    addedRows = need;
  }
  const changes = [];
  let dropped = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < wide; x++) {
      const col = cols[at.col + x];
      if (col === undefined) { dropped++; continue; }
      if (col === "id" || getCol(table, col).type === "formula") continue;
      changes.push({ rowId: targets[at.row + y], col, input: block[y % block.length][x % width] ?? "" });
    }
  }
  const r = writeCells(base, table.id, changes, { blankBad: true });
  const notices = [
    r.failed.length && `들어가지 않은 칸 ${r.failed.length}`,
    dropped && `표보다 넓어서 버린 칸 ${dropped}`,
  ].filter(Boolean);
  return { ok: true, project: r.project, failed: r.failed, dropped, addedRows, message: notices.join(" · ") };
}

// ── A2.4.4 채우기 ────────────────────────────────────────────

/**
 * 고른 값(seeds) 다음에 올 count개. 두 값이면 차이가 간격, 글 끝 숫자도 늘어나요.
 * 숫자 하나뿐이면 베껴요. copy=true(Ctrl 끌기)는 늘 베껴요.
 */
export function seriesValues(seeds, count, { copy = false } = {}) {
  const cycle = () => Array.from({ length: count }, (_, i) => seeds[i % seeds.length]);
  if (copy) return cycle();
  const last = seeds[seeds.length - 1], prev = seeds[seeds.length - 2];
  if (seeds.every((v) => typeof v === "number")) {
    if (seeds.length < 2) return cycle();
    return Array.from({ length: count }, (_, i) => Math.round((last + (last - prev) * (i + 1)) * 1e6) / 1e6);
  }
  const tail = (v) => (typeof v === "string" ? v.match(/^(.*?)(\d+)$/) : null);
  const b = tail(last);
  if (!b) return cycle();
  const a = tail(prev);
  const step = a && a[1] === b[1] ? Number(b[2]) - Number(a[2]) : 1;
  return Array.from({ length: count }, (_, i) =>
    `${b[1]}${String(Math.max(0, Number(b[2]) + step * (i + 1))).padStart(b[2].length, "0")}`);
}

const editable = (table, col) => col !== "id" && getCol(table, col).type !== "formula";

/** 채우기 손잡이: seedRowIds 값으로 targetRowIds를 채워요. 읽기만 칸은 건너뛰어요. */
export function fillDrag(project, tableKey, seedRowIds, targetRowIds, cols, { copy = false } = {}) {
  const table = getTable(project, tableKey);
  const changes = [];
  for (const col of cols.filter((c) => editable(table, c))) {
    const seeds = seedRowIds.map((id) => getRow(table, id).values[col] ?? null);
    seriesValues(seeds, targetRowIds.length, { copy })
      .forEach((input, i) => changes.push({ rowId: targetRowIds[i], col, input }));
  }
  return writeCells(project, table.id, changes);
}

/** Ctrl+D: 첫 줄 값으로 아래를 채워요. */
export const fillDown = (project, tableKey, rowIds, cols) =>
  fillDrag(project, tableKey, rowIds.slice(0, 1), rowIds.slice(1), cols, { copy: true });

// ── A2.4.5 한꺼번에 고치기 ───────────────────────────────────

export function parseOp(text) {
  const s = text.trim().replace(/^[×xX]/, "*").replace(/^÷/, "/").replace(/^−/, "-");
  if (s.startsWith("=")) return { op: "=", input: s.slice(1).trim() };
  const m = s.match(/^([+\-*/])\s*([\d,.]+)\s*(%?)$/);
  const n = m && parseNumber(m[2]);
  if (!m || n === null) return null;
  if (!m[3]) return { op: m[1], n };
  if (m[1] === "+") return { op: "*", n: 1 + n / 100 };
  if (m[1] === "-") return { op: "*", n: 1 - n / 100 };
  return null;
}

const applyOp = (v, { op, n }) => (op === "+" ? v + n : op === "-" ? v - n : op === "*" ? v * n : v / n);

/** { ok, project, changed, skipped, preview, message } */
export function bulkEdit(project, tableKey, cells, text) {
  const table = getTable(project, tableKey);
  const op = parseOp(text);
  if (!op || (op.op === "/" && op.n === 0)) return { ok: false, project, message: "이렇게 써요: +5, *1.05, =100" };
  const rows = new Map(table.rows.map((r) => [r.id, r]));
  const changes = [], preview = [];
  let skipped = 0;
  for (const { rowId, col } of cells) {
    if (!editable(table, col)) { skipped++; continue; }
    const column = getCol(table, col);
    const from = rows.get(rowId).values[col];
    let input = op.input;
    if (op.op !== "=") {
      if (!["int", "number", "time"].includes(column.type)) { skipped++; continue; }
      if (isEmpty(from)) continue;
      input = Math.round(applyOp(from, op) * 1e6) / 1e6;
      if (column.type === "int") input = Math.round(input);
    }
    changes.push({ rowId, col, input });
    if (preview.length < 3) preview.push({ from, to: input });
  }
  const r = writeCells(project, table.id, changes);
  return {
    ok: true, project: r.project, changed: r.changed, failed: r.failed, skipped, preview,
    message: skipped ? `숫자 칸이 아닌 ${skipped}칸은 그대로예요` : `${changes.length}칸 고치기`,
  };
}

// ── A2.4.6 줄 다루기 ─────────────────────────────────────────

/** 고른 줄 아래에 새 줄. afterId가 없으면 끝에. */
export function addRowAfter(project, tableKey, afterId, values = {}) {
  const table = getTable(project, tableKey);
  const i = table.rows.findIndex((r) => r.id === afterId);
  const r = appendRows(table, [{ values }], i < 0 ? table.rows.length : i + 1);
  if (!r.ok) return { ok: false, project, message: r.message };
  return { ok: true, row: r.rows[0], project: commit(project, putTable(project, r.table)) };
}

/** 이 줄들을 가리키는 칸의 곳 수. */
export function referencesTo(project, tableKey, rowIds) {
  const target = getTable(project, tableKey);
  const ids = new Set(rowIds);
  const out = [];
  for (const t of project.tables) {
    for (const c of t.columns.filter((c) => c.refTable === target.id)) {
      for (const r of t.rows) {
        if (t === target && ids.has(r.id)) continue;
        if ([r.values[c.name]].flat().some((v) => ids.has(v))) out.push({ table: t.name, rowId: r.id, col: c.name });
      }
    }
  }
  return out;
}

export function deleteRows(project, tableKey, rowIds, { force = false, now = Date.now() } = {}) {
  const table = getTable(project, tableKey);
  const refs = referencesTo(project, table.id, rowIds);
  if (refs.length && !force) {
    return { ok: false, project, refs, message: `이 줄을 ${refs.length}곳에서 가리켜요. 지울까요?` };
  }
  const ids = new Set(rowIds);
  const gone = table.rows.map((row, index) => ({ row, index, at: now })).filter((d) => ids.has(d.row.id));
  const deleted = [...table.deleted.filter((d) => now - d.at <= KEEP_DELETED_MS), ...gone];
  const good = Object.fromEntries(Object.entries(table.good).filter(([id]) => !ids.has(id)));
  const next = { ...table, rows: table.rows.filter((r) => !ids.has(r.id)), good, deleted };
  return { ok: true, refs, project: commit(project, putTable(project, next)) };
}

/** 30일 안에 지운 줄 되살리기. */
export function restoreRow(project, tableKey, rowId, { now = Date.now() } = {}) {
  const table = getTable(project, tableKey);
  const hit = table.deleted.find((d) => d.row.id === rowId && now - d.at <= KEEP_DELETED_MS);
  if (!hit) return { ok: false, project };
  const rows = [...table.rows.slice(0, hit.index), hit.row, ...table.rows.slice(hit.index)];
  const next = { ...table, rows, deleted: table.deleted.filter((d) => d !== hit) };
  return { ok: true, project: commit(project, putTable(project, next)) };
}

/** 복제: 새 id, 이름 뒤에 " 2". */
export function duplicateRow(project, tableKey, rowId) {
  const table = getTable(project, tableKey);
  const row = getRow(table, rowId);
  const values = structuredClone(row.values);
  const c = nameColumn(table);
  if (c && values[c.name]) values[c.name] = freeName(table.rows.map((r) => r.values[c.name]), values[c.name]);
  return addRowAfter(project, table.id, rowId, values);
}

/** 정렬·거르기 중에는 순서를 바꿀 수 없어요. */
export function moveRow(project, tableKey, rowId, toIndex, view) {
  const table = getTable(project, tableKey);
  if (view?.sort?.length || view?.filter?.conds?.length || view?.search) {
    return { ok: false, project, message: "정렬을 끄면 순서를 바꿀 수 있어요" };
  }
  const row = getRow(table, rowId);
  const rows = table.rows.filter((r) => r.id !== rowId);
  rows.splice(toIndex, 0, row);
  return { ok: true, project: putTable(project, { ...table, rows }) };
}

export const rowLabel = (project, tableKey, rowId) => {
  const table = getTable(project, tableKey);
  return rowName(table, getRow(table, rowId));
};

// ── A2.4.7 되돌리기 ──────────────────────────────────────────

export const createHistory = (project) => ({ past: [], present: project, future: [] });

/** 한 일 하나(묶음 고침도 하나)를 기록해요. */
export function record(history, label, project) {
  if (project === history.present) return history;
  const past = [...history.past, { label, project: history.present }].slice(-HISTORY_STEPS);
  return { past, present: project, future: [] };
}

const changedTable = (a, b) => (b.tables.find((t) => !a.tables.includes(t)) ?? a.tables.find((t) => !b.tables.includes(t)))?.id;

export function undo(history) {
  const step = history.past.at(-1);
  if (!step) return { history, message: "더 되돌릴 것이 없어요" };
  return {
    history: {
      past: history.past.slice(0, -1), present: step.project,
      future: [{ label: step.label, project: history.present }, ...history.future],
    },
    tableId: changedTable(history.present, step.project),
    message: `되돌렸어요: ${step.label}`,
  };
}

export function redo(history) {
  const [step, ...future] = history.future;
  if (!step) return { history, message: "다시 할 것이 없어요" };
  return {
    history: { past: [...history.past, { label: step.label, project: history.present }], present: step.project, future },
    tableId: changedTable(history.present, step.project),
    message: `다시 했어요: ${step.label}`,
  };
}
