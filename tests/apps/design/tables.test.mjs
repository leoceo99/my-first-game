// A2.1 표 만들기와 칸 종류 — 잎 하나 = 시험 하나. 화면 모양은 화면을 만든 뒤 브라우저 시험으로 따로 해요.
// 나뭇가지: design/plan/branches/A-design/A2.1.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/design/tables.js";
import * as R from "../../../docs/apps/design/rules.js";
import * as E from "../../../docs/apps/design/table-edit.js";
import { col, addTable, weapons, tableOf, valueOf } from "./table-helpers.mjs";

const assets = [{ id: "a1", name: "pew", kind: "소리" }, { id: "a2", name: "지붕", kind: "그림" }];

test("A2.1.1.1 종류마다 틀린 값 막기", () => {
  const p = weapons([], T.newProject({ assets }));
  const ref = tableOf(p, "무기").id;
  const cases = [
    [col("a", "text"), "x".repeat(201)], [col("a", "int"), 2.5], [col("a", "number"), "많음"],
    [col("a", "bool"), "아마"], [col("a", "select", { options: ["소총"] }), "칼"],
    [col("a", "multiselect", { options: ["불"] }), "불;물"], [col("a", "ref", { refTable: ref }), "없는총"],
    [col("a", "reflist", { refTable: ref }), "펄스총;없는총"], [col("a", "asset", { assetKind: "소리" }), "지붕"],
    [col("a", "color"), "파랑"], [col("a", "curve"), "{}"], [col("a", "position"), "1,둘"], [col("a", "time"), "곧"],
    [col("a", "textkey"), { a: 1 }], [col("a", "formula"), 3],
    [col("a", "group", { columns: [col("값", "int")] }), [{ "값": "x" }]],
  ];
  for (const [def, input] of cases) {
    const column = def.type === "group" ? { ...def, columns: [col("값", "int")] } : def;
    const r = T.parseValue(column, input, { project: p });
    assert.equal(r.ok, false, `${def.type}`);
    assert.ok(r.message);
  }
  assert.equal(T.parseValue(col("a", "number"), "1,000").value, 1000);
  assert.equal(T.parseValue(col("a", "number"), "0.12345678").value, 0.123457);
});

test("A2.1.1.2 켜기/끄기 Space 두 번 → 처음 값", () => {
  const p = addTable(T.newProject(), "설정", [col("이름"), col("켬", "bool")], [{ "이름": "소리", "켬": true }]);
  const id = tableOf(p, "설정").rows[0].id;
  const once = R.toggleBool(p, "설정", id, "켬");
  assert.equal(valueOf(once, "설정", id, "켬"), false);
  assert.equal(valueOf(R.toggleBool(once, "설정", id, "켬"), "설정", id, "켬"), true);
});

test("A2.1.1.3 고르기 목록은 만든 항목만", () => {
  const p = weapons([col("종류", "select", { options: ["소총", "산탄", "저격"] })]);
  assert.deepEqual(T.getCol(tableOf(p, "무기"), "종류").options, ["소총", "산탄", "저격"]);
  assert.equal(R.setCell(p, "무기", "w01", "종류", "활").ok, false);
});

const heroes = () => {
  const p = weapons();
  const w = tableOf(p, "무기").id;
  return addTable(p, "영웅", [col("이름"), col("주무기", "ref", { refTable: w }), col("무기들", "reflist", { refTable: w })], [{ "이름": "번개" }]);
};

test("A2.1.1.4 참조 고르기 — 줄 id가 저장됨", () => {
  const p = heroes();
  const column = T.getCol(tableOf(p, "영웅"), "주무기");
  assert.deepEqual(T.refChoices(p, column).map((c) => c.name), ["펄스총", "산탄"]);
  const id = tableOf(p, "영웅").rows[0].id;
  assert.equal(valueOf(R.setCell(p, "영웅", id, "주무기", "w01").project, "영웅", id, "주무기"), "w01");
});

