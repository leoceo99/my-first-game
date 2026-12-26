// 기획실 A3.1 블록 편집기 — 시트(규칙 판)·줄·블록·묶음·메모·함수의 데이터 꼴과 고치기, 검사.
// 나뭇가지: design/plan/branches/A-design/A3.1.md · 화면 없이 도는 바탕 로직.
//
// 프로젝트 = { boards: [판], functions: [함수], variables: [값], tables: [표], machines: [상태 그림],
//             scenes: [장면 이름], genre: null|장르, objects?: [물체 이름], sounds?: [소리 이름] }
// 판     = { id, name, attach: { kind: "object"|"scene", name }, items: [항목] }
// 줄     = { id, kind: "line", on, event: 블록|null, conds: [블록], join: "and"|"or", actions: [블록], children: [항목] }
// 메모   = { id, kind: "memo", text }
// 묶음   = { id, kind: "group", name, on, items: [항목] }
// 블록   = { id, name: 블록 정의 이름, args: { 칸: 값 }, not? }
// 값     = 숫자·글·켜기/끄기, { expr }, { value: 값id, of }, { frames }  · 누구 = "self"|"other"|{ tag }|{ param }
// 함수는 입력을 바꾸지 않고 새 값을 돌려줘요.
import { compileExpr, exprText, readExpr, hasMissing, walkExpr } from "./blocks-expr.js";
import { getDef, allSlots, matchesSlot } from "./blocks-palette.js";

export const MAX_LINES = 500;
export const MAX_DEPTH = 5;
export const MAX_GROUP_DEPTH = 3;
export const MAX_GROUP_NAME = 30;
export const MAX_MEMO = 500;
export const MAX_PARAMS = 8;

export const MESSAGES = {
  addCond: "+ 조건", addAction: "+ 동작", needEvent: "사건을 골라 주세요",
  blank: "빈칸이 있어 이 줄은 건너뛰어요", tooMany: "줄이 500개예요. 판을 나눠 보세요",
  tooDeep: "5단계까지예요", eventOutside: "사건은 맨 바깥 줄에만 둘 수 있어요",
  memoPlaceholder: "여기에 설명을 써요", recursion: "함수가 끝없이 자기를 부르고 있어요",
};

let seq = 0;
export const newId = (head = "b") => `${head}${Date.now().toString(36)}${(seq++).toString(36)}`;

export const newProject = (extra = {}) => ({
  boards: [], functions: [], variables: [], tables: [], machines: [], scenes: ["처음"], genre: null, ...extra,
});
export const newBoard = (name, attach = { kind: "scene", name: "처음" }, items = []) =>
  ({ id: newId("p"), name, attach, items });
export const newBlock = (name, args = {}, extra = {}) => ({ id: newId("k"), name, args, ...extra });
export const newLine = (extra = {}) =>
  ({ id: newId("l"), kind: "line", on: true, event: null, conds: [], join: "and", actions: [], children: [], ...extra });
export const newMemo = (text = "") => ({ id: newId("m"), kind: "memo", text: String(text).slice(0, MAX_MEMO) });
export const newGroup = (name, items = []) => ({ id: newId("g"), kind: "group", name, on: true, items });

export const putBoard = (project, board) =>
  ({ ...project, boards: project.boards.map((b) => (b.id === board.id ? board : b)) });

// ── 나무 다루기 ──────────────────────────────────────────────

const kidsKey = (item) => (item.kind === "group" ? "items" : "children");
export const kidsOf = (item) => item.items ?? item.children ?? [];

/** 모든 항목을 위에서 아래 차례로. fn(item, { parent, depth, groups }) */
export function eachItem(items, fn, ctx = { parent: null, depth: 1, groups: [] }) {
  for (const item of items) {
    fn(item, ctx);
    if (item.kind === "memo") continue;
    eachItem(kidsOf(item), fn, {
      parent: item,
      depth: ctx.depth + (item.kind === "line" ? 1 : 0),
      groups: item.kind === "group" ? [...ctx.groups, item] : ctx.groups,
    });
  }
}

