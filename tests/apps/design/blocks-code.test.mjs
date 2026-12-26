// A3.6 코드 다리 — 잎 하나 = 시험 하나. 만든 파이썬은 진짜 파이썬 엔진(docs/py)에서 화면 없이 돌려 봐요.
// 끝나지 않는 함수 1초 뒤 멈추기(A3.6.2.7)는 엔진 쪽에서 해요.
// 나뭇가지: design/plan/branches/A-design/A3.6.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../../docs/apps/design/blocks-model.js";
import { lineAtCode } from "../../../docs/apps/design/blocks-codegen.js";
import { scanCode, registerCode } from "../../../docs/apps/design/blocks-code.js";
import { GENRES } from "../../../docs/apps/design/blocks-genre.js";
import { B, L, E, withValues, player, sceneBoard, boot, palette, generate, runPython } from "./blocks-helpers.mjs";
import { RULES, genreProject } from "./blocks-genre-rules.mjs";

const sound = (name) => B("do.sound", { sound: name });
const sample = () => {
  const [p, v] = withValues([{ name: "목숨", initial: 3 }]);
  const line = L(B("ev.collide", { other: "가시" }), [B("do.sub", { value: v.목숨 })]);
  const other = L(B("ev.keydown", { key: "space" }), [B("do.jump")]);
  p.boards = [player([line, other])];
  return { p, v, line, other };
};

test("A3.6.1.1 블록 줄을 고르면 맞는 코드 줄", () => {
  const { p, line, other } = sample();
  const { code, map } = generate(p);
  const text = ([a, b]) => code.split("\n").slice(a - 1, b).join("\n");
  assert.match(text(map[line.id]), /def 줄1\(self, 나=None, 상대=None\):\n\s+게임\.목숨 -= 1/);
  assert.match(text(map[other.id]), /나\.push\(0, -420\)/);
  assert.equal(lineAtCode(map, map[other.id][1]), other.id);
});

test("A3.6.1.2 1차 장르 규칙 열 개 — 파이썬 결과 = 블록 결과", () => {
  for (const genre of GENRES) {
    const rule = RULES[genre];
    const p = genreProject(genre);
    const t = boot(p, rule.actors);
    t.objects.slice(1).forEach((o) => t.game.touch(t.objects[0], o));
    t.rt.run(10);
    const scope = (name) => (p.variables.find((v) => v.name === name).scope === "game" ? "게임" : "장면값");
    const report = Object.fromEntries(rule.read.map((n) => [n, `${scope(n)}.${n}`]));
    const actors = rule.actors.map((a) => ({ ...a, x: 0, y: 0 }));
    const py = runPython(p, { actors, frames: 10, report }).report;
    for (const name of rule.read) assert.deepEqual(py[name], t.rt.value(name), `${genre} ${name}`);
  }
});

