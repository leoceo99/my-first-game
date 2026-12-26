// 아트실 C2 되돌리기 — 화면 없이 도는 바탕 로직. 100번, 한 번 끌기 = 한 번.
// 값은 바꾸지 않는(새 값을 돌려주는) 방식이라 지난 값을 그대로 쌓아 둬요. 안 바뀐 층 배열은 서로 나눠 써요.

export const MAX_UNDO = 100;

export const newHistory = (present) => ({ past: [], present, future: [], dragFrom: null });

const push = (past, v) => [...past, v].slice(-MAX_UNDO);

/** 새 값을 기록. 끄는 중이면 쌓지 않고 지금 값만 바꿔요. 같은 값이면 그대로. */
export function record(h, next) {
  if (next === h.present) return h;
  if (h.dragFrom !== null) return { ...h, present: next };
  return { past: push(h.past, h.present), present: next, future: [], dragFrom: null };
}

/** 누른 순간. */
export const beginDrag = (h) => (h.dragFrom !== null ? h : { ...h, dragFrom: h.present });

/** 손을 뗀 순간 — 그사이 바뀐 것이 한 번으로 쌓여요. */
export function endDrag(h) {
  if (h.dragFrom === null) return h;
  if (h.dragFrom === h.present) return { ...h, dragFrom: null };
  return { past: push(h.past, h.dragFrom), present: h.present, future: [], dragFrom: null };
}

export function undo(h) {
  const d = endDrag(h);
  if (!d.past.length) return d;
  return { past: d.past.slice(0, -1), present: d.past.at(-1), future: [d.present, ...d.future], dragFrom: null };
}

export function redo(h) {
  if (!h.future.length) return h;
  return { past: push(h.past, h.present), present: h.future[0], future: h.future.slice(1), dragFrom: null };
}
