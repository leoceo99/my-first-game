// 기획실 A3.4 변수와 값 + A3.1.4 블록 설정(빈칸 채우기). 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/A-design/A3.4.md, A3.1.md
// 값 = { id, name, type, initial, scope: "game"|"scene"|"object", saved }. 저장 파일 = { 값id: 값 } 글자.
import { columnNameError } from "./tables.js";
import { compileExpr, readExpr, walkExpr, exprText } from "./blocks-expr.js";
import { getDef } from "./blocks-palette.js";
import { allLines, lineNumbers, lowerBlock, exprScope, updateBlock, newId } from "./blocks-model.js";

export const VALUE_TYPES = { int: "정수", number: "숫자", text: "글", bool: "켜기/끄기", object: "물체", list: "목록" };
export const VALUE_SCOPES = { game: "게임", scene: "장면", object: "물체" };
export const MAX_LIST = 10000;
export const MAX_SAVE_BYTES = 1024 * 1024;
export const CLEAR_QUESTION = "저장된 값을 모두 처음으로 돌릴까요?";

const PYTHON_WORDS = new Set(["False", "None", "True", "and", "as", "assert", "async", "await", "break", "class",
  "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is",
  "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield", "나", "상대"]);

export function valueNameError(name) {
  const bad = columnNameError({ columns: [] }, name);
  if (bad) return bad.replaceAll("칸", "값");
  return PYTHON_WORDS.has(name) ? "코드에서 쓰는 말은 값 이름이 될 수 없어요" : null;
}

export const defaultInitial = (type) =>
  ({ int: 0, number: 0, text: "", bool: false, object: null, list: [] })[type];

export function fitsType(type, v) {
  switch (type) {
    case "int": return Number.isInteger(v);
    case "number": return Number.isFinite(v);
    case "text": return typeof v === "string";
    case "bool": return typeof v === "boolean";
    case "object": return v === null || typeof v === "string";
    case "list": return Array.isArray(v) && v.length <= MAX_LIST;
    default: return false;
  }
}

/** 게임·장면 값과 물체 값은 이름이 같아도 돼요(블록에 "나.체력"으로 보여요). */
const sameName = (project, name, scope, selfId) => project.variables.some(
  (v) => v.id !== selfId && v.name === name && (v.scope === "object") === (scope === "object"));

export function addValue(project, { name, type = "int", initial, scope = "game", saved = false }) {
  const fail = (message) => ({ ok: false, project, message });
  const bad = valueNameError(name);
  if (bad) return fail(bad);
  if (!VALUE_TYPES[type] || !VALUE_SCOPES[scope]) return fail("모르는 종류예요");
  if (sameName(project, name, scope)) return fail("같은 이름의 값이 있어요");
  const start = initial === undefined ? defaultInitial(type) : initial;
  if (!fitsType(type, start)) return fail("처음 값의 종류가 달라요");
  if (saved && (scope !== "game" || type === "object")) return fail("게임 값만 남길 수 있어요");
  const value = { id: newId("v"), name, type, initial: start, scope, saved };
  return { ok: true, value, project: { ...project, variables: [...project.variables, value] } };
}

const patch = (project, id, fields) =>
  ({ ...project, variables: project.variables.map((v) => (v.id === id ? { ...v, ...fields } : v)) });

export function renameValue(project, id, name) {
  const v = project.variables.find((x) => x.id === id);
  const bad = valueNameError(name) ?? (sameName(project, name, v.scope, id) ? "같은 이름의 값이 있어요" : null);
  return bad ? { ok: false, project, message: bad } : { ok: true, project: patch(project, id, { name }) };
}

export const deleteValue = (project, id) => ({ ...project, variables: project.variables.filter((v) => v.id !== id) });

export function setSaved(project, id, saved) {
  const v = project.variables.find((x) => x.id === id);
  if (saved && (v.scope !== "game" || v.type === "object")) return { ok: false, project, message: "게임 값만 남길 수 있어요" };
  return { ok: true, project: patch(project, id, { saved }) };
}

/** 칸 하나가 그 값을 쓰는지 */
function slotUses(project, container, v, id) {
  if (v?.value === id) return true;
  if (v?.expr === undefined) return false;
  let used = false;
  walkExpr(readExpr(exprScope(project, container), v.expr), (n) => { if (n.id === id) used = true; });
  return used;
}

