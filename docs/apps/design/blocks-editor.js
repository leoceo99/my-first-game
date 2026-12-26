// 기획실 A3.1.3 놓기 — 블록 끌어 놓기와 키보드만으로 편집하기(화면은 키만 넘겨요). 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/A-design/A3.1.md
import { getDef, searchBlocks, pushRecent } from "./blocks-palette.js";
import * as M from "./blocks-model.js";
import { setSlot, ensureGenreValues } from "./blocks-values.js";

/** 블록의 첫 빈칸(꼭 채워야 하는 칸) 이름, 없으면 null. */
export function firstEmptySlot(palette, block) {
  const slot = getDef(palette, block.name)?.slots.find((s) => s.required && (block.args[s.name] ?? "") === "");
  return slot?.name ?? null;
}

export function nextEmptySlot(palette, block, after) {
  const slots = getDef(palette, block.name)?.slots ?? [];
  const i = slots.findIndex((s) => s.name === after);
  return slots[(i + 1) % slots.length]?.name ?? null;
}

/**
 * 블록 놓기. place = { lineId: 줄id|null, column: "event"|"condition"|"action", index? }
 * 빈 판(lineId 없음)에 놓으면 새 줄을 만들어요. 맞지 않는 자리면 원래대로.
 * 돌려주는 값: { board, ok, lineId, block, slot(골라진 빈칸), message }
 */
export function dropBlock(palette, board, place, name, args = {}) {
  const def = getDef(palette, name);
  if (!def) return { board, ok: false };
  if (def.category !== place.column) return { board, ok: false, message: `'${def.label}'은(는) 이 자리에 놓을 수 없어요` };
  let next = board, lineId = place.lineId;
  if (!lineId) {
    const added = M.addLine(board, board.items.at(-1)?.id ?? null);
    if (added.message) return { board, ok: false, message: added.message };
    next = added.board;
    lineId = added.focus;
  }
  const block = M.newBlock(name, args);
  if (place.column === "event") {
    const r = M.setEvent(next, lineId, block);
    if (r.message) return { board, ok: false, message: r.message };
    next = r.board;
  } else if (place.column === "condition") next = M.addCondition(next, lineId, block);
  else next = M.addAction(next, lineId, block, place.index);
  return { board: next, ok: true, lineId, block, slot: firstEmptySlot(palette, block) };
}

// ── 키보드 ──────────────────────────────────────────────────
// 상태 = { project, palette, board, cursor, column: "left"|"right", mode: "board"|"search"|"slot",
//          query, results, pick, block, slot, typed, recent, history, message }

export function createEditor(project, palette, board) {
  return {
    project, palette, board, cursor: M.allLines(board)[0]?.id ?? null, column: "left", mode: "board",
    query: "", results: [], pick: 0, block: null, slot: null, typed: "", recent: [], history: [], message: null,
  };
}

const change = (s, board, extra = {}) =>
  (board === s.board ? { ...s, ...extra } : { ...s, board, history: [...s.history, s.board].slice(-100), ...extra });

const order = (board) => {
  const out = [];
  M.eachItem(board.items, (x) => out.push(x.id));
  return out;
};

const search = (s, query) => {
  const r = searchBlocks(s.palette, query, { side: s.column, recent: s.recent, genre: s.project.genre });
  return { ...s, mode: "search", query, results: r.results, pick: 0, message: r.message };
};

function choose(s) {
  const def = s.results[s.pick];
  if (!def) return s;
  const project = ensureGenreValues(s.project, s.palette, def.name);
  const r = dropBlock(s.palette, s.board, { lineId: s.cursor, column: def.category }, def.name);
  if (!r.ok) return { ...s, mode: "board", message: r.message };
  return change(s, r.board, {
    project, cursor: r.lineId, block: r.block.id, slot: r.slot, typed: "", mode: r.slot ? "slot" : "board",
    recent: pushRecent(s.recent, def.name), query: "", results: [], message: null,
  });
}

const findBlock = (board, id) => {
  let found = null;
  for (const l of M.allLines(board)) found ??= [l.event, ...l.conds, ...l.actions].find((b) => b?.id === id);
  return found;
};

function fill(s, move) {
  let board = s.board, message = null;
  if (s.typed !== "") ({ board, message } = setSlot(s.project, s.palette, board, s.block, s.slot, s.typed));
  const block = findBlock(board, s.block);
  const slot = move ? nextEmptySlot(s.palette, block, s.slot) : null;
  return change(s, board, { typed: "", slot, mode: slot ? "slot" : "board", message });
}

/** key = "Enter"·"Tab"·"Shift+Tab"·"Escape"·"ArrowUp"… 또는 { text: "친 글" } */
export function applyKey(s, key) {
  if (typeof key === "object") {
    if (s.mode === "slot") return { ...s, typed: s.typed + key.text };
    if (s.mode === "board" && key.text.startsWith("//") && s.cursor) {
      const r = M.typeInEmptyLine(s.board, s.cursor, key.text);
      if (r.focus) return change(s, r.board, { cursor: r.focus });
    }
    return search(s, s.query + key.text);
  }
  if (key === "Escape") return { ...s, mode: "board", query: "", results: [], slot: null, typed: "" };
  if (s.mode === "search") {
    if (key === "ArrowDown") return { ...s, pick: Math.min(s.pick + 1, s.results.length - 1) };
    if (key === "ArrowUp") return { ...s, pick: Math.max(s.pick - 1, 0) };
    if (key === "Enter") return choose(s);
    return s;
  }
  if (s.mode === "slot") {
    if (key === "Tab") return fill(s, true);
    if (key === "Enter") return fill(s, false);
    return s;
  }
  const ids = order(s.board), i = ids.indexOf(s.cursor);
  switch (key) {
    case "Enter": {
      const r = M.addLine(s.board, s.cursor);
      return change(s, r.board, { cursor: r.focus, column: "left", message: r.message ?? null });
    }
    case "Tab": case "Shift+Tab": {
      const r = (key === "Tab" ? M.indentItem : M.outdentItem)(s.board, s.cursor);
      return change(s, r.board, { message: r.message ?? null });
    }
    case "ArrowUp": return { ...s, cursor: ids[Math.max(i - 1, 0)] ?? null };
    case "ArrowDown": return { ...s, cursor: ids[Math.min(i + 1, ids.length - 1)] ?? null };
    case "ArrowLeft": return { ...s, column: "left" };
    case "ArrowRight": return { ...s, column: "right" };
    case "Alt+ArrowUp": return change(s, M.moveItem(s.board, s.cursor, -1));
    case "Alt+ArrowDown": return change(s, M.moveItem(s.board, s.cursor, 1));
    case "Ctrl+d": {
      const r = M.duplicateItem(s.board, s.cursor);
      return change(s, r.board, { cursor: r.focus ?? s.cursor, message: r.message ?? null });
    }
    case "Delete": {
      const r = M.removeItem(s.board, s.cursor);
      return change(s, r.board, { cursor: ids[i - 1] ?? order(r.board)[0] ?? null, message: r.message ?? null });
    }
    case "Ctrl+/": return change(s, M.toggleOn(s.board, s.cursor));
    case "Ctrl+g": {
      const r = M.groupItems(s.board, [s.cursor], "묶음");
      return change(s, r.board, { message: r.message ?? null });
    }
    case "Ctrl+z":
      return s.history.length ? { ...s, board: s.history.at(-1), history: s.history.slice(0, -1) } : s;
    default: return s;
  }
}
