// 기획실 A1.1 문서 편집 — 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/A-design/A1.1.md
// 문서 = { id, title, blocks: [블록] }, 블록 = { id, type, text, level, checked, table?, figure? }
// 함수는 문서를 바꾸지 않고 새 문서를 돌려줘요(되돌리기가 쉬워요).

export const BLOCK_TYPES = [
  "paragraph", "h1", "h2", "h3", "bullet", "number", "check", "quote", "code", "divider",
];
const LIST_TYPES = new Set(["bullet", "number", "check"]);
const HEADING_TYPES = new Set(["h1", "h2", "h3"]);
export const MAX_INDENT = 4; // 목록 들여쓰기 1~4단계 (level 0~3)
export const MAX_DOC_CHARS = 50000;

let seq = 0;
export const newId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

export function block(type = "paragraph", text = "", extra = {}) {
  return { id: newId(), type, text, level: 0, checked: false, ...extra };
}

export function newDoc(title = "새 문서") {
  return { id: newId(), title, blocks: [block()] };
}

const withBlocks = (doc, blocks) => ({ ...doc, blocks });
const replaceAt = (arr, i, ...items) => [...arr.slice(0, i), ...items, ...arr.slice(i + 1)];

export const docLength = (doc) => doc.blocks.reduce((n, b) => n + (b.text?.length ?? 0), 0);
export const isTooLong = (doc) => docLength(doc) > MAX_DOC_CHARS;

// ── A1.1.1 글 블록 ───────────────────────────────────────────

/** Enter: 커서(caret) 자리에서 블록을 나눠요. 돌려주는 값: { doc, focus } */
export function pressEnter(doc, index, caret) {
  const b = doc.blocks[index];
  if (b.type === "divider") {
    const next = block();
    return { doc: withBlocks(doc, replaceAt(doc.blocks, index, b, next)), focus: index + 1 };
  }
  if (b.type === "code") {
    // 코드 블록 안은 줄바꿈. 빈 줄에서 한 번 더 Enter(끝이 빈 줄 두 개)면 블록을 끝내요.
    if (caret === b.text.length && b.text.endsWith("\n")) {
      const kept = { ...b, text: b.text.slice(0, -1) };
      return { doc: withBlocks(doc, replaceAt(doc.blocks, index, kept, block())), focus: index + 1 };
    }
    const text = b.text.slice(0, caret) + "\n" + b.text.slice(caret);
    return { doc: withBlocks(doc, replaceAt(doc.blocks, index, { ...b, text })), focus: index };
  }
  if (LIST_TYPES.has(b.type) && b.text === "") {
    const para = { ...b, type: "paragraph", level: 0, checked: false };
    return { doc: withBlocks(doc, replaceAt(doc.blocks, index, para)), focus: index };
  }
  const before = { ...b, text: b.text.slice(0, caret) };
  const nextType = HEADING_TYPES.has(b.type) ? "paragraph" : b.type;
  const after = block(nextType, b.text.slice(caret), {
    level: LIST_TYPES.has(b.type) ? b.level : 0,
  });
  return { doc: withBlocks(doc, replaceAt(doc.blocks, index, before, after)), focus: index + 1 };
}

/** 블록 맨 앞 Backspace: 문단이 아니면 문단으로, 문단이면 위 블록과 합쳐요. */
export function backspaceAtStart(doc, index) {
  const b = doc.blocks[index];
  if (b.type !== "paragraph") {
    const para = { ...b, type: "paragraph", level: 0, checked: false };
    return { doc: withBlocks(doc, replaceAt(doc.blocks, index, para)), focus: index, caret: 0 };
  }
  if (index === 0) return { doc, focus: 0, caret: 0 };
  const prev = doc.blocks[index - 1];
  if (prev.type === "divider" || prev.type === "table" || prev.type === "figure" || prev.type === "diagram") {
    // 글이 없는 블록은 합치지 않고 그 블록을 빼요.
    return { doc: withBlocks(doc, doc.blocks.filter((_, i) => i !== index - 1)), focus: index - 1, caret: 0 };
  }
  const merged = { ...prev, text: prev.text + b.text };
  const blocks = [...doc.blocks.slice(0, index - 1), merged, ...doc.blocks.slice(index + 1)];
  return { doc: withBlocks(doc, blocks), focus: index - 1, caret: prev.text.length };
}