test("A2.1.1.5 참조 목록 — id 둘이 차례대로", () => {
  const p = heroes();
  const id = tableOf(p, "영웅").rows[0].id;
  const r = R.setCell(p, "영웅", id, "무기들", ["w02", "w01"]);
  assert.deepEqual(valueOf(r.project, "영웅", id, "무기들"), ["w02", "w01"]);
});

test("A2.1.1.6 자산 칸은 그 종류만", () => {
  const p = T.newProject({ assets });
  assert.deepEqual(T.assetChoices(p, { assetKind: "소리" }).map((a) => a.name), ["pew"]);
  assert.equal(T.parseValue(col("a", "asset", { assetKind: "소리" }), "a2", { project: p }).ok, false);
});

test("A2.1.1.7 저장 왕복 — 모든 종류", () => {
  let p = weapons([], T.newProject({ assets }));
  const w = tableOf(p, "무기").id;
  p = addTable(p, "모두", [
    col("이름"), col("긴", "longtext"), col("정", "int"), col("수", "number"), col("켬", "bool"),
    col("고", "select", { options: ["a"] }), col("여", "multiselect", { options: ["a", "b"] }),
    col("참", "ref", { refTable: w }), col("참들", "reflist", { refTable: w }), col("자", "asset", { assetKind: "소리" }),
    col("색", "color"), col("곡", "curve"), col("위", "position"), col("시", "time", { timeUnit: "프레임" }),
    col("글키", "textkey"), col("식", "formula", { formula: "정 * 2" }),
    col("묶", "group", { columns: [col("값", "int")] }),
  ]);
  const added = T.insertRow(tableOf(p, "모두"));
  const id = added.row.id;
  p = T.putTable(p, added.table);
  const inputs = { "이름": "가", "긴": "줄1\n줄2", "정": 3, "수": 1.5, "켬": true, "고": "a", "여": "a;b", "참": "펄스총",
    "참들": "산탄;펄스총", "자": "pew", "색": "#ABC", "위": "1,2", "시": 30, "글키": "ui.start", "묶": [{ "값": 1 }, { "값": 2 }] };
  const r = R.writeCells(p, "모두", Object.entries(inputs).map(([c, input]) => ({ rowId: id, col: c, input })));
  assert.deepEqual(r.failed, []);
  const table = tableOf(r.project, "모두");
  assert.deepEqual(T.tableFromJSON(T.tableToJSON(table)), table);
  assert.equal(T.fileName(table), "data/모두.json");
});

test("A2.1.2.1 이름 규칙", () => {
  const t = tableOf(weapons(), "무기");
  assert.equal(T.addColumn(t, col("1번")).message, "칸 이름은 숫자로 시작할 수 없어요");
  assert.equal(T.addColumn(t, col("a b")).message, "띄어쓰기 대신 밑줄(_)을 써요");
  assert.equal(T.addColumn(t, col("체력_1")).ok, true);
  assert.equal(T.addColumn(t, col("가".repeat(41))).ok, false);
});

test("A2.1.2.2 겹치는 이름은 저장 안 됨", () => {
  const t = tableOf(weapons(), "무기");
  assert.equal(T.addColumn(t, col("피해")).message, "같은 이름의 칸이 있어요");
  assert.equal(T.updateColumn(t, "연사", { name: "피해" }).ok, false);
});

test("A2.1.2.3 새 줄에 기본값", () => {
  const t = T.addColumn(tableOf(weapons(), "무기"), col("탄창", "int", { default: 25 })).table;
  assert.equal(T.insertRow(t).row.values["탄창"], 25);
  assert.equal(T.addColumn(t, col("x", "int", { default: "많이" })).ok, false);
  const p = R.setRules(T.newProject({ tables: [t] }), t.id, "탄창", { range: { min: 1 } }).project;
  assert.equal(R.saveColumn(p, t.id, "탄창", { default: 0 }).ok, false);
});

test("A2.1.2.4 칸 머리에 단위", () => {
  assert.equal(T.headerText(col("연사", "number", { label: "연사 빠르기", unit: "/초" })), "연사 빠르기 (/초)");
});

