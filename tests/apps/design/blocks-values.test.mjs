// A3.4 변수와 값 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/A-design/A3.4.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../../docs/apps/design/blocks-model.js";
import * as V from "../../../docs/apps/design/blocks-values.js";
import { exprText } from "../../../docs/apps/design/blocks-expr.js";
import * as T from "../../../docs/apps/design/tables.js";
import { B, L, E, withValues, player, sceneBoard, boot, palette } from "./blocks-helpers.mjs";
import { col, addTable } from "./table-helpers.mjs";

const sound = (name) => B("do.sound", { sound: name });
const onStart = (actions) => sceneBoard([L(B("ev.start"), actions)]);

test("A3.4.1.1 종류 6 — 처음 값으로 시작", () => {
  const initial = { int: 3, number: 1.5, text: "안녕", bool: true, object: null, list: ["a"] };
  const [p] = withValues(Object.entries(initial).map(([type, v]) => ({ name: `값_${type}`, type, initial: v })));
  const { rt } = boot(p);
  for (const [type, v] of Object.entries(initial)) assert.deepEqual(rt.value(`값_${type}`), v, type);
  assert.equal(V.addValue(p, { name: "틀림", type: "int", initial: "글" }).message, "처음 값의 종류가 달라요");
});

test("A3.4.1.2 '1점'은 이름이 안 됨", () => {
  const p = M.newProject();
  assert.equal(V.addValue(p, { name: "1점" }).ok, false);
  assert.equal(V.addValue(p, { name: "if" }).ok, false);
  const made = V.addValue(p, { name: "점수" }).project;
  assert.equal(V.addValue(made, { name: "점수" }).message, "같은 이름의 값이 있어요");
  assert.equal(V.addValue(made, { name: "점수", scope: "object" }).ok, true);
});

const scenes = (scope) => {
  const [p, v] = withValues([{ name: "수", scope }], { scenes: ["처음", "둘"] });
  p.boards = [
    M.newBoard("처음 규칙", { kind: "scene", name: "처음" }, [
      L(B("ev.keydown", { key: "a" }), [B("do.add", { value: v.수 })]),
      L(B("ev.keydown", { key: "g" }), [B("do.go", { scene: "둘" })]),
      L(B("ev.keydown", { key: "r" }), [B("do.restart")]),
    ]),
  ];
  const t = boot(p);
  const press = (k) => { t.game.press(k); t.rt.run(1); };
  return { ...t, press };
};

test("A3.4.1.3 게임 값은 장면을 바꿔도 남음", () => {
  const t = scenes("game");
  t.press("a");
  t.press("g");
  assert.equal(t.rt.scene, "둘");
  assert.equal(t.rt.value("수"), 1);
});

test("A3.4.1.4 장면 값은 다시 시작하면 처음 값", () => {
  const t = scenes("scene");
  t.press("a");
  assert.equal(t.rt.value("수"), 1);
  t.press("r");
  assert.equal(t.rt.value("수"), 0);
});

test("A3.4.1.5 물체 값 — 적 둘의 체력이 따로", () => {
  const [p, v] = withValues([{ name: "체력", initial: 3, scope: "object" }]);
  p.boards = [M.newBoard("적", { kind: "object", name: "적" },
    [L(B("ev.collide", { other: "칼" }), [B("do.sub", { value: v.체력 })]), L(B("ev.hp0"), [B("do.remove")])])];
  const { game, rt, objects: [a, b, sword] } = boot(p, [{ tag: "적" }, { tag: "적" }, { tag: "칼" }]);
  game.touch(a, sword);
  rt.run(2);
  assert.deepEqual([rt.value("체력", a), rt.value("체력", b)], [2, 3]);
  for (let i = 0; i < 2; i++) {
    game.untouch(a, sword);
    rt.run(1);
    game.touch(a, sword);
    rt.run(1);
  }
  assert.deepEqual([a.alive, b.alive], [false, true]);
});

test("A3.4.1.6 목록 — 더하고 빼면 개수가 맞음", () => {
  const [p, v] = withValues([{ name: "가방", type: "list" }]);
  p.boards = [onStart([
    B("do.listAdd", { value: v.가방, item: "칼" }), B("do.listAdd", { value: v.가방, item: "방패" }),
    B("do.listRemove", { value: v.가방, item: "칼" }),
  ])];
  assert.deepEqual(boot(p).rt.value("가방"), ["방패"]);
});