test("A3.6.1.2 조건·하위 줄·함수·신호·기다리기·묶음·키도 같은 결과", () => {
  let [p, v] = withValues([{ name: "점수" }, { name: "남은" }, { name: "가방", type: "list" }, { name: "체력", initial: 30, scope: "object" }]);
  const made = M.createFunction(p, {
    name: "더하기", params: [{ name: "얼마", kind: "number" }], returns: "number",
    items: [M.newLine({ actions: [B("do.add", { value: v.점수, n: { expr: "얼마" } }), B("do.return", { value: E(p, "#" + v.점수.value) })] })],
  });
  p = made.project;
  const group = M.newGroup("보너스", [L(B("ev.signal", { signal: "보너스" }), [B("do.add", { value: v.점수, n: 1000 })])]);
  group.on = false;
  p.boards = [player([
    L(B("ev.start"), [B(`fn:${made.fn.id}`, { 얼마: 7, into: v.남은 }), B("do.wait", { time: 0.1 }), B("do.listAdd", { value: v.가방, item: "칼" })], {
      children: [M.newLine({
        conds: [B("if.compare", { a: E(p, "점수"), cmp: "=", b: 7 }), B("if.compare", { a: E(p, "나.체력 / 3"), cmp: "<", b: 5 })],
        join: "or", actions: [B("do.add", { value: v.점수, n: E(p, "반올림(7 / 2) + 사이(9, 0, 3)") })],
      })],
    }),
    L(B("ev.keydown", { key: "a" }), [B("do.signal", { signal: "보너스" }), B("do.group", { group: "보너스", on: true }), B("do.signal", { signal: "보너스" })]),
    L(B("ev.every", { time: 0.2 }), [B("do.sub", { value: v.체력, n: 1 })]),
    L(B("ev.changed", { value: v.점수 }), [B("do.add", { value: v.남은 })]),
  ]), sceneBoard([group])];
  const frames = Array.from({ length: 40 }, (_, i) => (i === 20 ? { pressed: ["a"], keys: ["a"] } : {}));
  const t = boot(p);
  for (const f of frames) {
    if (f.pressed) t.game.press("a");
    t.rt.run(1);
  }
  const py = runPython(p, {
    frames,
    report: { 점수: "게임.점수", 남은: "게임.남은", 가방: "게임.가방", 체력: 'game.world.first("player").체력' },
  }).report;
  assert.deepEqual(py, {
    점수: t.rt.value("점수"), 남은: t.rt.value("남은"), 가방: t.rt.value("가방"), 체력: t.rt.value("체력", t.objects[0]),
  });
  assert.equal(py.점수, 1014);
});

test("A3.6.1.3 읽기만 — 코드를 만들어도 블록은 그대로, 같은 시트면 같은 코드", () => {
  const { p } = sample();
  const before = JSON.stringify(p);
  const a = generate(p).code;
  assert.equal(JSON.stringify(p), before);
  assert.equal(generate(structuredClone(p)).code, a);
  assert.match(a, /읽기만 돼요/);
});

test("A3.6.1.4 블록 값을 바꾸면 코드 숫자도", () => {
  const { p, line } = sample();
  assert.match(generate(p).code, /게임\.목숨 -= 1/);
  p.boards[0] = M.updateBlock(p.boards[0], line.actions[0].id, (b) => ({ ...b, args: { ...b.args, n: 5 } }));
  assert.match(generate(p).code, /게임\.목숨 -= 5/);
});

test("A3.6.1.5 엔진에 없는 블록은 블록.이름(...)으로 나오고 실행됨", () => {
  const p = M.newProject({ boards: [player([L(B("ev.start"), [B("do.ability", { name: "대시" }), sound("coin")])])] });
  assert.match(generate(p).code, /블록\.능력_쓰기\("대시", 나\)/);
  assert.equal(runPython(p).sounds.length, 1);
});

test("A3.6.1.6 500줄 200ms 안", () => {
  const [p, v] = withValues([{ name: "점수" }]);
  p.boards = [player(Array.from({ length: 500 }, () =>
    L(B("ev.keydown", { key: "a" }), [B("do.add", { value: v.점수, n: E(p, "점수 * 2 + 1") })])))];
  generate(p);
  const begin = performance.now();
  generate(p);
  assert.ok(performance.now() - begin < 200);
});

