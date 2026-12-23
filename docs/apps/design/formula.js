// 기획실 A2.3 계산 칸 — 간단한 식(사칙연산·비교·정해진 함수·참조·곡선 읽기)과 순환 막기.
// 나뭇가지: design/plan/branches/A-design/A2.3.md
// 저장하는 식은 이름 대신 id(#c1, #t1.#w01.#c2)라 이름을 바꿔도 이어져요. 계산 결과는 저장하지 않아요.
import { getTable, getCol, getRow, findRowsByName, rowName, nameColumn, isEmpty } from "./tables.js";
import { curveValue } from "./curve.js";

export const MAX_FORMULA = 500;
export const MAX_FOLLOW = 3;
export const FUNCTIONS = {
  "만약": [3, 3], "작은값": [1, 99], "큰값": [1, 99], "반올림": [1, 2], "내림": [1, 1], "올림": [1, 1],
  "사이": [3, 3], "합": [1, 1], "개수": [1, 1],
};

class FormulaError extends Error {}
const bad = (message) => { throw new FormulaError(message); };

const TOKEN = /(\s+)|(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*")|(#[\p{L}\p{N}_]+)|([\p{L}_][\p{L}\p{N}_]*)|(<=|>=|==|!=|<>|≤|≥|×|÷|[-+*/(),.<>=])/uy;
const OP_ALIAS = { "≤": "<=", "≥": ">=", "×": "*", "÷": "/", "=": "==", "<>": "!=" };

function tokenize(text) {
  const tokens = [];
  let at = 0, space = "";
  while (at < text.length) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(text);
    if (!m) bad(`읽을 수 없는 글자가 있어요: ${text[at]}`);
    at = TOKEN.lastIndex;
    if (m[1]) { space = m[1]; continue; }
    const kind = m[2] ? "num" : m[3] ? "str" : m[4] ? "id" : m[5] ? "name" : "op";
    tokens.push({ kind, raw: m[0], space, op: kind === "op" ? OP_ALIAS[m[0]] ?? m[0] : null });
    space = "";
  }
  return tokens;
}

const BINARY = [["==", "!=", "<", "<=", ">", ">="], ["+", "-"], ["*", "/"]];

function parse(tokens) {
  let i = 0;
  const peek = () => tokens[i]?.op;
  const expect = (op, message) => (peek() === op ? i++ : bad(message));
  const binary = (level) => {
    if (level === BINARY.length) return unary();
    let a = binary(level + 1);
    while (BINARY[level].includes(peek())) {
      const op = tokens[i++].op;
      a = { k: "bin", op, a, b: binary(level + 1) };
    }
    return a;
  };
  const unary = () => {
    if (peek() === "-") { i++; return { k: "neg", a: unary() }; }
    return primary();
  };
  const primary = () => {
    const t = tokens[i];
    if (!t) bad("식이 끝나지 않았어요");
    if (t.kind === "num") { i++; return { k: "num", value: Number(t.raw) }; }
    if (t.kind === "str" && tokens[i + 1]?.op !== ".") { i++; return { k: "str", value: JSON.parse(t.raw) }; }
    if (t.op === "(") {
      i++;
      const inner = binary(0);
      expect(")", "괄호가 닫히지 않았어요");
      return inner;
    }
    if (t.kind === "op") bad(`여기에 '${t.raw}'은(는) 올 수 없어요`);
    if (t.kind === "name" && tokens[i + 1]?.op === "(" && t.raw in FUNCTIONS) {
      i += 2;
      const args = [];
      if (peek() !== ")") {
        args.push(binary(0));
        while (peek() === ",") { i++; args.push(binary(0)); }
      }
      expect(")", "괄호가 닫히지 않았어요");
      const [min, max] = FUNCTIONS[t.raw];
      if (args.length < min || args.length > max) bad(`'${t.raw}'에 넣는 수가 맞지 않아요`);
      return { k: "call", name: t.raw, args };
    }
    const segs = [i++];
    while (peek() === ".") {
      i++;
      const s = tokens[i];
      if (!s || s.kind === "op") bad("'.' 뒤에 이름을 써요");
      segs.push(i++);
    }
    const ref = { k: "ref", segs };
    if (peek() === "(") {
      i++;
      const arg = binary(0);
      expect(")", "괄호가 닫히지 않았어요");
      return { k: "curve", ref, arg };
    }
    return ref;
  };
  const ast = binary(0);
  if (i < tokens.length) bad(peek() === ")" ? "괄호가 맞지 않아요" : `'${tokens[i].raw}' 앞에 기호가 빠졌어요`);
  return ast;
}