export function findItem(items, id, parent = null) {
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item.id === id) return { item, list: items, index, parent };
    const hit = item.kind === "memo" ? null : findItem(kidsOf(item), id, item);
    if (hit) return hit;
  }
  return null;
}

/** 부모(parentId, 없으면 맨 바깥)의 목록을 바꾼 새 항목 목록. */
function editList(items, parentId, edit) {
  if (parentId === null) return edit(items);
  return items.map((item) => {
    if (item.kind === "memo") return item;
    const key = kidsKey(item);
    return { ...item, [key]: item.id === parentId ? edit(item[key]) : editList(item[key], parentId, edit) };
  });
}

export function updateItem(board, id, fn) {
  const hit = findItem(board.items, id);
  if (!hit) return board;
  return {
    ...board,
    items: editList(board.items, hit.parent?.id ?? null, (list) => list.map((x) => (x.id === id ? fn(x) : x))),
  };
}

export const allLines = (container) => {
  const lines = [];
  eachItem(container.items, (item) => { if (item.kind === "line") lines.push(item); });
  return lines;
};
export const lineCount = (container) => allLines(container).length;

/** 줄 번호: 메모·묶음 머리는 번호를 차지하지 않아요. Map(줄id → 번호) */
export const lineNumbers = (container) => new Map(allLines(container).map((l, i) => [l.id, i + 1]));

// ── A3.1.1 줄 ────────────────────────────────────────────────

/** Enter: afterId 다음(같은 깊이)에 빈 줄. { board, focus, message? } */
export function addLine(board, afterId = null, line = newLine()) {
  if (lineCount(board) >= MAX_LINES) return { board, focus: afterId, message: MESSAGES.tooMany };
  const hit = afterId ? findItem(board.items, afterId) : null;
  const items = hit
    ? editList(board.items, hit.parent?.id ?? null, (list) => [...list.slice(0, hit.index + 1), line, ...list.slice(hit.index + 1)])
    : [...board.items, line];
  return { board: { ...board, items }, focus: line.id };
}

/** 사건은 줄에 하나 — 둘째를 놓으면 바뀌어요. 하위 줄에는 둘 수 없어요. */
export function setEvent(board, lineId, block) {
  const hit = findItem(board.items, lineId);
  if (!hit) return { board };
  if (block && isSubLine(board, lineId)) return { board, message: MESSAGES.eventOutside };
  return { board: updateItem(board, lineId, (l) => ({ ...l, event: block })) };
}

/** 하위 줄인가(묶음은 깊이로 치지 않아요). */
export function isSubLine(board, lineId) {
  let sub = false;
  eachItem(board.items, (item, { depth }) => { if (item.id === lineId) sub = depth > 1; });
  return sub;
}

export const addCondition = (board, lineId, block) =>
  updateItem(board, lineId, (l) => ({ ...l, conds: [...l.conds, block] }));
export const addAction = (board, lineId, block, at) =>
  updateItem(board, lineId, (l) => {
    const i = at ?? l.actions.length;
    return { ...l, actions: [...l.actions.slice(0, i), block, ...l.actions.slice(i)] };
  });
export const removeBlock = (board, lineId, blockId) =>
  updateItem(board, lineId, (l) => ({
    ...l,
    event: l.event?.id === blockId ? null : l.event,
    conds: l.conds.filter((b) => b.id !== blockId),
    actions: l.actions.filter((b) => b.id !== blockId),
  }));
export const setJoin = (board, lineId, join) => updateItem(board, lineId, (l) => ({ ...l, join }));
export const toggleNot = (board, lineId, blockId) =>
  updateItem(board, lineId, (l) => ({ ...l, conds: l.conds.map((c) => (c.id === blockId ? { ...c, not: !c.not } : c)) }));
/** Ctrl+/ : 줄이나 묶음 끄고 켜기 */
export const toggleOn = (board, id) => updateItem(board, id, (x) => ({ ...x, on: !x.on }));

