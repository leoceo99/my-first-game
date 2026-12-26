// A3.3 상태 그림 — 잎 하나 = 시험 하나. 화면·틀이 있어야 하는 잎(A3.3.1.6 키보드로 그리기, A3.3.4.5 보기 속도,
// A3.3.5.5 경기 흐름 틀)은 그때 해요.
// 나뭇가지: design/plan/branches/A-design/A3.3.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../../docs/apps/design/blocks-model.js";
import * as S from "../../../docs/apps/design/blocks-state.js";
import { B, L, sceneBoard, boot } from "./blocks-helpers.mjs";

const sound = (name) => B("do.sound", { sound: name });
const act = (...names) => [M.newLine({ actions: names.map(sound) })];
const sounds = (game) => game.named("sound").map((c) => c.args[0]);
const add = (m, name, extra) => S.addState(m, name, extra);
const link = (m, from, to, extra) => S.addArrow(m, from, to, extra).machine;
const near = (n) => [B("if.distance", { tag: "플레이어", n })];
const key = (k) => ({ conds: [B("if.keydown", { key: k })] });

/** 시작 → 이름들 */
function chain(names, attach) {
  let m = S.newMachine("흐름", attach);
  const ids = [m.startId];
  for (const name of names) {
    const r = add(m, name);
    m = r.machine;
    ids.push(r.state.id);
  }
  return { m, ids };
}
const project = (m, boards = []) => M.newProject({ machines: [m], boards });
const where = ({ rt }, m, owner) => rt.machines.look(m, owner).name;

test("A3.3.1.1 상자 만들기 — 상자 +1, 이름 저장", () => {
  const m = S.newMachine("흐름");
  const r = add(m, "진행");
  assert.equal(r.machine.states.length, 2);
  assert.equal(r.state.name, "진행");
  assert.match(S.renameState(r.machine, r.state.id, "시작").message, /같은 이름/);
  let big = m;
  for (let i = 0; i < 60; i++) big = add(big, "상태").machine;
  assert.equal(big.states.length, 50);
  assert.equal(add(big, "하나 더").message, "상자는 50개까지예요");
});

test("A3.3.1.2 화살표 잇기 — 시작·끝 id가 들어감", () => {
  const { m, ids } = chain(["진행"]);
  const { arrow } = S.addArrow(m, ids[0], ids[1]);
  assert.deepEqual([arrow.from, arrow.to], ids);
});

test("A3.3.1.3 시작은 늘 하나", () => {
  const { m, ids } = chain(["진행"]);
  const next = S.setStart(m, ids[1]);
  assert.equal(next.states.filter((s) => s.id === next.startId).length, 1);
  assert.equal(next.startId, ids[1]);
});

test("A3.3.1.4 시작을 지우면 처음 만든 상자가 시작", () => {
  const { m, ids } = chain(["준비", "진행"]);
  const linked = link(m, ids[0], ids[1]);
  const r = S.removeState(S.setStart(linked, ids[2]), ids[2]);
  assert.equal(r.machine.startId, ids[0]);
  assert.match(r.message, /시작/);
  assert.equal(S.removeState(linked, ids[0]).machine.arrows.length, 0);
});

test("A3.3.1.5 들어오는 화살표 없는 상자가 회색", () => {
  const { m, ids } = chain(["준비", "외톨이"]);
  assert.deepEqual(S.unreachable(link(m, ids[0], ids[1])), [ids[2]]);
});

test("A3.3.2.1 거리 3 안에서 '깸'", () => {
  const { m, ids } = chain(["깸"], { kind: "object", name: "박쥐" });
  const machine = link(m, ids[0], ids[1], { conds: near(3) });
  const t = boot(project(machine), [{ tag: "박쥐" }, { tag: "플레이어", x: 10 }]);
  const [bat, hero] = t.objects;
  t.rt.run(5);
  assert.equal(where(t, machine, bat), "시작");
  hero.x = 3;
  t.rt.run(1);
  assert.equal(where(t, machine, bat), "깸");
});

test("A3.3.2.2 1초 뒤 넘어감", () => {
  const { m, ids } = chain(["진행"]);
  const machine = link(m, ids[0], ids[1], { kind: "time", time: 1 });
  const t = boot(project(machine));
  t.rt.run(59);
  assert.equal(where(t, machine), "시작");
  t.rt.run(1);
  assert.equal(where(t, machine), "진행");
});