function walk(node, visit) {
  visit(node);
  if (node.k === "bin") { walk(node.a, visit); walk(node.b, visit); }
  if (node.k === "neg") walk(node.a, visit);
  if (node.k === "call") node.args.forEach((a) => walk(a, visit));
  if (node.k === "curve") { walk(node.ref, visit); walk(node.arg, visit); }
}

/** 비슷한 이름(글자 거리 2 이하) 가운데 가장 가까운 것. */
export function similarName(name, names) {
  const distance = (a, b) => {
    const s = [...a], t = [...b];
    let prev = t.map((_, j) => j + 1);
    prev.unshift(0);
    s.forEach((ch, i) => {
      const next = [i + 1];
      t.forEach((c, j) => next.push(Math.min(next[j] + 1, prev[j + 1] + 1, prev[j] + (ch === c ? 0 : 1))));
      prev = next;
    });
    return prev[t.length];
  };
  let best = null, score = 3;
  for (const n of names) {
    const d = distance(name, n);
    if (d < score && d < Math.max(2, [...name].length)) { best = n; score = d; }
  }
  return best;
}

export function missingColumnMessage(name, table) {
  const hint = similarName(name, table.columns.map((c) => c.name));
  return `'${name}' 칸이 없어요${hint ? ` — '${hint}'인가요?` : ""}`;
}

const segText = (t) => (t.kind === "str" ? JSON.parse(t.raw) : t.kind === "id" ? t.raw.slice(1) : t.raw);

/** ref의 조각들을 실제 표·줄·칸으로. 돌려주는 값: { abs, table, row, cols: [{table, column}] } */
function resolveRef(project, table, tokens, segs) {
  const find = (t, tok) => (tok.kind === "id" ? t.columns.find((c) => c.id === segText(tok)) : t.columns.find((c) => c.name === segText(tok)));
  const first = tokens[segs[0]];
  let cur = table, rest = segs, abs = null;
  if (!find(table, first)) {
    const other = first.kind === "id" ? project.tables.find((t) => t.id === segText(first))
      : project.tables.find((t) => t.name === segText(first));
    if (!other) {
      if (first.kind === "id") bad("지운 칸을 쓰고 있어요");
      bad(segs.length === 3 ? `'${segText(first)}' 표가 없어요` : missingColumnMessage(segText(first), table));
    }
    if (segs.length < 3) bad(`다른 표는 ${other.name}.줄.칸 꼴로 읽어요`);
    const rt = tokens[segs[1]];
    const row = rt.kind === "id" ? getRow(other, segText(rt))
      : findRowsByName(other, segText(rt))[0] ?? getRow(other, segText(rt));
    if (!row) bad(rt.kind === "id" ? "지운 줄을 쓰고 있어요" : `'${segText(rt)}' 줄이 없어요`);
    abs = { table: other, row };
    cur = other;
    rest = segs.slice(2);
  }
  if (rest.length - 1 > MAX_FOLLOW) bad(`따라가기는 ${MAX_FOLLOW}단계까지예요`);
  const cols = [];
  rest.forEach((s, i) => {
    const column = find(cur, tokens[s]);
    if (!column) bad(tokens[s].kind === "id" ? "지운 칸을 쓰고 있어요" : missingColumnMessage(segText(tokens[s]), cur));
    cols.push({ table: cur, column, token: s });
    if (i < rest.length - 1) {
      if (column.type !== "ref" && column.type !== "reflist") bad(`'${column.name}'은(는) 참조 칸이 아니에요`);
      cur = getTable(project, column.refTable);
      if (!cur) bad("가리키는 표가 없어요");
    }
  });
  return { abs, cols, segs };
}

const isList = (r) => r.cols.some((c, i) => c.column.type === "reflist" && i < r.cols.length - 1)
  || r.cols[r.cols.length - 1].column.type === "reflist";

