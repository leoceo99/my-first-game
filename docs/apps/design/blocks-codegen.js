// 기획실 A3.6.1 파이썬으로 보기 — 시트(블록) → 파이썬 글. 같은 시트면 늘 같은 글이 나와요.
// 나뭇가지: design/plan/branches/A-design/A3.6.md · 명령은 commands.json 의 py 이름 그대로 써요.
// generatePython(project, palette, commands) → { code, map: { 줄id: [첫 코드 줄, 끝 코드 줄] } }
import { readExpr, hasMissing } from "./blocks-expr.js";
import { getDef, commandIndex } from "./blocks-palette.js";
import {
  lowerBlock, argsOf, lineProblems, exprScope, eachItem, allLines, lineNumbers, SKIP_CODES,
} from "./blocks-model.js";

const HEAD = "# 불씨 블록에서 만든 파이썬 — 읽기만 돼요. 블록에서 고치면 여기가 바뀌어요";
const ACTOR_NAMES = new Set(["x", "y", "w", "h", "r", "vx", "vy", "tag", "tags", "pos", "body", "color", "image",
  "frame", "angle", "scale", "alpha", "layer", "life", "age", "alive", "world", "mass", "drag", "visible", "flip",
  "spin", "shape", "sensor", "move", "push", "remove", "update", "draw", "animate"]);

/** 파이썬 이름으로 쓸 수 있게 */
export const ident = (name) => {
  const s = String(name).replace(/[^\p{L}\p{N}_]+/gu, "_");
  return /^\p{N}/u.test(s) ? `_${s}` : s || "_";
};
const tagName = (tag) => String(tag).trim().replace(/\s+/g, "_");

export function pyLiteral(v) {
  if (v === null || v === undefined) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return `[${v.map(pyLiteral).join(", ")}]`;
  return JSON.stringify(String(v));
}

const HELPERS = {
  _난수: `_씨 = [{seed}]

def _난수():
    _씨[0] = _씨[0] * 48271 % 2147483647
    return (_씨[0] - 1) / 2147483646`,
  _무작위: `def _무작위(a, b):
    u = _난수()
    if isinstance(a, int) and isinstance(b, int):
        return a + int(u * (b - a + 1))
    return a + u * (b - a)`,
  _나누기: `def _나누기(a, b):
    return a / b if b else 0`,
  _반올림: `def _반올림(x, n=0):
    k = 10 ** n
    return math.floor(x * k + 0.5) / k`,
  _빼기: `def _빼기(목록, 것):
    새 = list(목록)
    if 것 in 새:
        새.remove(것)
    return 새`,
  _뽑기: `def _뽑기(목록, n):
    남은, 뽑은 = list(목록), []
    while n > 0 and 남은:
        뽑은.append(남은.pop(int(_난수() * len(남은))))
        n -= 1
    return 뽑은`,
  _바꾸기: `def _바꾸기(판, i, j):
    새 = list(판)
    if 0 <= i < len(새) and 0 <= j < len(새):
        새[i], 새[j] = 새[j], 새[i]
    return 새`,
  _맞춤: `def _맞춤(판, w):
    맞음 = set()
    for i, k in enumerate(판):
        if not k:
            continue
        if i % w <= w - 3 and i + 2 < len(판) and 판[i + 1] == k and 판[i + 2] == k:
            맞음.update((i, i + 1, i + 2))
        if i + 2 * w < len(판) and 판[i + w] == k and 판[i + 2 * w] == k:
            맞음.update((i, i + w, i + 2 * w))
    return [0 if i in 맞음 else k for i, k in enumerate(판)], len(맞음)`,
  _떨어뜨림: `def _떨어뜨림(판, w):
    새 = list(판)
    for x in range(w):
        칸 = range(x, len(새), w)
        남은 = [새[i] for i in 칸 if 새[i]]
        for i, k in zip(칸, [0] * (len(칸) - len(남은)) + 남은):
            새[i] = k
    return 새`,
  _탄막: `def _탄막(나, 이름, n, speed):
    x, y = 나.pos if 나 else (0, 0)
    for i in range(n):
        r = math.pi * 2 * i / n
        game.Actor(x, y, tag=이름).push(math.cos(r) * speed, math.sin(r) * speed)`,
  블록: `class _아직없는블록:
    # 엔진에 아직 명령이 없는 블록이에요. 아무 일도 하지 않아요.
    def __getattr__(self, 이름):
        return lambda *a: False

블록 = _아직없는블록()`,
  _깊이제한: `def _깊이제한(fn):
    def 안(self, *a, **k):
        if self._깊이 >= 100:
            print("함수가 끝없이 자기를 부르고 있어요")
            return None
        self._깊이 += 1
        try:
            return fn(self, *a, **k)
        finally:
            self._깊이 -= 1
    return 안`,
};

