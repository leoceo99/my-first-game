// A3.5 실행 보기 — 잎 하나 = 시험 하나(빛남·값·멈춤 점·기록의 판단 로직). 60 FPS(A3.5.1.6)는 화면에서 해요.
// 나뭇가지: design/plan/branches/A-design/A3.5.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../../docs/apps/design/blocks-model.js";
import * as W from "../../../docs/apps/design/blocks-view.js";
import * as T from "../../../docs/apps/design/tables.js";
import { B, L, E, withValues, player, sceneBoard, boot, generate, runPython } from "./blocks-helpers.mjs";
import { col, addTable } from "./table-helpers.mjs";

const sound = (name) => B("do.sound", { sound: name });

/** 틱마다 실행 보기에 넘겨요. */
function watch(t, p, frames, view = W.createRunView(p, t.pal)) {
  for (let i = 0; i < frames; i++) view.record(t.rt.tick(), t.rt.frame);
  return view;
}
const door = () => {
  const [p, v] = withValues([{ name: "열쇠" }]);
  const step = L(B("ev.collide", { other: "발판" }), [sound("click")]);
  const locked = L(B("ev.collide", { other: "발판" }), [sound("powerup")], { conds: [B("if.compare", { a: v.열쇠, cmp: "≥", b: 1 })] });
  const loop = L(B("ev.frame"), [sound("coin")]);
  p.boards = [player([step, locked, loop])];
  const t = boot(p, [{ tag: "player" }, { tag: "발판" }]);
  return { p, t, step, locked, loop };
};

test("A3.5.1.1 발판을 밟으면 그 줄이 빛남", () => {
  const { p, t, step } = door();
  const view = watch(t, p, 1);
  assert.equal(view.line(step.id).look, "plain");
  t.game.touch(...t.objects);
  watch(t, p, 1, view);
  assert.equal(view.line(step.id).look, "lit");
});

test("A3.5.1.2 거짓 줄은 ✕와 조건 글", () => {
  const { p, t, locked } = door();
  t.game.touch(...t.objects);
  const view = watch(t, p, 1);
  assert.deepEqual(view.line(locked.id), { look: "false", mark: "✕", reason: "조건이 거짓: 값 비교 열쇠 ≥ 1" });
});

test("A3.5.1.3 0.5초 뒤 원래 색, 10초 동안 안 움직이면 회색", () => {
  const { p, t, step } = door();
  t.game.touch(...t.objects);
  const view = watch(t, p, 30);
  assert.equal(view.line(step.id).look, "lit");
  watch(t, p, 1, view);
  assert.equal(view.line(step.id).look, "plain");
  const quiet = door();
  const q = watch(quiet.t, quiet.p, 601);
  assert.equal(q.line(quiet.step.id).reason, "한 번도 안 움직였어요");
});

test("A3.5.1.4 매 프레임 줄은 깜빡이지 않고 점", () => {
  const { p, t, loop } = door();
  const view = watch(t, p, 40);
  assert.equal(view.line(loop.id).look, "dot");
});

test("A3.5.1.5 접힌 묶음 안이 움직이면 머리가 빛남", () => {
  const board = player([L(B("ev.start"), [sound("coin")]), L(B("ev.tap"), [sound("jump")])]);
  const g = M.groupItems(board, [board.items[1].id], "문 규칙");
  const p = M.newProject({ boards: [g.board] });
  const t = boot(p);
  const view = watch(t, p, 1);
  assert.equal(view.groupLit(g.focus), false);
  t.game.tap();
  watch(t, p, 1, view);
  assert.equal(view.groupLit(g.focus), true);
});

