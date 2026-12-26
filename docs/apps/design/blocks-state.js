// 기획실 A3.3 상태 그림 — 상자(상태)와 화살표. 고치기와 실행. 화면 없이 도는 바탕 로직.
// 나뭇가지: design/plan/branches/A-design/A3.3.md
// 상태 그림 = { id, name, attach, startId, states: [상자], arrows: [화살표] }
// 상자   = { id, name, x, y, end, enter: [줄], during: [줄], exit: [줄], inner: 상태 그림|null }
// 화살표 = { id, from, to, kind: "cond"|"time"|"signal", conds, time, signal, order }
import { newId } from "./blocks-model.js";

export const MAX_STATES = 50;
export const MAX_STATE_NAME = 20;
export const MAX_NEST = 2;
export const MAX_HOPS = 8;
export const MAX_HISTORY = 10;

export const newState = (name, extra = {}) =>
  ({ id: newId("s"), name, x: 0, y: 0, end: false, enter: [], during: [], exit: [], inner: null, ...extra });
export function newMachine(name, attach = { kind: "scene", name: "처음" }) {
  const start = newState("시작");
  return { id: newId("sm"), name, attach, startId: start.id, states: [start], arrows: [] };
}

/** 안팎 합친 상자 수 */
export const stateCount = (m) => m.states.reduce((n, s) => n + 1 + (s.inner ? stateCount(s.inner) : 0), 0);

export function stateNameError(machine, name, selfId) {
  if (!name?.trim()) return "이름을 써요";
  if ([...name].length > MAX_STATE_NAME) return `이름은 ${MAX_STATE_NAME}자까지예요`;
  return machine.states.some((s) => s.id !== selfId && s.name === name) ? "같은 이름의 상자가 있어요" : null;
}

export function addState(machine, name, extra = {}, total = stateCount(machine)) {
  if (total >= MAX_STATES) return { machine, message: "상자는 50개까지예요" };
  let n = name ?? "상태";
  for (let i = 2; machine.states.some((s) => s.name === n); i++) n = `${name ?? "상태"} ${i}`;
  const bad = stateNameError(machine, n);
  if (bad) return { machine, message: bad };
  const state = newState(n, extra);
  return { machine: { ...machine, states: [...machine.states, state] }, state };
}

export const patchState = (machine, id, fields) =>
  ({ ...machine, states: machine.states.map((s) => (s.id === id ? { ...s, ...fields } : s)) });

export function renameState(machine, id, name) {
  const bad = stateNameError(machine, name, id);
  return bad ? { machine, message: bad } : { machine: patchState(machine, id, { name }) };
}

export function addArrow(machine, from, to, extra = {}) {
  const has = (id) => machine.states.some((s) => s.id === id);
  if (!has(from) || !has(to)) return { machine, message: "같은 그림 안의 상자끼리만 이을 수 있어요" };
  const order = machine.arrows.filter((a) => a.from === from).length + 1;
  const arrow = { id: newId("a"), from, to, kind: "cond", conds: [], time: null, signal: "", order, ...extra };
  return { machine: { ...machine, arrows: [...machine.arrows, arrow] }, arrow };
}

export const patchArrow = (machine, id, fields) =>
  ({ ...machine, arrows: machine.arrows.map((a) => (a.id === id ? { ...a, ...fields } : a)) });

export const outgoing = (machine, stateId) =>
  machine.arrows.filter((a) => a.from === stateId).sort((a, b) => a.order - b.order);

/** Alt+↑/↓ : 나가는 화살표 차례 바꾸기 */
export function moveArrow(machine, arrowId, delta) {
  const arrow = machine.arrows.find((a) => a.id === arrowId);
  const list = outgoing(machine, arrow.from);
  const i = list.indexOf(arrow), to = i + delta;
  if (to < 0 || to >= list.length) return machine;
  [list[i], list[to]] = [list[to], list[i]];
  const order = new Map(list.map((a, n) => [a.id, n + 1]));
  return { ...machine, arrows: machine.arrows.map((a) => (order.has(a.id) ? { ...a, order: order.get(a.id) } : a)) };
}

/** 상자를 지우면 이어진 화살표도. 시작 상자를 지우면 맨 처음 만든 상자가 시작. */
export function removeState(machine, id) {
  const states = machine.states.filter((s) => s.id !== id);
  const arrows = machine.arrows.filter((a) => a.from !== id && a.to !== id);
  let { startId } = machine, message;
  if (startId === id) {
    startId = states[0]?.id ?? null;
    if (states[0]) message = `'${states[0].name}' 상자가 시작이 됐어요`;
  }
  return { machine: { ...machine, states, arrows, startId }, message };
}

export const setStart = (machine, id) => ({ ...machine, startId: id });

/** 시작이 아닌데 어떤 화살표도 안 들어오는 상자(회색). */
export const unreachable = (machine) => machine.states
  .filter((s) => s.id !== machine.startId && !machine.arrows.some((a) => a.to === s.id && a.from !== s.id))
  .map((s) => s.id);

export const arrowIncomplete = (a) =>
  (a.kind === "cond" ? !a.conds.length : a.kind === "time" ? !(a.time >= 0.1 && a.time <= 3600) : !a.signal);

export const stateLineCount = (s) => s.enter.length + s.during.length + s.exit.length;

const depthOf = (m) => 1 + Math.max(-1, ...m.states.map((s) => (s.inner ? depthOf(s.inner) : -1)));

/** 상자 메뉴 "안에 상태 그림 만들기" — 2겹까지. level = 지금 그림의 겹(바깥이 1). */
export function addInner(machine, stateId, level = 1) {
  if (level >= MAX_NEST) return { machine, message: "묶음은 2겹까지예요" };
  if (stateCount(machine) >= MAX_STATES) return { machine, message: "상자는 50개까지예요" };
  const inner = newMachine("안쪽", machine.attach);
  return { machine: patchState(machine, stateId, { inner }) };
}
export const nesting = (machine) => 1 + depthOf(machine);

