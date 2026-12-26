// 기획실 A3.5 실행 보기 — 빛남·값 옆에·멈춤 점·실행 기록의 바탕 로직(그리기는 화면 쪽).
// 나뭇가지: design/plan/branches/A-design/A3.5.md
import { getDef } from "./blocks-palette.js";
import { allLines, eachItem, lineNumbers } from "./blocks-model.js";
import { slotText } from "./blocks-values.js";

export const LIT_FRAMES = 30; // 0.5초
export const NEVER_FRAMES = 600; // 10초
export const MAX_LOG = 10000;
export const BUG_LOG = 200;
export const MAX_BREAKPOINTS = 20;
export const MAX_TEXT_BADGE = 12;
export const EMPTY_LOG = "아직 움직인 줄이 없어요";

// ── A3.5.4 실행 기록 ────────────────────────────────────────

/** 같은 줄이 계속이면 ×n 으로 묶어요(⚠ 는 묶지 않아요). 1만 줄을 넘으면 옛 것부터 지워요. */
export function addLog(log, entry) {
  const last = log[log.length - 1];
  if (last && !entry.warn && !last.warn && entry.lineId && last.lineId === entry.lineId) {
    log[log.length - 1] = { ...entry, count: (last.count ?? 1) + 1 };
  } else log.push(entry);
  if (log.length > MAX_LOG) log.splice(0, log.length - MAX_LOG);
  return log;
}

export const filterLog = (log, { rule = null, query = "" } = {}) =>
  log.filter((e) => (!rule || e.rule === rule) && (!query || `${e.rule ?? ""} ${e.text}`.includes(query)));

export const logText = (e) =>
  `${e.rule ?? ""} ${e.number ?? ""}  ${e.text}${e.count > 1 ? ` ×${e.count}` : ""}`.trim();

export const bugLog = (log) => log.slice(-BUG_LOG).map(logText);

/** 기록을 누르면 그 블록 줄로: { boardId, lineId } */
export function lineOfEntry(project, entry) {
  const board = [...project.boards, ...project.functions].find((b) => allLines(b).some((l) => l.id === entry.lineId));
  return board ? { boardId: board.id, lineId: entry.lineId } : null;
}

// ── A3.5.1 빛남 ─────────────────────────────────────────────

/** 조건을 읽을 수 있는 글로. */
export function condText(project, palette, container, block) {
  const def = getDef(palette, block.name);
  const parts = def.slots.map((s) => slotText(project, container, block.args[s.name] ?? s.default)).filter((t) => t !== "" && t !== "나");
  return `${block.not ? "아님 " : ""}${def.label} ${parts.join(" ")}`.trim();
}

const everyFrame = (palette, line) => !line.event || getDef(palette, line.event.name)?.op === "frame";

export function createRunView(project, palette, { reducedMotion = false } = {}) {
  const fired = new Map(), failed = new Map();
  let start = null, frame = 0;
  const lines = new Map();
  for (const c of [...project.boards, ...project.functions]) for (const l of allLines(c)) lines.set(l.id, { line: l, container: c });

  const lit = (id) => fired.has(id) && frame - fired.get(id) < LIT_FRAMES;
  return {
    /** 틱 뒤에 rt.tick() 결과와 rt.frame 을 넘겨요. */
    record(result, now) {
      frame = now;
      start ??= now;
      for (const id of result.fired) fired.set(id, now);
      for (const f of result.failed) failed.set(f.lineId, { frame: now, cond: f.cond });
    },
    line(id) {
      const { line, container } = lines.get(id);
      if (lit(id)) return { look: everyFrame(palette, line) || reducedMotion ? "dot" : "lit" };
      const f = failed.get(id);
      if (f && frame - f.frame < LIT_FRAMES) {
        return { look: "false", mark: "✕", reason: `조건이 거짓: ${condText(project, palette, container, f.cond)}` };
      }
      if (!fired.has(id) && !failed.has(id) && start !== null && frame - start >= NEVER_FRAMES) {
        return { look: "never", reason: "한 번도 안 움직였어요" };
      }
      return { look: "plain" };
    },
    /** 접힌 묶음 안의 줄이 움직이면 묶음 머리가 빛나요. */
    groupLit(groupId) {
      for (const c of [...project.boards, ...project.functions]) {
        let found = false;
        eachItem(c.items, (x, { groups }) => {
          if (x.kind === "line" && groups.some((g) => g.id === groupId) && lit(x.id)) found = true;
        });
        if (found) return true;
      }
      return false;
    },
  };
}

