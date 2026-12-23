// A2.4 편집 — 잎 하나 = 시험 하나. 키·마우스 처리는 화면 없이 상태 함수로 확인해요.
// 나뭇가지: design/plan/branches/A-design/A2.4.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/design/tables.js";
import * as R from "../../../docs/apps/design/rules.js";
import * as E from "../../../docs/apps/design/table-edit.js";
import * as V from "../../../docs/apps/design/table-view.js";
import * as G from "../../../docs/apps/design/table-game.js";
import { col, addTable, weapons, tableOf, valueOf, idOf } from "./table-helpers.mjs";

const size = { rows: 5, cols: 4 };
const type = (state, keys, opts) => keys.reduce((r, k) => E.editorKey(r.state, k, opts), { state });
const column = (p, c, name = "무기") => tableOf(p, name).rows.map((r) => r.values[c] ?? null);
const ids = (p, name = "무기") => tableOf(p, name).rows.map((r) => r.id);
const nums = (values, type_ = "int") => addTable(T.newProject(), "값", [col("이름"), col("v", type_)], values.map((v) => ({ v })));

test("A2.4.1.1 → 두 번이면 두 칸 오른쪽", () => {
  let pos = { row: 0, col: 0 };
  pos = E.moveCursor(E.moveCursor(pos, "ArrowRight", size), "ArrowRight", size);
  assert.deepEqual(pos, { row: 0, col: 2 });
  assert.deepEqual(E.moveCursor({ row: 0, col: 3 }, "Tab", size), { row: 1, col: 0 });
  assert.deepEqual(E.moveCursor({ row: 4, col: 0 }, "Enter", size), { row: 4, col: 0 });
});

test("A2.4.1.2 고른 칸에 5 → 값 5", () => {
  const r = type({ value: 19, draft: null }, ["5", "Enter"]);
  assert.equal(r.commit, "5");
  assert.equal(valueOf(R.setCell(weapons(), "무기", "w01", "피해", r.commit).project, "무기", "w01", "피해"), 5);
});

test("A2.4.1.3 F2 이어 고치기 19 → 190", () => assert.equal(type({ value: 19 }, ["F2", "0", "Enter"]).commit, "190"));

test("A2.4.1.4 Esc → 처음 값", () => {
  const r = type({ value: 19 }, ["F2", "0", "Escape"]);
  assert.deepEqual([r.state.value, r.state.draft, r.commit], [19, null, undefined]);
});

test("A2.4.1.5 Ctrl+↓ → 마지막 줄", () => assert.equal(E.moveCursor({ row: 0, col: 1 }, "ArrowDown", size, { ctrl: true }).row, 4));

test("A2.4.1.6 한글 조합 중 Enter에 값이 온전히 남음", () => {
  const state = { value: "", draft: "검" };
  const during = E.editorKey(state, "Enter", { composing: true });
  assert.deepEqual([during.state, during.move], [state, undefined]);
  assert.equal(E.editorKey(during.state, "Enter").commit, "검");
  assert.equal(E.editorKey({ value: 1, draft: null }, "9", { readonly: true }).notice, "이 칸은 직접 고칠 수 없어요");
});

const rows5 = ["a", "b", "c", "d", "e"], cols4 = ["이름", "v", "x", "y"];

test("A2.4.2.1 Shift 넓히기 3×2 = 6칸", () => {
  assert.equal(E.selectedCells(E.extendTo(E.select(0, 0), 2, 1), rows5, cols4).length, 6);
});

test("A2.4.2.2 칸 머리 → 줄 수만큼", () => assert.equal(E.selectedCells(E.selectColumn(1, size), rows5, cols4).length, 5));