export function updateBlock(board, blockId, fn) {
  let owner = null;
  eachItem(board.items, (item) => {
    if (item.kind === "line" && [item.event, ...item.conds, ...item.actions].some((b) => b?.id === blockId)) owner = item;
  });
  if (!owner) return board;
  const map = (b) => (b?.id === blockId ? fn(b) : b);
  return updateItem(board, owner.id, (l) => ({ ...l, event: map(l.event), conds: l.conds.map(map), actions: l.actions.map(map) }));
}

export function copyItem(item) {
  const copyBlock = (b) => b && { ...b, id: newId("k"), args: structuredClone(b.args) };
  if (item.kind === "memo") return { ...item, id: newId("m") };
  if (item.kind === "group") return { ...item, id: newId("g"), items: item.items.map(copyItem) };
  return {
    ...item, id: newId("l"), event: copyBlock(item.event), conds: item.conds.map(copyBlock),
    actions: item.actions.map(copyBlock), children: item.children.map(copyItem),
  };
}

/** Ctrl+D */
export function duplicateItem(board, id) {
  const hit = findItem(board.items, id);
  if (!hit) return { board };
  const copy = copyItem(hit.item);
  const items = editList(board.items, hit.parent?.id ?? null,
    (list) => [...list.slice(0, hit.index + 1), copy, ...list.slice(hit.index + 1)]);
  const next = { ...board, items };
  if (lineCount(next) > MAX_LINES) return { board, message: MESSAGES.tooMany };
  return { board: next, focus: copy.id };
}

/** Alt+↑/↓ : 같은 목록 안에서 차례 바꾸기 */
export function moveItem(board, id, delta) {
  const hit = findItem(board.items, id);
  const to = hit ? hit.index + delta : -1;
  if (!hit || to < 0 || to >= hit.list.length) return board;
  const list = [...hit.list];
  list.splice(hit.index, 1);
  list.splice(to, 0, hit.item);
  return { ...board, items: editList(board.items, hit.parent?.id ?? null, () => list) };
}

/** 지우기. 하위 줄도 함께 — 몇 줄인지 알려 줘요. */
export function removeItem(board, id) {
  const hit = findItem(board.items, id);
  if (!hit) return { board, removed: 0 };
  let removed = hit.item.kind === "line" ? 1 : 0;
  if (hit.item.kind !== "memo") eachItem(kidsOf(hit.item), (x) => { if (x.kind === "line") removed++; });
  const items = pruneGroups(editList(board.items, hit.parent?.id ?? null, (list) => list.filter((x) => x.id !== id)));
  return { board: { ...board, items }, removed, message: removed > 1 ? `줄 ${removed}개를 지웠어요` : undefined };
}

/** 빈 묶음은 저절로 없어져요. */
function pruneGroups(items) {
  return items.map((x) => {
    if (x.kind === "memo") return x;
    const key = kidsKey(x);
    return { ...x, [key]: pruneGroups(x[key]) };
  }).filter((x) => x.kind !== "group" || x.items.length > 0);
}

// ── A3.1.2 하위 줄 ───────────────────────────────────────────

const height = (item) => {
  if (item.kind === "memo") return 0;
  const below = Math.max(0, ...kidsOf(item).map(height));
  return item.kind === "line" ? 1 + below : below;
};

/** Tab: 바로 위 줄의 하위 줄로. */
export function indentItem(board, id) {
  const hit = findItem(board.items, id);
  if (!hit) return { board };
  const above = hit.list.slice(0, hit.index).findLast((x) => x.kind === "line");
  if (!above) return { board };
  if (hit.item.kind === "line" && hit.item.event) return { board, message: MESSAGES.eventOutside };
  let depth = 1;
  eachItem(board.items, (x, ctx) => { if (x.id === above.id) depth = ctx.depth; });
  if (depth + height(hit.item) > MAX_DEPTH) return { board, message: MESSAGES.tooDeep };
  const parentId = hit.parent?.id ?? null;
  const items = editList(board.items, parentId, (list) => list.filter((x) => x.id !== id)
    .map((x) => (x.id === above.id ? { ...x, children: [...x.children, hit.item] } : x)));
  return { board: { ...board, items } };
}