const values = () => {
  const tables = addTable(T.newProject(), "무기", [col("이름"), col("피해", "int")], [{ 이름: "펄스총", 피해: 19 }]).tables;
  const [p, v] = withValues([{ name: "점수" }, { name: "체력", initial: 37, scope: "object" }, { name: "이름표", type: "text", initial: "아주아주 긴 이름을 가진 영웅" }], { tables });
  const line = L(B("ev.start"), [
    B("do.add", { value: v.점수, n: E(p, "무기[펄스총].피해 * 2") }),
    B("do.sub", { value: v.체력 }),
    B("do.set", { value: v.이름표, to: E(p, "이름표") }),
  ]);
  p.boards = [player([line])];
  const t = boot(p, [{ tag: "player" }, { tag: "player" }]);
  return { p, v, t, line };
};
const badges = ({ p, t, line }, options) => W.lineValues(t.rt, p, t.pal, line, options);

test("A3.5.2.1 옆에 보이는 값이 게임의 체력과 같음", () => {
  const s = values();
  const [a] = s.t.objects;
  const hp = badges(s, { obj: a }).find((x) => x.name === "체력");
  assert.equal(hp.full, s.t.rt.value("체력", a));
  assert.equal(hp.text, "36");
});

test("A3.5.2.2 식의 결과가 보임", () => {
  const s = values();
  assert.equal(badges(s, { obj: s.t.objects[0] }).find((x) => x.name === "점수").text, "76");
});

test("A3.5.2.3 고른 적의 값, 사라지면 다음 물체", () => {
  const s = values();
  const [a, b] = s.t.objects;
  s.t.rt.setValue("체력", 5, b);
  assert.equal(badges(s, { obj: b }).find((x) => x.name === "체력").text, "5");
  assert.equal(W.watchObject(s.t.game, "player", a), a);
  a.alive = false;
  assert.equal(W.watchObject(s.t.game, "player", a), b);
  assert.equal(badges(s, { obj: a }).find((x) => x.name === "체력").text, "–");
});

test("A3.5.2.4 긴 값은 12자까지, 올리면 전부", () => {
  const s = values();
  const name = badges(s).find((x) => x.name === "이름표");
  assert.equal([...name.text].length, 13);
  assert.equal(name.full, "아주아주 긴 이름을 가진 영웅");
  assert.deepEqual([W.valueBadge(1.23456), W.valueBadge([1, 2]), W.valueBadge(null)], ["1.23", "2개", "–"]);
});

test("A3.5.2.5 끄면 값 표시 0개, 화면 밖 줄도 안 갱신", () => {
  const s = values();
  assert.equal(badges(s, { on: false }).length, 0);
  assert.equal(badges(s, { visible: new Set() }).length, 0);
});

const stopped = (points, { cond = [] } = {}) => {
  const [p, v] = withValues([{ name: "목숨", initial: 3 }]);
  const line = L(B("ev.collide", { other: "가시" }), [B("do.sub", { value: v.목숨 })], { conds: cond });
  p.boards = [player([line])];
  const t = boot(p, [{ tag: "player" }, { tag: "가시" }], { breakpoints: W.activeBreakpoints(points(line.id)) });
  t.game.touch(...t.objects);
  return { p, t, line };
};
const on = (id) => W.toggleBreakpoint({}, id).points;

test("A3.5.3.1 그 줄에서 게임이 멈춤", () => {
  const { p, t, line } = stopped(on);
  assert.equal(t.rt.tick().paused, line.id);
  assert.equal(W.pausedText(p, t.pal, line.id), "1번 줄에서 멈췄어요");
});

test("A3.5.3.2 동작 전에 멈춤 — 목숨은 아직 그대로", () => {
  const { t } = stopped(on);
  t.rt.tick();
  assert.equal(t.rt.value("목숨"), 3);
  assert.equal(t.rt.tick().paused, null);
  assert.equal(t.rt.value("목숨"), 2);
});

test("A3.5.3.3 한 프레임 — 프레임 수 +1", () => {
  const { t } = stopped(on);
  t.rt.tick();
  const before = t.rt.frame;
  assert.equal(W.stepFrame(t.rt), before + 1);
});

