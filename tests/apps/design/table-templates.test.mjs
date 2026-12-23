// A2.8 표 틀 — 잎 하나 = 시험 하나. 틀로 만든 게임을 실제로 돌리는 잎은 엔진·장르 틀과 이은 뒤 해요.
// 나뭇가지: design/plan/branches/A-design/A2.8.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../docs/apps/design/tables.js";
import * as R from "../../../docs/apps/design/rules.js";
import * as G from "../../../docs/apps/design/table-game.js";
import * as F from "../../../docs/apps/design/formula.js";
import * as M from "../../../docs/apps/design/table-templates.js";
import { col, addTable, weapons, tableOf } from "./table-helpers.mjs";

const make = (key, p = T.newProject(), options) => M.insertTemplate(p, key, options);
const clean = (p) => p.tables.flatMap((t) => R.checkTable(p, t.id));

test("A2.8.1.1 공통 틀 6개", () => assert.equal(M.templateMenu().common.length, 6));

test("A2.8.1.2 만들면 틀린 칸 0, 죽은 참조 0", () => {
  for (const key of M.COMMON_TEMPLATES) assert.deepEqual(clean(make(key).project), [], key);
});

test("A2.8.1.3 틀마다 예시 줄 3~10줄", () => {
  for (const [key, t] of Object.entries(M.TEMPLATES)) assert.ok(t.rows.length >= 3 && t.rows.length <= 10, key);
});

test("A2.8.1.4 상점을 고르면 아이템도", () => {
  assert.deepEqual(M.neededTemplates(T.newProject(), "shop"), ["item"]);
  const r = make("shop");
  assert.deepEqual(r.project.tables.map((t) => t.name), ["아이템", "상점"]);
});

test("A2.8.1.5 같은 이름이면 번호", () => {
  const p = make("item", make("item").project).project;
  assert.deepEqual(p.tables.map((t) => t.name), ["아이템", "아이템 2"]);
});

test("A2.8.2.1 1차 장르 열 개의 표가 모두 틀로 있고 틀린 칸 없음", () => {
  assert.equal(Object.keys(M.GENRE_TEMPLATES).length, 10);
  for (const [genre, keys] of Object.entries(M.GENRE_TEMPLATES)) {
    let p = T.newProject();
    for (const key of keys) {
      if (!T.getTable(p, M.TEMPLATES[key].name)) p = make(key, p).project;
    }
    assert.deepEqual(clean(p), [], genre);
  }
});

test("A2.8.2.5 카드 게임엔 카드 틀, 장르 없으면 숨김", () => {
  assert.deepEqual(M.templateMenu("카드 대전").genre.map((g) => g.name), ["카드"]);
  assert.equal(M.templateMenu(null).genre, null);
});

test("A2.8.3.1 표만 — 코드·블록 그대로", () => {
  const r = make("item");
  assert.deepEqual([r.files, r.boards], [[], []]);
});

test("A2.8.3.2 예시 함께 — 판 +1, 파일 +1", () => {
  const r = make("item", T.newProject(), { withExample: true });
  assert.deepEqual([r.files.length, r.boards.length], [1, 1]);
  assert.ok(r.files[0].text.split("\n").length <= 30);
  for (const key of Object.keys(M.TEMPLATES)) {
    const e = make(key, T.newProject(), { withExample: true });
    assert.deepEqual(G.checkCode(e.project, e.files[0].text), [], key);
  }
});

test("A2.8.3.4 있던 파일 이름은 덮어쓰지 않음", () => {
  const r = make("item", T.newProject(), { withExample: true, files: ["아이템 예시"] });
  assert.equal(r.files[0].name, "아이템 예시 2");
});

test("A2.8.3.5 번호 붙은 표면 예시도 그 이름", () => {
  const r = make("item", make("item").project, { withExample: true });
  assert.match(r.files[0].text, /data\["아이템 2"\]/);
  assert.deepEqual(G.checkCode(r.project, r.files[0].text), []);
  assert.equal(G.findUsages(r.files, "아이템 2")[0].table, "아이템 2");
});

const mine = () => {
  let p = weapons([col("DPS", "formula", { formula: "피해 * 연사" })]);
  return R.addRowRule(p, "무기", "피해 > 0").project;
};
const columnsOf = (t) => t.columns.map(({ name, type, rules }) => ({ name, type, rules }));

test("A2.8.4.1 정의 저장 — 칸·규칙·식 같고 줄 0", () => {
  const p = mine();
  const saved = M.saveMyTemplate([], p, "무기", "내 무기").list;
  const r = M.insertMyTemplate(T.newProject(), saved, "내 무기");
  const [t] = r.tables;
  assert.deepEqual(columnsOf(t), columnsOf(tableOf(p, "무기")));
  assert.equal(F.formulaText(r.project, t.id, t.columns[3].formula), "피해 * 연사");
  assert.equal(F.formulaText(r.project, t.id, t.rowRules[0].expr), "피해 > 0");
  assert.equal(t.rows.length, 0);
});

test("A2.8.4.2 값 포함 — 줄 수 같음", () => {
  const saved = M.saveMyTemplate([], mine(), "무기", "내 무기", { withRows: true }).list;
  assert.equal(M.insertMyTemplate(T.newProject(), saved, "내 무기").tables[0].rows.length, 2);
});

test("A2.8.4.3 새 게임의 '내 틀'에 있음", () => {
  const saved = M.saveMyTemplate([], mine(), "무기", "내 무기").list;
  assert.deepEqual(M.templateMenu(null, saved).mine, ["내 무기"]);
});

const linked = () => {
  const p = weapons();
  return addTable(p, "영웅", [col("이름"), col("주무기", "ref", { refTable: tableOf(p, "무기").id }),
    col("DPS", "formula", { formula: "주무기.피해" })], [{ "이름": "번개", "주무기": "w01" }]);
};

test("A2.8.4.4 참조 표 같이 — 두 표가 생기고 이어짐", () => {
  const p = linked();
  assert.equal(M.saveMyTemplate([], p, "영웅", "영웅틀").message, "'무기'도 같이 저장할까요?");
  const saved = M.saveMyTemplate([], p, "영웅", "영웅틀", { includeLinked: true, withRows: true }).list;
  const r = M.insertMyTemplate(T.newProject(), saved, "영웅틀");
  assert.equal(r.tables.length, 2);
  assert.deepEqual(clean(r.project), []);
  assert.equal(F.createCalc(r.project).get(r.tables[0].id, r.tables[0].rows[0].id, "DPS").value, 19);
  const alone = M.saveMyTemplate([], p, "영웅", "혼자", { includeLinked: false, withRows: true }).list;
  const [t] = M.insertMyTemplate(T.newProject(), alone, "혼자").tables;
  assert.deepEqual([t.columns[1].type, t.rows[0].values["주무기"]], ["text", "펄스총"]);
});

test("A2.8.4.5 같은 이름이면 덮어쓸지 물음", () => {
  const saved = M.saveMyTemplate([], mine(), "무기", "내 무기").list;
  const again = M.saveMyTemplate(saved, mine(), "무기", "내 무기");
  assert.deepEqual([again.ok, again.ask], [false, true]);
  assert.equal(M.saveMyTemplate(saved, mine(), "무기", "내 무기", { overwrite: true }).list.length, 1);
});