test("A3.3.2.3 신호를 받으면 넘어감", () => {
  const { m, ids } = chain(["진행"]);
  const machine = link(m, ids[0], ids[1], { kind: "signal", signal: "출발" });
  const t = boot(project(machine, [sceneBoard([L(B("ev.keydown", { key: "a" }), [B("do.signal", { signal: "출발" })])])]));
  t.rt.run(5);
  assert.equal(where(t, machine), "시작");
  t.game.press("a");
  t.rt.run(1);
  assert.equal(where(t, machine), "진행");
});

test("A3.3.2.4 둘 다 참이면 차례 1번", () => {
  const { m, ids } = chain(["가", "나"]);
  const yes = [B("if.compare", { a: 1, cmp: "=", b: 1 })];
  let machine = link(link(m, ids[0], ids[1], { conds: yes }), ids[0], ids[2], { conds: yes });
  let t = boot(project(machine));
  t.rt.run(1);
  assert.equal(where(t, machine), "가");
  machine = S.moveArrow(machine, machine.arrows[1].id, -1);
  t = boot(project(machine));
  t.rt.run(1);
  assert.equal(where(t, machine), "나");
});

test("A3.3.2.5 8번 한계 — 게임이 안 멈추고 알림", () => {
  const { m, ids } = chain(["가"]);
  const yes = [B("if.compare", { a: 1, cmp: "=", b: 1 })];
  const machine = link(link(m, ids[0], ids[1], { conds: yes }), ids[1], ids[0], { conds: yes });
  const { rt } = boot(project(machine));
  rt.run(3);
  assert.equal(rt.frame, 3);
  assert.ok(rt.log.some((e) => e.text.includes("8번 넘게 오갔어요")));
});

test("A3.3.2.6 조건 없는 화살표는 안 넘어가고 점선", () => {
  const { m, ids } = chain(["가"]);
  const machine = link(m, ids[0], ids[1]);
  const t = boot(project(machine));
  t.rt.run(5);
  assert.equal(where(t, machine), "시작");
  assert.equal(S.arrowIncomplete(machine.arrows[0]), true);
});

test("A3.3.3.1 들어갈 때 한 번", () => {
  const m = S.newMachine("흐름");
  m.states[0].enter = act("coin");
  const { game, rt } = boot(project(m));
  rt.run(10);
  assert.deepEqual(sounds(game), ["coin"]);
});

test("A3.3.3.2 있는 동안 — 상태 밖에서는 실행 0", () => {
  const { m, ids } = chain(["진행"]);
  m.states[1].during = act("hit");
  const machine = link(m, ids[0], ids[1], key("a"));
  const { game, rt } = boot(project(machine));
  rt.run(5);
  assert.deepEqual(sounds(game), []);
  game.press("a");
  rt.run(1);
  rt.run(2);
  assert.deepEqual(sounds(game), ["hit", "hit"]);
});

test("A3.3.3.3 나갈 때가 다음 들어갈 때보다 먼저", () => {
  const { m, ids } = chain(["진행"]);
  m.states[0].exit = act("click");
  m.states[1].enter = act("powerup");
  const { game, rt } = boot(project(link(m, ids[0], ids[1], { kind: "time", time: 0.1 })));
  rt.run(10);
  assert.deepEqual(sounds(game), ["click", "powerup"]);
});

test("A3.3.3.4 게임 시작에 시작 상자의 들어갈 때 실행", () => {
  const m = S.newMachine("흐름");
  m.states[0].enter = act("coin");
  assert.deepEqual(sounds(boot(project(m)).game), ["coin"]);
});

test("A3.3.3.5 있는 동안 사건 — 그 상태일 때만 키에 반응", () => {
  const { m, ids } = chain(["진행"]);
  m.states[1].during = [L(B("ev.keydown", { key: "z" }), [sound("laser")])];
  const { game, rt } = boot(project(link(m, ids[0], ids[1], key("a"))));
  game.press("z");
  rt.run(1);
  assert.deepEqual(sounds(game), []);
  game.press("a");
  rt.run(1);
  game.press("z");
  rt.run(1);
  rt.run(1);
  assert.deepEqual(sounds(game), ["laser"]);
});