/** Tab / Shift+Tab: 목록 들여쓰기. 한계에서는 그대로이고 bumped=true(손잡이를 흔들라는 뜻). */
export function indent(doc, index, delta) {
  const b = doc.blocks[index];
  if (!LIST_TYPES.has(b.type)) return { doc, bumped: true };
  const level = b.level + delta;
  if (level < 0 || level > MAX_INDENT - 1) return { doc, bumped: true };
  return { doc: withBlocks(doc, replaceAt(doc.blocks, index, { ...b, level })), bumped: false };
}

export function changeType(doc, index, type) {
  if (!BLOCK_TYPES.includes(type)) throw new Error(`모르는 블록 종류: ${type}`);
  const b = doc.blocks[index];
  const next = { ...b, type, level: LIST_TYPES.has(type) ? b.level : 0 };
  if (type !== "check") next.checked = false;
  if (type === "divider") next.text = "";
  return withBlocks(doc, replaceAt(doc.blocks, index, next));
}

export function toggleCheck(doc, index) {
  const b = doc.blocks[index];
  if (b.type !== "check") return doc;
  return withBlocks(doc, replaceAt(doc.blocks, index, { ...b, checked: !b.checked }));
}

// ── A1.1.2 쉬운 쓰기 ─────────────────────────────────────────

const SHORTCUTS = [
  ["### ", "h3"], ["## ", "h2"], ["# ", "h1"], ["- ", "bullet"], ["1. ", "number"],
  ["[] ", "check"], ["> ", "quote"], ["```", "code"], ["---", "divider"],
];

/**
 * 문단 맨 앞에 기호를 친 직후 부르면 블록을 바꿔요.
 * 돌려주는 값: { doc, changed, undo } — undo는 Ctrl+Z 한 번으로 되돌릴 때 쓸 문서.
 */
export function applyShortcut(doc, index, { enabled = true } = {}) {
  const b = doc.blocks[index];
  if (!enabled || b.type !== "paragraph") return { doc, changed: false };
  for (const [mark, type] of SHORTCUTS) {
    if (b.text.startsWith(mark)) {
      const next = { ...b, type, text: type === "divider" ? "" : b.text.slice(mark.length) };
      return { doc: withBlocks(doc, replaceAt(doc.blocks, index, next)), changed: true, undo: doc };
    }
  }
  return { doc, changed: false };
}