test("A2.4.2.3 합 420 · 평균 210", () => {
  const p = nums([120, 300, null]);
  const two = E.selectionStats(p, "값", ids(p, "값").slice(0, 2).map((rowId) => ({ rowId, col: "v" })));
  assert.equal(two.text, "2칸 · 합 420 · 평균 210");
  assert.equal(E.selectionStats(p, "값", ids(p, "값").map((rowId) => ({ rowId, col: "v" }))).average, 210);
  assert.equal(E.selectionStats(p, "값", [{ rowId: ids(p, "값")[0], col: "이름" }]).text, "1칸");
});

test("A2.4.2.4 거른 뒤 칸 전체 → 보이는 줄만", () => {
  const p = weapons();
  const view = V.addCondition(V.emptyView(), { col: idOf(p, "무기", "피해"), op: "ge", value: 10 });
  const shown = V.applyView(p, "무기", view).rows.map((r) => r.id);
  assert.equal(E.selectedCells(E.selectColumn(0, { rows: shown.length }), shown, ["피해"]).length, 1);
});

test("A2.4.2.5 Ctrl 누르기 둘 → 2칸", () => {
  assert.equal(E.selectedCells(E.addCell(E.select(0, 0), 3, 2), rows5, cols4).length, 2);
});

test("A2.4.3.1 3×2 표 안 붙이기", () => {
  const p = weapons();
  const text = E.copyRange(p, "무기", ["w01", "w02"], ["이름", "피해", "연사"]);
  const r = E.paste(p, "무기", text, { at: { row: 2, col: 0 } });
  assert.deepEqual(E.copyRange(r.project, "무기", ids(r.project).slice(2), ["이름", "피해", "연사"]), text);
});

test("A2.4.3.2 엑셀 100줄이 종류대로", () => {
  const text = Array.from({ length: 100 }, (_, i) => `총${i}\t${i}\t1.5`).join("\r\n") + "\r\n";
  const r = E.paste(weapons(), "무기", text, { at: { row: 0, col: 0 } });
  assert.deepEqual(r.failed, []);
  const last = tableOf(r.project, "무기").rows[99].values;
  assert.deepEqual(last, { "이름": "총99", "피해": 99, "연사": 1.5 });
});

test("A2.4.3.3 안 맞는 2칸만 빈칸, 나머지는 들어감", () => {
  const r = E.paste(weapons(), "무기", "가\t많이\t1\n나\t5\t빨리", {});
  assert.equal(r.failed.length, 2);
  assert.equal(r.message, "들어가지 않은 칸 2");
  assert.deepEqual(column(r.project, "이름"), ["가", "나"]);
  assert.deepEqual(column(r.project, "피해"), [null, 5]);
});

test("A2.4.3.4 이름을 붙이면 그 줄 id", () => {
  let p = weapons();
  p = addTable(p, "영웅", [col("이름"), col("주무기", "ref", { refTable: tableOf(p, "무기").id })], [{ "이름": "번개" }]);
  const r = E.paste(p, "영웅", "산탄", { at: { row: 0, col: 1 } });
  assert.equal(tableOf(r.project, "영웅").rows[0].values["주무기"], "w02");
});

test("A2.4.3.5 마지막 줄에 5줄 → 4줄 늘어남", () => {
  const r = E.paste(weapons(), "무기", "a\nb\nc\nd\ne", { at: { row: 1, col: 0 } });
  assert.equal(r.addedRows, 4);
  assert.equal(tableOf(r.project, "무기").rows.length, 6);
});

test("A2.4.3.6 1칸 복사, 10칸 고름 → 10칸", () => {
  const p = nums(Array(10).fill(null));
  const r = E.paste(p, "값", "7", { at: { row: 0, col: 1 }, size: { rows: 10, cols: 1 } });
  assert.deepEqual(column(r.project, "v", "값"), Array(10).fill(7));
  assert.equal(E.paste(p, "값", "1", { size: { rows: 10001, cols: 1 } }).ok, false);
});

test("A2.4.4.1 Ctrl+D → 모두 첫 값", () => {
  const p = nums([4, 1, 2]);
  const r = E.fillDown(p, "값", ids(p, "값"), ["v"]);
  assert.deepEqual(column(r.project, "v", "값"), [4, 4, 4]);
});