const scored = () => {
  let [p, v] = withValues([{ name: "점수" }, { name: "목표", initial: 3 }]);
  p.boards = [sceneBoard([
    L(B("ev.keydown", { key: "a" }), [B("do.add", { value: v.점수 })]),
    L(B("ev.frame"), [sound("coin")], { conds: [B("if.compare", { a: E(p, "점수"), cmp: "≥", b: E(p, "목표") })] }),
    L(B("ev.start"), [B("do.set", { value: v.목표, to: E(p, "점수 + 3") })]),
  ])];
  return { p, v };
};

test("A3.4.2.1 모두 보임 — 만든 수 = 목록 수", () => {
  const [p] = withValues([{ name: "가" }, { name: "다", scope: "scene" }, { name: "라", scope: "object" }]);
  const groups = V.valueGroups(p);
  assert.equal(Object.values(groups).flat().length, 3);
  assert.equal(V.needsSearch(p), false);
});

test("A3.4.2.2 쓰는 곳 — 블록 3곳", () => {
  const { p, v } = scored();
  const uses = V.valueUses(p, palette(p), v.점수.value);
  assert.deepEqual(uses.map((u) => u.number), [1, 2, 3]);
  assert.equal(V.usageText(uses.length), "쓰는 곳 3");
  assert.equal(V.deleteQuestion("점수", 3), "'점수'을 3곳에서 써요. 지울까요?");
});

test("A3.4.2.3 점수가 오르면 목록의 지금 값도", () => {
  const { game, rt } = boot(scored().p);
  game.press("a");
  rt.run(1);
  assert.equal(rt.value("점수"), 1);
});

test("A3.4.2.4 이름을 바꿔도 블록이 새 이름, 게임 그대로", () => {
  const { p, v } = scored();
  const next = V.renameValue(p, v.점수.value, "별").project;
  const stored = next.boards[0].items[1].conds[0].args.a.expr;
  assert.equal(exprText(M.exprScope(next), stored), "별");
  const { game, rt } = boot(next);
  for (let i = 0; i < 3; i++) {
    game.press("a");
    rt.run(1);
  }
  assert.equal(rt.value("별"), 3);
  assert.equal(game.named("sound").length, 1);
});

test("A3.4.2.5 지운 값 — 빨간 이름, 게임 안 멈춤", () => {
  const { p, v } = scored();
  const next = V.deleteValue(p, v.점수.value);
  assert.ok(M.checkProject(next, palette(next)).every((x) => x.code === "missing"));
  assert.equal(V.slotText(next, next.boards[0], next.boards[0].items[0].actions[0].args.value), "(지운_것)");
  next.boards[0].items.push(L(B("ev.start"), [sound("jump")]));
  const { game, rt } = boot(next);
  rt.run(5);
  assert.deepEqual(game.named("sound").map((c) => c.args[0]), ["jump"]);
});

test("A3.4.2.6 실행 중 바꿔 본 값은 다시 시작하면 처음 값", () => {
  const { p } = scored();
  const { rt } = boot(p);
  rt.setValue("점수", 99);
  assert.equal(rt.value("점수"), 99);
  assert.equal(boot(p).rt.value("점수"), 0);
});

const weapons = () => addTable(T.newProject(), "무기", [col("이름"), col("피해", "int")], [
  { 이름: "펄스총", 피해: 19 }, { 이름: "산탄", 피해: 30 },
]);
const tabled = (to) => {
  const [p, v] = withValues([{ name: "결과" }, { name: "주무기", type: "text", initial: "펄스총" }], { tables: weapons().tables });
  p.boards = [sceneBoard([L(B("ev.frame"), [B("do.set", { value: v.결과, to: E(p, to) })]), L(B("ev.frame"), [sound("coin")])])];
  return { p, v };
};

test("A3.4.3.1 표·줄·칸을 고르면 지금 값이 보임", () => {
  const { p } = tabled("무기[산탄].피해");
  const t = p.tables[0];
  const { rt } = boot(p);
  rt.run(1);
  assert.equal(rt.value("결과"), 30);
  const stored = p.boards[0].items[0].actions[0].args.to.expr;
  assert.equal(stored, `#${t.id}[#${t.rows[1].id}].#${t.columns[1].id}`);
});

