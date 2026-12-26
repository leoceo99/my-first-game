// 기획실 A3.6.2 코드 함수를 블록으로 — 파이썬 글에서 @블록("이름") 함수를 찾아요(실행하지 않고 읽기만).
// 나뭇가지: design/plan/branches/A-design/A3.6.md · A3.2.md(A3.2.7)
export const CODE_TYPES = { int: "int", float: "number", str: "text", bool: "bool", "물체": "object" };
const SLOT_KIND = { int: "number", number: "number", text: "text", bool: "bool", object: "who" };
export const MAX_CODE_PARAMS = 8;

const literal = (s) => {
  if (s === undefined) return undefined;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s === "True" || s === "False") return s === "True";
  const m = /^(["'])(.*)\1$/.exec(s);
  return m ? m[2] : undefined;
};

/** 괄호 깊이를 따져 쉼표로 나눠요(따옴표 안은 건너뜀). */
function splitArgs(s) {
  const out = [];
  let depth = 0, quote = null, cur = "";
  for (const ch of s) {
    if (quote) { if (ch === quote) quote = null; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    else if (ch === "," && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim());
}

/** 가벼운 문법 검사: 괄호 짝과 def 줄의 ':' (완전한 검사는 엔진 쪽에서). 문제가 있으면 줄 번호. */
function brokenLine(source) {
  const stack = [], pairs = { ")": "(", "]": "[", "}": "{" };
  let line = 1, quote = null, comment = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "\n") { line++; comment = false; if (quote?.length === 1) return line - 1; continue; }
    if (comment) continue;
    if (quote) {
      if (ch === "\\") i++;
      else if (source.startsWith(quote, i)) { i += quote.length - 1; quote = null; }
      continue;
    }
    if (ch === "#") comment = true;
    else if (ch === '"' || ch === "'") { quote = source.startsWith(ch.repeat(3), i) ? ch.repeat(3) : ch; i += quote.length - 1; }
    else if ("([{".includes(ch)) stack.push({ ch, line });
    else if (pairs[ch] && stack.pop()?.ch !== pairs[ch]) return line;
  }
  if (stack.length) return stack[0].line;
  if (quote) return line;
  const lines = source.split("\n");
  const i = lines.findIndex((l) => /^\s*def\s/.test(l) && !/[:(,[{]\s*(#.*)?$/.test(l) && !/:\s*[^\s#]/.test(l.slice(l.lastIndexOf(")"))));
  return i < 0 ? null : i + 1;
}

/** 파이썬 글 → { ok, blocks: [{ label, fn, params, returns, doc, file, line }], warnings, errorLine? } */
export function scanCode(source, file = "main.py") {
  const bad = brokenLine(source);
  if (bad !== null) return { ok: false, errorLine: bad, blocks: [], warnings: [] };
  const blocks = [], warnings = [], seen = new Set();
  const re = /^@블록\(\s*(["'])(.*?)\1\s*\)[^\n]*\ndef\s+([\p{L}_][\p{L}\p{N}_]*)\s*\(([\s\S]*?)\)\s*(?:->\s*([\p{L}\p{N}_]+)\s*)?:/gmu;
  for (const m of source.matchAll(re)) {
    const [, , label, fn, argText, ret] = m;
    if (seen.has(label)) { warnings.push(`블록 이름이 겹쳐요: ${label}`); continue; }
    seen.add(label);
    const params = [];
    for (const a of splitArgs(argText)) {
      const p = /^([\p{L}_][\p{L}\p{N}_]*)\s*(?::\s*([\p{L}\p{N}_.]+))?\s*(?:=\s*([\s\S]+))?$/u.exec(a);
      if (!p) continue;
      const type = CODE_TYPES[p[2]?.split(".").at(-1)] ?? (p[2]?.endsWith("Actor") ? "object" : null);
      if (!type) warnings.push(`'${p[1]}'의 종류를 알 수 없어요. 힘: float 처럼 적어 주세요`);
      params.push({ name: p[1], type: type ?? "text", default: literal(p[3]?.trim()) });
    }
    if (params.length > MAX_CODE_PARAMS) warnings.push(`넣는 값은 ${MAX_CODE_PARAMS}개까지예요: ${label}`);
    const after = source.slice(m.index + m[0].length);
    const doc = /^\s*(?:"""|''')\s*([^\n]*?)\s*(?:"""|'''|\n)/.exec(after)?.[1] ?? "";
    const line = source.slice(0, m.index).split("\n").length + 1; // def 줄
    blocks.push({ label, fn, params: params.slice(0, MAX_CODE_PARAMS), returns: ret ?? null, doc, file, line });
  }
  return { ok: true, blocks, warnings };
}

/** 저장할 때: 오류가 있으면 마지막 목록을 그대로 두고 알려요. */
export function registerCode(previous, source, file = "main.py") {
  const r = scanCode(source, file);
  if (!r.ok) return { blocks: previous, message: "코드에 오류가 있어요", warnings: [], errorLine: r.errorLine };
  return { blocks: [...previous.filter((b) => b.file !== file), ...r.blocks], message: null, warnings: r.warnings };
}

/** 등록 목록 → 블록 정의. -> bool 이면 조건, 그 밖은 동작. */
export function codeBlockDefs(code) {
  return code.map((b) => ({
    category: b.returns === "bool" ? "condition" : "action", name: `code:${b.fn}`, label: b.label, op: "code",
    slots: b.params.map((p) => (p.default === undefined
      ? { name: p.name, label: p.name, kind: SLOT_KIND[p.type], required: true }
      : { name: p.name, label: p.name, kind: SLOT_KIND[p.type], required: false, default: p.default })),
    uses: [], aliases: [b.fn], desc: b.doc || b.label, mine: true, code: b,
  }));
}