/** 쓰는 곳: [{ where, lineId, number, blockId }] */
export function valueUses(project, palette, id) {
  const uses = [];
  for (const c of [...project.boards, ...project.functions]) {
    const numbers = lineNumbers(c);
    for (const l of allLines(c)) {
      for (const b of [l.event, ...l.conds, ...l.actions].filter(Boolean)) {
        const found = lowerBlock(project, palette, b)
          .some((x) => Object.values(x.args).some((v) => slotUses(project, c, v, id)));
        if (found) uses.push({ where: c.name, lineId: l.id, number: numbers.get(l.id), blockId: b.id });
      }
    }
  }
  return uses;
}

export const usageText = (n) => (n ? `쓰는 곳 ${n}` : "아직 안 써요");
export const deleteQuestion = (name, n) => `'${name}'을 ${n}곳에서 써요. 지울까요?`;

/** 종류를 바꾸면 처음 값을 새 종류의 기본값으로 하고, 안 맞게 된 곳을 알려요. */
export function setValueType(project, palette, id, type) {
  const next = patch(project, id, { type, initial: defaultInitial(type), saved: false });
  const numeric = (t) => t === "int" || t === "number";
  const before = project.variables.find((v) => v.id === id).type;
  const mismatches = numeric(before) === numeric(type) && (numeric(type) || before === type) ? []
    : valueUses(next, palette, id);
  return { project: next, mismatches };
}

/** 값 칸 목록: { 게임: […], 장면: […], 물체: […] } */
export function valueGroups(project) {
  const out = { 게임: [], 장면: [], 물체: [] };
  for (const v of project.variables) out[VALUE_SCOPES[v.scope]].push(v);
  return out;
}

export const needsSearch = (project) => project.variables.length > 10;

/** 장르 블록을 넣을 때 필요한 값을 만들어요(있으면 그대로). */
export function ensureGenreValues(project, palette, blockName) {
  let next = project;
  for (const v of getDef(palette, blockName)?.values ?? []) {
    if (next.variables.some((x) => x.name === v.name)) continue;
    next = addValue(next, v).project;
  }
  return next;
}

// ── A3.4.4 저장되는 값 ──────────────────────────────────────

/** 저장 파일 글. 실제로 쓰는 것은 부르는 쪽. */
export function saveText(project, values) {
  const out = {};
  for (const v of project.variables) if (v.saved && v.id in values) out[v.id] = values[v.id];
  const text = JSON.stringify(out);
  if (new TextEncoder().encode(text).length > MAX_SAVE_BYTES) return { ok: false, message: "저장되는 값은 1MB까지예요" };
  return { ok: true, text };
}

/** 저장 파일 글 → { values: 값id → 시작 값, message } */
export function loadSaved(project, text) {
  let stored = {};
  let message = null;
  if (text) {
    try {
      stored = JSON.parse(text);
      if (!stored || typeof stored !== "object" || Array.isArray(stored)) throw new Error("꼴");
    } catch {
      stored = {};
      message = "저장 파일이 깨져서 처음 값으로 시작해요";
    }
  }
  const values = {};
  for (const v of project.variables) {
    if (v.saved && v.id in stored && fitsType(v.type, stored[v.id])) values[v.id] = stored[v.id];
  }
  return { values, message };
}

export const clearSaved = () => "";

// ── A3.1.4 블록 설정 ────────────────────────────────────────