test("A3.4.3.2 식 19×2 = 38", () => {
  const { rt } = boot(tabled('무기["펄스총"].피해 × 2').p);
  rt.run(1);
  assert.equal(rt.value("결과"), 38);
});

test("A3.4.3.3 값으로 줄 고르기 — 주무기를 바꾸면 다른 피해", () => {
  const { rt } = boot(tabled("무기[주무기].피해").p);
  rt.run(1);
  assert.equal(rt.value("결과"), 19);
  rt.setValue("주무기", "산탄");
  rt.run(1);
  assert.equal(rt.value("결과"), 30);
});

test("A3.4.3.4 표를 고치면 실행 중 1초 안에 반영", () => {
  const { p } = tabled("무기[주무기].피해");
  const { rt } = boot(p);
  rt.run(1);
  const table = structuredClone(p.tables[0]);
  table.rows[0].values.피해 = 50;
  rt.update({ ...p, tables: [table] });
  rt.run(1);
  assert.equal(rt.value("결과"), 50);
});

test("A3.4.3.5 없는 줄 — 게임 계속, 기록 1줄", () => {
  const { p } = tabled("무기[주무기].피해");
  const { game, rt } = boot(p);
  rt.setValue("주무기", "레일건");
  rt.run(5);
  assert.equal(rt.value("결과"), 0);
  assert.equal(game.named("sound").length, 5);
  assert.equal(rt.log.filter((e) => e.text === "⚠ '레일건' 줄이 없어요").length, 1);
});

const best = () => {
  const [p, v] = withValues([{ name: "최고점수", saved: true }, { name: "점수" }]);
  p.boards = [onStart([B("do.add", { value: v.최고점수, n: 120 }), B("do.add", { value: v.점수, n: 5 })])];
  return { p, v };
};
const played = (p) => {
  const { rt } = boot(p);
  return V.saveText(p, rt.values).text;
};

test("A3.4.4.1 끄고 켜도 최고 점수 그대로", () => {
  const { p, v } = best();
  const loaded = V.loadSaved(p, played(p));
  assert.equal(boot(M.putBoard(p, { ...p.boards[0], items: [] }), [], { saved: loaded.values }).rt.value("최고점수"), 120);
});

test("A3.4.4.2 안 켠 값은 처음 값", () => {
  const { p, v } = best();
  const loaded = V.loadSaved(p, played(p));
  assert.equal(v.점수.value in loaded.values, false);
});

test("A3.4.4.3 확인 뒤 지우면 모두 처음 값", () => {
  const { p } = best();
  assert.equal(V.CLEAR_QUESTION, "저장된 값을 모두 처음으로 돌릴까요?");
  assert.deepEqual(V.loadSaved(p, V.clearSaved()), { values: {}, message: null });
});

test("A3.4.4.4 깨진 파일 — 게임이 켜지고 알림", () => {
  const { p } = best();
  const r = V.loadSaved(p, "{깨짐");
  assert.match(r.message, /깨져서/);
  assert.equal(boot(p, [], { saved: r.values }).rt.value("최고점수"), 120);
  assert.deepEqual(V.loadSaved(p, JSON.stringify({ [p.variables[0].id]: "글" })).values, {});
});

test("A3.4.4.5 이름을 바꿔도 id로 남아 값 그대로", () => {
  const { p, v } = best();
  const text = played(p);
  const next = V.renameValue(p, v.최고점수.value, "기록").project;
  assert.equal(V.loadSaved(next, text).values[v.최고점수.value], 120);
});

test("A3.4.4.6 게임 값만 — 물체 값은 켤 수 없음", () => {
  const [p, v] = withValues([{ name: "체력", scope: "object" }]);
  const r = V.setSaved(p, v.체력.value, true);
  assert.equal(r.ok, false);
  assert.equal(r.message, "게임 값만 남길 수 있어요");
});

test("A3.4.1 ⑧ 종류를 바꾸면 안 맞는 곳을 알림", () => {
  const { p, v } = scored();
  assert.equal(V.setValueType(p, palette(p), v.점수.value, "text").mismatches.length, 3);
  assert.equal(V.setValueType(p, palette(p), v.점수.value, "number").mismatches.length, 0);
  assert.equal(player([]).items.length, 0);
});