test("A2.4.4.2 1,2 → 3,4,5", () => {
  const p = nums([1, 2, null, null, null]);
  const r = E.fillDrag(p, "값", ids(p, "값").slice(0, 2), ids(p, "값").slice(2), ["v"]);
  assert.deepEqual(column(r.project, "v", "값"), [1, 2, 3, 4, 5]);
});

test("A2.4.4.3 간격 5,10 → 15,20", () => assert.deepEqual(E.seriesValues([5, 10], 2), [15, 20]));

test("A2.4.4.4 방1 → 방2", () => assert.deepEqual(E.seriesValues(["방1"], 2), ["방2", "방3"]));

test("A2.4.4.5 Ctrl 끌기 → 베끼기", () => assert.deepEqual(E.seriesValues([1, 2], 3, { copy: true }), [1, 2, 1]));

const bulk = (values, op, t) => {
  const p = nums(values, t);
  return E.bulkEdit(p, "값", ids(p, "값").map((rowId) => ({ rowId, col: "v" })), op);
};

test("A2.4.5.1 120에 *1.05 → 126", () => {
  assert.deepEqual(column(bulk([120, null], "×1.05", "number").project, "v", "값"), [126, null]);
});

test("A2.4.5.2 200에 +5% → 210", () => assert.deepEqual(column(bulk([200], "+5%").project, "v", "값"), [210]));

test("A2.4.5.3 정수 반올림 25*1.1 → 28", () => assert.deepEqual(column(bulk([25], "*1.1").project, "v", "값"), [28]));

test("A2.4.5.4 =100 → 모두 100", () => {
  assert.deepEqual(column(bulk([1, null], "=100").project, "v", "값"), [100, 100]);
  assert.equal(bulk([1], "더하기").message, "이렇게 써요: +5, *1.05, =100");
});

test("A2.4.5.5 12칸이 되돌리기 한 번에 돌아옴", () => {
  const p = nums(Array.from({ length: 12 }, (_, i) => i));
  const r = E.bulkEdit(p, "값", ids(p, "값").map((rowId) => ({ rowId, col: "v" })), "+5");
  const h = E.record(E.createHistory(p), "12칸 고치기", r.project);
  const back = E.undo(h);
  assert.equal(back.message, "되돌렸어요: 12칸 고치기");
  assert.equal(back.history.present, p);
});

test("A2.4.5.6 1만 칸 500ms 안", () => {
  const p = nums(Array.from({ length: 10000 }, (_, i) => i));
  const cells = ids(p, "값").map((rowId) => ({ rowId, col: "v" }));
  const start = performance.now();
  const r = E.bulkEdit(p, "값", cells, "+1");
  assert.ok(performance.now() - start < 500);
  assert.equal(r.changed, 10000);
});

test("A2.4.6.1 새 줄 +1, 기본값", () => {
  const p = addTable(T.newProject(), "값", [col("v", "int", { default: 3 })], [{}]);
  const r = E.addRowAfter(p, "값", ids(p, "값")[0]);
  assert.equal(tableOf(r.project, "값").rows.length, 2);
  assert.equal(r.row.values.v, 3);
});

test("A2.4.6.2 가리키는 곳이 있으면 곳 수를 보여 줌", () => {
  let p = weapons();
  const w = tableOf(p, "무기").id;
  p = addTable(p, "영웅", [col("이름"), col("주", "ref", { refTable: w }), col("목록", "reflist", { refTable: w })], [{ "주": "w01", "목록": ["w01"] }, { "주": "w01" }]);
  const r = E.deleteRows(p, "무기", ["w01"]);
  assert.equal(r.ok, false);
  assert.equal(r.message, "이 줄을 3곳에서 가리켜요. 지울까요?");
  assert.equal(r.project, p);
});

