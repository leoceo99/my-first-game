// A2.3 계산 칸 — 잎 하나 = 시험 하나. 식 줄·곡선 판 화면은 화면을 만든 뒤 따로 해요.
// 나뭇가지: design/plan/branches/A-design/A2.3.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/design/tables.js";
import * as F from "../../../docs/apps/design/formula.js";
import * as C from "../../../docs/apps/design/curve.js";
import * as R from "../../../docs/apps/design/rules.js";
import { col, addTable, setFormula, weapons, tableOf, idOf } from "./table-helpers.mjs";

const calc = (p, table, column, i = 0) => F.createCalc(p).get(table, tableOf(p, table).rows[i].id, column);
const set = (p, table, column, v, i = 0) => R.setCell(p, table, tableOf(p, table).rows[i].id, column, v).project;
const dps = () => weapons([col("DPS", "formula", { formula: "피해 * 연사" })]);
const text = (p, table, column) => F.formulaText(p, table, T.getCol(tableOf(p, table), column).formula);

test("A2.3.1.1 곱셈 19×10 = 190", () => assert.equal(calc(dps(), "무기", "DPS").value, 190));

test("A2.3.1.2 바로 바뀜", () => assert.equal(calc(set(dps(), "무기", "피해", 20), "무기", "DPS").value, 200));

test("A2.3.1.3 함수들", () => {
  const p = weapons([col("x", "formula", { formula: "피해" })]);
  const value = (expr) => calc(setFormula(p, "무기", "x", expr), "무기", "x").value;
  assert.equal(value("만약(피해 > 10, 1, 2)"), 1);
  assert.equal(value("사이(피해, 0, 15)"), 15);
  assert.equal(value("반올림(피해 / 3)"), 6);
  assert.equal(value("반올림(피해 / 3, 2)"), 6.33);
  assert.equal(value("내림(피해 / 3) + 올림(피해 / 3)"), 13);
  assert.equal(value("작은값(피해, 연사, 30) + 큰값(피해, 연사)"), 29);
  assert.equal(value("-(피해 - 연사) × 2"), -18);
  assert.equal(value("만약(피해 != 19, 1, 0)"), 0);
  assert.equal(F.compileFormula(p, "무기", "(피해 + 1").message, "괄호가 닫히지 않았어요");
  assert.equal(F.compileFormula(p, "무기", "이름 * 2").ok, false);
  assert.equal(F.compileFormula(p, "무기", "1+".repeat(300)).ok, false);
});

test("A2.3.1.4 0 나눔 — ÷0 표시, 게임 값 0", () => {
  const p = setFormula(dps(), "무기", "DPS", "피해 / (연사 - 10)");
  assert.equal(calc(p, "무기", "DPS").error, "÷0");
  assert.equal(R.gameData(p).tables["무기"][0].values.DPS, 0);
});

test("A2.3.1.5 없는 이름 제안", () => {
  assert.equal(F.compileFormula(dps(), "무기", "피헤 * 2").message, "'피헤' 칸이 없어요 — '피해'인가요?");
});

test("A2.3.1.6 다시 열어 같은 값(결과는 저장 안 함)", () => {
  const p = dps();
  const json = T.tableToJSON(tableOf(p, "무기"));
  assert.ok(!json.includes("190"));
  const again = T.newProject({ tables: [T.tableFromJSON(json)] });
  assert.equal(calc(again, "무기", "DPS").value, 190);
});

test("A2.3.1.7 칸 이름을 바꿔도 식이 그대로 돎", () => {
  const p = R.saveColumn(dps(), "무기", "피해", { name: "공격력" }).project;
  assert.equal(calc(p, "무기", "DPS").value, 190);
  assert.equal(text(p, "무기", "DPS"), "공격력 * 연사");
});

test("A2.3.1 ⑥ 5천 줄에서 한 칸 바꾼 뒤 다시 계산 50ms 안, 빈칸은 빈 결과", () => {
  let p = addTable(T.newProject(), "큰표", [col("a", "int"), col("b", "formula", { formula: "a * 2" })],
    Array.from({ length: 5000 }, (_, i) => ({ a: i })));
  const t = tableOf(p, "큰표");
  const start = performance.now();
  const c = F.createCalc(p);
  for (const row of t.rows) c.get(t.id, row.id, "b");
  assert.ok(performance.now() - start < 50);
  p = set(p, "큰표", "a", "");
  assert.equal(calc(p, "큰표", "b").value, null);
});

