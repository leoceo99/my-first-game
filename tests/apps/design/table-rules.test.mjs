// A2.2 검사 규칙 — 잎 하나 = 시험 하나. 색·테두리·풍선 같은 화면 모양은 돌려주는 자료까지만 확인해요.
// 나뭇가지: design/plan/branches/A-design/A2.2.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/design/tables.js";
import * as R from "../../../docs/apps/design/rules.js";
import * as E from "../../../docs/apps/design/table-edit.js";
import * as G from "../../../docs/apps/design/table-game.js";
import * as IO from "../../../docs/apps/design/table-io.js";
import { col, addTable, weapons, tableOf, valueOf } from "./table-helpers.mjs";

const rules = (p, column, r) => R.setRules(p, "무기", column, r).project;
const errors = (p, name = "무기") => R.errorCells(R.checkTable(p, name));
const game = (p, i = 0) => R.gameData(p).tables["무기"][i]?.values;
const ranged = () => rules(weapons(), "피해", { range: { min: 1, max: 100 } });

test("A2.2.1.1 범위 1~10", () => {
  const p = rules(weapons(), "피해", { range: { min: 1, max: 10 } });
  for (const [v, ok] of [[0, false], [1, true], [10, true], [11, false]]) {
    const next = R.setCell(p, "무기", "w02", "피해", v).project;
    assert.equal(!errors(next).some((e) => e.rowId === "w02"), ok, String(v));
  }
  assert.equal(R.setRules(p, "무기", "피해", { range: { min: 5, max: 1 } }).message, "최소가 최대보다 커요");
});

test("A2.2.1.2 꼭 채우기 — 지우면 빨강", () => {
  const p = rules(weapons(), "피해", { required: {} });
  const e = errors(R.setCell(p, "무기", "w01", "피해", "").project);
  assert.deepEqual([e[0].level, e[0].messages[0]], ["block", "피해를 채워야 해요"]);
});

test("A2.2.1.3 겹치면 안 됨 — 두 줄 모두", () => {
  const p = rules(weapons(), "이름", { unique: {} });
  const e = errors(R.setCell(p, "무기", "w02", "이름", "펄스총").project);
  assert.deepEqual(e.map((x) => x.rowId), ["w01", "w02"]);
});

test("A2.2.1.4 글 길이 10자", () => {
  const p = rules(weapons(), "이름", { length: { max: 10 } });
  assert.equal(errors(R.setCell(p, "무기", "w01", "이름", "가".repeat(10)).project).length, 0);
  assert.equal(errors(R.setCell(p, "무기", "w01", "이름", "가".repeat(11)).project).length, 1);
});

const linked = () => {
  const p = weapons([], T.newProject({ assets: [{ id: "a1", name: "pew", kind: "소리" }] }));
  return addTable(p, "영웅", [col("이름"), col("주무기", "ref", { refTable: tableOf(p, "무기").id }), col("소리", "asset", { assetKind: "소리" })],
    [{ "이름": "번개", "주무기": "w01", "소리": "a1" }]);
};

test("A2.2.1.5 죽은 참조 — 빨강", () => {
  const p = E.deleteRows(linked(), "무기", ["w01"], { force: true }).project;
  assert.deepEqual(errors(p, "영웅").map((e) => [e.col, e.messages[0]]), [["주무기", "가리키던 줄이 없어요"]]);
});

test("A2.2.1.6 없는 자산 — 빨강", () => {
  const p = { ...linked(), assets: [] };
  assert.deepEqual(errors(p, "영웅").map((e) => e.col), ["소리"]);
});

test("A2.2.1.7 종류별 규칙만", () => {
  assert.ok(!R.rulesFor(col("a", "text")).includes("range"));
  assert.ok(R.rulesFor(col("a", "int")).includes("range"));
  assert.equal(R.setRules(weapons(), "무기", "이름", { range: { min: 1 } }).ok, false);
});

const span = () => {
  let p = addTable(T.newProject(), "무기", [col("이름"), col("최소_피해", "int"), col("최대_피해", "int")],
    [{ "이름": "검", "최소_피해": 5, "최대_피해": 3 }], { prefix: "w" });
  return R.addRowRule(p, "무기", "최소_피해 <= 최대_피해", { message: "최소가 더 커요" });
};

test("A2.2.2.1 칸 사이 비교 — 두 칸 빨강", () => {
  const e = errors(span().project);
  assert.deepEqual(e.map((x) => x.col), ["최소_피해", "최대_피해"]);
  assert.equal(e[0].messages[0], "최소가 더 커요");
});

