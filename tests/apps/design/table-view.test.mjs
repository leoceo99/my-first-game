// A2.5 보기 — 잎 하나 = 시험 하나. 화면(가상 스크롤·고정 칸 그리기·그래프 그림)은 화면을 만든 뒤 따로 해요.
// 나뭇가지: design/plan/branches/A-design/A2.5.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/design/tables.js";
import * as R from "../../../docs/apps/design/rules.js";
import * as V from "../../../docs/apps/design/table-view.js";
import { col, addTable, tableOf, idOf } from "./table-helpers.mjs";

const items = () => addTable(T.newProject(), "아이템", [
  col("이름"), col("종류", "select", { options: ["무기", "회복"] }), col("희귀도", "int"), col("피해", "int"),
], [
  { "이름": "하늘검", "종류": "무기", "희귀도": 3, "피해": 30 },
  { "이름": "나무칼", "종류": "무기", "희귀도": 1, "피해": 5 },
  { "이름": "물약", "종류": "회복", "희귀도": 4 },
  { "이름": "가시창", "종류": "무기", "희귀도": 5, "피해": 26 },
  { "종류": "회복", "희귀도": 1 },
], { prefix: "i" });

const c = (p, name) => idOf(p, "아이템", name);
const view = (patch) => ({ ...V.emptyView(), ...patch });
const names = (p, v) => V.applyView(p, "아이템", v).rows.map((r) => r.values["이름"] ?? "");
const where = (p, mode, ...conds) => view({ filter: { mode, conds: conds.map(([n, op, value]) => ({ col: c(p, n), op, value })) } });

test("A2.5.1.1 희귀도 ≥ 3", () => {
  const p = items();
  assert.deepEqual(names(p, where(p, "and", ["희귀도", "ge", 3])), ["하늘검", "물약", "가시창"]);
  assert.deepEqual(names(p, where(p, "and", ["종류", "eq", "회복"])), ["물약", ""]);
  assert.equal(names(p, where(p, "and", ["피해", "empty"])).length, 2);
});

test("A2.5.1.2 그리고·또는", () => {
  const p = items();
  const conds = [["종류", "eq", "무기"], ["희귀도", "ge", 3]];
  assert.equal(names(p, where(p, "and", ...conds)).length, 2);
  assert.equal(names(p, where(p, "or", ...conds)).length, 4);
});

test("A2.5.1.3 빠른 찾기 — 어느 칸이든", () => {
  const p = items();
  assert.deepEqual(names(p, view({ search: "물" })), ["물약"]);
  assert.deepEqual(names(p, view({ search: "26" })), ["가시창"]);
});

test("A2.5.1.4 0줄 — 안내와 풀기", () => {
  const p = items();
  const v = where(p, "and", ["희귀도", "ge", 9]);
  const r = V.applyView(p, "아이템", v);
  assert.deepEqual([r.message, r.action, r.countText], ["맞는 줄이 없어요", "거르기 풀기", "0 / 5줄"]);
  assert.equal(V.applyView(p, "아이템", V.clearFilter(v)).count, 5);
});

test("A2.5.1.5 지운 칸의 조건만 빠짐", () => {
  const p = items();
  const v = where(p, "and", ["종류", "eq", "무기"], ["희귀도", "ge", 3]);
  const r = V.applyView(R.deleteColumn(p, "아이템", "희귀도").project, "아이템", v);
  assert.equal(r.count, 3);
  assert.equal(r.notices.length, 1);
});

const big = () => addTable(T.newProject(), "큰표", [col("이름"), col("v", "int")],
  Array.from({ length: 5000 }, (_, i) => ({ "이름": `줄${(i * 7919) % 5000}`, v: i % 97 })));

test("A2.5.1.6 5천 줄 거르기 100ms 안", () => {
  const p = big();
  const v = view({ filter: { mode: "and", conds: [{ col: idOf(p, "큰표", "v"), op: "ge", value: 50 }] } });
  const start = performance.now();
  V.applyView(p, "큰표", v);
  assert.ok(performance.now() - start < 100);
});

const sortBy = (p, ...pairs) => view({ sort: pairs.map(([n, dir = "asc"]) => ({ col: c(p, n), dir })) });

test("A2.5.2.1 종류 다음 피해", () => {
  const p = items();
  assert.deepEqual(names(p, sortBy(p, ["종류"], ["피해", "desc"])), ["하늘검", "가시창", "나무칼", "물약", ""]);
});

test("A2.5.2.2 가나다, 빈칸은 늘 뒤", () => {
  const p = items();
  assert.deepEqual(names(p, sortBy(p, ["이름"])), ["가시창", "나무칼", "물약", "하늘검", ""]);
  assert.deepEqual(names(p, sortBy(p, ["이름", "desc"])), ["하늘검", "물약", "나무칼", "가시창", ""]);
});

test("A2.5.2.3 풀면 원래 차례", () => {
  const p = items();
  names(p, sortBy(p, ["이름"]));
  assert.deepEqual(names(p, V.emptyView()), ["하늘검", "나무칼", "물약", "가시창", ""]);
});

test("A2.5.2.4 묶음 합·평균", () => {
  const p = items();
  const [a, b] = V.groupRows(p, "아이템", view({ group: c(p, "종류") }));
  assert.deepEqual([a.key, a.count, a.totals["피해"]], ["무기", 3, { sum: 61, average: 20.3 }]);
  assert.deepEqual([b.key, b.count, b.totals["피해"]], ["회복", 2, undefined]);
});