const heroes = () => {
  let p = weapons();
  p = addTable(p, "부품", [col("이름"), col("무게", "int")], [{ "이름": "톱니", "무게": 2 }, { "이름": "용수철", "무게": 3 }], { prefix: "p" });
  p = addTable(p, "설정", [col("이름"), col("중력", "number")], [{ "이름": "기본", "중력": 9.8 }]);
  p = addTable(p, "영웅", [
    col("이름"), col("주무기", "ref", { refTable: tableOf(p, "무기").id }),
    col("부품", "reflist", { refTable: tableOf(p, "부품").id }),
    col("DPS", "formula", { formula: "주무기.피해 * 주무기.연사" }),
  ], [{ "이름": "번개", "주무기": "w01", "부품": ["p01", "p02"] }, { "이름": "바위" }]);
  return p;
};

test("A2.3.2.1 참조 따라가기", () => assert.equal(calc(heroes(), "영웅", "DPS").value, 190));

test("A2.3.2.2 다른 표를 바꾸면 따라옴", () => assert.equal(calc(set(heroes(), "무기", "피해", 30), "영웅", "DPS").value, 300));

test("A2.3.2.3 표.줄.칸", () => {
  const p = setFormula(heroes(), "영웅", "DPS", "설정.기본.중력 * 10");
  assert.equal(calc(p, "영웅", "DPS").value, 98);
  assert.equal(F.compileFormula(p, "영웅", "설정.없음.중력").message, "'없음' 줄이 없어요");
  assert.equal(F.compileFormula(p, "영웅", "없는표.기본.중력").message, "'없는표' 표가 없어요");
});

test("A2.3.2.4 빈 참조 — 빈칸, 오류 없음", () => assert.deepEqual(calc(heroes(), "영웅", "DPS", 1), { value: null }));

test("A2.3.2.5 목록 합", () => {
  const p = setFormula(heroes(), "영웅", "DPS", "합(부품.무게)");
  assert.equal(calc(p, "영웅", "DPS").value, 5);
  assert.equal(calc(setFormula(p, "영웅", "DPS", "개수(부품)"), "영웅", "DPS").value, 2);
  assert.equal(F.compileFormula(p, "영웅", "부품.무게 + 1").message, "목록이에요. 합( )을 써요");
});

test("A2.3.2.6 줄 이름을 바꿔도 같은 값", () => {
  let p = setFormula(heroes(), "영웅", "DPS", "설정.기본.중력");
  p = set(p, "설정", "이름", "보통");
  assert.equal(calc(p, "영웅", "DPS").value, 9.8);
  assert.equal(text(p, "영웅", "DPS"), "설정.보통.중력");
});

test("A2.3.2 ⑥ 따라가기는 3단계까지", () => {
  let p = addTable(T.newProject(), "고리", [col("이름")], [{ "이름": "a" }]);
  const id = tableOf(p, "고리").id;
  p = T.putTable(p, T.addColumn(tableOf(p, "고리"), col("다음", "ref", { refTable: id }), { project: p }).table);
  assert.equal(F.compileFormula(p, "고리", "다음.다음.다음.이름").ok, true);
  assert.equal(F.compileFormula(p, "고리", "다음.다음.다음.다음.이름").message, "따라가기는 3단계까지예요");
});

const line = () => C.newCurve({ min: 1, max: 11, ymin: 0, ymax: 100 });

test("A2.3.3.1 직선 값: 6 → 50", () => {
  assert.equal(C.curveValue(line(), 6), 50);
  let p = addTable(T.newProject(), "경험치", [col("이름"), col("곡선", "curve", { curve: line() }), col("x", "formula", { formula: "곡선(6)" })], [{ "이름": "기본" }]);
  assert.equal(calc(p, "경험치", "x").value, 50);
});

test("A2.3.3.2 계단 — 앞 손잡이 값, 부드럽게는 튀지 않음", () => {
  let c = C.addPoint(line(), 6, 80).curve;
  assert.equal(C.curveValue({ ...c, shape: "계단" }, 9), 80);
  assert.equal(C.curveValue({ ...c, shape: "계단" }, 5), 0);
  const smooth = C.curveTable({ ...c, shape: "부드럽게" }).map((r) => r.y);
  assert.ok(smooth.every((y, i) => y >= (smooth[i - 1] ?? 0) && y <= 100));
});

