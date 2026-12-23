// 기획실 A2.1 데이터 표 — 표 정의·칸 종류·줄·저장 꼴. 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/A-design/A2.1.md
// 프로젝트 = { tables: [표], assets: [{ id, name, kind, folder? }] }
// 표 = { id, name, prefix, nextRow, nextCol, columns, rows: [{ id, values: {칸이름: 값} }],
//        rowRules, views, good, deleted, importMaps }
// 빈칸은 null(또는 키 없음). 함수는 입력을 바꾸지 않고 새 값을 돌려줘요.
import { isCurve, newCurve } from "./curve.js";

export const COLUMN_TYPES = {
  text: "글", longtext: "긴 글", int: "정수", number: "숫자", bool: "켜기/끄기",
  select: "고르기", multiselect: "고르기(여럿)", ref: "참조", reflist: "참조 목록",
  asset: "자산", color: "색", curve: "곡선", position: "위치", time: "시간", textkey: "글 키",
  formula: "계산", group: "묶음",
};
export const MAX_COLUMNS = 200;
export const MAX_ROWS = 50000;
export const MAX_OPTIONS = 100;
export const MAX_TEXT = 200;
export const MAX_GROUP_COLUMNS = 20;
export const MAX_GROUP_ROWS = 100;
export const FRAMES_PER_SECOND = 60;
export const NAME_COLUMN = "이름";

let seq = 0;
export const newId = (head = "t") => `${head}${Date.now().toString(36)}${(seq++).toString(36)}`;

export const isEmpty = (v) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
export const same = (a, b) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export const replaceWhere = (arr, pred, fn) => arr.map((x) => (pred(x) ? fn(x) : x));

export const newProject = (extra = {}) => ({ tables: [], assets: [], ...extra });
export const getTable = (project, key) =>
  project.tables.find((t) => t.id === key) ?? project.tables.find((t) => t.name === key);
export const getCol = (table, key) =>
  table?.columns.find((c) => c.name === key) ?? table?.columns.find((c) => c.id === key);
export const getRow = (table, rowId) => table?.rows.find((r) => r.id === rowId);
export const putTable = (project, table) =>
  ({ ...project, tables: replaceWhere(project.tables, (t) => t.id === table.id, () => table) });
export const nameColumn = (table) =>
  table.columns.find((c) => c.name === NAME_COLUMN) ?? table.columns.find((c) => c.type === "text");
export const rowName = (table, row) => {
  const c = nameColumn(table);
  return (c && row.values[c.name]) || row.id;
};
export const findRowsByName = (table, name) => {
  const c = nameColumn(table);
  return c ? table.rows.filter((r) => r.values[c.name] === name) : [];
};

// ── 이름 ─────────────────────────────────────────────────────

export function columnNameError(table, name, selfId) {
  if (!name) return "칸 이름을 써요";
  if (/\s/.test(name)) return "띄어쓰기 대신 밑줄(_)을 써요";
  if (/^\p{N}/u.test(name)) return "칸 이름은 숫자로 시작할 수 없어요";
  if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(name)) return "칸 이름은 글자·숫자·밑줄만 써요";
  if (name.length > 40) return "칸 이름은 40자까지예요";
  if (name === "id" || table.columns.some((c) => c.name === name && c.id !== selfId)) return "같은 이름의 칸이 있어요";
  return null;
}