test("A2.4.6.3 복제 — 값 같고 id 다름", () => {
  const r = E.duplicateRow(weapons(), "무기", "w01");
  assert.equal(r.row.values["피해"], 19);
  assert.notEqual(r.row.id, "w01");
});

test("A2.4.6.4 바꾼 순서가 다시 열어도 같음", () => {
  const p = E.moveRow(weapons(), "무기", "w02", 0).project;
  assert.deepEqual(T.tableFromJSON(T.tableToJSON(tableOf(p, "무기"))).rows.map((r) => r.id), ["w02", "w01"]);
});

test("A2.4.6.5 정렬 중에는 순서 그대로, 안내", () => {
  const p = weapons();
  const view = { ...V.emptyView(), sort: [{ col: idOf(p, "무기", "피해"), dir: "asc" }] };
  const r = E.moveRow(p, "무기", "w02", 0, view);
  assert.deepEqual([r.ok, r.message, r.project], [false, "정렬을 끄면 순서를 바꿀 수 있어요", p]);
});

test("A2.4.6.6 거른 채 넣은 새 줄의 id를 돌려줌(바로 보이게)", () => {
  const r = E.addRowAfter(weapons(), "무기");
  assert.equal(tableOf(r.project, "무기").rows.at(-1).id, r.row.id);
});

test("A2.4.6 ⑥ 지운 줄은 30일 안에 되살림", () => {
  const p = E.deleteRows(weapons(), "무기", ["w01"], { now: 0 }).project;
  assert.deepEqual(ids(E.restoreRow(p, "무기", "w01", { now: E.KEEP_DELETED_MS }).project), ["w01", "w02"]);
  assert.equal(E.restoreRow(p, "무기", "w01", { now: E.KEEP_DELETED_MS + 1 }).ok, false);
});

const step = (p, label, next) => E.record(E.createHistory(p), label, next);

test("A2.4.7.1 값 되돌리기", () => {
  const p = weapons();
  const h = step(p, "값", R.setCell(p, "무기", "w01", "피해", 1).project);
  assert.equal(valueOf(E.undo(h).history.present, "무기", "w01", "피해"), 19);
});

test("A2.4.7.2 지운 줄 — 같은 id·같은 자리", () => {
  const p = weapons();
  const h = step(p, "지우기", E.deleteRows(p, "무기", ["w01"]).project);
  assert.deepEqual(ids(E.undo(h).history.present), ["w01", "w02"]);
});

test("A2.4.7.3 다시 하기", () => {
  const p = weapons();
  const next = R.setCell(p, "무기", "w01", "피해", 1).project;
  const r = E.redo(E.undo(step(p, "값", next)).history);
  assert.equal(r.history.present, next);
  assert.equal(r.message, "다시 했어요: 값");
});

test("A2.4.7.4 붙인 100줄이 한 번에 사라짐", () => {
  const p = weapons();
  const r = E.paste(p, "무기", Array(100).fill("x").join("\n"), { at: { row: 2, col: 0 } });
  const back = E.undo(step(p, "붙이기", r.project)).history.present;
  assert.equal(tableOf(back, "무기").rows.length, 2);
});

test("A2.4.7.5 200번 되돌리면 처음과 같음", () => {
  const p = weapons();
  let h = E.createHistory(p);
  for (let i = 1; i <= 200; i++) h = E.record(h, "값", R.setCell(h.present, "무기", "w01", "피해", i + 100).project);
  for (let i = 0; i < 200; i++) h = E.undo(h).history;
  assert.equal(h.present, p);
  assert.equal(E.undo(h).message, "더 되돌릴 것이 없어요");
});

test("A2.4.7.6 실행 중 되돌리면 게임 값도 돌아감(실행 세션까지)", () => {
  const p = weapons();
  const s = G.createSession(p);
  const h = step(p, "값", R.setCell(p, "무기", "w01", "피해", 1).project);
  s.update(h.present);
  s.update(E.undo(h).history.present);
  assert.equal(s.read("무기", "펄스총", "피해"), 19);
});