const TYPE_OF = { int: "num", number: "num", time: "num", bool: "bool", ref: "ref", reflist: "list" };

function inferType(project, table, tokens, ast, seen) {
  const type = (n) => inferType(project, table, tokens, n, seen);
  const num = (n) => {
    const t = type(n);
    if (t !== "num" && t !== "any") bad(t === "list" ? "목록이에요. 합( )을 써요" : "숫자가 아닌 것은 계산할 수 없어요");
  };
  const colType = (t, column) => {
    if (column.type !== "formula") return TYPE_OF[column.type] ?? "text";
    const key = `${t.id}.${column.id}`;
    if (seen.has(key) || !column.formula) return "any";
    try {
      const tk = tokenize(column.formula);
      return inferType(project, t, tk, parse(tk), new Set([...seen, key]));
    } catch { return "any"; }
  };
  switch (ast.k) {
    case "num": return "num";
    case "str": return "text";
    case "neg": num(ast.a); return "num";
    case "ref": {
      const r = resolveRef(project, table, tokens, ast.segs);
      const last = r.cols[r.cols.length - 1];
      return isList(r) ? "list" : colType(last.table, last.column);
    }
    case "curve": {
      const r = resolveRef(project, table, tokens, ast.ref.segs);
      if (r.cols[r.cols.length - 1].column.type !== "curve") bad("곡선 칸만 ( )로 읽을 수 있어요");
      num(ast.arg);
      return "num";
    }
    case "bin": {
      if (["+", "-", "*", "/"].includes(ast.op)) { num(ast.a); num(ast.b); return "num"; }
      const a = type(ast.a), b = type(ast.b);
      if (a === "list" || b === "list") bad("목록이에요. 합( )을 써요");
      if (!["==", "!="].includes(ast.op)) { num(ast.a); num(ast.b); }
      return "bool";
    }
    case "call": {
      if (ast.name === "만약") {
        const c = type(ast.args[0]);
        if (c !== "bool" && c !== "any") bad("만약의 첫 자리는 참/거짓이어야 해요");
        const a = type(ast.args[1]), b = type(ast.args[2]);
        return a === b ? a : "any";
      }
      if (ast.name === "합" || ast.name === "개수") {
        const t = type(ast.args[0]);
        if (t !== "list") bad(`'${ast.name}'은(는) 참조 목록에 써요`);
        return "num";
      }
      ast.args.forEach(num);
      return "num";
    }
    default: return "any";
  }
}

/**
 * 사람이 쓴 식(이름) → 저장할 식(id). { ok, stored, type } 또는 { ok:false, message }.
 */
export function compileFormula(project, tableKey, text) {
  const table = getTable(project, tableKey);
  try {
    if (text.length > MAX_FORMULA) bad(`식은 ${MAX_FORMULA}자까지예요`);
    const tokens = tokenize(text);
    const ast = parse(tokens);
    const type = inferType(project, table, tokens, ast, new Set());
    const ids = tokens.map((t) => t.raw);
    walk(ast, (n) => {
      if (n.k !== "ref") return;
      const r = resolveRef(project, table, tokens, n.segs);
      if (r.abs) { ids[n.segs[0]] = `#${r.abs.table.id}`; ids[n.segs[1]] = `#${r.abs.row.id}`; }
      for (const c of r.cols) ids[c.token] = `#${c.column.id}`;
    });
    return { ok: true, type, stored: tokens.map((t, i) => t.space + ids[i]).join("") };
  } catch (e) {
    if (e instanceof FormulaError) return { ok: false, message: e.message };
    throw e;
  }
}

/** 저장한 식(id) → 지금 이름으로 보여 주는 식. */
export function formulaText(project, tableKey, stored) {
  const table = getTable(project, tableKey);
  const tokens = tokenize(stored);
  const out = tokens.map((t) => t.raw);
  const quote = (s) => (/^[\p{L}_][\p{L}\p{N}_]*$/u.test(s) ? s : JSON.stringify(s));
  walk(parse(tokens), (n) => {
    if (n.k !== "ref") return;
    try {
      const r = resolveRef(project, table, tokens, n.segs);
      if (r.abs) { out[n.segs[0]] = quote(r.abs.table.name); out[n.segs[1]] = quote(rowName(r.abs.table, r.abs.row)); }
      for (const c of r.cols) out[c.token] = c.column.name;
    } catch { for (const s of n.segs) if (tokens[s].kind === "id") out[s] = "(지운_것)"; }
  });
  return tokens.map((t, i) => t.space + out[i]).join("");
}

