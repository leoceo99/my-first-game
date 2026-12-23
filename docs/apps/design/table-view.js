// 기획실 A2.5 보기 — 거르기·정렬·묶기·칸 보이기·저장한 보기·그래프 자료. 데이터는 바꾸지 않아요.
// 나뭇가지: design/plan/branches/A-design/A2.5.md
// 보기 = { filter: {mode, conds: [{col(칸 id), op, value, to}]}, search, sort: [{col, dir}], group,
//          hidden: [칸 id], pinned: [칸 id], order: [칸 id], width: {칸 id: px}, chart }
import { getTable, putTable, displayValue, isEmpty, same } from "./tables.js";
import { createCalc } from "./formula.js";

export const MAX_CONDITIONS = 10;
export const MAX_SORT = 3;
export const MAX_PINNED = 3;
export const MAX_VIEWS = 30;
export const MAX_BARS = 100;
export const MAX_POINTS = 5000;

export const emptyView = () => ({
  filter: { mode: "and", conds: [] }, search: "", sort: [], group: null,
  hidden: [], pinned: [], order: [], width: {}, chart: null,
});

const collator = new Intl.Collator("ko", { numeric: true });

/** 칸의 견줄 값: 숫자·참거짓은 그대로, 나머지는 보이는 글. 빈칸은 null. */
function reader(project, table) {
  const calc = table.columns.some((c) => c.type === "formula") ? createCalc(project) : null;
  const names = new Map(); // 참조 이름은 한 번만 찾아요
  return (row, column) => {
    if (column.type === "formula") return calc.get(table.id, row.id, column.id).value;
    const v = row.values[column.name];
    if (isEmpty(v)) return null;
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (column.type !== "ref" && column.type !== "asset") return displayValue(project, column, v);
    const key = `${column.id}|${v}`;
    if (!names.has(key)) names.set(key, displayValue(project, column, v));
    return names.get(key);
  };
}

function matches(v, { op, value, to }) {
  if (op === "empty") return v === null;
  if (op === "notEmpty") return v !== null;
  if (v === null) return op === "ne";
  if (typeof v === "number") {
    const a = Number(value);
    if (op === "eq") return v === a;
    if (op === "ne") return v !== a;
    if (op === "ge") return v >= a;
    if (op === "le") return v <= a;
    if (op === "between") return v >= a && v <= Number(to);
    return String(v).includes(String(value));
  }
  const s = String(v), t = String(value);
  if (op === "eq") return s === t;
  if (op === "ne") return s !== t;
  if (op === "contains") return s.toLowerCase().includes(t.toLowerCase());
  if (op === "ge") return collator.compare(s, t) >= 0;
  if (op === "le") return collator.compare(s, t) <= 0;
  return collator.compare(s, t) >= 0 && collator.compare(s, String(to)) <= 0;
}

/** → { rows, count, total, notices, message, countText } */
export function applyView(project, tableKey, view = emptyView()) {
  const table = getTable(project, tableKey);
  const byId = new Map(table.columns.map((c) => [c.id, c]));
  const read = reader(project, table);
  const notices = [];
  const alive = (item) => byId.has(item.col) || (notices.push("지워진 칸을 쓰는 조건은 뺐어요"), false);
  const conds = (view.filter?.conds ?? []).filter(alive);
  const every = view.filter?.mode !== "or";
  const needle = (view.search ?? "").trim().toLowerCase();
  let rows = table.rows;
  if (conds.length) {
    rows = rows.filter((r) => conds[every ? "every" : "some"]((c) => matches(read(r, byId.get(c.col)), c)));
  }
  if (needle) {
    rows = rows.filter((r) => table.columns.some((c) => String(read(r, c) ?? "").toLowerCase().includes(needle)));
  }
  const sort = (view.sort ?? []).filter(alive).slice(0, MAX_SORT);
  if (sort.length) {
    const keyed = rows.map((r) => ({ r, k: sort.map((s) => read(r, byId.get(s.col))) }));
    keyed.sort((a, b) => {
      for (let i = 0; i < sort.length; i++) {
        const x = a.k[i], y = b.k[i];
        if (x === y) continue;
        if (x === null) return 1; // 빈칸은 늘 맨 뒤
        if (y === null) return -1;
        const d = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
        if (d) return sort[i].dir === "desc" ? -d : d;
      }
      return 0;
    });
    rows = keyed.map((k) => k.r);
  }
  return {
    rows, count: rows.length, total: table.rows.length, notices: [...new Set(notices)],
    countText: `${rows.length} / ${table.rows.length}줄`,
    ...(!rows.length && table.rows.length && { message: "맞는 줄이 없어요", action: "거르기 풀기" }),
  };
}

export const clearFilter = (view) => ({ ...view, filter: { mode: "and", conds: [] }, search: "" });

export function addCondition(view, cond) {
  if (view.filter.conds.length >= MAX_CONDITIONS) return view;
  return { ...view, filter: { ...view.filter, conds: [...view.filter.conds, cond] } };
}

/** 고르기·참조·켜기/끄기 칸으로 묶기. 묶음마다 수·합·평균. */
export function groupRows(project, tableKey, view, collapsed = []) {
  const table = getTable(project, tableKey);
  const column = table.columns.find((c) => c.id === view.group);
  const { rows } = applyView(project, table.id, view);
  if (!column || !["select", "ref", "bool"].includes(column.type)) return null;
  const read = reader(project, table);
  const numeric = table.columns.filter((c) => ["int", "number", "time", "formula"].includes(c.type));
  const groups = new Map();
  for (const row of rows) {
    const v = read(row, column);
    const key = v === null ? "(없음)" : String(v);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "(없음)") - (b === "(없음)") || collator.compare(a, b))
    .map(([key, list]) => {
      const totals = {};
      for (const c of numeric) {
        const values = list.map((r) => read(r, c)).filter((v) => typeof v === "number");
        if (!values.length) continue;
        const sum = values.reduce((s, v) => s + v, 0);
        totals[c.name] = { sum: Math.round(sum * 1e6) / 1e6, average: Math.round((sum / values.length) * 10) / 10 };
      }
      const folded = collapsed.includes(key);
      return { key, count: list.length, totals, collapsed: folded, rows: folded ? [] : list };
    });
}

