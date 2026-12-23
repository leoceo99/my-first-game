// A2.7 주고받기 — 잎 하나 = 시험 하나. 가져오기 창 화면은 화면을 만든 뒤 따로 해요.
// 나뭇가지: design/plan/branches/A-design/A2.7.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/design/tables.js";
import * as E from "../../../docs/apps/design/table-edit.js";
import * as R from "../../../docs/apps/design/rules.js";
import * as V from "../../../docs/apps/design/table-view.js";
import * as IO from "../../../docs/apps/design/table-io.js";
import * as X from "../../../docs/apps/design/xlsx.js";
import { col, addTable, weapons, tableOf, idOf } from "./table-helpers.mjs";

const parse = IO.parseDelimited;
const empty = (p, name) => T.putTable(p, { ...tableOf(p, name), rows: [] });
const values = (p, name) => tableOf(p, name).rows.map((r) => r.values);
/** 빈칸은 null이거나 키가 없어요. 둘을 같게 보고 견줘요. */
const filled = (p, name) => tableOf(p, name).rows.map((r) => ({ id: r.id, values: Object.fromEntries(Object.entries(r.values).filter(([, v]) => v !== null)) }));
const load = (p, name, text, options = {}) => IO.importTable(p, { matrix: parse(text), tableKey: name, ...options });
/** 비운 표에 CSV를 다시 가져오기. */
const roundTrip = (p, name) => load(empty(p, name), name, IO.exportCSV(p, name)).project;

test("A2.7.1.1 쉼표·따옴표·줄바꿈이 든 값 그대로", () => {
  assert.deepEqual(parse('a,b\r\n"1,2","말 ""인용""\n둘째"\r\n'), [["a", "b"], ["1,2", '말 "인용"\n둘째']]);
});

test("A2.7.1.2 세 구분자가 같은 결과", () => {
  const expected = [["이름", "피해"], ["검", "3"]];
  for (const d of [",", "\t", ";"]) assert.deepEqual(parse(`이름${d}피해\n검${d}3\n`), expected);
});

test("A2.7.1.3 엑셀 둘째 시트", async () => {
  const bytes = X.writeXlsx([{ name: "첫", rows: [["a"]] }, { name: "둘", rows: [["이름", "피해"], ["검", 3]] }]);
  const { sheets } = await X.readXlsx(bytes);
  assert.deepEqual(sheets.map((s) => s.name), ["첫", "둘"]);
  assert.deepEqual(sheets[1].rows, [["이름", "피해"], ["검", 3]]);
});

test("A2.7.1.4 같은 이름 칸은 저절로 짝", () => {
  const map = IO.autoMap(["이름", "cost", "피해"], tableOf(weapons(), "무기"));
  assert.deepEqual(map, { "이름": "이름", cost: null, "피해": "피해" });
});

test("A2.7.1.5 EUC-KR — 고르면 바로 보임", () => {
  const bytes = Uint8Array.from([0xc0, 0xcc, 0xb8, 0xa7, 0x0a, 0xb0, 0xa1]); // "이름\n가"
  assert.equal(IO.decodeText(bytes).message, "글자가 깨져 보여요");
  assert.equal(IO.decodeText(bytes, "euc-kr").text, "이름\n가");
});

test("A2.7.1.6 같은 파일 다시 → 짝이 그대로", () => {
  const p = load(weapons(), "무기", "cost,메모\n5,x", { mapping: { cost: "피해", "메모": null }, fileName: "카드.csv" }).project;
  const again = load(p, "무기", "cost,메모\n7,y", { fileName: "카드.csv" });
  assert.deepEqual(again.mapping, { cost: "피해", "메모": null });
  assert.equal(values(again.project, "무기").at(-1)["피해"], 7);
});