// ── A3.5.2 값 옆에 ──────────────────────────────────────────

export function valueBadge(v) {
  if (v === undefined || v === null) return "–";
  if (Array.isArray(v)) return `${v.length}개`;
  if (typeof v === "boolean") return v ? "켬" : "끔";
  if (typeof v === "number") return String(Math.round(v * 100) / 100);
  const chars = [...String(v)];
  return chars.length > MAX_TEXT_BADGE ? `${chars.slice(0, MAX_TEXT_BADGE).join("")}…` : chars.join("");
}

/**
 * 한 줄의 값 칸 옆에 보일 지금 값. { on, obj(보는 물체), visible(화면 안 줄 id) }
 * 돌려주는 값: [{ blockId, slot, name, text, full }]
 */
export function lineValues(rt, project, palette, line, { on = true, obj = null, visible = null } = {}) {
  if (!on || (visible && !visible.has(line.id))) return [];
  const out = [];
  for (const block of [line.event, ...line.conds, ...line.actions].filter(Boolean)) {
    for (const [slot, v] of Object.entries(block.args)) {
      let ids = [];
      if (v?.value !== undefined) ids = [v.value];
      else if (v?.expr !== undefined) ids = [...v.expr.matchAll(/#(v[\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
      for (const id of new Set(ids)) {
        const def = project.variables.find((x) => x.id === id);
        const now = def && (def.scope !== "object" || obj?.alive) ? rt.value(def.name, def.scope === "object" ? obj : null) : undefined;
        out.push({ blockId: block.id, slot, name: def?.name ?? "(지운_것)", text: valueBadge(now), full: now ?? null });
      }
    }
  }
  return out;
}

/** 보던 물체가 사라지면 다음 같은 물체로. */
export const watchObject = (game, tag, current) => (current?.alive ? current : game.call("World.get", [tag])[0] ?? null);

// ── A3.5.3 멈춤 점 ──────────────────────────────────────────
// 멈춤 점 = { 줄id: true(켬)|false(끔) } — 게임 데이터가 아니라 기기에만 둬요.

export function toggleBreakpoint(points, lineId) {
  if (lineId in points) {
    const next = { ...points };
    delete next[lineId];
    return { points: next };
  }
  if (Object.keys(points).length >= MAX_BREAKPOINTS) return { points, message: "멈춤 점은 20개까지예요" };
  return { points: { ...points, [lineId]: true } };
}
export const enableBreakpoint = (points, lineId, on) => (lineId in points ? { ...points, [lineId]: on } : points);
export const activeBreakpoints = (points) => new Set(Object.keys(points).filter((k) => points[k]));
export function pruneBreakpoints(points, project) {
  const alive = new Set([...project.boards, ...project.functions].flatMap((b) => allLines(b).map((l) => l.id)));
  return Object.fromEntries(Object.entries(points).filter(([id]) => alive.has(id)));
}

export function pausedText(project, palette, lineId) {
  for (const c of [...project.boards, ...project.functions]) {
    const n = lineNumbers(c).get(lineId);
    if (n === undefined) continue;
    const line = allLines(c).find((l) => l.id === lineId);
    const hint = everyFrame(palette, line) ? " 계속하면 다음 프레임에 또 멈춰요" : "";
    return `${n}번 줄에서 멈췄어요${hint}`;
  }
  return "";
}

/** 한 프레임: 멈춘 프레임을 마치고 한 프레임 더. */
export function stepFrame(rt) {
  if (rt.paused) rt.tick();
  if (!rt.paused) rt.tick();
  return rt.frame;
}