test("A2.1.2.5 이름 바꿔도 값 그대로", () => {
  const before = tableOf(weapons(), "무기");
  const after = T.updateColumn(before, "피해", { name: "공격력" }).table;
  assert.deepEqual(after.rows.map((r) => r.values["공격력"]), before.rows.map((r) => r.values["피해"]));
});

test("A2.1.2.6 200칸 한계", () => {
  let t = tableOf(T.createTable(T.newProject(), "큰표", { columns: [] }).project, "큰표");
  for (let i = 0; i < 200; i++) t = T.addColumn(t, col(`c_${i}`)).table;
  const r = T.addColumn(t, col("하나더"));
  assert.equal(r.message, "칸은 200개까지예요");
  assert.equal(r.table.columns.length, 200);
});

test("A2.1.3.1 줄 100개의 id가 모두 다름", () => {
  const t = T.appendRows(tableOf(weapons(), "무기"), Array.from({ length: 100 }, () => ({}))).table;
  assert.equal(new Set(t.rows.map((r) => r.id)).size, 102);
});

test("A2.1.3.2 지운 번호는 다시 안 씀", () => {
  let p = E.deleteRows(weapons(), "무기", ["w02"]).project;
  p = E.addRowAfter(p, "무기").project;
  assert.deepEqual(tableOf(p, "무기").rows.map((r) => r.id), ["w01", "w03"]);
});

test("A2.1.3.3 이름 바꿔도 참조는 그대로", () => {
  let p = heroes();
  const id = tableOf(p, "영웅").rows[0].id;
  p = R.setCell(p, "영웅", id, "주무기", "펄스총").project;
  p = R.setCell(p, "무기", "w01", "이름", "번개총").project;
  const column = T.getCol(tableOf(p, "영웅"), "주무기");
  assert.equal(T.displayValue(p, column, valueOf(p, "영웅", id, "주무기")), "번개총");
});

test("A2.1.3.4 id 칸은 고칠 수 없음", () => {
  const p = weapons();
  const r = R.setCell(p, "무기", "w01", "id", "z99");
  assert.equal(r.ok, false);
  assert.equal(r.project, p);
  assert.equal(r.message, "id는 저절로 정해져요. 바꿀 수 없어요");
});

test("A2.1.3.5 복제한 줄은 새 id, 이름 뒤 2", () => {
  const r = E.duplicateRow(weapons(), "무기", "w01");
  assert.notEqual(r.row.id, "w01");
  assert.equal(r.row.values["이름"], "펄스총 2");
});

test("A2.1.3.6 같은 이름 둘 → 알림", () => {
  const p = R.setCell(weapons(), "무기", "w02", "이름", "펄스총").project;
  const [d] = T.duplicateNames(tableOf(p, "무기"));
  assert.deepEqual(d.ids, ["w01", "w02"]);
  assert.match(d.message, /2개/);
});

const mixed = () => addTable(T.newProject(), "값", [col("이름"), col("v", "number")],
  [{ v: 1 }, { v: 1.6 }, { v: 3 }, {}]);

test("A2.1.4.1 그대로·바뀜·깨짐의 합 = 줄 수", () => {
  const r = T.previewTypeChange(mixed(), "값", "v", "int");
  assert.equal(r.same + r.changed + r.broken, 4);
  assert.equal(r.changed, 1);
  assert.equal(r.button, "바꾸기");
});

test("A2.1.4.2 그만두면(미리보기만) 그대로", () => {
  const p = mixed();
  const before = T.tableToJSON(tableOf(p, "값"));
  T.previewTypeChange(p, "값", "v", "int");
  assert.equal(T.tableToJSON(tableOf(p, "값")), before);
});

test("A2.1.4.3 반올림 1.6 → 2", () => {
  const r = T.changeType(mixed(), "값", "v", "int");
  assert.equal(tableOf(r.project, "값").rows[1].values.v, 2);
});