test("A2.7.1.7 1만 줄 3초 안", () => {
  const text = "이름,피해,연사\n" + Array.from({ length: 10000 }, (_, i) => `총${i},${i},1.5`).join("\n");
  const start = performance.now();
  const r = load(weapons(), "무기", text);
  assert.ok(performance.now() - start < 3000);
  assert.equal(r.added, 10000);
});

test("A2.7.2.1 새 표 — 표 +1, 줄 수 = 파일 줄 수", () => {
  const p = weapons();
  const r = load(p, null, "이름,값\n가,1\n나,2\n다,3\n", { mode: "new", name: "카드" });
  assert.equal(r.project.tables.length, p.tables.length + 1);
  assert.equal(values(r.project, "카드").length, 3);
});

test("A2.7.2.2 줄 더하기 — 원래 줄 그대로", () => {
  const p = weapons();
  const r = load(p, "무기", "이름,피해\n새총,3");
  assert.deepEqual(values(r.project, "무기").slice(0, 2), values(p, "무기"));
  assert.equal(r.summary, "새 줄 1 · 바뀌는 줄 0");
});

test("A2.7.2.3 덮어쓰기 — 짝지은 칸만", () => {
  const r = load(weapons(), "무기", "id,피해\nw02,50\nw02,60", { mode: "overwrite" });
  assert.deepEqual(values(r.project, "무기")[1], { "이름": "산탄", "피해": 60, "연사": 1.2 });
  assert.equal(r.updated, 1);
  assert.equal(r.notices.length, 1);
  assert.equal(load(weapons(), "무기", "피해\n1", { mode: "overwrite" }).message, "파일에 id 칸이 없어서 덮어쓸 수 없어요");
});

test("A2.7.2.4 파일에 없는 줄은 남음", () => {
  const r = load(weapons(), "무기", "id,피해\nw01,1", { mode: "overwrite" });
  assert.equal(values(r.project, "무기").length, 2);
});

test("A2.7.2.5 한 번에 되돌림", () => {
  const p = weapons();
  const h = E.record(E.createHistory(p), "가져오기", load(p, "무기", "이름\n가\n나").project);
  assert.equal(E.undo(h).history.present, p);
});

test("A2.7.2.6 정수만 있는 칸은 정수", () => {
  const r = load(T.newProject(), null, "이름,수,소수\n가,1,1.5\n나,-2,2", { mode: "new", name: "새" });
  assert.deepEqual(tableOf(r.project, "새").columns.map((c) => c.type), ["text", "int", "text"]);
});

const full = () => {
  let p = weapons([], T.newProject({ assets: [{ id: "a1", name: "총소리", kind: "소리" }] }));
  return addTable(p, "영웅", [
    col("이름"), col("소개", "longtext"), col("수", "number"), col("켬", "bool"),
    col("주무기", "ref", { refTable: tableOf(p, "무기").id }), col("무기들", "reflist", { refTable: tableOf(p, "무기").id }),
    col("소리", "asset", { assetKind: "소리" }), col("곡", "curve"), col("위", "position"),
    col("묶", "group", { columns: [col("값", "int")] }),
  ], [
    { "이름": "번개", "소개": "=1+1", "수": 2.5, "켬": false, "주무기": "w02", "무기들": ["w02", "w01"], "소리": "a1", "위": { x: 1, y: 2, z: 0 }, "묶": [{ "값": 1 }] },
    { "이름": "바위", "소개": "'=따옴표, \"쌍\"\n줄" },
  ], { prefix: "h" });
};

test("A2.7.3.1 CSV 왕복 100%", () => {
  const p = full();
  assert.deepEqual(filled(roundTrip(p, "영웅"), "영웅"), filled(p, "영웅"));
});

test("A2.7.3.2 한글 — BOM 있음", () => {
  const csv = IO.exportCSV(weapons(), "무기");
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(parse(csv)[1][1], "펄스총");
});

test("A2.7.3.3 엑셀에 숫자 칸이 숫자로", async () => {
  const bytes = X.writeXlsx([{ name: "무기", rows: IO.exportMatrix(weapons(), "무기") }]);
  const { sheets } = await X.readXlsx(bytes);
  assert.strictEqual(sheets[0].rows[1][2], 19);
});