const flow = () => {
  const { m, ids } = chain(["가", "나"]);
  return link(link(m, ids[0], ids[1], { kind: "time", time: 0.5 }), ids[1], ids[2], { kind: "time", time: 0.5 });
};

test("A3.3.4.1 상태와 빛나는 상자가 같음", () => {
  const machine = flow();
  const t = boot(project(machine));
  t.rt.run(30);
  const look = t.rt.machines.look(machine);
  assert.equal(look.stateId, machine.states[1].id);
  t.rt.run(12);
  assert.equal(t.rt.machines.look(machine).text, "0.2초째");
});

test("A3.3.4.2 넘어갈 때 화살표가 0.5초 빛남", () => {
  const { m, ids } = chain(["가"]);
  const machine = link(m, ids[0], ids[1], { kind: "time", time: 0.1 });
  const t = boot(project(machine));
  t.rt.run(6);
  assert.equal(t.rt.machines.look(machine).arrowId, machine.arrows[0].id);
  t.rt.run(29);
  assert.equal(t.rt.machines.look(machine).arrowId, machine.arrows[0].id);
  t.rt.run(1);
  assert.equal(t.rt.machines.look(machine).arrowId, null);
});

test("A3.3.4.3 고른 박쥐의 상태", () => {
  const { m, ids } = chain(["깸"], { kind: "object", name: "박쥐" });
  const machine = link(m, ids[0], ids[1], { conds: near(3) });
  const t = boot(project(machine), [{ tag: "박쥐" }, { tag: "박쥐", x: 100 }, { tag: "플레이어" }]);
  const [a, b] = t.objects;
  t.rt.run(1);
  assert.deepEqual([where(t, machine, a), where(t, machine, b)], ["깸", "시작"]);
  b.alive = false;
  assert.equal(t.rt.machines.look(machine, b).message, "보던 물체가 없어졌어요");
});

test("A3.3.4.4 지난 상태 기록 차례가 맞음", () => {
  const machine = flow();
  const t = boot(project(machine));
  t.rt.run(70);
  assert.deepEqual(t.rt.machines.look(machine).history, ["시작", "가", "나"]);
});

/** 시작(안쪽: 시작=공격 → 수비) → 끝 */
function nested() {
  let { m, ids } = chain(["끝"]);
  m = S.addInner(m, ids[0]).machine;
  let inner = S.renameState(m.states[0].inner, m.states[0].inner.startId, "공격").machine;
  const r = add(inner, "수비");
  inner = link(r.machine, inner.startId, r.state.id, key("d"));
  m = S.patchState(m, ids[0], { inner });
  m = link(m, ids[0], ids[1], key("x"));
  m = link(m, ids[1], ids[0], key("b"));
  return m;
}
const press = (t, k) => { t.game.press(k); t.rt.run(1); t.game.release(k); };

test("A3.3.5.1 다시 들어오면 안쪽은 '공격'부터", () => {
  const machine = nested();
  const t = boot(project(machine));
  press(t, "d");
  assert.equal(t.rt.machines.look(machine).inner, "수비");
  press(t, "x");
  press(t, "b");
  assert.equal(t.rt.machines.look(machine).inner, "공격");
});

test("A3.3.5.2 바깥 조건이 참이면 바로 나감(안쪽보다 먼저)", () => {
  const machine = nested();
  const t = boot(project(machine));
  t.game.press("d");
  press(t, "x");
  assert.equal(where(t, machine), "끝");
});

test("A3.3.5.3 나갈 때는 안쪽이 먼저", () => {
  const machine = nested();
  machine.states[0].exit = act("boom");
  machine.states[0].inner.states[0].exit = act("click");
  const t = boot(project(machine));
  press(t, "x");
  assert.deepEqual(sounds(t.game), ["click", "boom"]);
});

test("A3.3.5.4 2겹까지 — 3겹은 안 됨", () => {
  const machine = nested();
  const inner = machine.states[0].inner;
  assert.equal(S.addInner(inner, inner.startId, 2).message, "묶음은 2겹까지예요");
});