export function generatePython(project, palette, commands, { seed = 1, run = true } = {}) {
  const index = commandIndex(commands);
  const used = new Set();
  const need = (name) => { used.add(name); if (name === "_무작위" || name === "_뽑기") used.add("_난수"); };
  const useMath = () => used.add("math");
  const codeImports = new Map();
  let closures = 0;

  const objectVars = project.variables.filter((v) => v.scope === "object");
  const attr = (v) => (ACTOR_NAMES.has(v.name) ? `값_${v.name}` : v.name);

  // ── 값과 식 ──
  const varRef = (id, of) => {
    const v = project.variables.find((x) => x.id === id);
    if (!v) return "None";
    if (v.scope === "object") return `${of ?? "나"}.${attr(v)}`;
    return `${v.scope === "game" ? "게임" : "장면값"}.${v.name}`;
  };
  const tableRef = (ast, ctx) => {
    const table = project.tables.find((t) => t.id === ast.tableId);
    const col = table.columns.find((c) => c.id === ast.colId);
    const nameCol = table.columns.find((c) => c.name === "이름") ?? table.columns.find((c) => c.type === "text");
    const key = ast.row.expr ? expr(ast.row.expr, ctx)
      : pyLiteral(table.rows.find((r) => r.id === ast.row.rowId)?.values[nameCol?.name] ?? ast.row.rowId);
    return `data.${ident(table.name)}[${key}].${ident(col.name)}`;
  };
  const PREC = { "==": 1, "!=": 1, "<": 1, "<=": 1, ">": 1, ">=": 1, "+": 2, "-": 2, "*": 3, "/": 3 };
  function expr(ast, ctx, level = 0) {
    const ev = (x, l = 0) => expr(x, ctx, l);
    switch (ast.k) {
      case "num": return String(ast.value);
      case "str": return pyLiteral(ast.value);
      case "bool": return pyLiteral(ast.value);
      case "var": return varRef(ast.id, ast.of);
      case "field": return `${ast.of}.pos[${ast.field === "x" ? 0 : 1}]`;
      case "param": return ident(ast.name);
      case "object": return ast.of;
      case "table": return tableRef(ast, ctx);
      case "neg": return `-${ev(ast.a, 4)}`;
      case "bin": {
        if (ast.op === "/") { need("_나누기"); return `_나누기(${ev(ast.a)}, ${ev(ast.b)})`; }
        const p = PREC[ast.op];
        // 비교를 비교 안에 넣을 때는 괄호(파이썬의 잇단 비교를 막아요).
        const s = `${ev(ast.a, p === 1 ? 2 : p)} ${ast.op} ${ev(ast.b, p + 1)}`;
        return p < level ? `(${s})` : s;
      }
      case "call": {
        const x = ast.args.map((a) => ev(a));
        switch (ast.name) {
          case "만약": return `(${x[1]} if ${x[0]} else ${x[2]})`;
          case "작은값": return x.length > 1 ? `min(${x.join(", ")})` : x[0];
          case "큰값": return x.length > 1 ? `max(${x.join(", ")})` : x[0];
          case "반올림": need("_반올림"); useMath(); return `_반올림(${x.join(", ")})`;
          case "내림": useMath(); return `math.floor(${x[0]})`;
          case "올림": useMath(); return `math.ceil(${x[0]})`;
          case "사이": return `max(${x[1]}, min(${x[0]}, ${x[2]}))`;
          case "개수": return `len(${x[0]})`;
          case "합": return `sum(${x[0]})`;
          default: need("_무작위"); return `_무작위(${x.join(", ")})`;
        }
      }
      default: return "None";
    }
  }
  const val = (v, ctx) => {
    if (v?.expr !== undefined) {
      const ast = readExpr(exprScope(project, ctx.container), v.expr);
      return hasMissing(ast) ? "None" : expr(ast, ctx);
    }
    if (v?.value !== undefined) return varRef(v.value, v.of);
    if (v?.frames !== undefined) return String(v.frames / 60);
    if (v?.tag !== undefined) return pyLiteral(tagName(v.tag));
    return pyLiteral(v);
  };
  const tag = (v, ctx) => (typeof v === "string" ? pyLiteral(tagName(v)) : val(v, ctx));

  /** 누구 → { name, loop } — loop 이 있으면 그 태그의 물체마다. */
  const target = (who, ctx) => {
    if (who === undefined || who === "self") return ctx.hasSelf ? { name: "나" } : null;
    if (who === "other") return { name: "상대" };
    if (who.param !== undefined) return { name: ident(who.param) };
    return { name: "대상", loop: `_물체들(${pyLiteral(tagName(who.tag))})` };
  };
  const anyOf = (who, ctx, test) => {
    const t = target(who, ctx);
    if (!t) return "False";
    return t.loop ? `any(${test(t.name)} for ${t.name} in ${t.loop})` : test(t.name);
  };

  const cmdPath = (cmd) => {
    const [a, b] = cmd.split(".");
    if (!b) return index.get(cmd).py;
    if (a === "Camera") return `game.world.camera.${b}`;
    if (a === "World") return `game.world.${b}`;
    if (a === "Tilemap") { need("블록"); return `블록.지도_${b}`; } // 지금 지도를 가져오는 명령이 아직 없어요
    return b;
  };
  const cmdArgs = (def, block, ctx) => {
    const out = [];
    let skipped = false;
    for (const s of def.slots) {
      if (s.kind === "who") continue;
      const v = block.args[s.name];
      if (v === undefined || v === "") { skipped = true; continue; }
      out.push(skipped ? `${s.name}=${val(v, ctx)}` : val(v, ctx));
    }
    return out.join(", ");
  };
  const codeExpr = (def, block, ctx) => {
    const b = def.code, a = argsOf(def, block);
    const module = ident(b.file.replace(/\.py$/, ""));
    if (!codeImports.has(module)) codeImports.set(module, new Set());
    codeImports.get(module).add(b.fn);
    return `${b.fn}(${def.slots.map((s) => (s.kind === "who" ? target(a[s.name], ctx)?.name ?? "None" : val(a[s.name], ctx))).join(", ")})`;
  };
  const stub = (def, block, ctx) => {
    need("블록");
    const a = argsOf(def, block);
    const args = def.slots.map((s) => (s.kind === "who" ? target(a[s.name], ctx)?.name ?? "None" : val(a[s.name], ctx)));
    return `블록.${ident(def.label)}(${args.join(", ")})`;
  };

  // ── 조건 ──
  const OPS = { "=": "==", "≠": "!=", "≤": "<=", "≥": ">=" };
  function condOne(block, ctx) {
    const def = getDef(palette, block.name);
    const a = argsOf(def, block);
    const v = (k) => val(a[k], ctx);
    switch (def.op) {
      case "compare": return `${v("a")} ${OPS[a.cmp] ?? a.cmp} ${v("b")}`;
      case "between": return `${v("lo")} <= ${v("a")} <= ${v("hi")}`;
      case "exists": return `game.world.count(${tag(a.tag, ctx)}) > 0`;
      case "count": return `game.world.count(${tag(a.tag, ctx)}) ${OPS[a.cmp] ?? a.cmp} ${v("n")}`;
      case "tag": return anyOf(a.who, ctx, (o) => `${o}.has_tag(${v("tag")})`);
      case "chance": need("_난수"); return `_난수() * 100 < ${v("percent")}`;
      case "onscreen": return anyOf(a.who, ctx, (o) => `${o}.on_screen()`);
      case "keydown": return `game.key(${v("key")})`;
      case "distance": return anyOf(a.who, ctx,
        (o) => `any(${o}.distance_to(b) <= ${v("n")} for b in game.world.get(${tag(a.tag, ctx)}) if b is not ${o})`);
      case "has": return `${v("item")} in ${v("value")}`;
      case "cmd": {
        if (def.cmd.startsWith("Actor.")) return anyOf(block.args.who, ctx, (o) => `${o}.${cmdPath(def.cmd)}(${cmdArgs(def, block, ctx)})`);
        return `${cmdPath(def.cmd)}(${cmdArgs(def, block, ctx)})`;
      }
      case "code": return codeExpr(def, block, ctx);
      default: return stub(def, block, ctx);
    }
  }
  const condition = (block, ctx) => {
    const parts = lowerBlock(project, palette, block).map((b) => condOne(b, ctx));
    const s = parts.join(" and ");
    return block.not ? `not (${s})` : s;
  };

  // ── 동작 ──
  function action(block, ctx) {
    const def = getDef(palette, block.name);
    const a = argsOf(def, block);
    const v = (k) => val(a[k], ctx);
    const each = (fn, who = a.who) => {
      const t = target(who, ctx);
      if (!t) return ["pass  # 장면 규칙에는 '나'가 없어요"];
      return t.loop ? [`for ${t.name} in ${t.loop}:`, ...fn(t.name).map((s) => `    ${s}`)] : fn(t.name);
    };
    const ref = (k) => val(a[k], ctx);
    const first = (k, fn) => [`목표 = game.world.first(${tag(a[k], ctx)})`, "if 목표:", ...each(fn).map((s) => `    ${s}`)];
    switch (def.op) {
      case "move": return each((o) => [`${o}.move(${v("dx")}, ${v("dy")})`]);
      case "moveTo": return each((o) => [`${o}.pos = (${v("x")}, ${v("y")})`]);
      case "goto": return first("target", (o) => [`${o}.pos = 목표.pos`]);
      case "toward": return first("target", (o) => [`${o}.move_toward(*목표.pos, ${v("speed")})`]);
      case "push": return each((o) => [`${o}.push(${v("vx")}, ${v("vy")})`]);
      case "jump": return each((o) => [`${o}.push(0, ${typeof a.power === "number" ? -a.power : `-(${v("power")})`})`]);
      case "lookAt": return first("target", (o) => [`${o}.look_at(목표)`]);
      case "make": return [`game.Actor(${v("x")}, ${v("y")}, tag=${tag(a.tag, ctx)})`];
      case "remove": return each((o) => [`${o}.remove()`]);
      case "set": return [`${ref("value")} = ${v("to")}`];
      case "add": return [`${ref("value")} += ${v("n")}`];
      case "sub": return [`${ref("value")} -= ${v("n")}`];
      case "listAdd": return [`${ref("value")} = ${ref("value")} + [${v("item")}]`];
      case "listRemove": need("_빼기"); return [`${ref("value")} = _빼기(${ref("value")}, ${v("item")})`];
      case "listMove": return [`n = max(0, ${v("n")})`, `${ref("to")} = ${ref("to")} + ${ref("from")}[:n]`, `${ref("from")} = ${ref("from")}[n:]`];
      case "listPick": need("_뽑기"); return [`${ref("to")} = _뽑기(${ref("from")}, ${v("n")})`];
      case "listTake": return [`if 1 <= ${v("index")} <= len(${ref("from")}):`,
        `    ${ref("to")} = ${ref("to")} + [${ref("from")}[${v("index")} - 1]]`];
      case "fill": need("_난수"); return [`${ref("board")} = [1 + int(_난수() * ${v("kinds")}) for _ in range(${v("size")})]`];
      case "swap": need("_바꾸기"); return [`${ref("board")} = _바꾸기(${ref("board")}, ${v("a")} - 1, ${v("b")} - 1)`];
      case "match3": need("_맞춤"); return [`${ref("board")}, ${ref("into")} = _맞춤(${ref("board")}, ${v("width")})`];
      case "drop": need("_떨어뜨림"); return [`${ref("board")} = _떨어뜨림(${ref("board")}, ${v("width")})`];
      case "judge": return [`${ref("into")} = "완벽" if abs(${v("diff")}) <= 0.05 else "좋음" if abs(${v("diff")}) <= 0.12 else "놓침"`];
      case "ring": need("_탄막"); useMath(); return [`_탄막(${ctx.hasSelf ? "나" : "None"}, ${tag(a.tag, ctx)}, ${v("count")}, ${v("speed")})`];
      case "shot": return [`game.Actor(${ctx.hasSelf ? "*나.pos" : "0, 0"}, tag=${tag(a.tag, ctx)}).push(0, -${v("speed")})`];
      case "offscreen": return [`for 대상 in game.world.get(${tag(a.tag, ctx)}):`, "    if not 대상.on_screen():", "        대상.remove()"];
      case "clearTag": return [`for 대상 in game.world.get(${tag(a.tag, ctx)}):`, "    대상.remove()"];
      case "scatter": need("_난수"); return [`for _ in range(${v("n")}):`, "    x = 40 + int(_난수() * 880)",
        `    game.Actor(x, 40 + int(_난수() * 460), tag=${tag(a.tag, ctx)})`];
      case "sound": return [`game.sound(${v("sound")}${a.volume === 1 ? "" : `, ${v("volume")}`})`];
      case "tone": return [`game.tone(${v("freq")}, ${v("time")})`];
      case "burst": return [`game.burst(${v("x")}, ${v("y")}, ${v("count")}, ${v("color")})`];
      case "shake": return [`game.world.camera.shake(${v("strength")}, ${v("time")})`];
      case "say": return [`game.say(${v("text")}${a.name ? `, ${v("name")}` : ""})`];
      case "animate": return each((o) => [`${o}.animate(${v("frames")}, ${v("fps")})`]);
      case "tile": return [stub(def, block, ctx)];
      case "clear": return ["game.world.clear()"];
      case "go": return [`game.go(장면_${ident(a.scene)})`];
      case "restart": return ["game.restart()"];
      case "signal": return [`self.신호(${v("signal")})`];
      case "group": return [`self.묶음[${pyLiteral(a.group)}] = ${pyLiteral(!!a.on)}`];
      case "return": return [`return ${v("value")}`];
      case "cmd": {
        const call = (o) => `${o}${cmdPath(def.cmd)}(${cmdArgs(def, block, ctx)})`;
        if (def.cmd.startsWith("Actor.")) return each((o) => [call(`${o}.`)], block.args.who);
        if (def.draws) return [`self.그림.append(lambda: ${call("")})`];
        return [call("")];
      }
      case "code": return [codeExpr(def, block, ctx)];
      case "call": {
        const fn = project.functions.find((f) => f.id === def.fnId);
        const args = fn.params.map((p) => (p.kind === "object" ? target(a[p.name], ctx)?.name ?? "None" : val(a[p.name], ctx)));
        const call = `self.${ident(fn.name)}(${[ctx.hasSelf ? "나" : "None", ctx.hasOther ? "상대" : "None", ...args].join(", ")})`;
        return [a.into ? `${val(a.into, ctx)} = ${call}` : call];
      }
      default: return [stub(def, block, ctx)];
    }
  }

  // ── 줄 ──
  const out = [];
  const marks = new Map(); // 줄id → [첫, 끝] (out 안의 번호)
  const emit = (depth, text) => out.push(text === "" ? "" : "    ".repeat(depth) + text);
  const comment = (depth, text) => String(text).split("\n").forEach((t) => emit(depth, `# ${t}`.trimEnd()));
  const skipReason = (line, ctx) => lineProblems(project, palette, ctx.container, line, ctx.root ?? line)
    .find((p) => SKIP_CODES.has(p.code));

  function emitActions(line, from, ctx, depth) {
    let wrote = false;
    for (let i = from; i < line.actions.length; i++) {
      for (const b of lowerBlock(project, palette, line.actions[i])) {
        const def = getDef(palette, b.name);
        if (def.op === "wait") {
          const name = `_뒤${++closures}`;
          emit(depth, `def ${name}():`);
          if (!emitActions(line, i + 1, ctx, depth + 1)) emit(depth + 1, "pass");
          emit(depth, `game.after(${val(argsOf(def, b).time, ctx)}, ${name})`);
          return true;
        }
        for (const s of action(b, ctx)) emit(depth, s);
        wrote = true;
      }
    }
    return emitItems(line.children, { ...ctx, root: ctx.root ?? line }, depth) || wrote;
  }

  /** 줄 안(조건과 동작). 코드가 한 줄이라도 있으면 true. */
  function emitBody(line, ctx, depth) {
    const conds = line.conds.map((c) => condition(c, ctx));
    if (conds.length) {
      const joined = conds.length === 1 ? conds[0]
        : conds.map((c) => (/ (and|or) /.test(c) ? `(${c})` : c)).join(` ${line.join} `);
      emit(depth, `if ${joined}:`);
      depth++;
    }
    const before = out.length;
    if (!emitActions(line, 0, ctx, depth)) emit(depth, "pass");
    return out.length > before;
  }

  /** 하위 줄·함수 안의 줄 */
  function emitItems(items, ctx, depth) {
    let wrote = false;
    for (const x of items) {
      if (x.kind === "memo") comment(depth, x.text);
      else if (x.kind === "group") {
        comment(depth, `묶음: ${x.name}`);
        if (toggled.has(x.name)) {
          emit(depth, `if self.묶음[${pyLiteral(x.name)}]:`);
          if (!emitItems(x.items, ctx, depth + 1)) emit(depth + 1, "pass");
          wrote = true;
        } else if (x.on) wrote = emitItems(x.items, ctx, depth) || wrote;
        else comment(depth, "(끈 묶음)");
      } else {
        const start = out.length;
        if (!x.on) comment(depth, "(끈 줄)");
        else if (skipReason(x, ctx)) comment(depth, skipText(skipReason(x, ctx)));
        else wrote = emitBody(x, ctx, depth) || wrote;
        marks.set(x.id, [start, out.length - 1]);
      }
    }
    return wrote;
  }
  const skipText = (p) => (p.code === "blank" ? "빈칸이 있어 건너뜀" : `건너뜀: ${p.message}`);

  // 게임 중에 켜고 끄는 묶음
  const toggled = new Set();
  const groups = new Map();
  for (const c of [...project.boards, ...project.functions]) {
    eachItem(c.items, (x) => {
      if (x.kind === "group") groups.set(x.name, x.on);
      if (x.kind === "line") {
        for (const b of x.actions) if (getDef(palette, b.name)?.op === "group") toggled.add(b.args.group);
      }
    });
  }

  const everyBlock = [...project.boards, ...project.functions].flatMap((c) => allLines(c))
    .flatMap((l) => [l.event, ...l.conds, ...l.actions]).filter(Boolean)
    .flatMap((b) => lowerBlock(project, palette, b));
  const uses = (op) => everyBlock.some((b) => getDef(palette, b.name)?.op === op);
  const draws = everyBlock.some((b) => getDef(palette, b.name)?.draws);
  const hasSignals = uses("signal");

  const scenes = [...new Set([
    ...(project.scenes?.length ? project.scenes : ["처음"]),
    ...project.boards.filter((b) => b.attach.kind === "scene").map((b) => b.attach.name),
    ...everyBlock.filter((b) => getDef(palette, b.name)?.op === "go" && b.args.scene).map((b) => b.args.scene),
  ])];
  const base = project.functions.length ? "블록장면" : "game.Scene";

  if (project.functions.length) {
    need("_깊이제한");
    emit(0, "class 블록장면(game.Scene):");
    for (const fn of project.functions) {
      emit(1, "@_깊이제한");
      emit(1, `def ${ident(fn.name)}(${["self", "나", "상대", ...fn.params.map((p) => ident(p.name))].join(", ")}):`);
      const ctx = { container: fn, hasSelf: true, hasOther: true };
      if (objectVars.length) emit(2, "_준비(나, 상대)");
      if (!emitItems(fn.items, ctx, 2)) emit(2, "pass");
      emit(0, "");
    }
    emit(0, "");
  }

  for (const scene of scenes) {
    const inits = [], starts = [], updates = [], watchers = [], signals = [], methods = [];
    const boards = project.boards.filter((b) => b.attach.kind === "object" || b.attach.name === scene);
    for (const board of boards) {
      const prefix = project.boards.length > 1 ? `판${project.boards.indexOf(board) + 1}_` : "";
      const numbers = lineNumbers(board);
      const self = board.attach.kind === "object" ? tagName(board.attach.name) : null;
      eachItem(board.items, (x, { depth, groups: chain }) => {
        if (depth !== 1) return;
        if (x.kind === "memo") { methods.push({ memo: x.text }); return; }
        if (x.kind === "group") { methods.push({ memo: `묶음: ${x.name}` }); return; }
        const name = `${prefix}줄${numbers.get(x.id)}`;
        const eb = x.event ? lowerBlock(project, palette, x.event)[0] : null;
        const def = eb ? getDef(palette, eb.name) : null;
        const a = def ? argsOf(def, eb) : {};
        const off = chain.find((g) => !g.on && !toggled.has(g.name));
        const skip = skipReason(x, { container: board });
        if (!x.on || off || skip) {
          methods.push({ line: x, memo: !x.on ? "(끈 줄)" : off ? "(끈 묶음)" : skipText(skip), id: x.id });
          return;
        }
        const whoTag = a.who && a.who !== "self" ? tagName(a.who.tag ?? "") : self;
        const other = !!def?.other;
        const hasSelf = other ? !!whoTag : !!self;
        const ctx = { container: board, hasSelf, hasOther: other };
        const gates = chain.filter((g) => toggled.has(g.name)).map((g) => `self.묶음[${pyLiteral(g.name)}]`);
        methods.push({ line: x, name, ctx, gates, id: x.id });

        const loop = (body) => (self ? [`for 나 in _물체들(${pyLiteral(self)}):`, `    ${body}`] : [body]);
        const call = self ? `self.${name}(나)` : `self.${name}()`;
        const lambda = self ? `lambda: [self.${name}(나) for 나 in _물체들(${pyLiteral(self)})]` : `self.${name}`;
        const op = def?.op ?? "frame";
        const when = (test) => updates.push(`if ${test}:`, ...loop(call).map((s) => `    ${s}`));
        if (op === "frame") updates.push(...loop(call));
        else if (op === "start") starts.push(...loop(call));
        else if (op === "every" || op === "after") starts.push(`game.${op}(${val(a.time, ctx)}, ${lambda})`);
        else if (op === "keydown") when(`game.key_pressed(${val(a.key, ctx)})`);
        else if (op === "keyup") when(`game.key_released(${val(a.key, ctx)})`);
        else if (op === "tap") when("game.tapped()");
        else if ((op === "collide" || op === "zone_in") && whoTag) {
          starts.push(`game.on_collide(${pyLiteral(whoTag)}, ${tag(a.other, ctx)}, self.${name})`);
        } else if ((op === "separate" || op === "zone_out") && whoTag) {
          const key = `(${pyLiteral(name)}, id(나))`;
          updates.push(`for 나 in _물체들(${pyLiteral(whoTag)}):`, `    지금 = 나.touching(${tag(a.other, ctx)})`,
            `    for 상대 in self.닿음.get(${key}, []):`, "        if 상대 not in 지금:",
            `            self.${name}(나, 상대)`, `    self.닿음[${key}] = 지금`);
        } else if (op === "changed") {
          const ref = val(a.value, ctx), key = pyLiteral(name);
          inits.push(`self.지난[${key}] = ${ref}`);
          watchers.push(`if self.지난[${key}] != ${ref}:`, `    self.지난[${key}] = ${ref}`, "    바뀜 = True",
            ...loop(call).map((s) => `    ${s}`));
        } else if (op === "hp0") {
          const hp = objectVars.find((v) => v.name === "체력");
          if (hp && self) {
            const key = `(${pyLiteral(name)}, id(나))`;
            updates.push(`for 나 in _물체들(${pyLiteral(self)}):`, `    끝 = 나.${attr(hp)} <= 0`,
              `    if 끝 and not self.지난.get(${key}):`, `        self.${name}(나)`, `    self.지난[${key}] = 끝`);
          }
        } else if (op === "signal") signals.push({ name: val(a.signal, ctx), body: loop(call) });
        else if (op === "anim") {
          need("블록");
          starts.push(`블록.애니메이션_이벤트(${val(a.name, ctx)}, self.${name})`);
        }
      });
    }

    emit(0, `class 장면_${ident(scene)}(${base}):`);
    emit(1, "def start(self):");
    let wrote = false;
    const put = (s) => { emit(2, s); wrote = true; };
    for (const v of project.variables) if (v.scope === "scene") put(`장면값.${v.name} = ${pyLiteral(v.initial)}`);
    if (project.functions.length || hasSignals) put("self._깊이 = 0");
    if (toggled.size) put(`self.묶음 = {${[...toggled].map((n) => `${pyLiteral(n)}: ${pyLiteral(groups.get(n) ?? true)}`).join(", ")}}`);
    if (updates.some((s) => s.includes("self.닿음"))) put("self.닿음 = {}");
    if (watchers.length || updates.some((s) => s.includes("self.지난"))) put("self.지난 = {}");
    if (draws) put("self.그림 = []");
    inits.forEach(put);
    starts.forEach(put);
    if (!wrote) emit(2, "pass");

    if (updates.length || watchers.length || draws) {
      emit(0, "");
      emit(1, "def update(self, dt):");
      if (draws) emit(2, "self.그림 = []");
      updates.forEach((s) => emit(2, s));
      if (watchers.length) {
        emit(2, "for _ in range(8):");
        emit(3, "바뀜 = False");
        watchers.forEach((s) => emit(3, s));
        emit(3, "if not 바뀜:");
        emit(4, "break");
      }
    }
    if (draws) {
      emit(0, "");
      emit(1, "def draw(self):");
      emit(2, "super().draw()");
      emit(2, "for 그리기 in self.그림:");
      emit(3, "그리기()");
    }
    if (hasSignals) {
      need("_깊이제한");
      emit(0, "");
      emit(1, "@_깊이제한");
      emit(1, "def 신호(self, 이름):");
      for (const s of signals) {
        emit(2, `if 이름 == ${s.name}:`);
        s.body.forEach((b) => emit(3, b));
      }
      if (!signals.length) emit(2, "pass");
    }
    for (const m of methods) {
      emit(0, "");
      if (!m.name) {
        const start = out.length;
        comment(1, m.memo);
        if (m.id) marks.set(m.id, [start, out.length - 1]);
        continue;
      }
      const start = out.length;
      emit(1, `def ${m.name}(self, 나=None, 상대=None):`);
      if (objectVars.length) emit(2, "_준비(나, 상대)");
      if (m.gates.length) {
        emit(2, `if not (${m.gates.join(" and ")}):`);
        emit(3, "return");
      }
      emitBody(m.line, m.ctx, 2);
      marks.set(m.id, [start, out.length - 1]);
    }
    emit(0, "");
    emit(0, "");
  }
  if (run) emit(0, `game.run(장면_${ident(scenes[0])})`);

  // ── 머리말: import·값·도우미 (본문을 만든 뒤에 무엇이 필요한지 알아요) ──
  const head = [HEAD];
  if (used.has("math")) head.push("import math");
  head.push("import game");
  for (const [module, fns] of codeImports) head.push(`from ${module} import ${[...fns].join(", ")}`);
  head.push("");
  if (project.machines?.length) head.push("# 상태 그림은 아직 파이썬으로 바꾸지 않아요", "");
  const saved = project.variables.filter((v) => v.saved).map((v) => v.name);
  if (saved.length) head.push(`# 껐다 켜도 남는 값: ${saved.join(", ")} (저장 명령이 생기면 이어요)`, "");
  for (const [scope, cls] of [["game", "게임"], ["scene", "장면값"]]) {
    const list = project.variables.filter((v) => v.scope === scope);
    if (!list.length) continue;
    head.push(`class ${cls}:`, ...list.map((v) => `    ${v.name} = ${pyLiteral(v.initial)}`), "");
  }
  for (const name of Object.keys(HELPERS)) {
    if (used.has(name)) head.push(...HELPERS[name].replace("{seed}", String(Math.abs(Math.trunc(seed)) % 2147483647 || 1)).split("\n"), "");
  }
  if (objectVars.length) {
    head.push("def _준비(*물체들):", "    for o in 물체들:", "        if o is None:", "            continue");
    for (const v of objectVars) {
      head.push(`        if not hasattr(o, ${pyLiteral(attr(v))}):`, `            o.${attr(v)} = ${pyLiteral(v.initial)}`);
    }
    head.push("");
  }
  const body = out.join("\n");
  if (body.includes("_물체들(")) {
    head.push("def _물체들(이름):", "    목록 = game.world.get(이름)");
    if (objectVars.length) head.push("    _준비(*목록)");
    head.push("    return 목록", "");
  }
  head.push("");

  const map = Object.fromEntries([...marks].map(([id, [a, b]]) => [id, [a + head.length + 1, b + head.length + 1]]));
  return { code: `${[...head, ...out].join("\n").trimEnd()}\n`, map };
}

/** 코드 줄 번호 → 블록 줄 id (가장 좁은 것) */
export function lineAtCode(map, codeLine) {
  let best = null;
  for (const [id, [a, b]] of Object.entries(map)) {
    if (codeLine >= a && codeLine <= b && (!best || b - a < best.size)) best = { id, size: b - a };
  }
  return best?.id ?? null;
}