test("A2.2.2.2 고치면 풀림", () => {
  assert.equal(errors(R.setCell(span().project, "무기", "w01", "최대_피해", 6).project).length, 0);
});

test("A2.2.2.3 빈칸은 건너뜀", () => {
  assert.equal(errors(R.setCell(span().project, "무기", "w01", "최대_피해", "").project).length, 0);
});

test("A2.2.2.4 결과가 숫자인 식은 안 걸림", () => {
  const p = span().project;
  const r = R.addRowRule(p, "무기", "최소_피해 + 1");
  assert.equal(r.message, "식의 결과가 참/거짓이 아니에요");
  assert.equal(r.project, p);
});

test("A2.2.2.5 지운 칸 — 규칙이 꺼지고 알림", () => {
  const r = R.deleteColumn(span().project, "무기", "최소_피해");
  assert.equal(tableOf(r.project, "무기").rowRules[0].off, true);
  assert.deepEqual(r.notices, ["'최소_피해'이 없어져 규칙을 껐어요"]);
  assert.equal(errors(r.project).length, 0);
});

test("A2.2.2.6 어느 칸을 고쳐도 다시 검사", () => {
  let p = span().project;
  p = R.setCell(p, "무기", "w01", "최소_피해", 1).project;
  assert.equal(errors(p).length, 0);
  p = R.setCell(p, "무기", "w01", "최대_피해", 0).project;
  assert.equal(errors(p).length, 2);
});

const four = () => {
  let p = ranged();
  for (const id of ["w01", "w02"]) p = R.setCell(p, "무기", id, "피해", 0).project;
  p = rules(p, "연사", { range: { max: 1 } });
  return p;
};

test("A2.2.3.1 틀린 칸에 표시와 이유", () => {
  const mark = R.cellMark(R.checkTable(four(), "무기"), "w01", "피해");
  assert.equal(mark.color, "빨강");
  assert.deepEqual(mark.messages, ["피해는 1 이상이에요"]);
});

test("A2.2.3.2 틀린 칸 4", () => {
  assert.equal(R.errorSummary(R.checkTable(four(), "무기")).text, "틀린 칸 4");
});

test("A2.2.3.3 F8 네 번 → 네 칸 차례로", () => {
  const list = R.checkTable(four(), "무기");
  let i = -1;
  const seen = [];
  for (let n = 0; n < 4; n++) {
    const next = R.nextError(list, i);
    i = next.index;
    seen.push(`${next.rowId}.${next.col}`);
  }
  assert.deepEqual(seen, ["w01.피해", "w01.연사", "w02.피해", "w02.연사"]);
  assert.equal(R.nextError(list, 0, -1).index, 3);
});

test("A2.2.3.4 거른 줄의 틀린 칸으로도 감", () => {
  const r = R.nextError(R.checkTable(four(), "무기"), -1, 1, ["w02"]);
  assert.deepEqual([r.rowId, r.hidden, r.notice], ["w01", true, "거른 줄이에요"]);
});

test("A2.2.3.5 색 말고 ⚠ 모양", () => {
  assert.equal(R.cellMark(R.checkTable(four(), "무기"), "w01", "피해").mark, "⚠");
});

test("A2.2.3.6 5천 줄 전체 검사 300ms 안", () => {
  let p = addTable(T.newProject(), "큰표", [col("이름", "text", { rules: { unique: {}, required: {} } }), col("v", "int", { rules: { range: { max: 10 } } })],
    Array.from({ length: 5000 }, (_, i) => ({ "이름": `n${i}`, v: i })));
  const start = performance.now();
  const list = R.checkTable(p, "큰표");
  assert.ok(performance.now() - start < 300);
  assert.equal(list.length, 4989);
});

test("A2.2.4.1 막기 — 어긴 값은 게임에서 안 읽힘", () => {
  const p = R.setCell(ranged(), "무기", "w01", "피해", 0).project;
  assert.equal(game(p)["피해"], 19);
});

test("A2.2.4.2 알림만 — 노랑, 게임에서 읽힘", () => {
  let p = rules(weapons(), "피해", { range: { max: 10, warn: true } });
  p = R.setCell(p, "무기", "w01", "피해", 57).project;
  assert.equal(R.cellMark(R.checkTable(p, "무기"), "w01", "피해").color, "노랑");
  assert.equal(R.errorSummary(R.checkTable(p, "무기")).text, "살펴볼 칸 1");
  assert.equal(game(p)["피해"], 57);
});