/** 식이 읽는 칸들: [{ tableId, colId }] */
export function formulaUses(project, tableKey, stored) {
  const table = getTable(project, tableKey);
  const uses = [];
  try {
    const tokens = tokenize(stored);
    walk(parse(tokens), (n) => {
      if (n.k !== "ref") return;
      try {
        const r = resolveRef(project, table, tokens, n.segs);
        for (const c of r.cols) uses.push({ tableId: c.table.id, colId: c.column.id });
        if (r.abs) uses.push({ tableId: r.abs.table.id, colId: nameColumn(r.abs.table)?.id, rowId: r.abs.row.id });
      } catch { /* 지운 칸 */ }
    });
  } catch { /* 틀린 식 */ }
  return uses;
}

/** 다른 표까지 따라가며 고리를 찾아요. { cycles: [{ keys, path, message }], blocked: Set("표.칸") } */
export function findCycles(project) {
  const graph = new Map(), label = new Map();
  for (const t of project.tables) {
    for (const c of t.columns) {
      if (c.type === "formula") { graph.set(`${t.id}.${c.id}`, []); label.set(`${t.id}.${c.id}`, c.name); }
    }
  }
  for (const t of project.tables) {
    for (const c of t.columns) {
      if (c.type !== "formula") continue;
      graph.set(`${t.id}.${c.id}`, [...new Set(formulaUses(project, t.id, c.formula)
        .map((u) => `${u.tableId}.${u.colId}`).filter((k) => graph.has(k)))]);
    }
  }
  const cycles = [], state = new Map(), stack = [], blocked = new Set();
  const visit = (key) => {
    if (state.get(key) === "done") return blocked.has(key);
    if (state.get(key) === "open") {
      const keys = stack.slice(stack.indexOf(key));
      keys.forEach((k) => blocked.add(k));
      const path = [...keys, key].map((k) => label.get(k));
      cycles.push({ keys, path, message: `서로 계산하고 있어요: ${path.join(" → ")}` });
      return true;
    }
    state.set(key, "open");
    stack.push(key);
    for (const next of graph.get(key)) if (visit(next)) blocked.add(key);
    stack.pop();
    state.set(key, "done");
    return blocked.has(key);
  };
  for (const key of graph.keys()) visit(key);
  return { cycles, blocked };
}

const EMPTY = Symbol("빈칸");
class Stop { constructor(code) { this.code = code; } }

/**
 * 계산기. get(표, 줄id, 칸) → { value } | { value: null, error: "÷0"|"cycle"|"ref"|"formula" }
 * 필요한 칸만 계산하고 기억해요. 빈칸을 읽으면 결과도 빈칸.
 */