/**
 * 실행. host = { machines(), scene(), owners(m), frame(), run*(items, m, owner, rule),
 *   holds(conds, m, owner), pressed(key, released), seconds(v), warn }
 */
export function createMachines(host) {
  let running = new Map(); // `${그림}:${주인}` → 자리
  const active = () => host.machines().filter((m) => m.attach.kind === "object" || m.attach.name === host.scene());
  const keyOf = (m, owner) => `${m.id}:${owner?.id ?? ""}`;

  function* enter(m, pos, stateId, owner) {
    const s = m.states.find((x) => x.id === stateId);
    pos.state = stateId;
    pos.since = host.frame();
    pos.signals = new Set();
    pos.history = [...pos.history, s.name].slice(-MAX_HISTORY);
    pos.inner = null;
    yield* host.run(s.enter, m, owner, `${m.name} › ${s.name}`);
    if (s.inner) {
      pos.inner = { machine: s.inner, state: null, history: [], signals: new Set() };
      yield* enter(s.inner, pos.inner, s.inner.startId, owner);
    }
  }
  function* leave(m, pos, owner) {
    const s = m.states.find((x) => x.id === pos.state);
    if (pos.inner) yield* leave(pos.inner.machine, pos.inner, owner);
    yield* host.run(s.exit, m, owner, `${m.name} › ${s.name}`);
  }
  const ready = (m, pos, arrow, owner) => {
    if (arrowIncomplete(arrow)) return false;
    if (arrow.kind === "time") return host.frame() - pos.since >= Math.round(arrow.time * 60);
    if (arrow.kind === "signal") return pos.signals.has(arrow.signal);
    return host.holds(arrow.conds, m, owner);
  };
  /** 바깥 화살표를 안쪽보다 먼저 봐요. 넘어갔으면 true. */
  function* hop(m, pos, owner) {
    const arrow = outgoing(m, pos.state).find((a) => ready(m, pos, a, owner));
    if (arrow) {
      yield* leave(m, pos, owner);
      pos.lastArrow = { id: arrow.id, frame: host.frame() };
      yield* enter(m, pos, arrow.to, owner);
      return true;
    }
    return pos.inner ? yield* hop(pos.inner.machine, pos.inner, owner) : false;
  }
  function* during(m, pos, owner) {
    const s = m.states.find((x) => x.id === pos.state);
    // 있는 동안의 사건 줄은 그 상태일 때만 반응해요.
    const lines = s.during.filter((l) => {
      const e = l.event;
      if (!e) return true;
      if (e.name === "ev.keydown") return host.pressed(e.args.key, false);
      if (e.name === "ev.keyup") return host.pressed(e.args.key, true);
      if (e.name === "ev.signal") return pos.signals.has(e.args.signal);
      return e.name === "ev.frame";
    }).map((l) => (l.event ? { ...l, event: null } : l));
    yield* host.run(lines, m, owner, `${m.name} › ${s.name}`);
    if (pos.inner) yield* during(pos.inner.machine, pos.inner, owner);
  }

  return {
    reset() { running = new Map(); },
    signal(name) {
      for (let pos of running.values()) for (; pos; pos = pos.inner) pos.signals.add(name);
    },
    *start() {
      for (const m of active()) {
        for (const owner of host.owners(m)) {
          const pos = { state: null, history: [], signals: new Set() };
          running.set(keyOf(m, owner), pos);
          yield* enter(m, pos, m.startId, owner);
        }
      }
    },
    *step() {
      for (const m of active()) {
        for (const owner of host.owners(m)) {
          let pos = running.get(keyOf(m, owner));
          if (!pos) {
            pos = { state: null, history: [], signals: new Set() };
            running.set(keyOf(m, owner), pos);
            yield* enter(m, pos, m.startId, owner);
          }
          yield* during(m, pos, owner);
          let hops = 0;
          while (yield* hop(m, pos, owner)) {
            if (++hops >= MAX_HOPS) {
              const names = pos.history.slice(-2).join(", ");
              host.warn(`hops:${m.id}`, `⚠ 한 프레임에 8번 넘게 오갔어요: ${names}`);
              break;
            }
          }
          for (let p = pos; p; p = p.inner) p.signals.clear();
        }
      }
    },
    /** 지금 상태 보기(A3.3.4) */
    look(machine, owner = null) {
      const pos = running.get(keyOf(machine, owner));
      if (!pos || (owner && !owner.alive)) return { gone: true, message: "보던 물체가 없어졌어요" };
      const s = machine.states.find((x) => x.id === pos.state);
      const frames = host.frame() - pos.since;
      const arrow = pos.lastArrow && host.frame() - pos.lastArrow.frame < 30 ? pos.lastArrow.id : null;
      return {
        stateId: s.id, name: s.name, seconds: frames / 60, text: `${(frames / 60).toFixed(1)}초째`,
        arrowId: arrow, history: [...pos.history],
        inner: pos.inner ? pos.inner.machine.states.find((x) => x.id === pos.inner.state).name : null,
      };
    },
    isIn(owner, name) {
      for (const [key, root] of running) {
        const own = key.split(":")[1];
        if (own && own !== owner?.id) continue;
        for (let pos = root, m = host.machines().find((x) => x.id === key.split(":")[0]); pos && m; m = pos.inner?.machine, pos = pos.inner) {
          if (m.states.find((s) => s.id === pos.state)?.name === name) return true;
        }
      }
      return false;
    },
  };
}