test("A2.2.4.3 틀린 줄 37개면 묻기", () => {
  const p = addTable(T.newProject(), "무기", [col("이름"), col("피해", "int")], Array.from({ length: 37 }, () => ({ "피해": 0 })));
  const r = R.previewRules(p, "무기", "피해", { range: { min: 1 } });
  assert.deepEqual([r.ask, r.preselect, r.message], [true, "warn", "지금 틀린 줄 37개, 그래도 걸까요?"]);
});

test("A2.2.4.4 죽은 참조는 알림만으로 못 바꿈", () => {
  const p = linked();
  const r = R.setRules(p, "영웅", "주무기", { ref: { warn: true } });
  assert.equal(r.ok, false);
  assert.equal(r.message, "이 규칙은 늘 막기예요");
});

test("A2.2.4.5 알림만 → 막기: 빨강, 게임은 마지막 맞던 값", () => {
  let p = rules(weapons(), "피해", { range: { max: 30, warn: true } });
  p = R.setCell(p, "무기", "w01", "피해", 99).project;
  p = rules(p, "피해", { range: { max: 30 } });
  assert.equal(R.cellMark(R.checkTable(p, "무기"), "w01", "피해").color, "빨강");
  assert.equal(game(p)["피해"], 19);
});

test("A2.2.5.1 맞던 값 유지: 19 → 0, 게임은 19", () => {
  let p = R.setCell(ranged(), "무기", "w01", "피해", 0).project;
  assert.equal(valueOf(p, "무기", "w01", "피해"), 0);
  assert.equal(game(p)["피해"], 19);
  p = R.setCell(p, "무기", "w01", "피해", -3).project;
  assert.equal(game(p)["피해"], 19);
});

test("A2.2.5.2 표·문서·CSV·코드 네 길 모두 막힘", () => {
  const p = ranged();
  const table = R.setCell(p, "무기", "w01", "피해", 0).project;
  // 문서 조각도 같은 writeCells 길을 써요.
  const doc = R.writeCells(p, "무기", [{ rowId: "w01", col: "피해", input: "0" }]).project;
  const csv = IO.importTable(p, { matrix: IO.parseDelimited("id,피해\nw01,0"), tableKey: "무기", mode: "overwrite" }).project;
  const code = R.writeFromCode(p, "무기", "w01", "피해", 0);
  assert.equal(code.ok, false);
  for (const next of [table, doc, csv, code.project]) assert.equal(game(next)["피해"], 19);
});

test("A2.2.5.3 같은 칸 알림은 한 번", () => {
  const p = ranged();
  const s = G.createSession(p);
  const bad = R.setCell(p, "무기", "w01", "피해", 0).project;
  s.update(bad);
  s.update(R.setCell(bad, "무기", "w01", "피해", -1).project);
  assert.deepEqual(s.notices.map((n) => n.text), ["무기 표 펄스총.피해이 틀려서 19을 그대로 써요"]);
});

test("A2.2.5.4 닫고 열어도 19", () => {
  const p = R.setCell(ranged(), "무기", "w01", "피해", 0).project;
  const again = T.newProject({ tables: [T.tableFromJSON(T.tableToJSON(tableOf(p, "무기")))] });
  assert.equal(game(again)["피해"], 19);
});

test("A2.2.5.5 고치면 반영", () => {
  let p = R.setCell(ranged(), "무기", "w01", "피해", 0).project;
  const s = G.createSession(p);
  s.update(R.setCell(p, "무기", "w01", "피해", 25).project);
  assert.equal(s.read("무기", "펄스총", "피해"), 25);
});

test("A2.2.5.6 필수 칸이 빈 새 줄은 게임에 없음", () => {
  let p = ranged();
  p = rules(p, "이름", { required: {} });
  p = E.addRowAfter(p, "무기").project;
  assert.equal(tableOf(p, "무기").rows.length, 3);
  assert.equal(R.gameData(p).tables["무기"].length, 2);
});

test("A2.2 ⑧ 맞던 값이 없으면 기본값", () => {
  let p = addTable(T.newProject(), "무기", [col("이름"), col("피해", "int", { default: 5 })], [{ "이름": "검", "피해": 0 }]);
  p = rules(p, "피해", { range: { min: 1 } });
  assert.equal(game(p)["피해"], 5);
  assert.match(R.gameData(p).notices[0].text, /기본값 5/);
});
