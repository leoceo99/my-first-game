// 기획실 A3 블록의 값 칸 식 — A2.3 계산 칸과 같은 꼴 + 무작위(a, b), 값 이름, 표[줄].칸.
// 나뭇가지: design/plan/branches/A-design/A3.1.md(A3.1.4), A3.4.md(A3.4.3)
// 저장할 때는 이름 대신 id(#v1, #t1[#w01].#c2)라서 이름을 바꿔도 이어져요. 화면 없이 도는 바탕 로직.

export const EXPR_FUNCTIONS = {
  "만약": [3, 3], "작은값": [1, 99], "큰값": [1, 99], "반올림": [1, 2], "내림": [1, 1], "올림": [1, 1],
  "사이": [3, 3], "개수": [1, 1], "합": [1, 1], "무작위": [2, 2],
};
export const OBJECT_FIELDS = ["x", "y"]; // 물체의 자리 (Actor.pos)

class ExprError extends Error {}
const bad = (message) => { throw new ExprError(message); };

const TOKEN = /(\s+)|(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*")|(#[\p{L}\p{N}_]+)|([\p{L}_][\p{L}\p{N}_]*)|(<=|>=|==|!=|<>|≤|≥|≠|×|÷|[-+*/(),.<>=[\]])/uy;
const OP_ALIAS = { "≤": "<=", "≥": ">=", "≠": "!=", "×": "*", "÷": "/", "=": "==", "<>": "!=" };
const BINARY = [["==", "!=", "<", "<=", ">", ">="], ["+", "-"], ["*", "/"]];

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

const unquote = (t) => (t.kind === "str" ? JSON.parse(t.raw) : t.raw);

/**
 * 범위(scope) = { variables: [값 정의], params?: [{name, kind}], tables?: [표] }
 * 돌려주는 값: { ast, tokens, ids(저장할 때 바꿔 쓸 조각) }
 */
function parse(scope, text) {
  const tokens = tokenize(text);
  const ids = tokens.map((t) => t.raw);
  const variables = scope.variables ?? [], params = scope.params ?? [], tables = scope.tables ?? [];
  let i = 0;
  const peek = () => tokens[i]?.op;
  const expect = (op, message) => (peek() === op ? i++ : bad(message));

  const findVar = (tok, object) => {
    if (tok.kind === "id") return variables.find((v) => v.id === tok.raw.slice(1)) ?? null;
    const same = variables.filter((v) => v.name === tok.raw);
    if (object) return same.find((v) => v.scope === "object") ?? null;
    return same.find((v) => v.scope !== "object") ?? same[0] ?? null;
  };
  const varRef = (at, of, object) => {
    const tok = tokens[at];
    const v = findVar(tok, object);
    if (!v) {
      if (tok.kind === "id") return { k: "missing", id: tok.raw.slice(1) };
      bad(`'${tok.raw}' 값이 없어요`);
    }
    ids[at] = `#${v.id}`;
    return { k: "var", id: v.id, of: v.scope === "object" ? of ?? "나" : null };
  };

  const tableRef = () => {
    const tt = tokens[i];
    const table = tables.find((t) => (tt.kind === "id" ? t.id === tt.raw.slice(1) : t.name === tt.raw));
    if (!table) bad(tt.kind === "id" ? "지운 표를 쓰고 있어요" : `'${tt.raw}' 표가 없어요`);
    ids[i] = `#${table.id}`;
    i += 2; // 표 이름과 [
    const rt = tokens[i];
    if (!rt) bad("줄을 골라요");
    let row;
    const nameCol = table.columns.find((c) => c.name === "이름") ?? table.columns.find((c) => c.type === "text");
    const byName = (s) => table.rows.find((r) => r.id === s || r.values[nameCol?.name] === s);
    const found = rt.kind === "id" ? table.rows.find((r) => r.id === rt.raw.slice(1))
      : rt.kind !== "op" && tokens[i + 1]?.op === "]" ? byName(unquote(rt)) : null;
    if (found) {
      ids[i] = `#${found.id}`;
      row = { rowId: found.id };
      i++;
    } else if (rt.kind === "name" && findVar(rt) || rt.kind === "id") {
      // 값(글)으로 줄 고르기
      const expr = binary(0);
      row = { expr };
    } else bad(`'${unquote(rt)}' 줄이 없어요`);
    expect("]", "']'가 없어요");
    expect(".", "칸 이름을 써요");
    const ct = tokens[i];
    const col = ct && table.columns.find((c) => (ct.kind === "id" ? c.id === ct.raw.slice(1) : c.name === ct.raw));
    if (!col) bad(ct?.kind === "id" ? "지운 칸을 쓰고 있어요" : `'${ct?.raw ?? ""}' 칸이 없어요`);
    ids[i++] = `#${col.id}`;
    return { k: "table", tableId: table.id, row, colId: col.id, colType: col.type };
  };

  const primary = () => {
    const t = tokens[i];
    if (!t) bad("식이 끝나지 않았어요");
    if (t.kind === "num") { i++; return { k: "num", value: Number(t.raw) }; }
    if (t.kind === "str") { i++; return { k: "str", value: JSON.parse(t.raw) }; }
    if (t.op === "(") {
      i++;
      const inner = binary(0);
      expect(")", "괄호가 닫히지 않았어요");
      return inner;
    }
    if (t.kind === "op") bad(`여기에 '${t.raw}'은(는) 올 수 없어요`);
    if (t.kind === "name" && (t.raw === "참" || t.raw === "거짓") && !findVar(t)) { i++; return { k: "bool", value: t.raw === "참" }; }
    if (t.kind === "name" && tokens[i + 1]?.op === "(" && t.raw in EXPR_FUNCTIONS) {
      i += 2;
      const args = [];
      if (peek() !== ")") {
        args.push(binary(0));
        while (peek() === ",") { i++; args.push(binary(0)); }
      }
      expect(")", "괄호가 닫히지 않았어요");
      const [min, max] = EXPR_FUNCTIONS[t.raw];
      if (args.length < min || args.length > max) bad(`'${t.raw}'에 넣는 수가 맞지 않아요`);
      return { k: "call", name: t.raw, args };
    }
    if (tokens[i + 1]?.op === "[") return tableRef();
    const param = params.find((p) => p.name === t.raw);
    const isObjectWord = t.raw === "나" || t.raw === "상대" || param?.kind === "object";
    if (isObjectWord && tokens[i + 1]?.op === ".") {
      const of = t.raw;
      i += 2;
      const f = tokens[i];
      if (!f || f.kind === "op") bad("'.' 뒤에 이름을 써요");
      const at = i++;
      if (OBJECT_FIELDS.includes(f.raw) && !findVar(f, true)) return { k: "field", of, field: f.raw };
      return varRef(at, of, true);
    }
    if (param) { i++; return { k: "param", name: param.name, kind: param.kind }; }
    if (t.raw === "나" || t.raw === "상대") { i++; return { k: "object", of: t.raw }; }
    return varRef(i++, null, false);
  };
  const unary = () => {
    if (peek() === "-") { i++; return { k: "neg", a: unary() }; }
    return primary();
  };
  const binary = (level) => {
    if (level === BINARY.length) return unary();
    let a = binary(level + 1);
    while (BINARY[level].includes(peek())) {
      const op = tokens[i++].op;
      a = { k: "bin", op, a, b: binary(level + 1) };
    }
    return a;
  };

  const ast = binary(0);
  if (i < tokens.length) bad(peek() === ")" ? "괄호가 맞지 않아요" : `'${tokens[i].raw}' 앞에 기호가 빠졌어요`);
  return { ast, tokens, ids };
}

const VALUE_KIND = { int: "number", number: "number", time: "number", text: "text", bool: "bool", object: "object", list: "list" };

export function exprType(scope, ast) {
  const type = (n) => exprType(scope, n);
  switch (ast.k) {
    case "num": case "field": case "neg": return "number";
    case "str": return "text";
    case "bool": return "bool";
    case "object": return "object";
    case "param": return ast.kind === "int" ? "number" : VALUE_KIND[ast.kind] ?? "any";
    case "var": return VALUE_KIND[scope.variables.find((v) => v.id === ast.id)?.type] ?? "any";
    case "table": return VALUE_KIND[ast.colType] ?? "any";
    case "bin": return ["+", "-", "*", "/"].includes(ast.op) ? "number" : "bool";
    case "call": return ast.name === "만약" ? (type(ast.args[1]) === type(ast.args[2]) ? type(ast.args[1]) : "any") : "number";
    default: return "any";
  }
}

function checkTypes(scope, ast) {
  const num = (n) => {
    const t = exprType(scope, n);
    if (t !== "number" && t !== "any") bad("숫자가 아닌 것은 계산할 수 없어요");
  };
  if (ast.k === "neg") num(ast.a);
  if (ast.k === "bin") {
    if (!["==", "!="].includes(ast.op)) { num(ast.a); num(ast.b); }
    checkTypes(scope, ast.a);
    checkTypes(scope, ast.b);
  }
  if (ast.k === "call") {
    if (!["만약", "개수", "합"].includes(ast.name)) ast.args.forEach(num);
    ast.args.forEach((a) => checkTypes(scope, a));
  }
}

/** 사람이 쓴 식 → 저장할 식. { ok, stored, type } 또는 { ok:false, message } */
export function compileExpr(scope, text) {
  try {
    if (String(text).length > 500) bad("식은 500자까지예요");
    const { ast, tokens, ids } = parse(scope, String(text));
    checkTypes(scope, ast);
    return { ok: true, type: exprType(scope, ast), stored: tokens.map((t, i) => t.space + ids[i]).join("") };
  } catch (e) {
    if (e instanceof ExprError) return { ok: false, message: e.message };
    throw e;
  }
}

/** 저장한 식 → 나무 꼴(AST). 읽을 수 없으면 { k: "missing" }. */
export function readExpr(scope, stored) {
  try {
    return parse(scope, stored).ast;
  } catch (e) {
    if (e instanceof ExprError) return { k: "missing", message: e.message };
    throw e;
  }
}

export function walkExpr(ast, visit) {
  visit(ast);
  for (const n of [ast.a, ast.b, ast.row?.expr, ...(ast.args ?? [])]) if (n) walkExpr(n, visit);
}

export const hasMissing = (ast) => {
  let missing = false;
  walkExpr(ast, (n) => { if (n.k === "missing") missing = true; });
  return missing;
};

/** 저장한 식 → 지금 이름으로 보여 주는 식. 지운 것은 "(지운_것)". */
export function exprText(scope, stored) {
  return tokenize(stored).map((t) => {
    if (t.kind !== "id") return t.space + t.raw;
    const id = t.raw.slice(1);
    const v = (scope.variables ?? []).find((x) => x.id === id);
    if (v) return t.space + v.name;
    for (const table of scope.tables ?? []) {
      if (table.id === id) return t.space + table.name;
      const col = table.columns.find((c) => c.id === id);
      if (col) return t.space + col.name;
      const row = table.rows.find((r) => r.id === id);
      if (row) {
        const nameCol = table.columns.find((c) => c.name === "이름") ?? table.columns.find((c) => c.type === "text");
        return t.space + (row.values[nameCol?.name] ?? row.id);
      }
    }
    return `${t.space}(지운_것)`;
  }).join("");
}