/** 사람이 친 글 → 칸의 값. { ok, value, message } — 틀려도 value 를 넣어 빨간 점선으로 보여요. */
export function parseSlot(project, container, slotDef, input) {
  if (typeof input !== "string") return { ok: true, value: input };
  const s = input.trim();
  if (s === "") return { ok: true, value: undefined };
  const scope = exprScope(project, container);
  switch (slotDef.kind) {
    case "number":
    case "time": {
      if (/^-?\d+(\.\d+)?$/.test(s)) return { ok: true, value: Number(s) };
      const frames = slotDef.kind === "time" && /^(\d+)\s*프레임$/.exec(s);
      if (frames) return { ok: true, value: { frames: Number(frames[1]) } };
      const seconds = slotDef.kind === "time" && /^(\d+(?:\.\d+)?)\s*초$/.exec(s);
      if (seconds) return { ok: true, value: Number(seconds[1]) };
      const c = compileExpr(scope, s);
      if (c.ok && (c.type === "number" || c.type === "any")) return { ok: true, value: { expr: c.stored } };
      const missing = !c.ok && /값이 없어요/.test(c.message) && /[-+*/().]/.test(s);
      if (missing) return { ok: false, value: { expr: s }, message: c.message };
      return { ok: false, value: s, message: "숫자 칸이에요. 글은 넣을 수 없어요" };
    }
    case "bool": return { ok: true, value: ["참", "켬", "true", "True"].includes(s) };
    case "any": {
      if (/^-?\d+(\.\d+)?$/.test(s)) return { ok: true, value: Number(s) };
      const c = compileExpr(scope, s);
      if (c.ok) return { ok: true, value: { expr: c.stored } };
      return /값이 없어요/.test(c.message) ? { ok: false, value: { expr: s }, message: c.message } : { ok: true, value: s };
    }
    case "value": {
      const v = project.variables.find((x) => x.name === s.replace(/^나\./, ""));
      return v ? { ok: true, value: { value: v.id, of: v.scope === "object" ? "나" : null } }
        : { ok: false, value: { value: `없음_${s}` }, message: `'${s}' 값이 없어요 [값 만들기]` };
    }
    case "who":
      if (s === "나" || s === "self") return { ok: true, value: "self" };
      if (s === "상대" || s === "other") return { ok: true, value: "other" };
      return { ok: true, value: (container?.params ?? []).some((p) => p.name === s) ? { param: s } : { tag: s } };
    default: return { ok: true, value: s };
  }
}

/** 블록의 빈칸을 채워요. { board, message } */
export function setSlot(project, palette, board, blockId, slotName, input) {
  let message = null;
  const next = updateBlock(board, blockId, (b) => {
    const slotDef = getDef(palette, b.name).slots.find((s) => s.name === slotName);
    const r = parseSlot(project, board, slotDef, input);
    message = r.message ?? null;
    const args = { ...b.args, [slotName]: r.value };
    if (r.value === undefined) delete args[slotName];
    return { ...b, args };
  });
  return { board: next, message };
}

/** "값 만들기" 단추: 없던 이름의 값을 만들면 그 이름을 쓰던 칸이 이어져요. */
export function createMissingValue(project, name, options = {}) {
  const r = addValue(project, { name, ...options });
  if (!r.ok) return r;
  const id = r.value.id;
  const fixValue = (v) => (v?.value === `없음_${name}` ? { value: id, of: r.value.scope === "object" ? "나" : null } : v);
  const fixItems = (items, container) => items.map((x) => {
    if (x.kind === "memo") return x;
    if (x.kind === "group") return { ...x, items: fixItems(x.items, container) };
    const fix = (b) => b && ({
      ...b,
      args: Object.fromEntries(Object.entries(b.args).map(([k, v]) => {
        const c = v?.expr !== undefined ? compileExpr(exprScope(r.project, container), v.expr) : null;
        return [k, c?.ok ? { expr: c.stored } : fixValue(v)];
      })),
    });
    return { ...x, event: fix(x.event), conds: x.conds.map(fix), actions: x.actions.map(fix), children: fixItems(x.children, container) };
  });
  return {
    ...r,
    project: {
      ...r.project,
      boards: r.project.boards.map((b) => ({ ...b, items: fixItems(b.items, b) })),
      functions: r.project.functions.map((f) => ({ ...f, items: fixItems(f.items, f) })),
    },
  };
}

/** 블록 칸을 지금 이름으로 보여 주는 글. */
export function slotText(project, container, v) {
  if (v === undefined || v === null) return "";
  if (v.expr !== undefined) return exprText(exprScope(project, container), v.expr);
  if (v.value !== undefined) {
    const x = project.variables.find((y) => y.id === v.value);
    return x ? `${v.of ? `${v.of}.` : ""}${x.name}` : "(지운_것)";
  }
  if (v.frames !== undefined) return `${v.frames}프레임`;
  if (v.tag !== undefined) return v.tag;
  if (v.param !== undefined) return v.param;
  return v === "self" ? "나" : v === "other" ? "상대" : String(v);
}