test("A2.7.3.4 지금 보기만", () => {
  const p = weapons();
  const view = V.addCondition(V.emptyView(), { col: idOf(p, "무기", "피해"), op: "ge", value: 10 });
  const rowIds = V.applyView(p, "무기", view).rows.map((r) => r.id);
  assert.equal(IO.exportMatrix(p, "무기", { rowIds }).length, 2);
});

test("A2.7.3.5 = 로 시작하는 글은 ' 를 붙였다 뗌", () => {
  const p = full();
  assert.match(IO.exportCSV(p, "영웅"), /'=1\+1/);
  const next = roundTrip(p, "영웅");
  assert.deepEqual(values(next, "영웅").map((v) => v["소개"]), ["=1+1", "'=따옴표, \"쌍\"\n줄"]);
});

test("A2.7.3.6 곡선·묶음 왕복", () => {
  const p = full();
  const [a] = values(roundTrip(p, "영웅"), "영웅");
  assert.deepEqual([a["곡"], a["묶"]], [values(p, "영웅")[0]["곡"], [{ "값": 1 }]]);
});

test("A2.7.4.1 파일에는 id 대신 이름", () => {
  const [head, row] = IO.exportMatrix(full(), "영웅");
  const cell = (n) => row[head.indexOf(n)];
  assert.deepEqual([cell("주무기"), cell("무기들"), cell("소리")], ["산탄", "산탄;펄스총", "총소리"]);
});

test("A2.7.4.2 참조·자산 id가 처음과 같음", () => {
  const [a] = values(roundTrip(full(), "영웅"), "영웅");
  assert.deepEqual([a["주무기"], a["소리"]], ["w02", "a1"]);
});

test("A2.7.4.3 참조 목록 차례까지(이름 안의 ; 포함)", () => {
  let q = full();
  const w = tableOf(q, "무기");
  q = T.putTable(q, { ...w, rows: w.rows.map((r) => (r.id === "w01" ? { ...r, values: { ...r.values, "이름": "펄스;총" } } : r)) });
  assert.deepEqual(values(roundTrip(q, "영웅"), "영웅")[0]["무기들"], ["w02", "w01"]);
});

test("A2.7.4.4 못 찾으면 빨간 칸, 글은 남음", () => {
  const p = full();
  const r = load(p, "영웅", "이름,주무기\n새,없는총");
  assert.deepEqual(r.notFound, ["없는총"]);
  assert.equal(values(r.project, "영웅").at(-1)["주무기"], "없는총");
  assert.equal(R.errorSummary(R.checkTable(r.project, "영웅")).red, 1);
});

test("A2.7.4.5 표를 가져온 뒤 다시 잇기 → 빨간 칸 0", () => {
  let p = load(full(), "영웅", "이름,주무기\n새,번개활").project;
  p = load(p, "무기", "이름\n번개활").project;
  const r = IO.relink(p, "영웅");
  assert.equal(R.checkTable(r.project, "영웅").length, 0);
  assert.equal(values(r.project, "영웅").at(-1)["주무기"], "w03");
});

test("A2.7.4.6 같은 이름 — 고른 것에 이어짐", () => {
  const p = { ...full(), assets: [{ id: "a1", name: "총소리", kind: "소리" }, { id: "a9", name: "총소리", kind: "소리" }] };
  const r = load(p, "영웅", "이름,소리\n새,총소리\n둘,총소리");
  assert.equal(r.ambiguous[0].message, "이름이 둘이에요: 총소리 (2칸)");
  assert.deepEqual(r.ambiguous[0].options, ["a1", "a9"]);
  const chosen = load(p, "영웅", "이름,소리\n새,총소리", { choices: { "총소리": "a9" } });
  assert.equal(values(chosen.project, "영웅").at(-1)["소리"], "a9");
});
