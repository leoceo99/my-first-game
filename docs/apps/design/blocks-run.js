// 기획실 A3 블록 해석기 — 엔진 없이 블록을 한 틱(1/60초)씩 돌려요. 화면 없이 도는 바탕 로직.
// 명령은 모두 주입받은 game.call(명령 이름, 인자, 대상 물체) 로 보내요. createFakeGame 은 기록만 하는 가짜 엔진.
// 한 틱 차례는 엔진과 같아요: 타이머 → 매 프레임·키 줄 → 닿기 → 값이 바뀜·체력 0 → 상태 그림.
import { readExpr, hasMissing } from "./blocks-expr.js";
import { getDef } from "./blocks-palette.js";
import {
  lowerBlock, argsOf, lineProblems, exprScope, lineNumbers, eachItem, SKIP_CODES, MESSAGES,
} from "./blocks-model.js";
import { createCalc } from "./formula.js";
import { createMachines } from "./blocks-state.js";
import { addLog, valueBadge } from "./blocks-view.js";

export const FPS = 60;
export const MAX_DEPTH_CALL = 100;
export const MAX_CHANGE_LOOPS = 8;
export const MAX_MAKE_PER_FRAME = 1000;
const HP_NAME = "체력";

/** 다시 돌려도 같은 무작위(파이썬으로 바꾼 코드와 같은 식). */
export function createRandom(seed = 1) {
  let s = Math.abs(Math.trunc(seed)) % 2147483647 || 1;
  return () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 기록만 하는 가짜 game. 물체의 자리·이름표·닿음만 흉내 내요. */
export function createFakeGame(objects = []) {
  let seq = 0;
  const game = {
    objects: [], calls: [], queries: [], pressed: new Set(), released: new Set(), held: new Set(),
    taps: null, frame: 0, touching: new Set(),
    add(spec = {}) {
      const o = {
        id: spec.id ?? `o${++seq}`, tags: new Set(String(spec.tag ?? "").split(/\s+/).filter(Boolean)),
        x: spec.x ?? 0, y: spec.y ?? 0, alive: true, onScreen: spec.onScreen ?? true,
      };
      game.objects.push(o);
      return o;
    },
    get: (tag) => game.objects.filter((o) => o.alive && (!tag || o.tags.has(tag))),
    press(key) { game.pressed.add(key); game.held.add(key); },
    release(key) { game.released.add(key); game.held.delete(key); },
    tap(x = 0, y = 0) { game.taps = [x, y]; },
    touch(a, b) { game.touching.add(`${a.id}|${b.id}`); },
    untouch(a, b) { game.touching.delete(`${a.id}|${b.id}`); game.touching.delete(`${b.id}|${a.id}`); },
    endFrame() { game.pressed.clear(); game.released.clear(); game.taps = null; },
    named: (name) => game.calls.filter((c) => c.name === name),
    call(name, args = [], obj = null) {
      const query = QUERIES[name];
      if (query) {
        game.queries.push(name);
        return query(game, args, obj);
      }
      game.calls.push({ name, args, target: obj?.id ?? null, frame: game.frame });
      return COMMANDS[name]?.(game, args, obj);
    },
  };
  objects.forEach((o) => game.add(o));
  return game;
}

const QUERIES = {
  key: (g, [k]) => g.held.has(k),
  key_pressed: (g, [k]) => g.pressed.has(k),
  key_released: (g, [k]) => g.released.has(k),
  tapped: (g) => g.taps,
  "World.get": (g, [tag]) => g.get(tag),
  "World.first": (g, [tag]) => g.get(tag)[0] ?? null,
  "World.count": (g, [tag]) => g.get(tag).length,
  "Actor.touching": (g, [tag], o) => g.get(tag).filter((b) => b !== o
    && (g.touching.has(`${o.id}|${b.id}`) || g.touching.has(`${b.id}|${o.id}`))),
  "Actor.has_tag": (g, [tag], o) => o.tags.has(tag),
  "Actor.on_screen": (g, a, o) => o.onScreen,
  "Actor.distance_to": (g, [b], o) => Math.hypot(b.x - o.x, b.y - o.y),
  "Actor.pos": (g, a, o) => [o.x, o.y],
};
const COMMANDS = {
  Actor: (g, [x, y, tag]) => g.add({ x, y, tag }),
  "Actor.move": (g, [dx, dy], o) => { o.x += dx; o.y += dy; },
  "Actor.pos=": (g, [x, y], o) => { o.x = x; o.y = y; },
  "Actor.remove": (g, a, o) => { o.alive = false; },
  "World.clear": (g) => { g.objects.forEach((o) => { o.alive = false; }); },
};

class Return { constructor(value) { this.value = value; } }
class Abort { constructor(message) { this.message = message; } }

/**
 * createRuntime({ project, palette, game, code, seed, saved, scene, breakpoints, machines })
 *   code: { 함수이름: JS 함수 }(등록한 코드 블록 흉내), saved: loadSaved().values, breakpoints: Set(줄 id)
 * start() 다음 tick() 을 부를 때마다 1/60초. 멈춤 점에 걸리면 { paused: 줄id } — tick() 을 다시 부르면 이어 가요.
 */
export function createRuntime(options) {
  const {
    palette, game, code = {}, seed = 1, saved = {}, breakpoints = new Set(),
  } = options;
  let project = options.project;
  let calc = createCalc({ tables: project.tables });
  const random = createRandom(seed);
  const rt = {
    frame: 0, scene: options.scene ?? project.scenes?.[0] ?? "처음",
    values: {}, objectValues: new Map(), log: [], fired: [], failed: [], paused: null,
  };
  let timers = [], groupState = new Map(), problemCache = new Map(), parsed = new Map();
  let touching = new Map(), watched = new Map(), hpSeen = new Map(), logged = new Set();
  let pending = null, nextScene = null, restartWanted = false, made = 0, sceneFrame = 0, depth = 0;

  const note = (text, extra = {}) => addLog(rt.log, { frame: rt.frame, time: rt.frame / FPS, text, ...extra });
  const warnOnce = (key, text, extra = {}) => {
    if (logged.has(key)) return;
    logged.add(key);
    note(text, { warn: true, ...extra });
  };

  // ── 값 ──
  const varOf = (id) => project.variables.find((v) => v.id === id);
  const initial = (v) => structuredClone(v.initial);
  const resetValues = (scopes) => {
    for (const v of project.variables) {
      if (!scopes.includes(v.scope)) continue;
      rt.values[v.id] = v.saved && v.id in saved ? structuredClone(saved[v.id]) : initial(v);
    }
  };
  const bag = (obj) => {
    let m = rt.objectValues.get(obj.id);
    if (!m) rt.objectValues.set(obj.id, (m = {}));
    return m;
  };
  const read = (id, obj) => {
    const v = varOf(id);
    if (!v) return 0;
    if (v.scope !== "object") return rt.values[id];
    if (!obj) return initial(v);
    const m = bag(obj);
    if (!(id in m)) m[id] = initial(v);
    return m[id];
  };
  const write = (ctx, id, obj, next) => {
    const v = varOf(id);
    if (!v || (v.scope === "object" && !obj)) return;
    const before = read(id, obj);
    if (v.scope === "object") bag(obj)[id] = next; else rt.values[id] = next;
    ctx.changes?.push(`${v.name} ${valueBadge(before)}→${valueBadge(next)}`);
  };

  // ── 식 ──
  const objectOf = (of, ctx) => (of === "상대" ? ctx.other : of === "나" || of === null ? ctx.self : ctx.locals?.[of]);
  const tableValue = (ast, ctx) => {
    const table = project.tables.find((t) => t.id === ast.tableId);
    let rowId = ast.row.rowId;
    if (ast.row.expr) {
      const key = evaluate(ast.row.expr, ctx);
      const nameCol = table.columns.find((c) => c.name === "이름") ?? table.columns.find((c) => c.type === "text");
      rowId = table.rows.find((r) => r.id === key || r.values[nameCol?.name] === key)?.id;
      if (!rowId) {
        warnOnce(`row:${ast.tableId}:${key}`, `⚠ '${key}' 줄이 없어요`);
        return 0;
      }
    }
    if (!table.rows.some((r) => r.id === rowId)) {
      warnOnce(`row:${ast.tableId}:${rowId}`, "⚠ 지운 줄을 쓰고 있어요");
      return 0;
    }
    return calc.get(table.id, rowId, ast.colId).value ?? 0;
  };
  function evaluate(ast, ctx) {
    const ev = (x) => evaluate(x, ctx);
    switch (ast.k) {
      case "num": case "str": case "bool": return ast.value;
      case "var": return read(ast.id, ast.of ? objectOf(ast.of, ctx) : null);
      case "field": return objectOf(ast.of, ctx)?.[ast.field] ?? 0;
      case "param": return ctx.locals?.[ast.name];
      case "object": return objectOf(ast.of, ctx)?.id ?? null;
      case "table": return tableValue(ast, ctx);
      case "neg": return -ev(ast.a);
      case "bin": {
        const a = ev(ast.a), b = ev(ast.b);
        switch (ast.op) {
          case "+": return a + b;
          case "-": return a - b;
          case "*": return a * b;
          case "/":
            if (b === 0) { warnOnce("div0", "⚠ 0으로 나눴어요"); return 0; }
            return a / b;
          case "==": return a === b;
          case "!=": return a !== b;
          case "<": return a < b;
          case "<=": return a <= b;
          case ">": return a > b;
          default: return a >= b;
        }
      }
      case "call": {
        if (ast.name === "만약") return ev(ast.args[0]) ? ev(ast.args[1]) : ev(ast.args[2]);
        const x = ast.args.map(ev);
        switch (ast.name) {
          case "작은값": return Math.min(...x);
          case "큰값": return Math.max(...x);
          case "반올림": { const k = 10 ** (x[1] ?? 0); return Math.round(x[0] * k) / k; }
          case "내림": return Math.floor(x[0]);
          case "올림": return Math.ceil(x[0]);
          case "사이": return Math.min(Math.max(x[0], x[1]), x[2]);
          case "개수": return x[0]?.length ?? 0;
          case "합": return (x[0] ?? []).reduce((s, n) => s + n, 0);
          default: {
            const [a, b] = x, u = random();
            return Number.isInteger(a) && Number.isInteger(b) ? a + Math.floor(u * (b - a + 1)) : a + u * (b - a);
          }
        }
      }
      default: return 0;
    }
  }

  // ── 칸 ──
  const val = (v, ctx) => {
    if (v === null || v === undefined || typeof v !== "object" || Array.isArray(v)) return Array.isArray(v) ? [...v] : v;
    if (v.expr !== undefined) {
      const key = `${ctx.container?.id}\n${v.expr}`;
      let ast = parsed.get(key);
      if (!ast) parsed.set(key, (ast = readExpr(exprScope(project, ctx.container), v.expr)));
      if (hasMissing(ast)) throw new Abort("⚠ 지운 것을 써서 건너뜀");
      return evaluate(ast, ctx);
    }
    if (v.value !== undefined) return read(v.value, v.of ? objectOf(v.of, ctx) : null);
    if (v.frames !== undefined) return v.frames / FPS;
    return v;
  };
  const targets = (who, ctx) => {
    let list;
    if (who === undefined || who === "self") list = [ctx.self];
    else if (who === "other") list = [ctx.other];
    else if (who.param !== undefined) list = [ctx.locals?.[who.param]];
    else list = game.call("World.get", [who.tag]);
    return list.filter((o) => o?.alive);
  };
  const first = (tag) => game.call("World.first", [tag]);

  // ── 조건 ──
  const compare = (a, op, b) => ({
    "=": a === b, "==": a === b, "≠": a !== b, "!=": a !== b,
    "<": a < b, "≤": a <= b, "<=": a <= b, ">": a > b, "≥": a >= b, ">=": a >= b,
  })[op] ?? false;

  function condition(block, ctx) {
    const def = getDef(palette, block.name);
    const a = argsOf(def, block);
    const v = (k) => val(a[k], ctx);
    const some = (fn) => targets(a.who, ctx).some(fn);
    switch (def.op) {
      case "compare": return compare(v("a"), a.cmp, v("b"));
      case "between": return v("a") >= v("lo") && v("a") <= v("hi");
      case "exists": return game.call("World.count", [v("tag")]) > 0;
      case "count": return compare(game.call("World.count", [v("tag")]), a.cmp, v("n"));
      case "state": return machines.isIn(ctx.self, v("state"));
      case "tag": return some((o) => game.call("Actor.has_tag", [v("tag")], o));
      case "chance": { const p = v("percent"); return random() * 100 < p; }
      case "onscreen": return some((o) => game.call("Actor.on_screen", [], o));
      case "onground": warnOnce("onground", "⚠ '땅에 있음'은 아직 엔진 명령이 없어요"); return false;
      case "keydown": return !!game.call("key", [v("key")]);
      case "distance": {
        const n = v("n");
        return some((o) => game.call("World.get", [v("tag")])
          .some((b) => b !== o && game.call("Actor.distance_to", [b], o) <= n));
      }
      case "timer": return timers.some((t) => t.name === v("name"));
      case "has": return (v("value") ?? []).includes(v("item"));
      case "cmd": return commandCall(def, block, ctx).some(Boolean);
      case "code": return !!codeCall(def, block, ctx);
      default: return false;
    }
  }
  const test = (block, ctx) => lowerBlock(project, palette, block)
    .every((b) => condition(b, ctx)) !== !!block.not;

  function holds(conds, join, ctx) {
    const good = (c) => test(c, ctx);
    if (!conds.length) return { ok: true };
    if (join === "or") return conds.some(good) ? { ok: true } : { ok: false, cond: conds[0] };
    const bad = conds.find((c) => !good(c));
    return bad ? { ok: false, cond: bad } : { ok: true };
  }

  // ── 명령 ──
  function commandCall(def, block, ctx) {
    const args = def.slots.filter((s) => s.kind !== "who").map((s) => {
      const v = block.args[s.name];
      return v === undefined ? s.default : val(v, ctx);
    });
    while (args.length && (args.at(-1) === undefined || args.at(-1) === null)) args.pop();
    if (def.cmd.startsWith("Actor.")) return targets(block.args.who, ctx).map((o) => game.call(def.cmd, args, o));
    return [game.call(def.cmd, args)];
  }

  function codeCall(def, block, ctx) {
    const b = def.code, a = argsOf(def, block);
    const fn = code[b.fn];
    if (!fn) throw new Abort("⚠ 코드에서 사라졌어요");
    const args = def.slots.map((s) => (s.kind === "who" ? targets(a[s.name], ctx)[0] : val(a[s.name], ctx)));
    try {
      return fn(...args);
    } catch (e) {
      throw new Abort(`⚠ '${b.label}' 함수에서 오류: ${e.message} (${b.file} ${b.line}줄)`);
    }
  }

  // ── 동작 ──
  const listOf = (ref, ctx) => [...(val(ref, ctx) ?? [])];
  const store = (ctx, ref, value) => {
    if (Array.isArray(value) && value.length > 10000) throw new Abort("⚠ 목록은 1만 개까지예요");
    write(ctx, ref.value, ref.of ? objectOf(ref.of, ctx) : null, value);
  };
  const make = (tag, x, y) => {
    if (++made > MAX_MAKE_PER_FRAME) throw new Abort("⚠ 한 프레임에 1000개를 넘게 만들어서 멈췄어요");
    return game.call("Actor", [x, y, tag]);
  };

  function* action(block, ctx) {
    const def = getDef(palette, block.name);
    const a = argsOf(def, block);
    const v = (k) => val(a[k], ctx);
    const each = (fn) => targets(a.who, ctx).forEach(fn);
    switch (def.op) {
      case "move": { const dx = v("dx"), dy = v("dy"); each((o) => game.call("Actor.move", [dx, dy], o)); break; }
      case "moveTo": each((o) => game.call("Actor.pos=", [val(a.x, { ...ctx, self: o }), val(a.y, { ...ctx, self: o })], o)); break;
      case "goto": { const t = first(v("target")); if (t) each((o) => game.call("Actor.pos=", game.call("Actor.pos", [], t), o)); break; }
      case "toward": {
        const t = first(v("target"));
        if (t) each((o) => game.call("Actor.move_toward", [...game.call("Actor.pos", [], t), v("speed")], o));
        break;
      }
      case "push": each((o) => game.call("Actor.push", [v("vx"), v("vy")], o)); break;
      case "jump": each((o) => game.call("Actor.push", [0, -v("power")], o)); break;
      case "lookAt": { const t = first(v("target")); if (t) each((o) => game.call("Actor.look_at", game.call("Actor.pos", [], t), o)); break; }
      case "make": make(v("tag"), v("x"), v("y")); break;
      case "remove": each((o) => game.call("Actor.remove", [], o)); break;
      case "set": case "add": case "sub": {
        const ref = a.value;
        const current = val(ref, ctx);
        const next = def.op === "set" ? v("to") : def.op === "add" ? current + v("n") : current - v("n");
        store(ctx, ref, next);
        break;
      }
      case "listAdd": store(ctx, a.value, [...listOf(a.value, ctx), v("item")]); break;
      case "listRemove": {
        const list = listOf(a.value, ctx), i = list.indexOf(v("item"));
        if (i >= 0) list.splice(i, 1);
        store(ctx, a.value, list);
        break;
      }
      case "listMove": {
        const from = listOf(a.from, ctx), to = listOf(a.to, ctx);
        to.push(...from.splice(0, Math.max(0, v("n"))));
        store(ctx, a.from, from);
        store(ctx, a.to, to);
        break;
      }
      case "listPick": {
        const pool = listOf(a.from, ctx), out = [];
        for (let i = v("n"); i > 0 && pool.length; i--) out.push(...pool.splice(Math.floor(random() * pool.length), 1));
        store(ctx, a.to, out);
        break;
      }
      case "listTake": {
        const item = listOf(a.from, ctx)[v("index") - 1];
        if (item !== undefined) store(ctx, a.to, [...listOf(a.to, ctx), item]);
        break;
      }
      case "fill": {
        const size = v("size"), kinds = v("kinds");
        store(ctx, a.board, Array.from({ length: size }, () => 1 + Math.floor(random() * kinds)));
        break;
      }
      case "swap": {
        const list = listOf(a.board, ctx), i = v("a") - 1, j = v("b") - 1;
        if (list[i] !== undefined && list[j] !== undefined) [list[i], list[j]] = [list[j], list[i]];
        store(ctx, a.board, list);
        break;
      }
      case "match3": {
        const list = listOf(a.board, ctx), w = v("width"), hit = new Set();
        list.forEach((k, i) => {
          if (!k) return;
          if (i % w <= w - 3 && list[i + 1] === k && list[i + 2] === k) [i, i + 1, i + 2].forEach((x) => hit.add(x));
          if (list[i + w] === k && list[i + 2 * w] === k) [i, i + w, i + 2 * w].forEach((x) => hit.add(x));
        });
        hit.forEach((i) => { list[i] = 0; });
        store(ctx, a.board, list);
        store(ctx, a.into, hit.size);
        break;
      }
      case "drop": {
        const list = listOf(a.board, ctx), w = v("width");
        for (let x = 0; x < w; x++) {
          const cells = [];
          for (let i = x; i < list.length; i += w) cells.push(i);
          const kept = cells.map((i) => list[i]).filter(Boolean);
          cells.forEach((i, n) => { list[i] = kept[n - (cells.length - kept.length)] ?? 0; });
        }
        store(ctx, a.board, list);
        break;
      }
      case "judge": {
        const d = Math.abs(v("diff"));
        store(ctx, a.into, d <= 0.05 ? "완벽" : d <= 0.12 ? "좋음" : "놓침");
        break;
      }
      case "ring": {
        const n = v("count"), speed = v("speed"), from = ctx.self ?? { x: 0, y: 0 };
        for (let i = 0; i < n; i++) {
          const o = make(v("tag"), from.x, from.y);
          const r = (Math.PI * 2 * i) / n;
          game.call("Actor.push", [Math.cos(r) * speed, Math.sin(r) * speed], o);
        }
        break;
      }
      case "shot": {
        const from = ctx.self ?? { x: 0, y: 0 };
        const o = make(v("tag"), from.x, from.y);
        game.call("Actor.push", [0, -v("speed")], o);
        break;
      }
      case "offscreen": game.call("World.get", [v("tag")]).filter((o) => !game.call("Actor.on_screen", [], o))
        .forEach((o) => game.call("Actor.remove", [], o)); break;
      case "clearTag": game.call("World.get", [v("tag")]).forEach((o) => game.call("Actor.remove", [], o)); break;
      case "scatter": {
        for (let i = v("n"); i > 0; i--) {
          const x = 40 + Math.floor(random() * 880);
          make(v("tag"), x, 40 + Math.floor(random() * 460));
        }
        break;
      }
      case "sound": game.call("sound", [v("sound"), v("volume")]); break;
      case "tone": game.call("tone", [v("freq"), v("time")]); break;
      case "burst": game.call("burst", [v("x"), v("y"), v("count"), v("color")]); break;
      case "shake": game.call("Camera.shake", [v("strength"), v("time")]); break;
      case "say": game.call("say", a.name ? [v("text"), v("name")] : [v("text")]); break;
      case "animate": { const frames = v("frames"); each((o) => game.call("Actor.animate", [frames, v("fps")], o)); break; }
      case "tile": game.call("Tilemap.set", [v("col"), v("row"), v("ch")]); break;
      case "clear": game.call("World.clear", []); break;
      case "go": { const s = v("scene"); game.call("go", [s]); nextScene = s; break; }
      case "restart": game.call("restart", []); restartWanted = true; break;
      case "signal": yield* emit(v("signal")); break;
      case "group": groupState.set(v("group"), !!v("on")); break;
      case "return": throw new Return(v("value"));
      case "timerStop": { const n = v("name"); timers = timers.filter((t) => t.name !== n); break; }
      case "ability": case "effect": warnOnce(def.op, `⚠ '${def.label}'는 아직 엔진 명령이 없어요`); break;
      case "cmd": commandCall(def, block, ctx); break;
      case "code": codeCall(def, block, ctx); break;
      case "call": yield* callFunction(def, a, ctx); break;
      default: break;
    }
  }

  function* callFunction(def, a, ctx) {
    const fn = project.functions.find((f) => f.id === def.fnId);
    if (depth >= MAX_DEPTH_CALL) throw new Abort(`⚠ ${MESSAGES.recursion}`);
    const locals = {};
    for (const p of fn.params) locals[p.name] = p.kind === "object" ? targets(a[p.name], ctx)[0] : val(a[p.name], ctx);
    depth++;
    let result;
    try {
      yield* runItems(fn.items, { ...ctx, container: fn, locals });
    } catch (e) {
      if (!(e instanceof Return)) throw e;
      result = e.value;
    } finally {
      depth--;
    }
    if (a.into && result !== undefined) store(ctx, a.into, result);
  }

  // ── 줄 ──
  const problemsOf = (line, ctx) => {
    let p = problemCache.get(line.id);
    if (!p) {
      p = lineProblems(project, palette, ctx.container, line, ctx.root ?? line).filter((x) => SKIP_CODES.has(x.code));
      problemCache.set(line.id, p);
    }
    return p;
  };
  const numbersOf = (container) => lineNumbers(container);

  function* runActions(line, from, ctx) {
    for (let i = from; i < line.actions.length; i++) {
      for (const b of lowerBlock(project, palette, line.actions[i])) {
        const def = getDef(palette, b.name);
        if (def.op === "wait") {
          const time = val(argsOf(def, b).time, ctx);
          after(time, () => guard(line, ctx, function* rest(c) {
            yield* runActions(line, i + 1, c);
          }));
          return;
        }
        yield* action(b, ctx);
      }
    }
    yield* runItems(line.children, { ...ctx, root: ctx.root ?? line });
  }

  /** 줄에서 난 오류는 그 줄만 건너뛰고 기록해요 — 게임은 멈추지 않아요. */
  function* guard(line, ctx, body) {
    const changes = [];
    const c = { ...ctx, changes };
    try {
      yield* body(c);
    } catch (e) {
      // 함수 밖의 "돌려주기"는 그 줄만 끝내요.
      if (e instanceof Return && !ctx.container.params) return;
      if (!(e instanceof Abort)) throw e;
      warnOnce(`${line.id}:${e.message}`, e.message, { lineId: line.id, rule: ctx.rule, number: numbersOf(ctx.container).get(line.id) });
      return;
    }
    if (changes.length) {
      note(changes.join(", "), { lineId: line.id, rule: ctx.rule, number: numbersOf(ctx.container).get(line.id) });
    }
  }

  function* runLine(line, ctx) {
    if (!line.on) return;
    if (problemsOf(line, ctx).length) {
      const number = numbersOf(ctx.container).get(line.id);
      warnOnce(`blank:${line.id}`, `⚠ ${problemsOf(line, ctx).some((p) => p.code === "blank") ? "빈칸이라 건너뜀" : problemsOf(line, ctx)[0].message}`,
        { lineId: line.id, rule: ctx.rule, number });
      return;
    }
    yield* guard(line, ctx, function* body(c) {
      const h = holds(line.conds, line.join, c);
      if (!h.ok) {
        rt.failed.push({ lineId: line.id, cond: h.cond });
        return;
      }
      if (breakpoints.has(line.id)) yield { lineId: line.id };
      rt.fired.push(line.id);
      yield* runActions(line, 0, c);
    });
  }

  const groupOn = (g) => groupState.get(g.name) ?? g.on;

  function* runItems(items, ctx) {
    for (const x of items) {
      if (x.kind === "line") yield* runLine(x, ctx);
      else if (x.kind === "group" && groupOn(x)) yield* runItems(x.items, { ...ctx, rule: x.name });
    }
  }

  // ── 사건 ──
  const activeBoards = () => project.boards.filter((b) => b.attach.kind === "object" || b.attach.name === rt.scene);

  /** 맨 바깥 줄: [{ board, line, groups }] — 사건이 없는 줄은 "매 프레임". */
  const topLines = () => {
    const out = [];
    for (const board of activeBoards()) {
      eachItem(board.items, (x, { depth: d, groups }) => {
        if (x.kind !== "line" || d !== 1) return;
        const eb = x.event ? lowerBlock(project, palette, x.event)[0] : null;
        const def = eb ? getDef(palette, eb.name) : null;
        out.push({ board, line: x, groups, block: eb, op: def?.op ?? (x.event ? "unknown" : "frame"), args: def ? argsOf(def, eb) : {} });
      });
    }
    return out;
  };
  const selves = (board) => (board.attach.kind === "object" ? game.call("World.get", [board.attach.name]) : [null]);
  const context = (entry, self, other = null) => ({
    container: entry.board, self, other, rule: entry.groups.at(-1)?.name ?? entry.board.name,
  });
  function* fire(entry, self, other) {
    if (!entry.groups.every(groupOn)) return;
    if (self && !self.alive) return;
    yield* runLine(entry.line, context(entry, self, other));
  }
  function* fireAll(entry) {
    for (const self of selves(entry.board)) yield* fire(entry, self);
  }

  const after = (seconds, run, every = null, name = null) => {
    const frames = Math.max(1, Math.round(seconds * FPS));
    timers.push({ at: sceneFrame + frames, every: every ? frames : null, run, name });
  };

  function* emit(name) {
    if (depth >= MAX_DEPTH_CALL) throw new Abort("⚠ 신호가 끝없이 오가서 멈췄어요");
    depth++;
    try {
      machines.signal(name);
      for (const e of topLines()) if (e.op === "signal" && e.args.signal === name) yield* fireAll(e);
    } finally {
      depth--;
    }
  }

  function* startScene() {
    sceneFrame = 0;
    timers = [];
    touching = new Map();
    watched = new Map();
    hpSeen = new Map();
    resetValues(["scene"]);
    const lines = topLines();
    for (const e of lines) {
      if (e.op === "every" || e.op === "after") {
        const ctx = context(e, null);
        const t = e.args.time === undefined ? null : val(e.args.time, ctx);
        if (t === null) yield* fire(e, null);
        else after(t, function* timed() { yield* fireAll(e); }, e.op === "every");
      }
      if (e.op === "changed" && e.args.value) watched.set(e.line.id, structuredClone(read(e.args.value.value, null)));
    }
    for (const e of lines) if (e.op === "start") yield* fireAll(e);
    yield* machines.start();
  }

  function* collisions() {
    for (const e of topLines()) {
      const enter = e.op === "collide" || e.op === "zone_in";
      const leave = e.op === "separate" || e.op === "zone_out";
      if (!enter && !leave) continue;
      const who = e.args.who;
      const list = who && who !== "self" ? targets(who, context(e, null)) : selves(e.board).filter(Boolean);
      for (const self of list) {
        const key = `${e.line.id}:${self.id}`;
        const now = new Map(game.call("Actor.touching", [e.args.other], self).map((o) => [o.id, o]));
        const before = touching.get(key) ?? new Map();
        touching.set(key, now);
        const changed = enter ? [...now].filter(([id]) => !before.has(id)) : [...before].filter(([id]) => !now.has(id));
        for (const [, other] of changed) yield* fire(e, self, other);
      }
    }
  }

  function* watchers() {
    for (let round = 0; ; round++) {
      let any = false;
      for (const e of topLines()) {
        if (e.op !== "changed" || !e.args.value) continue;
        const now = read(e.args.value.value, null);
        if (JSON.stringify(now) === JSON.stringify(watched.get(e.line.id))) continue;
        if (round >= MAX_CHANGE_LOOPS) {
          warnOnce(`loop:${e.line.id}`, "⚠ 값이 끝없이 바뀌어서 이번 프레임은 8번에서 멈췄어요", { lineId: e.line.id });
          return;
        }
        watched.set(e.line.id, structuredClone(now));
        any = true;
        yield* fireAll(e);
      }
      if (!any) return;
    }
  }

  function* hpZero() {
    const hp = project.variables.find((v) => v.name === HP_NAME && v.scope === "object");
    for (const e of topLines()) {
      if (e.op !== "hp0" || !hp) continue;
      for (const self of selves(e.board).filter(Boolean)) {
        const key = `${e.line.id}:${self.id}`, dead = read(hp.id, self) <= 0;
        if (dead && !hpSeen.get(key)) yield* fire(e, self);
        hpSeen.set(key, dead);
      }
    }
  }

  function* step() {
    rt.frame++;
    sceneFrame++;
    game.frame = rt.frame;
    for (const t of [...timers]) {
      if (t.at > sceneFrame || !timers.includes(t)) continue;
      if (t.every) t.at += t.every; else timers = timers.filter((x) => x !== t);
      yield* t.run();
    }
    for (const e of topLines()) {
      if (e.op === "frame") yield* fireAll(e);
      else if (e.op === "keydown" && game.call("key_pressed", [e.args.key])) yield* fireAll(e);
      else if (e.op === "keyup" && game.call("key_released", [e.args.key])) yield* fireAll(e);
      else if (e.op === "tap" && game.call("tapped", [])) yield* fireAll(e);
      else if (e.op === "anim") {
        for (const self of selves(e.board)) if (game.anim?.has(`${self?.id}:${e.args.name}`)) yield* fire(e, self);
      }
    }
    yield* collisions();
    yield* watchers();
    yield* hpZero();
    yield* machines.step();
    game.anim?.clear();
    game.endFrame?.();
    if (restartWanted || nextScene !== null) {
      // 장면이 바뀌면 남은 기다림·타이머는 버려요.
      rt.scene = nextScene ?? rt.scene;
      nextScene = null;
      restartWanted = false;
      rt.objectValues = new Map();
      machines.reset();
      yield* startScene();
    }
  }

  const machines = createMachines({
    machines: () => project.machines ?? [],
    scene: () => rt.scene,
    owners: (m) => (m.attach.kind === "object" ? game.call("World.get", [m.attach.name]) : [null]),
    frame: () => rt.frame,
    *run(items, machine, owner, rule) {
      yield* runItems(items, { container: { id: machine.id, name: machine.name, items }, self: owner, other: null, rule });
    },
    holds: (conds, machine, owner) => conds.every((c) => test(c, { container: { id: machine.id, items: [] }, self: owner })),
    pressed: (key, released) => game.call(released ? "key_released" : "key_pressed", [key]),
    seconds: (v) => val(v, {}),
    warn: warnOnce,
  });

  const drive = (generator) => {
    made = 0;
    const r = generator.next();
    if (r.done) {
      pending = null;
      rt.paused = null;
    } else {
      pending = generator;
      rt.paused = r.value.lineId;
    }
    return { paused: rt.paused, fired: rt.fired, failed: rt.failed };
  };

  resetValues(["game", "scene"]);
  return Object.assign(rt, {
    machines,
    start() {
      rt.fired = [];
      rt.failed = [];
      return drive(startScene());
    },
    tick() {
      if (pending) return drive(pending);
      rt.fired = [];
      rt.failed = [];
      return drive(step());
    },
    run(frames) {
      for (let i = 0; i < frames && !rt.tick().paused; i++);
      return rt;
    },
    /** 이름으로 값 읽기·바꿔 보기(저장되지 않아요). 물체 값은 물체를 같이. */
    value(name, obj = null) {
      const v = project.variables.find((x) => x.name === name && (x.scope === "object") === !!obj);
      return v ? read(v.id, obj) : undefined;
    },
    setValue(name, next, obj = null) {
      const v = project.variables.find((x) => x.name === name && (x.scope === "object") === !!obj);
      if (v) write({}, v.id, obj, next);
    },
    /** 만드는 중에 고친 프로젝트(표·블록)를 바로 반영해요. */
    update(next) {
      project = next;
      calc = createCalc({ tables: next.tables });
      problemCache = new Map();
      parsed = new Map();
    },
  });
}
