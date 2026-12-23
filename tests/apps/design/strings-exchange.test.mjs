// A10.6 주고받기 — 잎 하나 = 시험 하나. 나뭇가지: design/plan/branches/A-design/A10.6.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../docs/apps/design/strings.js";
import * as X from "../../../docs/apps/design/strings-exchange.js";

const setup = () => {
  let { bank, added } = S.addStrings(S.createBank(), [
    { key: "ui.a", source: "시작", memo: "단추라서 짧게", limit: 12 },
    { key: "ui.b", source: "쉼표, \"따옴표\"\n두 줄" },
    { key: "ui.c", source: "=1+1" },
    { key: "card.d", source: "적에게 {피해} 피해" },
    { key: "ui.e", source: "번개", noTranslate: true },
  ]);
  bank = S.addLanguage(bank, "ja").bank;
  const ids = added.map((e) => e.id);
  bank = S.setTranslation(bank, ids[0], "ja", "スタート").bank;
  bank = S.setTranslation(bank, ids[1], "ja", "a, \"b\"\nc", { ok: false }).bank;
  return { bank, ids };
};
const csv = (...rows) => X.toCsv([["키", "원문", "ja"], ...rows]);
const load = (bank, text, opts) => X.applyImport(bank, X.previewImport(bank, text, opts));

// ── A10.6.1 내보내기
test("A10.6.1.1 \"빈 것\"이면 빈 줄만", () => {
  const { bank } = setup();
  const r = X.exportCsv(bank, { langs: ["ja"], what: "empty" });
  assert.deepEqual(X.parseCsv(r.text).slice(1).map((x) => x[0]), ["ui.c", "card.d"]);
  assert.equal(X.exportCsv(bank, { langs: ["ja"], ids: [] }).message, "내보낼 글이 없어요");
});

test("A10.6.1.2 머리 줄은 키·원문·메모·한계·언어", () => {
  const rows = X.parseCsv(X.exportCsv(setup().bank, { langs: ["ja"] }).text);
  assert.deepEqual(rows[0], ["키", "원문", "메모", "한계", "ja"]);
  assert.equal(X.exportName("고양이", "ja", "2026-01-02"), "고양이_번역_ja_2026-01-02.csv");
});

test("A10.1.5.3 CSV에 메모·한계 칸", () => {
  const rows = X.parseCsv(X.exportCsv(setup().bank, { langs: ["ja"] }).text);
  assert.deepEqual(rows[1].slice(2, 4), ["단추라서 짧게", "12"]);
});

test("A10.6.1.3 쉼표·줄 바꿈 글이 한 칸", () => {
  const rows = X.parseCsv(X.exportCsv(setup().bank, { langs: ["ja"] }).text);
  assert.equal(rows[2].length, 5);
  assert.equal(rows[2][1], "쉼표, \"따옴표\"\n두 줄");
});

test("A10.6.1.4 \"=1+1\"이 글로 보임", () => {
  const rows = X.parseCsv(X.exportCsv(setup().bank, { langs: ["ja"] }).text);
  assert.equal(rows[3][1], "'=1+1");
  for (const v of ["=1", "'=1", "-5", "보통"]) assert.equal(X.unguardFormula(X.guardFormula(v)), v);
});

test("A10.6.1.5 그대로 다시 가져오면 바뀌는 줄 0", () => {
  const { bank, ids } = setup();
  const changed = S.setSource(bank, ids[0], "시작하기");
  const p = X.previewImport(changed, X.exportCsv(changed, { langs: ["ja"] }).text);
  assert.deepEqual([p.added, p.changed, p.same, p.broken.length], [0, 0, 2, 0]);
});

test("A10.6.1.6 앞 표시를 붙인 UTF-8이라 한글이 안 깨짐", () => {
  const { text } = X.exportCsv(setup().bank, { langs: ["ja"] });
  const bytes = new TextEncoder().encode(text);
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.ok(X.decodeCsv(bytes).text.includes("시작"));
  assert.equal(X.decodeCsv(new Uint8Array([0xbd, 0xc3])).reason, "encoding");
});