/** 글 속 꼴: **굵게**, *기울임*, `코드` → 조각 목록. 닫히지 않으면 글자 그대로. */
export function parseInline(text) {
  const out = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ text: m[1], bold: true });
    else if (m[2] !== undefined) out.push({ text: m[2], italic: true });
    else out.push({ text: m[3], code: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

// ── A1.1.3 표 ────────────────────────────────────────────────

export const TABLE_MAX_ROWS = 50;
export const TABLE_MAX_COLS = 12;
export const TABLE_MIN_WIDTH = 40;

export function tableBlock(rows = 3, cols = 3) {
  const cells = Array.from({ length: rows }, () => Array(cols).fill(""));
  return block("table", "", { table: { cells, widths: Array(cols).fill(120), header: true } });
}

/** "|a|b|" 한 줄을 표로. 아니면 null. */
export function tableFromPipeLine(line) {
  const m = line.trim().match(/^\|(.+)\|$/);
  if (!m) return null;
  const row = m[1].split("|").map((s) => s.trim()).slice(0, TABLE_MAX_COLS);
  const t = tableBlock(1, row.length);
  t.table.cells = [row];
  return t;
}

const tableOf = (b) => b.table;
const setTable = (b, table) => ({ ...b, table });

/** 줄 넣기. 50줄을 넘기면 { ok:false, reason:"too-big" } — 데이터 표(A2)로 옮기기 안내. */
export function addRow(b, at = tableOf(b).cells.length) {
  const t = tableOf(b);
  if (t.cells.length >= TABLE_MAX_ROWS) return { ok: false, reason: "too-big", block: b };
  const row = Array(t.cells[0].length).fill("");
  return { ok: true, block: setTable(b, { ...t, cells: [...t.cells.slice(0, at), row, ...t.cells.slice(at)] }) };
}

export function addCol(b, at = tableOf(b).cells[0].length) {
  const t = tableOf(b);
  if (t.cells[0].length >= TABLE_MAX_COLS) return { ok: false, reason: "too-wide", block: b };
  const cells = t.cells.map((r) => [...r.slice(0, at), "", ...r.slice(at)]);
  const widths = [...t.widths.slice(0, at), 120, ...t.widths.slice(at)];
  return { ok: true, block: setTable(b, { ...t, cells, widths }) };
}

/** 줄 빼기. 마지막 줄이면 { ok:false, reason:"last" } — 표 전체 빼기 확인. */
export function removeRow(b, at) {
  const t = tableOf(b);
  if (t.cells.length <= 1) return { ok: false, reason: "last", block: b };
  return { ok: true, block: setTable(b, { ...t, cells: t.cells.filter((_, i) => i !== at) }) };
}

export function removeCol(b, at) {
  const t = tableOf(b);
  if (t.cells[0].length <= 1) return { ok: false, reason: "last", block: b };
  return {
    ok: true,
    block: setTable(b, {
      ...t,
      cells: t.cells.map((r) => r.filter((_, i) => i !== at)),
      widths: t.widths.filter((_, i) => i !== at),
    }),
  };
}

export function setColWidth(b, col, px) {
  const t = tableOf(b);
  const widths = t.widths.map((w, i) => (i === col ? Math.max(TABLE_MIN_WIDTH, Math.round(px)) : w));
  return setTable(b, { ...t, widths });
}

/** Tab으로 다음 칸. 마지막 칸이면 새 줄을 만들어요. */
export function tabNext(b, row, col) {
  const t = tableOf(b);
  const cols = t.cells[0].length;
  if (col + 1 < cols) return { block: b, row, col: col + 1 };
  if (row + 1 < t.cells.length) return { block: b, row: row + 1, col: 0 };
  const r = addRow(b);
  return { block: r.block, row: r.ok ? row + 1 : row, col: r.ok ? 0 : col, tooBig: !r.ok };
}

/** 엑셀·웹에서 붙여 넣은 글(탭으로 나뉜 줄들) → 표. 12칸 넘으면 잘라 내고 cut=true. */
export function tableFromPaste(text) {
  const rows = text.replace(/\r/g, "").split("\n").filter((l) => l !== "").map((l) => l.split("\t"));
  const width = Math.max(...rows.map((r) => r.length));
  const cols = Math.min(width, TABLE_MAX_COLS);
  const used = rows.slice(0, TABLE_MAX_ROWS);
  const t = tableBlock(used.length, cols);
  t.table.cells = used.map((r) => Array.from({ length: cols }, (_, i) => (r[i] ?? "").trim()));
  return { block: t, cut: width > TABLE_MAX_COLS || rows.length > TABLE_MAX_ROWS };
}

// ── A1.1.5 넣기 목록 ─────────────────────────────────────────

export const INSERT_ITEMS = [
  { key: "paragraph", name: "문단", alias: ["text", "p"] },
  { key: "h1", name: "제목 1", alias: ["h1", "heading"] },
  { key: "h2", name: "제목 2", alias: ["h2"] },
  { key: "h3", name: "제목 3", alias: ["h3"] },
  { key: "bullet", name: "점 목록", alias: ["list", "bullet"] },
  { key: "number", name: "번호 목록", alias: ["number", "ol"] },
  { key: "check", name: "체크 목록", alias: ["todo", "check"] },
  { key: "quote", name: "인용", alias: ["quote"] },
  { key: "code", name: "코드", alias: ["code"] },
  { key: "divider", name: "구분선", alias: ["hr", "divider"] },
  { key: "table", name: "표", alias: ["table"] },
  { key: "figure", name: "그림", alias: ["image", "img"] },
  { key: "diagram", name: "도식", alias: ["diagram"] },
  { key: "embed", name: "조각", alias: ["embed"] },
  { key: "task", name: "할 일", alias: ["task"] },
];

const CHOSUNG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
export function chosung(text) {
  return [...text].map((ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    return c >= 0 && c < 11172 ? CHOSUNG[Math.floor(c / 588)] : ch;
  }).join("");
}

/** "/" 목록을 열어도 되는 자리인지: 줄 맨 앞이거나 띄어쓰기 뒤, 코드 블록 밖. */
export function canOpenInsert(blockType, textBefore) {
  if (blockType === "code") return false;
  return textBefore === "" || /\s$/.test(textBefore);
}

/** 거르기. 최근 쓴 것 3개가 먼저 와요. 20자를 넘으면 null(닫힘). */
export function filterInsert(query, recent = []) {
  if (query.length > 20) return null;
  const q = query.trim().toLowerCase();
  const hit = (it) => !q || it.name.toLowerCase().startsWith(q) || chosung(it.name).startsWith(q)
    || it.alias.some((a) => a.startsWith(q)) || it.name.includes(q);
  const items = INSERT_ITEMS.filter(hit);
  const recentKeys = recent.slice(0, 3);
  const first = recentKeys.map((k) => items.find((it) => it.key === k)).filter(Boolean);
  return { recent: first, all: items.filter((it) => !first.includes(it)) };
}

export function rememberRecent(recent, key) {
  return [key, ...recent.filter((k) => k !== key)].slice(0, 3);
}

// ── A1.1.6 블록 옮기기 ───────────────────────────────────────

/** 고른 범위 [from, to]를 한 칸 위(-1)·아래(+1)로. 끝이면 그대로. */
export function moveBlocks(doc, from, to, dir) {
  const n = doc.blocks.length;
  if ((dir < 0 && from === 0) || (dir > 0 && to === n - 1)) return { doc, from, to };
  const blocks = [...doc.blocks];
  const chunk = blocks.splice(from, to - from + 1);
  blocks.splice(from + dir, 0, ...chunk);
  return { doc: withBlocks(doc, blocks), from: from + dir, to: to + dir };
}

/** 끌어 옮기기: [from,to] 범위를 target 자리(옮기기 전 번호) 앞에 놓아요. */
export function dropBlocks(doc, from, to, target) {
  if (target >= from && target <= to + 1) return doc;
  const blocks = [...doc.blocks];
  const chunk = blocks.splice(from, to - from + 1);
  const at = target > to ? target - chunk.length : target;
  blocks.splice(at, 0, ...chunk);
  return withBlocks(doc, blocks);
}

const headingLevel = (b) => (HEADING_TYPES.has(b.type) ? Number(b.type[1]) : 0);

/** 제목을 접으면 숨는 범위: 다음 같은 단계 이상 제목 전까지. [시작, 끝] 또는 null. */
export function foldRange(doc, index) {
  const lv = headingLevel(doc.blocks[index]);
  if (!lv) return null;
  let end = index;
  for (let i = index + 1; i < doc.blocks.length; i++) {
    const l = headingLevel(doc.blocks[i]);
    if (l && l <= lv) break;
    end = i;
  }
  return end > index ? [index + 1, end] : null;
}

/** 접힌 제목 목록이 있을 때 보이는 블록 번호들. */
export function visibleIndexes(doc, foldedIds = []) {
  const hidden = new Set();
  doc.blocks.forEach((b, i) => {
    if (!foldedIds.includes(b.id)) return;
    const r = foldRange(doc, i);
    if (r) for (let j = r[0]; j <= r[1]; j++) hidden.add(j);
  });
  return doc.blocks.map((_, i) => i).filter((i) => !hidden.has(i));
}

/** 찾은 블록이 접힌 곳 안이면 그 제목들을 펴요(0-3.6 찾기). */
export function unfoldFor(doc, foldedIds, index) {
  return foldedIds.filter((id) => {
    const i = doc.blocks.findIndex((b) => b.id === id);
    const r = foldRange(doc, i);
    return !(r && index >= r[0] && index <= r[1]);
  });
}

// ── A1.1.7 내보내기 (마크다운) ───────────────────────────────

/**
 * 문서를 마크다운으로. 조각(embed)은 지금 값으로 굳혀요: resolve(ref) → 값 또는 undefined(끊김).
 * 그림은 figureDir/파일이름으로 가리켜요.
 */
export function toMarkdown(doc, { resolve = () => undefined, figureDir = "그림" } = {}) {
  const lines = [];
  let num = 0;
  for (const b of doc.blocks) {
    num = b.type === "number" ? num + 1 : 0;
    const pad = "  ".repeat(b.level || 0);
    const text = (b.text ?? "").replace(/\[\[([^\]]+)\]\]/g, (_, ref) => {
      const v = resolve(ref);
      return v === undefined ? "(지워진 값)" : String(v);
    });
    switch (b.type) {
      case "h1": lines.push(`# ${text}`); break;
      case "h2": lines.push(`## ${text}`); break;
      case "h3": lines.push(`### ${text}`); break;
      case "bullet": lines.push(`${pad}- ${text}`); break;
      case "number": lines.push(`${pad}${num}. ${text}`); break;
      case "check": lines.push(`${pad}- [${b.checked ? "x" : " "}] ${text}`); break;
      case "quote": lines.push(`> ${text}`); break;
      case "code": lines.push("```", text, "```"); break;
      case "divider": lines.push("---"); break;
      case "table": {
        const [head, ...rest] = b.table.cells;
        lines.push(`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`);
        for (const r of rest) lines.push(`| ${r.join(" | ")} |`);
        break;
      }
      case "figure":
        lines.push(b.figure?.file ? `![${b.figure.alt ?? ""}](${figureDir}/${b.figure.file})` : (b.figure?.alt ?? ""));
        break;
      default: lines.push(text);
    }
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}