export function createCalc(project) {
  const { cycles, blocked } = findCycles(project);
  const rows = new Map(), parsed = new Map(), memo = new Map();
  const rowOf = (table, id) => {
    let m = rows.get(table.id);
    if (!m) rows.set(table.id, (m = new Map(table.rows.map((r) => [r.id, r]))));
    return m.get(id);
  };
  // 같은 식은 한 번만 읽고 참조도 한 번만 찾아요(5천 줄 표에서도 빠르게).
  const prepare = (table, stored) => {
    const key = `${table.id}\n${stored}`;
    let p = parsed.get(key);
    if (!p) {
      try {
        const tokens = tokenize(stored);
        const ast = parse(tokens);
        walk(ast, (n) => { if (n.k === "ref") n.r = resolveRef(project, table, tokens, n.segs); });
        p = { ast };
      } catch (e) {
        if (!(e instanceof FormulaError)) throw e;
        p = { error: e.message };
      }
      parsed.set(key, p);
    }
    return p;
  };

  const cell = (table, row, column) => {
    if (column.type !== "formula") {
      const v = row.values[column.name];
      return isEmpty(v) ? EMPTY : v;
    }
    if (blocked.has(`${table.id}.${column.id}`)) throw new Stop("cycle");
    const key = `${table.id}.${row.id}.${column.id}`;
    let m = memo.get(key);
    if (m === undefined) {
      try { m = { v: run(table, row, column.formula) }; } catch (e) {
        if (!(e instanceof Stop)) throw e;
        m = { stop: e };
      }
      memo.set(key, m);
    }
    if (m.stop) throw m.stop;
    return m.v;
  };

  const read = (node, row) => {
    const { abs, cols } = node.r;
    let current = [abs ? rowOf(abs.table, abs.row.id) : row];
    let listed = false;
    for (let i = 0; i < cols.length - 1; i++) {
      const { column } = cols[i];
      const nextTable = cols[i + 1].table;
      const next = [];
      for (const r of current) {
        const v = cell(cols[i].table, r, column);
        if (v === EMPTY) continue;
        for (const id of [v].flat()) {
          const target = rowOf(nextTable, id);
          if (!target) throw new Stop("ref");
          next.push(target);
        }
      }
      listed ||= column.type === "reflist";
      current = next;
    }
    const last = cols[cols.length - 1];
    if (listed) return current.map((r) => cell(last.table, r, last.column)).filter((v) => v !== EMPTY);
    if (!current.length) return EMPTY;
    const v = cell(last.table, current[0], last.column);
    return last.column.type === "reflist" && v === EMPTY ? [] : v;
  };

  const evaluate = (n, table, row) => {
    const ev = (x) => evaluate(x, table, row);
    switch (n.k) {
      case "num": case "str": return n.value;
      case "ref": return read(n, row);
      case "neg": { const a = ev(n.a); return a === EMPTY ? EMPTY : -a; }
      case "curve": {
        const curve = read(n.ref, row), x = ev(n.arg);
        return curve === EMPTY || x === EMPTY ? EMPTY : curveValue(curve, x);
      }
      case "bin": {
        const a = ev(n.a), b = ev(n.b);
        if (a === EMPTY || b === EMPTY) return EMPTY;
        switch (n.op) {
          case "+": return a + b;
          case "-": return a - b;
          case "*": return a * b;
          case "/": if (b === 0) throw new Stop("÷0"); return a / b;
          case "==": return a === b;
          case "!=": return a !== b;
          case "<": return a < b;
          case "<=": return a <= b;
          case ">": return a > b;
          default: return a >= b;
        }
      }
      case "call": {
        if (n.name === "만약") {
          const c = ev(n.args[0]);
          return c === EMPTY ? EMPTY : ev(n.args[c ? 1 : 2]);
        }
        const args = n.args.map(ev);
        if (n.name === "개수") return args[0] === EMPTY ? 0 : args[0].length;
        if (n.name === "합") return args[0] === EMPTY ? 0 : args[0].reduce((s, v) => s + v, 0);
        if (args.includes(EMPTY)) return EMPTY;
        const [x, y, z] = args;
        switch (n.name) {
          case "작은값": return Math.min(...args);
          case "큰값": return Math.max(...args);
          case "반올림": { const k = 10 ** (y ?? 0); return Math.round(x * k) / k; }
          case "내림": return Math.floor(x);
          case "올림": return Math.ceil(x);
          default: return Math.min(Math.max(x, y), z);
        }
      }
      default: return EMPTY;
    }
  };

  const run = (table, row, stored) => {
    if (!stored) return EMPTY;
    const p = prepare(table, stored);
    if (p.error) throw new Stop("formula");
    const v = evaluate(p.ast, table, row);
    return typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v;
  };

  const wrap = (fn) => {
    try {
      const v = fn();
      return { value: v === EMPTY ? null : v };
    } catch (e) {
      if (e instanceof Stop) return { value: null, error: e.code };
      throw e;
    }
  };

  return {
    cycles,
    blocked,
    get(tableKey, rowId, colKey) {
      const table = getTable(project, tableKey);
      return wrap(() => cell(table, rowOf(table, rowId), getCol(table, colKey)));
    },
    /** 줄 규칙처럼 저장한 식 하나를 그 줄에서 계산해요. */
    run(tableKey, rowId, stored) {
      const table = getTable(project, tableKey);
      return wrap(() => run(table, rowOf(table, rowId), stored));
    },
  };
}