test("A2.3.3.3 값 표 — 레벨 1~50이 50줄", () => {
  assert.equal(C.curveTable(C.newCurve({ min: 1, max: 50 })).length, 50);
});

test("A2.3.3.4 범위 밖 → 끝 값", () => {
  const c = C.newCurve({ min: 1, max: 50 });
  assert.equal(C.curveValue(c, 51), C.curveValue(c, 50));
  assert.equal(C.curveValue(c, -3), 0);
});

test("A2.3.3.5 손잡이 16개까지, 같은 자리는 옆으로, 끝은 못 뺌", () => {
  let c = C.newCurve();
  for (let i = 1; i <= 14; i++) c = C.addPoint(c, i * 5, i).curve;
  const r = C.addPoint(c, 99, 1);
  assert.deepEqual([c.points.length, r.ok, r.message], [16, false, "손잡이는 16개까지예요"]);
  assert.equal(C.addPoint(C.newCurve(), 0, 5).curve.points[1].x, 1);
  assert.equal(C.removePoint(c, 0).ok, false);
});

test("A2.3.3.6 키보드만으로 손잡이 셋 곡선", () => {
  let s = { curve: C.newCurve(), index: 0 };
  s = C.curveKey(s, "Insert");
  s = C.curveKey(s, "ArrowUp", { shift: true });
  s = C.curveKey(s, "ArrowRight");
  assert.deepEqual(s.curve.points, [{ x: 0, y: 0 }, { x: 51, y: 60 }, { x: 100, y: 100 }]);
  assert.equal(C.curveKey(s, "Tab").index, 2);
  assert.equal(C.curveKey(s, "Delete").curve.points.length, 2);
});

const loop = () => {
  let p = addTable(T.newProject(), "능력", [col("이름"), col("공격력", "formula", { formula: "1" }), col("총점", "formula", { formula: "공격력 + 1" })], [{ "이름": "a" }]);
  return setFormula(p, "능력", "공격력", "총점 + 1");
};

test("A2.3.5.1 두 칸 고리", () => {
  const p = loop();
  assert.equal(F.findCycles(p).cycles[0].message, "서로 계산하고 있어요: 공격력 → 총점 → 공격력");
  assert.deepEqual(R.errorCells(R.checkTable(p, "능력")).map((e) => e.col), ["공격력", "총점"]);
});

test("A2.3.5.2 자기 참조 — 바로 고리, 기대는 칸도 계산 못 함", () => {
  let p = addTable(T.newProject(), "능력", [col("a", "formula", { formula: "1" }), col("b", "formula", { formula: "a * 2" })], [{}]);
  p = setFormula(p, "능력", "a", "a + 1");
  assert.equal(F.findCycles(p).cycles.length, 1);
  assert.equal(calc(p, "능력", "b").error, "cycle");
});

test("A2.3.5.3 표 건너 고리", () => {
  let p = addTable(T.newProject(), "가", [col("이름"), col("x", "formula", { formula: "1" })], [{ "이름": "k" }]);
  p = addTable(p, "나", [col("이름"), col("y", "formula", { formula: "가.k.x" })], [{ "이름": "m" }]);
  p = setFormula(p, "가", "x", "나.m.y");
  assert.equal(F.findCycles(p).cycles.length, 1);
  assert.equal(calc(p, "나", "y").error, "cycle");
});

test("A2.3.5.4 고리가 있어도 게임 값 만들기가 멈추지 않음(한 프레임 안, 게임 엔진 없이)", () => {
  const p = loop();
  R.gameData(p);
  const start = performance.now();
  const data = R.gameData(p);
  assert.ok(performance.now() - start < 16);
  assert.equal(data.tables["능력"][0].values["총점"], 0);
});

test("A2.3.5.5 식을 고치면 풀림", () => {
  const p = setFormula(loop(), "능력", "공격력", "10");
  assert.equal(R.checkTable(p, "능력").length, 0);
  assert.equal(calc(p, "능력", "총점").value, 11);
  assert.equal(idOf(p, "능력", "총점"), "c3");
});