// ── A10.6.2 가져오기
test("A10.6.2.1 줄 순서를 섞어도 맞는 키에", () => {
  const { bank, ids } = setup();
  const next = load(bank, csv(["card.d", "적에게 {피해} 피해", "{피해}ダメージ"], ["ui.c", "=1+1", "二"])).bank;
  assert.equal(S.translationOf(next, ids[3], "ja").text, "{피해}ダメージ");
  assert.equal(S.translationOf(next, ids[2], "ja").text, "二");
});

test("A10.6.2.2 미리보기 수 = 실제 바뀐 수", () => {
  const { bank } = setup();
  const text = csv(["ui.a", "시작", "開始"], ["ui.c", "=1+1", "二"], ["ui.b", "", "a, \"b\"\nc"],
    ["ui.c", "=1+1", "三"]);
  const p = X.previewImport(bank, text);
  assert.deepEqual([p.added, p.changed, p.same, p.duplicates], [1, 1, 1, ["ui.c"]]);
  const r = X.applyImport(bank, p);
  const before = S.tableRows(bank);
  const moved = S.tableRows(r.bank).filter((row, i) => row.cells.ja.text !== before[i].cells.ja.text);
  assert.equal(moved.length, p.total);
  assert.equal(r.count, 2);
});

test("A10.6.2.3 자리가 깨진 줄은 안 들어감", () => {
  const { bank, ids } = setup();
  const r = load(bank, csv(["card.d", "적에게 {피해} 피해", "ダメージ"]));
  assert.equal(S.translationOf(r.bank, ids[3], "ja"), undefined);
  assert.equal(X.previewImport(bank, csv(["card.d", "", "{피해"])).broken.length, 1);
});

test("A10.6.2.4 모르는 키는 새 글을 만들지 않음", () => {
  const { bank } = setup();
  const p = X.previewImport(bank, csv(["ui.zzz", "?", "x"]));
  assert.deepEqual(p.unknown, ["ui.zzz"]);
  assert.equal(X.applyImport(bank, p).bank.entries.length, bank.entries.length);
});

test("A10.6.2.5 빈 칸은 기존 번역 그대로", () => {
  const { bank, ids } = setup();
  const r = load(bank, csv(["ui.a", "시작", ""]));
  assert.equal(S.translationOf(r.bank, ids[0], "ja").text, "スタート");
  assert.equal(X.previewImport(bank, "\"안 닫힘").ok, false);
});

test("A10.6.2.6 한 번에 전으로 되돌림", () => {
  const { bank } = setup();
  const r = load(bank, csv(["ui.a", "시작", "開始"], ["ui.c", "=1+1", "二"]));
  assert.equal(r.undo, bank);
  assert.deepEqual(S.tableRows(r.undo), S.tableRows(bank));
  assert.notDeepEqual(S.tableRows(r.bank), S.tableRows(bank));
});

// ── A10.6.3 상태 정하기
const two = csv(["ui.a", "시작", "開始"]);

test("A10.6.3.1 처음 고름이 초벌", () => {
  const { bank, ids } = setup();
  assert.equal(X.importStateOf(), "draft");
  assert.equal(S.stateOf(load(bank, two).bank, ids[0], "ja"), "draft");
});

test("A10.6.3.2 확인을 고르면 넣은 줄이 ✔", () => {
  const { bank, ids } = setup();
  assert.equal(S.stateOf(load(bank, two, { state: "ok" }).bank, ids[0], "ja"), "ok");
});

test("A10.6.3.3 글이 안 바뀐 줄은 상태 그대로", () => {
  const { bank, ids } = setup();
  const next = load(bank, csv(["ui.a", "시작", "スタート"], ["ui.b", "", "a, \"b\"\nc"])).bank;
  assert.deepEqual([S.stateOf(next, ids[0], "ja"), S.stateOf(next, ids[1], "ja")], ["ok", "draft"]);
});

test("A10.6.3.4 파일의 원문이 다르면 ▲", () => {
  const { bank, ids } = setup();
  const next = load(bank, csv(["ui.a", "옛 시작", "開始"]), { state: "ok" }).bank;
  assert.equal(S.stateOf(next, ids[0], "ja"), "changed");
});

test("A10.6.3.5 다음에도 같은 고름", () => {
  const settings = X.rememberImportState({}, "ok");
  assert.equal(X.importStateOf(settings), "ok");
});