/** Shift+Tab: 위 줄 바로 다음으로 나와요. */
export function outdentItem(board, id) {
  const hit = findItem(board.items, id);
  if (!hit?.parent || hit.parent.kind !== "line") return { board };
  const up = findItem(board.items, hit.parent.id);
  let items = editList(board.items, hit.parent.id, (list) => list.filter((x) => x.id !== id));
  items = editList(items, up.parent?.id ?? null,
    (list) => [...list.slice(0, up.index + 1), hit.item, ...list.slice(up.index + 1)]);
  return { board: { ...board, items } };
}

export const childCountText = (line) => `하위 줄 ${line.children.filter((c) => c.kind === "line").length}`;

// ── A3.1.5 묶음 ──────────────────────────────────────────────

const groupDepth = (item) => (item.kind === "memo" ? 0
  : (item.kind === "group" ? 1 : 0) + Math.max(0, ...kidsOf(item).map(groupDepth)));

export function groupNames(board) {
  const names = [];
  eachItem(board.items, (x) => { if (x.kind === "group") names.push(x.name); });
  return names;
}

function uniqueName(taken, name) {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/** Ctrl+G: 같은 부모 안의 줄들을 묶어요. */
export function groupItems(board, ids, name) {
  const hits = ids.map((id) => findItem(board.items, id));
  if (!hits.length || hits.some((h) => !h)) return { board };
  const parentId = hits[0].parent?.id ?? null;
  if (hits.some((h) => (h.parent?.id ?? null) !== parentId)) return { board, message: "같은 위 줄 안의 줄만 묶을 수 있어요" };
  let outer = 0;
  eachItem(board.items, (x, ctx) => { if (x.id === ids[0]) outer = ctx.groups.length; });
  if (outer + 1 + Math.max(0, ...hits.map((h) => groupDepth(h.item))) > MAX_GROUP_DEPTH) {
    return { board, message: "묶음은 3단계까지예요" };
  }
  const chosen = hits[0].list.filter((x) => ids.includes(x.id));
  const clean = uniqueName(groupNames(board), String(name || "묶음").slice(0, MAX_GROUP_NAME));
  const group = newGroup(clean, chosen);
  const items = editList(board.items, parentId, (list) => {
    const at = list.findIndex((x) => ids.includes(x.id));
    const rest = list.filter((x) => !ids.includes(x.id));
    return [...rest.slice(0, at), group, ...rest.slice(at)];
  });
  return { board: { ...board, items }, focus: group.id };
}

/** Ctrl+Shift+G */
export function ungroup(board, groupId) {
  const hit = findItem(board.items, groupId);
  if (hit?.item.kind !== "group") return board;
  const items = editList(board.items, hit.parent?.id ?? null,
    (list) => [...list.slice(0, hit.index), ...hit.item.items, ...list.slice(hit.index + 1)]);
  return { ...board, items };
}

export const groupHead = (group, collapsed = false) => {
  const n = lineCount(group);
  return collapsed ? `${group.name} (${n}줄)` : group.name;
};

/** 접힌 항목을 뺀 보이는 항목 id. 접힘은 기기에만 두는 것이라 데이터에 넣지 않아요. */
export function visibleItems(board, collapsed = new Set()) {
  const out = [];
  const walk = (items) => {
    for (const x of items) {
      out.push(x.id);
      if (x.kind !== "memo" && !collapsed.has(x.id)) walk(kidsOf(x));
    }
  };
  walk(board.items);
  return out;
}

// ── A3.1.7 메모 줄 ───────────────────────────────────────────

/** 빈 줄에서 "//" 를 치면 메모 줄. */
export function typeInEmptyLine(board, lineId, text) {
  const hit = findItem(board.items, lineId);
  const l = hit?.item;
  if (!l || l.kind !== "line" || l.event || l.conds.length || l.actions.length || l.children.length) return { board };
  if (!text.startsWith("//")) return { board };
  const memo = newMemo(text.slice(2).trimStart());
  const items = editList(board.items, hit.parent?.id ?? null, (list) => list.map((x) => (x.id === lineId ? memo : x)));
  return { board: { ...board, items }, focus: memo.id };
}
export const setMemo = (board, id, text) => updateItem(board, id, (m) => ({ ...m, text: String(text).slice(0, MAX_MEMO) }));
/** 메모에서 나갈 때: 비었으면 지워요. */
export function leaveMemo(board, id) {
  const hit = findItem(board.items, id);
  return hit?.item.kind === "memo" && !hit.item.text.trim() ? removeItem(board, id).board : board;
}

// ── A3.1.6 함수 블록 ─────────────────────────────────────────

/** 묶음(또는 줄 목록)을 함수로. { project, fn } 또는 { project, message } */
export function createFunction(project, { name, params = [], returns = null, items = [] }) {
  if (!name?.trim()) return { project, message: "함수 이름" };
  if (params.length > MAX_PARAMS) return { project, message: `넣는 값은 ${MAX_PARAMS}개까지예요` };
  let hasEvent = false;
  eachItem(items, (x) => { if (x.kind === "line" && x.event) hasEvent = true; });
  if (hasEvent) return { project, message: "함수 안에는 사건 줄을 둘 수 없어요" };
  const fn = {
    id: newId("f"), name: uniqueName(project.functions.map((f) => f.name), name.trim()),
    params, returns, items,
  };
  return { project: { ...project, functions: [...project.functions, fn] }, fn };
}

export const deleteFunction = (project, fnId) =>
  ({ ...project, functions: project.functions.filter((f) => f.id !== fnId) });

/** 함수를 부르는 곳: [{ container, lineId, blockId }] */
export function functionUses(project, fnId) {
  const uses = [];
  for (const c of [...project.boards, ...project.functions]) {
    for (const l of allLines(c)) {
      for (const b of l.actions) if (b.name === `fn:${fnId}`) uses.push({ container: c.name, lineId: l.id, blockId: b.id });
    }
  }
  return uses;
}

/** 넣는 값을 바꾸면 부르는 블록의 빈칸도 늘거나 줄어요. */
export function setParams(project, fnId, params) {
  if (params.length > MAX_PARAMS) return { project, message: `넣는 값은 ${MAX_PARAMS}개까지예요` };
  const names = new Set(params.map((p) => p.name));
  const fix = (b) => (b.name === `fn:${fnId}`
    ? { ...b, args: Object.fromEntries(Object.entries(b.args).filter(([k]) => names.has(k) || k === "into")) } : b);
  const fixItems = (items) => items.map((x) => (x.kind === "memo" ? x : x.kind === "group"
    ? { ...x, items: fixItems(x.items) } : { ...x, actions: x.actions.map(fix), children: fixItems(x.children) }));
  const uses = functionUses(project, fnId).length;
  return {
    project: {
      ...project,
      boards: project.boards.map((b) => ({ ...b, items: fixItems(b.items) })),
      functions: project.functions.map((f) => ({ ...f, params: f.id === fnId ? params : f.params, items: fixItems(f.items) })),
    },
    message: uses ? `부르는 블록 ${uses}곳의 빈칸이 바뀌었어요` : undefined,
  };
}

// ── 블록 검사 (A3.1 ⑧ 예외) ─────────────────────────────────

export const exprScope = (project, container) => ({
  variables: project.variables, tables: project.tables, params: container?.params ?? [],
});

const isBlank = (v) => v === undefined || v === null || v === "";

/** 적지 않은 칸은 기본값으로 채운 인자. */
export const argsOf = (def, block) =>
  Object.fromEntries(def.slots.map((s) => [s.name, isBlank(block.args[s.name]) ? s.default : block.args[s.name]]));

/** 블록을 기본 블록들로 풀어요(장르 묶음 블록). 기본 블록이면 자기 하나. 값 이름은 id 로, 식은 저장 꼴로. */
export function lowerBlock(project, palette, block) {
  const def = getDef(palette, block.name);
  if (def?.op !== "bundle") return [block];
  const resolve = (v) => {
    if (v?.valueName !== undefined) {
      const id = project.variables.find((x) => x.name === v.valueName && (x.scope === "object") === !!v.of)?.id;
      return { value: id ?? `없음_${v.valueName}`, of: v.of };
    }
    if (v?.formula !== undefined) {
      const c = compileExpr(exprScope(project), v.formula);
      return { expr: c.ok ? c.stored : v.formula };
    }
    return v;
  };
  return def.expand(argsOf(def, block)).map((b, i) => ({
    id: `${block.id}.${i}`, name: b.name, not: block.not,
    args: Object.fromEntries(Object.entries(b.args).map(([k, v]) => [k, resolve(v)])),
  }));
}

const usesOther = (b) => b.args.who === "other" || Object.values(b.args).some((v) => v?.of === "상대");

/** 블록 하나의 문제: [{ code, slot?, message }] — 비어 있으면 괜찮아요. */
export function blockProblems(project, palette, container, block, { role, inEvent } = {}) {
  const def = getDef(palette, block.name);
  if (!def) {
    const message = block.name.startsWith("fn:") ? "지운 함수예요"
      : block.name.startsWith("code:") ? "코드에서 사라졌어요" : `'${block.name}' 블록이 없어요`;
    return [{ code: "unknown", message }];
  }
  const problems = [];
  if (role && !matchesSlot(def, role)) problems.push({ code: "place", message: `'${def.label}'은(는) 이 자리에 놓을 수 없어요` });
  if (def.genre && def.genre !== project.genre) {
    problems.push({ code: "genre", message: `이 블록은 ${def.genre} 틀이 있어야 해요` });
  }
  if (def.op === "bundle") {
    for (const v of def.values) {
      if (!project.variables.some((x) => x.name === v.name)) problems.push({ code: "missing", message: `'${v.name}' 값이 없어요` });
    }
    if (inEvent && !inEvent.other && def.expand(argsOf(def, block)).some(usesOther)) {
      problems.push({ code: "other", message: "이 사건에는 '상대'가 없어요" });
    }
  }
  const slots = allSlots(def);
  const extra = Object.keys(block.args).filter((k) => !slots.some((s) => s.name === k));
  if (extra.length) problems.push({ code: "count", message: `칸 수가 맞지 않아요: ${extra.join(", ")}` });
  const scope = exprScope(project, container);
  for (const slot of slots) {
    const v = block.args[slot.name];
    const at = { slot: slot.name };
    if (isBlank(v)) {
      if (slot.required) problems.push({ code: "blank", ...at, message: `'${slot.label}' 빈칸` });
      continue;
    }
    if (v?.expr !== undefined) {
      const ast = readExpr(scope, v.expr);
      if (hasMissing(ast)) problems.push({ code: "missing", ...at, message: `지운 것을 쓰고 있어요: ${exprText(scope, v.expr)}` });
      walkExpr(ast, (n) => {
        if (n.of === "상대" && inEvent && !inEvent.other) problems.push({ code: "other", ...at, message: "이 사건에는 '상대'가 없어요" });
      });
    }
    if (v?.value !== undefined && !project.variables.some((x) => x.id === v.value)) {
      problems.push({ code: "missing", ...at, message: "지운 값을 쓰고 있어요" });
    }
    if (slot.kind === "number" && typeof v === "string") {
      problems.push({ code: "type", ...at, message: "숫자 칸이에요. 글은 넣을 수 없어요" });
    }
    if (v === "other" && inEvent && !inEvent.other) problems.push({ code: "other", ...at, message: "이 사건에는 '상대'가 없어요" });
    if (v?.tag !== undefined && project.objects && !project.objects.includes(v.tag)) {
      problems.push({ code: "object", ...at, message: `'${v.tag}' 물체가 없어요 — 다른 물체 고르기` });
    }
    if (slot.kind === "tag" && typeof v === "string" && project.objects && !project.objects.includes(v)) {
      problems.push({ code: "object", ...at, message: `'${v}' 물체가 없어요 — 다른 물체 고르기` });
    }
    if (slot.kind === "sound" && typeof v === "string" && palette.sounds && !palette.sounds.includes(v)
      && !(project.sounds ?? []).includes(v) && !/[./]/.test(v)) {
      problems.push({ code: "sound", ...at, message: `'${v}' 소리가 없어요 [고르기]` });
    }
  }
  return problems;
}

/** 그 줄이 사건에서 "상대"를 주는지 (하위 줄은 맨 바깥 줄의 사건을 따라요). */
export function eventOf(palette, line) {
  const def = line?.event ? getDef(palette, line.event.name) : null;
  return { def, other: !!def?.other };
}

/** 한 줄의 문제. rootLine 은 이 줄이 속한 맨 바깥 줄. */
export function lineProblems(project, palette, container, line, rootLine = line) {
  const inEvent = container.params ? undefined : eventOf(palette, rootLine);
  const out = [];
  const add = (b, role) => {
    for (const p of blockProblems(project, palette, container, b, { role, inEvent })) out.push({ ...p, blockId: b.id });
  };
  if (line.event) add(line.event, "event");
  line.conds.forEach((b) => add(b, "condition"));
  line.actions.forEach((b) => add(b, "action"));
  if (!line.actions.length && !line.children.some((c) => c.kind !== "memo")) {
    out.push({ code: "noAction", message: "동작이 없어요" });
  }
  return out;
}

/** 순환: 함수가 (돌고 돌아) 자기를 부르는지. [[함수 이름…]] */
export function recursiveFunctions(project) {
  const calls = new Map(project.functions.map((f) => [f.id,
    allLines(f).flatMap((l) => l.actions).filter((b) => b.name.startsWith("fn:")).map((b) => b.name.slice(3))]));
  const name = (id) => project.functions.find((f) => f.id === id)?.name;
  const out = [], done = new Set();
  const visit = (id, stack) => {
    if (stack.includes(id)) { out.push([...stack.slice(stack.indexOf(id)), id].map(name)); return; }
    if (done.has(id) || !calls.has(id)) return;
    for (const next of calls.get(id)) visit(next, [...stack, id]);
    done.add(id);
  };
  for (const id of calls.keys()) visit(id, []);
  return out;
}

/** 프로젝트 전체 검사: [{ where, lineId, number, code, message }] */
export function checkProject(project, palette) {
  const out = [];
  for (const c of [...project.boards, ...project.functions]) {
    const numbers = lineNumbers(c);
    const walk = (items, root) => {
      for (const x of items) {
        if (x.kind === "group") walk(x.items, root);
        if (x.kind !== "line") continue;
        const top = root ?? x;
        for (const p of lineProblems(project, palette, c, x, top)) {
          out.push({ where: c.name, lineId: x.id, number: numbers.get(x.id), ...p });
        }
        if (root && x.event) {
          out.push({ where: c.name, lineId: x.id, number: numbers.get(x.id), code: "eventInside", message: MESSAGES.eventOutside });
        }
        walk(x.children, top);
      }
    };
    walk(c.items, null);
    if (numbers.size > MAX_LINES) out.push({ where: c.name, code: "tooMany", message: MESSAGES.tooMany });
  }
  for (const path of recursiveFunctions(project)) {
    out.push({ where: path[0], code: "cycle", message: `${MESSAGES.recursion}: ${path.join(" → ")}` });
  }
  return out;
}

/** 게임이 건너뛰는 문제(동작 없는 줄 같은 것은 빼고). */
export const SKIP_CODES = new Set(["unknown", "place", "genre", "count", "blank", "missing", "type", "other", "sound"]);