/** 겹치면 뒤에 번호를 붙여요: "아이템" → "아이템 2". */
export function freeName(taken, name) {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

// ── 값 ───────────────────────────────────────────────────────

const fail = (message) => ({ ok: false, message });
const good = (value) => ({ ok: true, value });
const round6 = (n) => Math.round(n * 1e6) / 1e6;

export function parseNumber(input) {
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  if (typeof input !== "string") return null;
  let s = input.trim();
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  return /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : null;
}

const asJson = (input) => {
  if (typeof input !== "string") return input;
  try { return JSON.parse(input); } catch { return undefined; }
};
const asList = (input) => (Array.isArray(input) ? input
  : String(input).split(/(?<!\\);/).map((s) => s.replace(/\\;/g, ";")).filter((s) => s !== ""));

function findRef(column, input, project) {
  const target = project && getTable(project, column.refTable);
  if (!target) return null;
  return getRow(target, input)?.id ?? findRowsByName(target, input)[0]?.id ?? null;
}

function findAsset(column, input, project) {
  const fits = (project?.assets ?? []).filter((a) => !column.assetKind || a.kind === column.assetKind);
  return (fits.find((a) => a.id === input) ?? fits.find((a) => a.name === input))?.id ?? null;
}

/**
 * 넣으려는 값을 칸 종류에 맞춰요. { ok, value } 또는 { ok:false, message }.
 * 참조·자산은 id나 이름을 받아 id로 바꿔요(ctx.project 필요).
 */
export function parseValue(column, input, ctx = {}) {
  if (isEmpty(input)) return good(null);
  const { project } = ctx;
  switch (column.type) {
    case "text":
    case "textkey":
    case "longtext": {
      if (typeof input === "object") return fail("글만 넣을 수 있어요");
      const s = String(input);
      if (column.type !== "longtext" && s.length > MAX_TEXT) return fail(`글은 ${MAX_TEXT}자까지예요. 더 길면 '긴 글' 칸을 써요`);
      return good(s);
    }
    case "int": {
      const n = parseNumber(input);
      if (n === null) return fail("숫자만 넣을 수 있어요");
      return Number.isInteger(n) ? good(n) : fail("정수만 넣을 수 있어요(소수점 없이)");
    }
    case "number":
    case "time": {
      const n = parseNumber(input);
      return n === null ? fail("숫자만 넣을 수 있어요") : good(round6(n));
    }
    case "bool": {
      if (typeof input === "boolean") return good(input);
      const s = String(input).trim().toLowerCase();
      if (["true", "1", "켜기", "켜짐"].includes(s)) return good(true);
      if (["false", "0", "끄기", "꺼짐"].includes(s)) return good(false);
      return fail("켜기/끄기만 넣을 수 있어요");
    }
    case "select":
      return column.options.includes(input) ? good(input) : fail("목록에 없는 값이에요");
    case "multiselect": {
      const list = asList(input);
      return list.every((v) => column.options.includes(v)) ? good([...new Set(list)]) : fail("목록에 없는 값이에요");
    }
    case "ref": {
      const id = findRef(column, input, project);
      return id ? good(id) : fail("목록에 없는 값이에요");
    }
    case "reflist": {
      const ids = asList(input).map((v) => findRef(column, v, project));
      return ids.every(Boolean) ? good(ids) : fail("목록에 없는 값이에요");
    }
    case "asset": {
      const id = findAsset(column, input, project);
      return id ? good(id) : fail("자산을 찾을 수 없어요");
    }
    case "color": {
      const s = String(input).trim();
      const short = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
      if (short) return good(`#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase());
      return /^#[0-9a-f]{6}$/i.test(s) ? good(s.toLowerCase()) : fail(`'${column.name}' 칸에 맞는 색이 아니에요`);
    }
    case "position": {
      let v = input;
      if (typeof v === "string") v = v.trim().startsWith("{") ? asJson(v) : v.split(",");
      if (Array.isArray(v)) v = { x: v[0], y: v[1], z: v[2] ?? 0 };
      const [x, y, z] = [v?.x, v?.y, v?.z ?? 0].map(parseNumber);
      return x === null || y === null || z === null ? fail("위치는 x, y, z 숫자로 써요")
        : good({ x: round6(x), y: round6(y), z: round6(z) });
    }
    case "curve": {
      const v = asJson(input);
      return isCurve(v) ? good(v) : fail("곡선이 아니에요");
    }
    case "group": {
      const list = asJson(input);
      if (!Array.isArray(list) || list.length > MAX_GROUP_ROWS) return fail(`묶음은 ${MAX_GROUP_ROWS}줄까지의 작은 표예요`);
      const out = [];
      for (const item of list) {
        const row = {};
        for (const inner of column.columns) {
          const r = parseValue(inner, item?.[inner.name], ctx);
          if (!r.ok) return fail(`${inner.name}: ${r.message}`);
          row[inner.name] = r.value;
        }
        out.push(row);
      }
      return good(out);
    }
    case "formula":
      return fail("계산 칸은 직접 고칠 수 없어요. 식을 바꿔요");
    default:
      return fail(`모르는 칸 종류: ${column.type}`);
  }
}

/** 빈칸을 게임이 읽을 때의 값. */
export function emptyValue(column) {
  switch (column.type) {
    case "text": case "longtext": case "textkey": return "";
    case "int": case "number": case "time": return 0;
    case "bool": return false;
    case "multiselect": case "reflist": case "group": return [];
    default: return null;
  }
}

export function toFrames(column, value) {
  return column.timeUnit === "프레임" ? value : Math.round(value * FRAMES_PER_SECOND);
}

/** 화면·복사·내보내기에 쓰는 글. 참조·자산은 이름으로. */
export function displayValue(project, column, value) {
  if (isEmpty(value)) return "";
  const esc = (s) => String(s).replace(/;/g, "\\;");
  const refName = (id) => {
    const t = getTable(project, column.refTable);
    const row = getRow(t, id);
    return row ? rowName(t, row) : id;
  };
  switch (column.type) {
    case "ref": return refName(value);
    case "reflist": return value.map((v) => esc(refName(v))).join(";");
    case "multiselect": return value.map(esc).join(";");
    case "asset": return project.assets.find((a) => a.id === value)?.name ?? value;
    case "bool": return value ? "TRUE" : "FALSE";
    case "position": return `${value.x},${value.y},${value.z}`;
    case "curve": case "group": return JSON.stringify(value);
    default: return String(value);
  }
}

export const refChoices = (project, column) => {
  const t = getTable(project, column.refTable);
  return t ? t.rows.map((r) => ({ id: r.id, name: rowName(t, r) })) : [];
};
export const assetChoices = (project, column) =>
  project.assets.filter((a) => !column.assetKind || a.kind === column.assetKind);

export const groupSummary = (column, value) => `${column.label || column.name} ${value?.length ?? 0}개`;

// ── A2.1.2 칸 ────────────────────────────────────────────────

function makeColumn(table, def) {
  const column = {
    id: def.id ?? `c${table.nextCol}`, name: def.name, type: def.type ?? "text",
    label: def.label ?? "", unit: def.unit ?? "", desc: (def.desc ?? "").slice(0, 200),
    default: def.default ?? null, rules: def.rules ?? {},
  };
  if (column.type === "select" || column.type === "multiselect") column.options = [...(def.options ?? [])];
  if (column.type === "ref" || column.type === "reflist") column.refTable = def.refTable;
  if (column.type === "asset") column.assetKind = def.assetKind ?? "";
  if (column.type === "time") column.timeUnit = def.timeUnit ?? "초";
  if (column.type === "formula") column.formula = def.formula ?? "";
  if (column.type === "curve" && column.default === null) column.default = def.curve ?? newCurve();
  if (column.type === "group") column.columns = (def.columns ?? []).map((c, i) => makeColumn({ nextCol: i + 1 }, c));
  return column;
}

/** 칸 정의가 맞는지. 틀리면 이유 글. */
export function columnDefError(column, project) {
  if (!COLUMN_TYPES[column.type]) return `모르는 칸 종류: ${column.type}`;
  if (column.options?.length > MAX_OPTIONS) return `고르기 항목은 ${MAX_OPTIONS}개까지예요`;
  if (column.type === "group") {
    if (column.columns.length > MAX_GROUP_COLUMNS) return `묶음 안 칸은 ${MAX_GROUP_COLUMNS}개까지예요`;
    if (column.columns.some((c) => c.type === "group")) return "묶음 칸 안에는 묶음을 넣을 수 없어요";
    if (column.columns.some((c) => c.type === "formula")) return "묶음 칸 안에는 계산 칸을 넣을 수 없어요";
  }
  if (!isEmpty(column.default) && column.type !== "formula") {
    const r = parseValue(column, column.default, { project });
    if (!r.ok) return `기본값이 맞지 않아요: ${r.message}`;
  }
  return null;
}

/** 묶음 안 칸에 고를 수 있는 종류. */
export const innerTypes = () => Object.keys(COLUMN_TYPES).filter((t) => t !== "group" && t !== "formula");

export function addColumn(table, def, { project, at = table.columns.length } = {}) {
  if (table.columns.length >= MAX_COLUMNS) return { ok: false, table, message: `칸은 ${MAX_COLUMNS}개까지예요` };
  const column = makeColumn(table, def);
  const message = columnNameError(table, column.name) ?? columnDefError(column, project);
  if (message) return { ok: false, table, message };
  const columns = [...table.columns.slice(0, at), column, ...table.columns.slice(at)];
  const rows = column.default === null || column.type === "formula" ? table.rows
    : table.rows.map((r) => ({ ...r, values: { ...r.values, [column.name]: column.default } }));
  return { ok: true, column, table: { ...table, columns, rows, nextCol: table.nextCol + 1 } };
}

const renameKey = (obj, from, to) =>
  Object.fromEntries(Object.entries(obj).map(([k, v]) => [k === from ? to : k, v]));

/** 칸 설정 저장(이름·보이는 이름·기본값·단위·설명·항목). 종류는 changeType으로 바꿔요. */
export function updateColumn(table, key, patch, { project } = {}) {
  const old = getCol(table, key);
  const column = { ...old, ...patch, id: old.id, type: old.type };
  if (column.desc) column.desc = column.desc.slice(0, 200);
  const message = columnNameError(table, column.name, old.id) ?? columnDefError(column, project);
  if (message) return { ok: false, table, message };
  let next = { ...table, columns: replaceWhere(table.columns, (c) => c.id === old.id, () => column) };
  if (column.name !== old.name) {
    const move = (values) => renameKey(values, old.name, column.name);
    next.rows = table.rows.map((r) => ({ ...r, values: move(r.values) }));
    next.good = Object.fromEntries(Object.entries(table.good).map(([id, v]) => [id, move(v)]));
    next.importMaps = Object.fromEntries(Object.entries(table.importMaps).map(([file, map]) =>
      [file, Object.fromEntries(Object.entries(map).map(([h, c]) => [h, c === old.name ? column.name : c]))]));
  }
  return { ok: true, table: next, column };
}

export function removeColumn(table, key) {
  const column = getCol(table, key);
  const drop = (values) => Object.fromEntries(Object.entries(values).filter(([k]) => k !== column.name));
  return {
    ...table,
    columns: table.columns.filter((c) => c.id !== column.id),
    rows: table.rows.map((r) => ({ ...r, values: drop(r.values) })),
    good: Object.fromEntries(Object.entries(table.good).map(([id, v]) => [id, drop(v)])),
  };
}

export const headerText = (column) =>
  `${column.label || column.name}${column.unit ? ` (${column.unit})` : ""}`;

// ── 표와 줄 ──────────────────────────────────────────────────

export function createTable(project, name, { prefix, columns = [{ name: NAME_COLUMN, type: "text" }] } = {}) {
  if (!name?.trim() || /[./\\\[\]"']/.test(name)) throw new Error(`표 이름으로 쓸 수 없어요: ${name}`);
  const unique = freeName(project.tables.map((t) => t.name), name.trim());
  let table = {
    id: newId("t"), name: unique, prefix: prefix ?? [...unique][0].toLowerCase(), nextRow: 1, nextCol: 1,
    columns: [], rows: [], rowRules: [], views: [], good: {}, deleted: [], importMaps: {},
  };
  for (const def of columns) {
    const r = addColumn(table, def, { project });
    if (!r.ok) throw new Error(r.message);
    table = r.table;
  }
  return { project: { ...project, tables: [...project.tables, table] }, table };
}

export const fileName = (table) => `data/${table.name}.json`;

/** 이 표를 가리키는 칸들(표를 지우기 전에 보여 줘요). */
export const columnsPointingAt = (project, tableId) => project.tables.flatMap((t) =>
  t.columns.filter((c) => c.refTable === tableId && t.id !== tableId).map((c) => ({ table: t.name, column: c.name })));

const nextRowId = (table, n) => `${table.prefix}${String(n).padStart(2, "0")}`;

/**
 * 여러 줄을 한 번에 넣어요(기본값 채움). list = [{ values, id? }] — values는 칸 종류에 맞는 값.
 * id는 비어 있고 지운 번호가 아니면 그대로 쓰고, 아니면 새로 정해요.
 */
export function appendRows(table, list, at = table.rows.length) {
  if (table.rows.length + list.length > MAX_ROWS) return { ok: false, table, rows: [], message: "줄은 5만 개까지예요" };
  let n = table.nextRow;
  const used = new Set([...table.rows.map((r) => r.id), ...table.deleted.map((d) => d.row.id)]);
  const defaults = {};
  for (const c of table.columns) if (c.type !== "formula" && c.default !== null) defaults[c.name] = c.default;
  const made = list.map(({ values = {}, id }) => {
    if (!id || used.has(id)) {
      while (used.has(nextRowId(table, n))) n++;
      id = nextRowId(table, n++);
    } else if (id.startsWith(table.prefix) && /^\d+$/.test(id.slice(table.prefix.length))) {
      n = Math.max(n, Number(id.slice(table.prefix.length)) + 1);
    }
    used.add(id);
    return { id, values: { ...defaults, ...values } };
  });
  const rows = [...table.rows.slice(0, at), ...made, ...table.rows.slice(at)];
  return { ok: true, rows: made, table: { ...table, rows, nextRow: n } };
}

export function insertRow(table, values = {}, at = table.rows.length) {
  const r = appendRows(table, [{ values }], at);
  return { ok: r.ok, table: r.table, row: r.rows[0], message: r.message };
}

/** 이름이 같은 줄들(코드에서 이름으로 찾을 수 없어요). */
export function duplicateNames(table) {
  const seen = new Map();
  for (const r of table.rows) {
    const c = nameColumn(table);
    const name = c && r.values[c.name];
    if (name) seen.set(name, [...(seen.get(name) ?? []), r.id]);
  }
  return [...seen.entries()].filter(([, ids]) => ids.length > 1).map(([name, ids]) =>
    ({ name, ids, message: `이름이 같은 줄이 ${ids.length}개 있어요. 코드에서 찾을 수 없어요` }));
}

// ── A2.1.4 칸 종류 바꾸기 ────────────────────────────────────

function convert(project, from, to, value) {
  if (isEmpty(value)) return { kind: "same", value: null };
  let input = value;
  if (to.type === "text" || to.type === "longtext") input = displayValue(project, from, value);
  else if (to.type === "int" && parseNumber(value) !== null) input = Math.round(parseNumber(value));
  else if (to.type === "number" || to.type === "int") input = typeof value === "boolean" ? undefined : value;
  else if (to.type === "select" && ["text", "longtext"].includes(from.type)) input = value;
  else if (to.type !== from.type) return { kind: "broken", value: null };
  if (input === undefined) return { kind: "broken", value: null };
  const r = parseValue(to, input, { project });
  if (!r.ok) return { kind: "broken", value: null };
  const kept = same(r.value, value) || displayValue(project, from, value) === displayValue(project, to, r.value);
  return { kind: kept ? "same" : "changed", value: r.value };
}

function retyped(project, table, key, type, extra) {
  const old = getCol(table, key);
  let options = extra.options;
  if (type === "select" && !options) {
    options = [...new Set(table.rows.map((r) => r.values[old.name]).filter((v) => !isEmpty(v)).map(String))];
  }
  const column = makeColumn(table, {
    id: old.id, name: old.name, label: old.label, unit: old.unit, desc: old.desc, ...extra, options, type,
  });
  if (!isEmpty(old.default)) {
    const d = convert(project, old, column, old.default);
    if (d.kind !== "broken") column.default = d.value;
  }
  return { old, column };
}

/** 바꾸기 전 미리보기: 그대로·바뀜·깨짐 수와 바뀌는 줄 20개까지. */
export function previewTypeChange(project, tableKey, key, type, extra = {}) {
  const table = getTable(project, tableKey);
  const { old, column } = retyped(project, table, key, type, extra);
  if (column.options?.length > MAX_OPTIONS) return { ok: false, message: `고르기 항목은 ${MAX_OPTIONS}개까지예요` };
  const counts = { same: 0, changed: 0, broken: 0 };
  const samples = [];
  const values = table.rows.map((r) => {
    const c = convert(project, old, column, r.values[old.name]);
    counts[c.kind]++;
    if (c.kind !== "same" && samples.length < 20) {
      samples.push({ rowId: r.id, name: rowName(table, r), from: r.values[old.name], to: c.value });
    }
    return c.value;
  });
  return {
    ok: true, ...counts, samples, column, values,
    message: `그대로 ${counts.same}줄 · 바뀜 ${counts.changed}줄 · 깨짐 ${counts.broken}줄`,
    button: counts.broken ? "빈칸으로 바꾸기" : "바꾸기",
  };
}

export function changeType(project, tableKey, key, type, extra = {}) {
  const table = getTable(project, tableKey);
  const p = previewTypeChange(project, tableKey, key, type, extra);
  const message = p.ok ? columnDefError(p.column, project) : p.message;
  if (message) return { ok: false, project, message };
  const rows = table.rows.map((r, i) => ({ ...r, values: { ...r.values, [p.column.name]: p.values[i] } }));
  const columns = replaceWhere(table.columns, (c) => c.id === p.column.id, () => p.column);
  const good = Object.fromEntries(Object.entries(table.good).map(([id, v]) =>
    [id, Object.fromEntries(Object.entries(v).filter(([k]) => k !== p.column.name))]));
  return { ok: true, project: putTable(project, { ...table, columns, rows, good }) };
}

// ── 저장 꼴: 표 하나 = JSON 하나(정의와 값을 함께) ───────────

export const tableToJSON = (table) => `${JSON.stringify({ format: 1, ...table }, null, 2)}\n`;

export function tableFromJSON(text) {
  const { format, ...table } = JSON.parse(text);
  if (format !== 1 || !table.name || !Array.isArray(table.columns) || !Array.isArray(table.rows)) {
    throw new Error("표 파일이 아니에요");
  }
  return { rowRules: [], views: [], good: {}, deleted: [], importMaps: {}, ...table };
}
