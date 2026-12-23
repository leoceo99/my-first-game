// A2.6 게임과 이어짐 — 잎 하나 = 시험 하나. 게임 엔진(파이썬·C·블록 실행)이 필요한 잎은 엔진과 이은 뒤 해요.
// 나뭇가지: design/plan/branches/A-design/A2.6.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/design/tables.js";
import * as R from "../../../docs/apps/design/rules.js";
import * as E from "../../../docs/apps/design/table-edit.js";
import * as G from "../../../docs/apps/design/table-game.js";
import { col, addTable, weapons } from "./table-helpers.mjs";

const set = (p, column, v, row = "w01") => R.setCell(p, "무기", row, column, v).project;
const sources = () => [
  { kind: "code", file: "player.py", text: 'x = 1\npower = data.무기["펄스총"].피해\nfor 줄 in data.무기:\n    print(줄.연사)\n' },
  { kind: "block", name: "점프 규칙", reads: [{ table: "무기", row: "펄스총", col: "피해" }] },
  { kind: "doc", name: "전투", text: "피해는 [[무기.펄스총.피해]]" },
];

test("A2.6.1.4 data. 뒤 목록에 모든 표", () => {
  const p = addTable(weapons(), "영웅", [col("이름")]);
  assert.deepEqual(G.complete(p, "x = data.").map((c) => c.label), ["무기", "영웅"]);
  assert.deepEqual(G.complete(p, 'data.무기["').map((c) => c.label), ["펄스총", "산탄"]);
  assert.deepEqual(G.complete(p, 'data.무기["펄스총"].피'), [{ label: "피해", type: "int", value: "19" }]);
});

test("A2.6.1.5 오타 → '피해'인가요?", () => {
  const [e] = G.checkCode(weapons(), 'a = 1\nb = data.무기["펄스총"].피헤');
  assert.deepEqual(e, { line: 2, message: "무기 표에 '피헤' 칸이 없어요 — '피해'인가요?" });
  assert.match(G.checkCode(weapons(), 'data("무기", "펄스", "피해")')[0].message, /'펄스' 줄이 없어요/);
});

test("A2.6.1.6 줄 돌기 — 돈 수 = 줄 수", () => {
  const s = G.createSession(weapons());
  let n = 0;
  for (const _ of s.rows("무기")) n++;
  assert.equal(n, 2);
});

test("A2.6.2.3 바뀜 신호 — 듣는 코드가 한 번, 바뀐 칸만", () => {
  const p = weapons();
  const s = G.createSession(p);
  const calls = [];
  s.onChange((changes) => calls.push(changes));
  const next = set(p, "피해", 25);
  s.update(next);
  s.update(next);
  assert.deepEqual(calls, [[{ table: "무기", rowId: "w01", col: "피해", value: 25 }]]);
});

test("A2.6.2.5 막기 규칙 어긴 값은 게임에 안 감", () => {
  const p = R.setRules(weapons(), "무기", "피해", { range: { max: 100 } }).project;
  const s = G.createSession(p);
  const r = s.update(set(p, "피해", 999));
  assert.deepEqual(r.changes, []);
  assert.equal(s.read("무기", "펄스총", "피해"), 19);
});

test("A2.6.2 ⑧ 줄을 지우면 다시 실행 안내", () => {
  const p = weapons();
  const r = G.createSession(p).update(E.deleteRows(p, "무기", ["w02"]).project);
  assert.deepEqual(r.needsRestart, ["무기"]);
});

test("A2.6.3.1 코드·블록·문서 세 곳", () => {
  const usages = G.findUsages(sources(), "무기", "피해");
  assert.deepEqual(usages.map((u) => u.label), ["코드 player.py 2", "블록 점프 규칙", "문서 전투"]);
  assert.equal(G.usageSummary(usages), "쓰는 곳 3");
});

test("A2.6.3.2 쓰는 곳에 파일과 줄 번호", () => {
  const [u] = G.findUsages(sources(), "무기", "연사");
  assert.deepEqual([u.name, u.line], ["player.py", 4]);
});

test("A2.6.3.3 같이 바꾸면 오류 없음", () => {
  const p = R.saveColumn(weapons(), "무기", "피해", { name: "공격력" }).project;
  const next = G.renameInSources(sources(), "무기", "피해", "공격력");
  assert.deepEqual(G.checkCode(p, next[0].text), []);
  assert.equal(next[1].reads[0].col, "공격력");
  assert.equal(next[2].text, "피해는 [[무기.펄스총.공격력]]");
});

test("A2.6.3.4 표만 바꾸면 코드에 밑줄", () => {
  const p = R.saveColumn(weapons(), "무기", "피해", { name: "공격력" }).project;
  assert.deepEqual(G.checkCode(p, sources()[0].text).map((e) => e.line), [2]);
});

test("A2.6.3.5 안 쓰는 칸은 '아직 아무 데서도'", () => {
  assert.equal(G.usageSummary(G.findUsages(sources(), "무기", "없는칸")), "아직 아무 데서도 안 써요");
});

const extra = () => weapons([col("옛_가격", "int")]);

test("A2.6.4.1 아무 데도 없는 칸만", () => {
  assert.deepEqual(G.findUnused(extra(), sources()).cols, [{ table: "무기", col: "옛_가격" }]);
});

test("A2.6.4.2 식에서 쓰면 제외", () => {
  const p = weapons([col("옛_가격", "int"), col("합계", "formula", { formula: "옛_가격 * 2" })]);
  assert.deepEqual(G.findUnused(p, sources()).cols.map((x) => x.col), ["합계"]);
});

test("A2.6.4.3 표를 도는 코드가 있으면 줄 표시 0", () => {
  assert.equal(G.findUnused(extra(), sources()).rows.length, 0);
  assert.deepEqual(G.findUnused(extra(), [sources()[1]]).rows.map((r) => r.rowId), ["w02"]);
});

test("A2.6.4.4 찾아도 저절로 지우지 않음", () => {
  const p = extra();
  const before = JSON.stringify(p);
  G.findUnused(p, []);
  assert.equal(JSON.stringify(p), before);
});

test("A2.6.4.5 지우고 되돌리면 값까지", () => {
  const p = R.setCell(extra(), "무기", "w01", "옛_가격", 7).project;
  const h = E.record(E.createHistory(p), "칸 지우기", R.deleteColumn(p, "무기", "옛_가격").project);
  assert.equal(T.getTable(E.undo(h).history.present, "무기").rows[0].values["옛_가격"], 7);
});