test("A2.5.2.5 접으면 줄은 숨고 머리는 남음", () => {
  const p = items();
  const [a] = V.groupRows(p, "아이템", view({ group: c(p, "종류") }), ["무기"]);
  assert.deepEqual([a.key, a.count, a.rows.length, a.collapsed], ["무기", 3, 0, true]);
});

test("A2.5.2.6 5천 줄 정렬 100ms 안", () => {
  const p = big();
  const v = view({ sort: [{ col: idOf(p, "큰표", "이름"), dir: "asc" }, { col: idOf(p, "큰표", "v"), dir: "desc" }] });
  const start = performance.now();
  V.applyView(p, "큰표", v);
  assert.ok(performance.now() - start < 100);
});

test("A2.5.3.1 숨겨도 데이터·게임 읽기는 그대로", () => {
  const p = items();
  const v = V.hideColumn(tableOf(p, "아이템"), V.emptyView(), c(p, "피해"));
  assert.ok(!V.shownColumns(tableOf(p, "아이템"), v).some((x) => x.name === "피해"));
  assert.equal(R.gameData(p).tables["아이템"][0].values["피해"], 30);
});

test("A2.5.3.2 고정 칸은 앞에, 3칸까지, 화면 절반 넘으면 잠시 풀림", () => {
  const p = items();
  let v = V.pinColumn(V.emptyView(), c(p, "피해"));
  assert.equal(V.shownColumns(tableOf(p, "아이템"), v)[0].name, "피해");
  for (const n of ["이름", "종류", "희귀도"]) v = V.pinColumn(v, c(p, n));
  assert.equal(v.pinned.length, 3);
  assert.deepEqual(V.effectivePinned(v, 500), []);
  assert.equal(V.effectivePinned(v, 2000).length, 3);
});

test("A2.5.3.3 순서를 바꿔도 파일의 칸 차례는 그대로", () => {
  const p = items();
  const t = tableOf(p, "아이템");
  const before = T.tableToJSON(t);
  const v = V.orderColumn(t, V.emptyView(), c(p, "피해"), 0);
  assert.equal(V.shownColumns(t, v)[0].name, "피해");
  assert.equal(T.tableToJSON(t), before);
});

test("A2.5.3.4 10px → 40px", () => assert.equal(V.resizeColumn(V.emptyView(), "c1", 10).width.c1, 40));

test("A2.5.3.5 다 숨길 수 없음", () => {
  const t = tableOf(items(), "아이템");
  let v = V.emptyView();
  for (const x of t.columns) v = V.hideColumn(t, v, x.id);
  assert.equal(V.shownColumns(t, v).length, 1);
});

test("A2.5.4.1 저장해 다시 열어 고르면 같은 줄·차례", () => {
  const p = items();
  const v = { ...where(p, "and", ["종류", "eq", "무기"]), sort: [{ col: c(p, "피해"), dir: "desc" }] };
  const saved = V.saveView(p, "아이템", "강한 무기", v).project;
  const again = T.newProject({ tables: [T.tableFromJSON(T.tableToJSON(tableOf(saved, "아이템")))] });
  assert.deepEqual(names(again, V.loadView(again, "아이템", "강한 무기")), ["하늘검", "가시창", "나무칼"]);
  assert.equal(V.saveView(saved, "아이템", "강한 무기", v).ask, true);
});

test("A2.5.4.2 정렬을 바꾸면 바뀜 표시", () => {
  const p = V.saveView(items(), "아이템", "가", V.emptyView()).project;
  const v = V.loadView(p, "아이템", "가");
  assert.equal(V.isViewChanged(p, "아이템", "가", v), false);
  assert.equal(V.isViewChanged(p, "아이템", "가", { ...v, sort: [{ col: c(p, "피해"), dir: "asc" }] }), true);
});

test("A2.5.4.5 30개까지", () => {
  let p = items();
  for (let i = 0; i < 30; i++) p = V.saveView(p, "아이템", `보기${i}`, V.emptyView()).project;
  assert.equal(V.saveView(p, "아이템", "하나더", V.emptyView()).message, "보기는 30개까지예요");
});

const bars = (p, v = V.emptyView()) => V.chartData(p, "아이템", v, { cols: ["피해"] });

test("A2.5.5.1 막대 수 = 숫자가 있는 보이는 줄 수", () => {
  const p = items();
  assert.equal(bars(p).items.length, 3); // 빈칸 줄은 빼요
  assert.equal(bars(p, where(p, "and", ["희귀도", "ge", 3])).items.length, 2);
  assert.equal(V.chartData(p, "아이템", V.emptyView(), { cols: ["이름"] }).message, "숫자 칸을 골라 주세요");
});

test("A2.5.5.2 값을 바꾸면 막대 값이 바뀜", () => {
  const p = R.setCell(items(), "아이템", "i01", "피해", 99).project;
  assert.equal(bars(p).items[0].value, 99);
});

test("A2.5.5.3 막대는 그 줄 id를 가짐", () => assert.equal(bars(items()).items[2].rowId, "i04"));

test("A2.5.5.4 점 그래프 — 두 칸 값의 자리", () => {
  const r = V.chartData(items(), "아이템", V.emptyView(), { type: "dot", cols: ["희귀도", "피해"] });
  assert.deepEqual([r.items[0].x, r.items[0].y], [3, 30]);
});

test("A2.5.5.5 100줄 넘으면 100개 + 안내", () => {
  const r = V.chartData(big(), "큰표", V.emptyView(), { cols: ["v"] });
  assert.equal(r.items.length, 100);
  assert.match(r.message, /처음 100줄/);
});