test("A3.6.1 ⑧ 그리기 명령·꺼진 줄·빈칸 줄도 파이썬으로 돌아감", () => {
  const off = L(B("ev.frame"), [sound("hit")]);
  off.on = false;
  const p = M.newProject({ boards: [sceneBoard([
    L(B("ev.frame"), [B("cmd:circle", { x: 1, y: 2, r: 3, color: "red" }), B("cmd:text", { s: "안녕", x: 0, y: 0, bold: true })]),
    off, L(B("ev.frame"), [B("do.sound")]),
  ])] });
  const { code } = generate(p);
  assert.match(code, /game\.circle\(1, 2, 3, "red"\)/);
  assert.match(code, /game\.text\("안녕", 0, 0, bold=True\)/);
  assert.match(code, /# \(끈 줄\)/);
  assert.match(code, /# 빈칸이 있어 건너뜀/);
  assert.deepEqual(runPython(p).sounds, []);
});

const SOURCE = `import game

@블록("넉백 주기")
def 넉백(대상: 물체, 힘: float = 5, 횟수: int = 1, 말: str = "퍽", 크게: bool = False):
    """맞은 물체를 밀어요."""
    대상.push(힘, 0)

@블록("살아 있나")
def 살았나(대상: 물체) -> bool:
    return True
`;
const coded = () => {
  const { blocks } = registerCode([], SOURCE);
  const [p] = withValues([{ name: "수" }]);
  p.boards = [player([L(B("ev.start"), [B("code:넉백", { 대상: "self", 힘: 7 })]), L(B("ev.start"), [sound("coin")])])];
  return { p, blocks };
};

test("A3.6.2.1 저장하면 2초 안에 모음에 있음", () => {
  const begin = performance.now();
  const { blocks } = coded();
  assert.ok(palette(M.newProject(), blocks).list.some((d) => d.label === "넉백 주기"));
  assert.ok(performance.now() - begin < 2000);
});

test("A3.6.2.2 다섯 종류가 맞는 빈칸, 기본값 미리", () => {
  const d = palette(M.newProject(), coded().blocks).byName.get("code:넉백");
  assert.deepEqual(d.slots.map((s) => [s.name, s.kind, s.default]), [
    ["대상", "who", undefined], ["힘", "number", 5], ["횟수", "number", 1], ["말", "text", "퍽"], ["크게", "bool", false],
  ]);
  const odd = scanCode('@블록("x")\ndef f(값):\n    pass\n');
  assert.match(odd.warnings[0], /'값'의 종류를 알 수 없어요/);
  assert.match(scanCode('@블록("x")\ndef f():\n    pass\n@블록("x")\ndef g():\n    pass\n').warnings[0], /겹쳐요/);
});

test("A3.6.2.3 블록 실행 때 함수가 넣은 값으로 불림", () => {
  const { p, blocks } = coded();
  const calls = [];
  const t = boot(p, [{ tag: "player" }], { codeBlocks: blocks, code: { 넉백: (...args) => calls.push(args) } });
  assert.deepEqual(calls, [[t.objects[0], 7, 1, "퍽", false]]);
  const preamble = `import sys, types
_m = types.ModuleType("main")
_m.받은 = []
_m.넉백 = lambda *a: _m.받은.append(list(a[1:]))
sys.modules["main"] = _m`;
  const r = runPython(p, { code: blocks, preamble, report: { 받은: "_m.받은" } });
  assert.deepEqual(r.report.받은, [[7, 1, "퍽", false]]);
});

test("A3.6.2.4 -> bool 은 조건 자리에", () => {
  const pal = palette(M.newProject(), coded().blocks);
  assert.equal(pal.byName.get("code:살았나").category, "condition");
  assert.equal(pal.byName.get("code:넉백").category, "action");
});

test("A3.6.2.5 사라진 함수 — 빨간 표시, 게임 계속", () => {
  const { p } = coded();
  assert.equal(M.checkProject(p, palette(p))[0].message, "코드에서 사라졌어요");
  const t = boot(p);
  assert.equal(t.game.named("sound").length, 1);
});

test("A3.6.2.6 함수 오류 — 게임이 안 멈추고 코드 줄을 알림", () => {
  const { p, blocks } = coded();
  const t = boot(p, [{ tag: "player" }], { codeBlocks: blocks, code: { 넉백: () => { throw new Error("0으로 나눔"); } } });
  t.rt.run(3);
  assert.equal(t.game.named("sound").length, 1);
  assert.match(t.rt.log.find((e) => e.warn).text, /'넉백 주기' 함수에서 오류: 0으로 나눔 \(main\.py 4줄\)/);
});