test("A3.5.3.4 끈 점은 멈추지 않음", () => {
  const { t } = stopped((id) => W.enableBreakpoint(on(id), id, false));
  assert.equal(t.rt.tick().paused, null);
  let points = {};
  for (let i = 0; i < 25; i++) points = W.toggleBreakpoint(points, `l${i}`).points;
  assert.equal(Object.keys(points).length, 20);
  assert.deepEqual(W.pruneBreakpoints(points, M.newProject()), {});
});

test("A3.5.3.5 조건이 거짓이면 안 멈춤", () => {
  const { t } = stopped(on, { cond: [B("if.compare", { a: 1, cmp: "=", b: 2 })] });
  assert.equal(t.rt.tick().paused, null);
});

test("A3.5.3.6 내보낸 코드에는 멈춤 점이 없어 안 멈춤", () => {
  const { p } = stopped(on);
  assert.doesNotMatch(generate(p).code, /breakpoint|멈춤/);
  const r = runPython(p, { actors: [{ tag: "player" }, { tag: "가시" }], report: { 목숨: "게임.목숨" } });
  assert.equal(r.report.목숨, 2);
});

const logged = () => {
  const [p, v] = withValues([{ name: "목숨", initial: 3 }, { name: "시간" }]);
  const hurt = L(B("ev.keydown", { key: "a" }), [B("do.sub", { value: v.목숨 })]);
  const clock = L(B("ev.frame"), [B("do.add", { value: v.시간 })]);
  p.boards = [player([hurt])];
  p.boards.push(sceneBoard([clock]));
  const t = boot(p);
  return { p, t, hurt, clock };
};

test("A3.5.4.1 목숨이 줄면 '3→2' 한 줄", () => {
  const { p, t } = logged();
  p.boards.pop();
  t.rt.update({ ...p });
  t.game.press("a");
  t.rt.run(1);
  assert.deepEqual(t.rt.log.map((e) => [e.rule, e.number, e.text]), [["주인공", 1, "목숨 3→2"]]);
});

test("A3.5.4.2 고른 규칙만 거르기", () => {
  const { t } = logged();
  t.game.press("a");
  t.rt.run(3);
  assert.ok(W.filterLog(t.rt.log, { rule: "주인공" }).every((e) => e.rule === "주인공"));
  assert.equal(W.filterLog(t.rt.log, { rule: "주인공" }).length, 1);
  assert.equal(W.filterLog(t.rt.log, { query: "시간" }).length >= 1, true);
});

test("A3.5.4.3 기록에서 그 블록 줄로", () => {
  const { p, t, hurt } = logged();
  t.game.press("a");
  t.rt.run(1);
  const entry = t.rt.log.find((e) => e.text.startsWith("목숨"));
  assert.deepEqual(W.lineOfEntry(p, entry), { boardId: p.boards[0].id, lineId: hurt.id });
});

test("A3.5.4.4 매 프레임 줄은 1줄 ×n", () => {
  const { t } = logged();
  t.rt.run(60);
  assert.equal(t.rt.log.length, 1);
  assert.equal(W.logText(t.rt.log[0]), "장면 규칙 1  시간 59→60 ×60");
});

test("A3.5.4.5 1만 줄을 넘으면 옛 것부터 사라짐", () => {
  const log = [];
  for (let i = 0; i < 10005; i++) W.addLog(log, { lineId: `l${i}`, text: String(i) });
  assert.equal(log.length, 10000);
  assert.equal(log[0].text, "5");
  W.addLog(log, { lineId: "l10004", text: "⚠", warn: true });
  assert.equal(log.at(-1).count, undefined);
});

test("A3.5.4.6 버그 기록에 마지막 200줄", () => {
  const log = [];
  for (let i = 0; i < 300; i++) W.addLog(log, { lineId: `l${i}`, text: String(i) });
  const bug = W.bugLog(log);
  assert.equal(bug.length, 200);
  assert.equal(bug[0], "100");
});