// ── A2.5.3 칸 보이기 ─────────────────────────────────────────

/** 화면에 보일 칸: 고정 칸 먼저, 그다음 보기의 차례. 모두 숨기면 첫 칸은 남아요. */
export function shownColumns(table, view) {
  const order = view.order ?? [];
  const rank = (c) => (order.includes(c.id) ? order.indexOf(c.id) : order.length + table.columns.indexOf(c));
  const pinned = view.pinned ?? [];
  const all = [...table.columns].sort((a, b) => rank(a) - rank(b));
  const shown = all.filter((c) => !(view.hidden ?? []).includes(c.id));
  const list = shown.length ? shown : all.slice(0, 1);
  return [...list.filter((c) => pinned.includes(c.id)), ...list.filter((c) => !pinned.includes(c.id))];
}

export function hideColumn(table, view, colId) {
  if (shownColumns(table, view).length <= 1) return view;
  return { ...view, hidden: [...new Set([...view.hidden, colId])] };
}
export const showAll = (view) => ({ ...view, hidden: [] });

export function pinColumn(view, colId) {
  if (view.pinned.includes(colId)) return { ...view, pinned: view.pinned.filter((c) => c !== colId) };
  return view.pinned.length >= MAX_PINNED ? view : { ...view, pinned: [...view.pinned, colId] };
}

export function orderColumn(table, view, colId, toIndex) {
  const order = shownColumns(table, { ...view, hidden: [], pinned: [] }).map((c) => c.id).filter((id) => id !== colId);
  order.splice(toIndex, 0, colId);
  return { ...view, order };
}

export const resizeColumn = (view, colId, px) =>
  ({ ...view, width: { ...view.width, [colId]: Math.round(Math.max(40, Math.min(600, px))) } });

/** 고정 칸이 화면 절반을 넘으면 잠시 풀어요. */
export function effectivePinned(view, screenWidth, defaultWidth = 120) {
  const total = view.pinned.reduce((n, id) => n + (view.width[id] ?? defaultWidth), 0);
  return total > screenWidth / 2 ? [] : view.pinned;
}

// ── A2.5.4 저장한 보기 ───────────────────────────────────────

export function saveView(project, tableKey, name, view, { overwrite = false } = {}) {
  const table = getTable(project, tableKey);
  const title = name.trim().slice(0, 30);
  if (!title || title === "모두") return { ok: false, project, message: "다른 이름을 써요" };
  const exists = table.views.some((v) => v.name === title);
  if (exists && !overwrite) return { ok: false, project, ask: true, message: "이 보기에 덮어쓰기" };
  if (!exists && table.views.length >= MAX_VIEWS) return { ok: false, project, message: `보기는 ${MAX_VIEWS}개까지예요` };
  const saved = { name: title, view: structuredClone(view) };
  const views = exists ? table.views.map((v) => (v.name === title ? saved : v)) : [...table.views, saved];
  return { ok: true, project: putTable(project, { ...table, views }) };
}

export function loadView(project, tableKey, name) {
  if (name === "모두") return emptyView();
  const saved = getTable(project, tableKey).views.find((v) => v.name === name);
  return saved ? { ...emptyView(), ...structuredClone(saved.view) } : null;
}

export function deleteView(project, tableKey, name) {
  const table = getTable(project, tableKey);
  return putTable(project, { ...table, views: table.views.filter((v) => v.name !== name) });
}

/** 저장하지 않은 변화가 있는지(이름 옆 •). */
export const isViewChanged = (project, tableKey, name, view) => !same(loadView(project, tableKey, name), view);

// ── A2.5.5 그래프 ────────────────────────────────────────────

/** type "bar"|"line": cols [칸 id] / "dot": cols [가로, 세로]. 거르기·정렬을 따라가요. */
export function chartData(project, tableKey, view, { type = "bar", cols }) {
  const table = getTable(project, tableKey);
  const columns = cols.map((id) => table.columns.find((c) => c.id === id || c.name === id));
  const need = type === "dot" ? 2 : 1;
  if (columns.length < need || columns.some((c) => !c || !["int", "number", "formula", "time"].includes(c.type))) {
    return { ok: false, message: "숫자 칸을 골라 주세요" };
  }
  const read = reader(project, table);
  const label = table.columns.find((c) => c.name === "이름") ?? table.columns[0];
  const all = applyView(project, table.id, view).rows
    .map((r) => {
      const [a, b] = columns.map((c) => read(r, c));
      const base = { rowId: r.id, label: String(read(r, label) ?? r.id) };
      return type === "dot" ? { ...base, x: a, y: b } : { ...base, value: a };
    })
    .filter((p) => (type === "dot" ? typeof p.x === "number" && typeof p.y === "number" : typeof p.value === "number"));
  const max = type === "dot" ? MAX_POINTS : MAX_BARS;
  return {
    ok: true, type, items: all.slice(0, max),
    ...(all.length > max && { message: `처음 ${max}줄만 그렸어요. 거르기를 써 보세요` }),
  };
}