test("A2.1.4.4 깨진 값은 빈칸", () => {
  const p = addTable(T.newProject(), "값", [col("이름"), col("v")], [{ v: "abc" }, { v: "12" }]);
  const preview = T.previewTypeChange(p, "값", "v", "number");
  assert.equal(preview.broken, 1);
  assert.equal(preview.button, "빈칸으로 바꾸기");
  const t = tableOf(T.changeType(p, "값", "v", "number").project, "값");
  assert.deepEqual(t.rows.map((r) => r.values.v), [null, 12]);
});

test("A2.1.4.5 한 번에 되돌리기", () => {
  const p = mixed();
  let h = E.createHistory(p);
  h = E.record(h, "종류 바꾸기", T.changeType(p, "값", "v", "int").project);
  assert.equal(E.undo(h).history.present, p);
});

test("A2.1.4.6 글 → 고르기: 서로 다른 글 셋 → 항목 셋", () => {
  const p = addTable(T.newProject(), "값", [col("이름"), col("v")], [{ v: "불" }, { v: "물" }, { v: "풀" }, { v: "불" }]);
  const t = tableOf(T.changeType(p, "값", "v", "select").project, "값");
  assert.deepEqual(T.getCol(t, "v").options, ["불", "물", "풀"]);
  const many = addTable(T.newProject(), "값", [col("이름"), col("v")], Array.from({ length: 101 }, (_, i) => ({ v: `k${i}` })));
  assert.equal(T.changeType(many, "값", "v", "select").ok, false);
});

const effects = col("효과", "group", { columns: [col("종류", "select", { options: ["피해", "화상"] }), col("값", "int")] });
const cards = () => addTable(T.newProject(), "카드", [col("이름"), effects], [{ "이름": "불화살" }]);
const two = [{ "종류": "피해", "값": 4 }, { "종류": "화상", "값": 2 }];

test("A2.1.5.1 펼치고 넣기 → 2개", () => {
  const p = cards();
  const id = tableOf(p, "카드").rows[0].id;
  const next = R.setCell(p, "카드", id, "효과", two).project;
  assert.equal(T.groupSummary(T.getCol(tableOf(next, "카드"), "효과"), valueOf(next, "카드", id, "효과")), "효과 2개");
});

test("A2.1.5.2 겹 묶음 막기", () => {
  assert.ok(!T.innerTypes().includes("group"));
  const t = tableOf(cards(), "카드");
  const r = T.addColumn(t, col("겹", "group", { columns: [col("속", "group")] }));
  assert.equal(r.message, "묶음 칸 안에는 묶음을 넣을 수 없어요");
});

test("A2.1.5.3 안쪽이 틀리면 바깥 칸에 표시", () => {
  const p = cards();
  const id = tableOf(p, "카드").rows[0].id;
  let next = R.setCell(p, "카드", id, "효과", two).project;
  const t = tableOf(next, "카드");
  const columns = t.columns.map((c) => (c.name === "효과"
    ? { ...c, columns: c.columns.map((i) => (i.name === "값" ? { ...i, rules: { range: { max: 3 } } } : i)) } : c));
  next = T.putTable(next, { ...t, columns });
  assert.equal(R.cellMark(R.checkTable(next, "카드"), id, "효과").mark, "⚠");
});

test("A2.1.5.4 코드로 읽은 목록 길이 = 2", () => {
  const p = cards();
  const id = tableOf(p, "카드").rows[0].id;
  const next = R.setCell(p, "카드", id, "효과", two).project;
  assert.equal(R.gameData(next).tables["카드"][0].values["효과"].length, 2);
});

test("A2.1.5.5 저장 왕복 — 안쪽 줄 차례와 값", () => {
  const p = cards();
  const id = tableOf(p, "카드").rows[0].id;
  const t = tableOf(R.setCell(p, "카드", id, "효과", two).project, "카드");
  assert.deepEqual(T.tableFromJSON(T.tableToJSON(t)).rows[0].values["효과"], two);
});

test("A2.1 ⑦ 가리키는 표를 지우기 전에 가리키는 칸 목록", () => {
  const p = heroes();
  assert.deepEqual(T.columnsPointingAt(p, tableOf(p, "무기").id), [{ table: "영웅", column: "주무기" }, { table: "영웅", column: "무기들" }]);
});
