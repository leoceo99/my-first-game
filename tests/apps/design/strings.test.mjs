// A10.1 글 모음 · A10.2 번역 표 — 잎 하나 = 시험 하나. 시험 이름 앞의 번호가 잎 번호예요.
// 나뭇가지: design/plan/branches/A-design/A10.1.md, A10.2.md
// 화면이 있어야 하는 잎(눌러 가기, Enter로 다음 칸 등)은 화면을 만든 뒤 브라우저 시험으로 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../docs/apps/design/strings.js";
import * as M from "../../../docs/apps/design/message.js";
import * as G from "../../../docs/apps/design/strings-collect.js";

const bankOf = (specs, langs = ["en"]) => {
  let { bank, added } = S.addStrings(S.createBank(), specs);
  for (const l of langs) bank = S.addLanguage(bank, l).bank;
  return { bank, ids: added.map((e) => e.id) };
};
const write = (bank, id, lang, text, opts) => S.setTranslation(bank, id, lang, text, opts).bank;
const screens = (...list) => ({
  screens: list.map(([id, name, ...parts]) => ({
    id, name, parts: parts.map(([pid, text]) => ({ id: pid, type: "단추", text })),
  })),
});

// ── A10.1.1 키
test("A10.1.1.1 단추에 글을 쓰면 글 모음 +1, 키가 저절로", () => {
  const empty = S.createBank();
  const r = G.collect(empty, screens(["title", "타이틀", ["start", "시작"]]));
  assert.equal(r.bank.entries.length, 1);
  assert.equal(r.bank.entries[0].key, "ui.title.start");
  assert.equal(empty.entries.length, 0);
  assert.equal(S.baseKey({ place: "설정", placeNo: 3, partType: "button", partNo: 1 }), "ui.screen3.button1");
});

test("A10.1.1.2 원문을 바꿔도 키·속 id 같음", () => {
  const { bank, ids: [id] } = bankOf([{ place: "title", part: "start", source: "시작" }]);
  const e = S.entryById(S.setSource(bank, id, "게임 시작"), id);
  assert.deepEqual([e.id, e.key, e.source], [id, "ui.title.start", "게임 시작"]);
});

test("A10.1.1.3 키를 바꿔도 번역과 화면·코드가 안 끊김", () => {
  let { bank, ids: [id] } = bankOf([{ place: "title", part: "start", source: "시작" }]);
  bank = write(bank, id, "en", "Start");
  const r = S.renameKey(bank, id, "ui.title.go");
  assert.equal(r.ok, true);
  assert.equal(S.translator(r.bank, "en")("ui.title.go"), "Start");
  const code = G.renameInCode([{ file: "main.py", text: '화면.알림(글("ui.title.start"))' }], r.from, r.to);
  assert.equal(code.count, 1);
  assert.equal(code.code[0].text, '화면.알림(글("ui.title.go"))');
  const project = { screens: [{ id: "title", name: "타이틀", parts: [{ id: "start", type: "단추", textId: id }] }] };
  assert.equal(G.usages(r.bank, project).get(id).length, 1);
});

test("A10.1.1.4 있는 키로 바꾸면 안내", () => {
  const { bank, ids: [a] } = bankOf([{ key: "ui.a", source: "가" }, { key: "ui.b", source: "나" }]);
  const r = S.renameKey(bank, a, "ui.b");
  assert.equal(r.ok, false);
  assert.equal(r.message, "'ui.b'는 이미 있어요");
  assert.equal(S.renameKey(bank, a, "UI.가").reason, "bad-key");
});

test("A10.1.1.5 복제하면 키가 다름", () => {
  const { bank, ids: [id] } = bankOf([{ place: "title", part: "start", source: "시작" }]);
  const r = S.duplicateString(bank, id);
  assert.notEqual(r.key, "ui.title.start");
  assert.notEqual(r.id, id);
});

test("A10.1.1.6 대사 줄을 옮겨도 키 그대로", () => {
  const project = { dialogs: [{ id: "roof", name: "지붕", lines: [{ id: "0007", text: "가자!" }, { id: "0008", text: "잠깐" }] }] };
  const first = G.collect(S.createBank(), project);
  first.project.dialogs[0].lines.reverse();
  const again = G.collect(first.bank, first.project);
  assert.equal(again.added, 0);
  const id = again.project.dialogs[0].lines[1].textId;
  assert.equal(S.entryById(again.bank, id).key, "dlg.roof.0007");
});

// ── A10.1.2 글 꼴
test("A10.1.2.1 이름 자리 — 피해 5", () => {
  assert.equal(M.format("적에게 {피해} 피해", { 피해: 5 }).text, "적에게 5 피해");
  const r = M.format("적에게 {피해} 피해");
  assert.equal(r.text, "적에게 {피해} 피해");
  assert.deepEqual(r.missing, ["피해"]);
});

test("A10.1.2.2 복수 — 1 enemy, 2 enemies", () => {
  const msg = "{n, plural, one {# enemy} other {# enemies}}";
  assert.equal(M.format(msg, { n: 1 }, { lang: "en" }).text, "1 enemy");
  assert.equal(M.format(msg, { n: 2 }, { lang: "en" }).text, "2 enemies");
  assert.equal(M.format("{n, plural, =0 {없음} other {#마리}}", { n: 0 }).text, "없음");
});

test("A10.1.2.3 고르기 — 없는 값은 other 글", () => {
  const msg = "{g, select, female {그녀} male {그} other {그 사람}}";
  assert.equal(M.format(msg, { g: "female" }).text, "그녀");
  assert.equal(M.format(msg, { g: "cat" }).text, "그 사람");
  assert.equal(M.format(msg, { g: "toString" }).text, "그 사람");
});

test("A10.1.2.4 괄호가 빠지면 깨진 꼴", () => {
  for (const bad of ["남은 {n마리", "남은 n}마리", "{n, plural, other {#마리}"]) {
    assert.equal(M.parse(bad).ok, false, bad);
    assert.deepEqual(M.lint(bad), ["괄호가 짝이 안 맞아요"], bad);
  }
  assert.equal(M.parse("{n, plural, one {a}}").errors[0].code, "no-other");
  assert.equal(M.format("'{' 그대로 '}'").text, "{ 그대로 }");
});

test("A10.1.2.5 %s를 넣으면 알림", () => {
  assert.deepEqual(M.lint("남은 적 %s마리"), ["'%s' 대신 이름 있는 자리를 써 주세요"]);
  assert.deepEqual(M.lint("{0}마리"), ["'%s' 대신 이름 있는 자리를 써 주세요"]);
  assert.deepEqual(M.lint("체력 100% 회복"), []);
});

test("A10.1.2.6 도우미만으로 복수 꼴을 만듦", () => {
  const slot = M.insertSlot("남은 적 마리", 5, "n");
  assert.equal(slot, "남은 적 {n}마리");
  const plural = M.toPlural(slot, "n", "ko");
  assert.equal(plural, "{n, plural, other {남은 적 #마리}}");
  assert.equal(M.format(plural, { n: 3 }).text, "남은 적 3마리");
  assert.equal(M.format(M.toSelect("안녕", "g", ["female"]), { g: "x" }).text, "안녕");
});

// ── A10.1.3 어디에
test("A10.1.3.1 두 화면에 쓰면 2곳", () => {
  const { bank, ids: [id] } = bankOf([{ key: "ui.common.ok", source: "확인" }]);
  const part = { id: "p", type: "단추", textId: id };
  const project = { screens: [{ id: "a", name: "설정", parts: [part] }, { id: "b", name: "저장", parts: [part] }] };
  assert.deepEqual(G.usages(bank, project).get(id).map((u) => u.label), ["설정 화면 · 단추", "저장 화면 · 단추"]);
});

test("A10.1.3.3 부품을 지우면 그 키가 안 쓰는 글", () => {
  const r = G.collect(S.createBank(), screens(["title", "타이틀", ["start", "시작"]]));
  assert.deepEqual(G.unusedIds(r.bank, r.project), []);
  r.project.screens[0].parts = [];
  assert.deepEqual(G.unusedIds(r.bank, r.project), [r.bank.entries[0].id]);
});

test("A10.1.3.4 코드에서 만든 키는 안 쓰는 글에 안 나옴", () => {
  const { bank } = bankOf([{ key: "item.apple", source: "사과" }, { key: "item.pear", source: "배" }]);
  for (const text of ['글("item." + id)', '글(f"item.{id}")']) {
    assert.deepEqual(G.unusedIds(bank, { code: [{ file: "a.py", text }] }), [], text);
  }
});

test("A10.1.3.5 \"확인\" 키 셋 → 같은 글 3곳", () => {
  const { bank } = bankOf(["a", "b", "c"].map((p) => ({ place: p, part: "ok", source: "확인" })));
  assert.equal(G.sameTexts(bank).get("확인").length, 3);
});

// ── A10.1.4 모으는 곳
test("A10.1.4.1 UI·대사·카드의 글이 모두 글 모음에", () => {
  const r = G.collect(S.createBank(), {
    ...screens(["title", "타이틀", ["start", "시작"], ["score", "100"], ["blank", ""]]),
    dialogs: [{ id: "roof", name: "지붕", lines: [{ id: "0001", text: "가자!" }] }],
    cards: [{ id: "fire", name: "불꽃", texts: { desc: "적에게 {피해} 피해" } }],
  });
  assert.deepEqual(r.bank.entries.map((e) => e.key), ["ui.title.start", "dlg.roof.0001", "card.fire.desc"]);
});

test("A10.1.4.2 표의 아이템 이름이 글 모음에", () => {
  const r = G.collect(S.createBank(), {
    tables: [{ id: "items", name: "아이템", columns: [{ id: "name", type: "text" }, { id: "atk", type: "number" }],
      rows: [{ id: "r1", cells: { name: "불꽃 검", atk: 5 } }] }],
  });
  assert.deepEqual(r.bank.entries.map((e) => [e.key, e.source]), [["tbl.items.r1.name", "불꽃 검"]]);
});

test("A10.1.4.3 글(\"키\")가 지금 언어 글을 돌려줌", () => {
  let { bank, ids: [id] } = bankOf([{ key: "ui.title.start", source: "시작" }], ["en", "ja"]);
  bank = write(write(bank, id, "en", "Start"), id, "ja", "スタート");
  assert.equal(S.translator(bank, "ko")("ui.title.start"), "시작");
  assert.equal(S.translator(bank, "ja")("ui.title.start"), "スタート");
});

test("A10.1.4.4 화면 함수에 바로 쓴 글만 찾고 print는 안 찾음", () => {
  const code = { file: "main.py", text: 'print("디버그")\n화면.알림("문 열림")\n# 화면.알림("메모")\n화면.알림(글("a.b"))' };
  const hits = G.findBareText(code);
  assert.equal(hits.length, 1);
  assert.equal(code.text.slice(hits[0].start, hits[0].end), '"문 열림"');
  assert.equal(hits[0].line, 2);
});

test("A10.1.4.5 옮긴 뒤 화면 글 그대로", () => {
  const code = { file: "src/main.py", text: '화면.알림("문 {열림}")' };
  const r = G.moveBareText(S.createBank(), code, G.findBareText(code)[0], { name: "door_open" });
  assert.equal(r.code.text, '화면.알림(글("code.main.door_open"))');
  assert.equal(S.translator(r.bank, "ko")("code.main.door_open"), "문 {열림}");
});

// ── A10.1.5 메모
test("A10.1.5.1 번역 표에 같은 메모", () => {
  const { bank } = bankOf([{ key: "ui.a", source: "시작", memo: "단추라서 짧게" }]);
  assert.equal(S.tableRows(bank)[0].memo, "단추라서 짧게");
});

test("A10.1.5.2 한계 12에 13자 → 넘음", () => {
  const e = { limit: 12 };
  assert.equal(S.limitStatus(e, "a".repeat(12)).over, false);
  assert.deepEqual(S.limitStatus(e, "a".repeat(13)), { count: 13, limit: 12, over: true, label: "13/12자" });
});

test("A10.1.5.5 자리 {n}은 4자로", () => {
  assert.equal(M.charCount("{n}"), 4);
  assert.equal(M.charCount("적 {n}마리"), 8);
  assert.equal(M.charCount("<떨림>가자</떨림>"), 2);
});

// ── A10.2.1 언어 칸
test("A10.2.1.1 더하면 칸 +1, 파일 +1", () => {
  const { bank } = bankOf([{ key: "ui.a", source: "시작" }], []);
  const next = S.addLanguage(bank, "en").bank;
  assert.equal(S.targetLanguages(next).length, S.targetLanguages(bank).length + 1);
  assert.equal(Object.keys(S.languageFiles(next)).length, Object.keys(S.languageFiles(bank)).length + 1);
  assert.ok("en" in S.tableRows(next)[0].cells);
});

test("A10.2.1.2 뺐다가 30일 안에 다시 더하면 번역 그대로", () => {
  let { bank, ids: [id] } = bankOf([{ key: "ui.a", source: "시작" }]);
  bank = write(bank, id, "en", "Start");
  const gone = S.removeLanguage(bank, "en", { now: 0 });
  assert.equal(gone.message, "English 번역 1개도 함께 빠져요");
  const back = S.addLanguage(gone.bank, "en", { now: 29 * 86400000 });
  assert.equal(S.translationOf(back.bank, id, "en").text, "Start");
  assert.equal(S.addLanguage(gone.bank, "en", { now: 31 * 86400000 }).restored, false);
});

test("A10.2.1.3 원문 언어는 뺄 수 없음", () => {
  const { bank } = bankOf([]);
  assert.equal(S.canRemoveLanguage(bank, "ko"), false);
  assert.equal(S.removeLanguage(bank, "ko").ok, false);
  assert.equal(S.canRemoveLanguage(bank, "en"), true);
});

test("A10.2.1.4 언어 데이터에 방향 값, 오른쪽에서 쓰는 언어는 아직", () => {
  const { bank } = bankOf([], ["en", "ja"]);
  assert.deepEqual(bank.languages.map((l) => l.dir), ["ltr", "ltr", "ltr"]);
  assert.equal(S.addLanguage(bank, "ar").message, "이 언어는 아직 넣을 수 없어요");
});

test("A10.2.1.5 빌드에 넣기를 끈 언어는 빌드에 없음", () => {
  const { bank } = bankOf([{ key: "ui.a", source: "시작" }], ["en", "ja"]);
  assert.deepEqual(Object.keys(S.buildStrings(S.setLanguage(bank, "ja", { inBuild: false }))), ["ko", "en"]);
});

// ── A10.2.2 칸 편집
test("A10.2.2.2 조각에서 Backspace → 그대로 + 안내", () => {
  const source = "적에게 {피해} 피해";
  const text = "Deal {피해} damage";
  const r = M.backspace(source, text, text.indexOf("}") + 1);
  assert.equal(r.text, text);
  assert.equal(r.message, "자리 {피해}는 꼭 있어야 해요");
  assert.equal(M.backspace(source, text, 4).text, "Dea {피해} damage");
});

test("A10.2.2.3 순서를 바꿔도 {피해} 그대로", () => {
  const moved = M.moveToken("Deal {피해} damage", 0, 0);
  assert.equal(moved, "{피해}Deal  damage");
  assert.deepEqual(M.breakage("적에게 {피해} 피해", moved), []);
});

test("A10.2.2.4 10줄 붙이면 10칸", () => {
  const { bank, ids } = bankOf(Array.from({ length: 12 }, (_, i) => ({ key: `ui.a${i}`, source: `글${i}` })));
  const pasted = Array.from({ length: 10 }, (_, i) => `line ${i}`).join("\r\n") + "\r\n";
  const r = S.pasteCells(bank, "en", ids, ids[0], pasted);
  assert.equal(r.count, 10);
  assert.equal(S.translationOf(r.bank, ids[9], "en").text, "line 9");
  assert.equal(S.stateOf(r.bank, ids[10], "en"), "empty");
});

test("A10.2.2.5 모르는 자리 {데미지} → 깨짐", () => {
  const p = M.breakage("적에게 {피해} 피해", "Deal {피해} {데미지}");
  assert.deepEqual(p.map((x) => [x.kind, x.name]), [["unknown-slot", "데미지"]]);
});

test("A10.2.2.6 비우면 상태 \"빔\"", () => {
  let { bank, ids: [id] } = bankOf([{ key: "ui.a", source: "시작" }]);
  bank = write(write(bank, id, "en", "Start"), id, "en", "");
  assert.equal(S.stateOf(bank, id, "en"), "empty");
  assert.equal(S.setTranslation(bank, id, "en", "a".repeat(2001)).ok, false);
});

// ── A10.2.3 상태
const translated = () => {
  let { bank, ids } = bankOf([{ key: "ui.a", source: "시작" }, { key: "ui.b", source: "끝" }], ["en", "ja"]);
  bank = write(write(bank, ids[0], "en", "Start"), ids[0], "ja", "スタート", { ok: false });
  return { bank, ids };
};

test("A10.2.3.1 상태마다 다른 기호", () => {
  assert.equal(new Set(S.STATES.map((s) => S.STATE_MARKS[s].mark)).size, 4);
});

test("A10.2.3.2 원문을 바꾸면 모든 언어에 ▲, 빠짐 0", () => {
  const { bank, ids: [id] } = translated();
  const next = S.setSource(bank, id, "시작하기");
  assert.deepEqual(["en", "ja"].map((l) => S.stateOf(next, id, l)), ["changed", "changed"]);
});

test("A10.2.3.3 원문을 되돌리면 확인", () => {
  const { bank, ids: [id] } = translated();
  const back = S.setSource(S.setSource(bank, id, "시작하기"), id, "시작");
  assert.equal(S.stateOf(back, id, "en"), "ok");
});

test("A10.2.3.4 그대로 확인 — ✔, 번역 글 그대로", () => {
  const { bank, ids: [id] } = translated();
  const next = S.confirmTranslation(S.setSource(bank, id, "시작하기"), id, "en");
  assert.equal(S.stateOf(next, id, "en"), "ok");
  assert.equal(S.translationOf(next, id, "en").text, "Start");
});

test("A10.2.3.5 ▲ 줄만 거르기", () => {
  const { bank, ids: [id] } = translated();
  assert.deepEqual(S.filterByState(S.setSource(bank, id, "시작하기"), "en", ["changed"]), [id]);
});

// ── A10.2.4 복수 꼴 칸
const enemies = () => bankOf([{ key: "hud.enemies", source: "{n, plural, other {남은 적 #마리}}" }], ["en", "ja"]);
const EN = "{n, plural, one {# enemy left} other {# enemies left}}";

test("A10.2.4.1 영어는 one·other 칸", () => {
  const { bank, ids: [id] } = enemies();
  assert.deepEqual(Object.keys(S.pluralCellsOf(bank, id, "en").cells), ["one", "other"]);
  assert.deepEqual(M.pluralExamples("en", "one"), [1]);
  assert.equal(M.joinPlural("n", { other: "{n} enemies left", one: "{n} enemy left" }), EN);
  assert.deepEqual(S.pluralCellsOf(write(bank, id, "en", EN), id, "en").cells,
    { one: "{n} enemy left", other: "{n} enemies left" });
});

test("A10.2.4.2 한국어·일본어는 other 하나", () => {
  const { bank, ids: [id] } = enemies();
  assert.deepEqual(M.pluralForms("ko"), ["other"]);
  assert.deepEqual(Object.keys(S.pluralCellsOf(bank, id, "ja").cells), ["other"]);
});

test("A10.2.4.3 게임에서 1이면 one, 2면 other 글", () => {
  const { bank, ids: [id] } = enemies();
  const t = S.translator(write(bank, id, "en", EN), "en");
  assert.equal(t("hud.enemies", { n: 1 }), "1 enemy left");
  assert.equal(t("hud.enemies", { n: 2 }), "2 enemies left");
});

test("A10.2.4.4 other가 비면 빠짐", () => {
  const { bank, ids: [id] } = enemies();
  const next = write(bank, id, "en", M.joinPlural("n", { one: "{n} enemy left", other: "" }));
  assert.equal(S.stateOf(next, id, "en"), "empty");
  assert.deepEqual(S.filterByState(next, "en", ["empty"]), [id]);
});

test("A10.2.4.5 one이 비면 other 글, 빈 글 없음", () => {
  const { bank, ids: [id] } = enemies();
  const next = write(bank, id, "en", M.joinPlural("n", { one: "", other: "{n} enemies left" }));
  assert.equal(S.translator(next, "en")("hud.enemies", { n: 1 }), "1 enemies left");
});

// ── A10.2.5 진행
const hundred = (done, noTranslate = 0) => {
  const { bank, ids } = bankOf(Array.from({ length: 100 }, (_, i) => ({
    key: `ui.a${i}`, source: `글${i}`, noTranslate: i >= 100 - noTranslate,
  })));
  return { bank: S.setTranslations(bank, "en", ids.slice(0, done).map((id) => ({ id, text: `t ${id}` }))), ids };
};

test("A10.2.5.1 100줄 중 확인 82 → 82%", () => {
  assert.equal(S.progress(hundred(82).bank, "en").percent, 82);
});

test("A10.2.5.2 \"번역 안 함\"은 대상 아님", () => {
  const p = S.progress(hundred(45, 10).bank, "en");
  assert.deepEqual([p.total, p.percent], [90, 50]);
});

test("A10.2.5.3 남은 것은 빔·▲·초벌 줄만", () => {
  let { bank, ids } = bankOf(["가", "나", "다", "라"].map((s, i) => ({ key: `ui.a${i}`, source: s })));
  bank = write(write(write(bank, ids[0], "en", "a"), ids[1], "en", "b", { ok: false }), ids[2], "en", "c");
  bank = S.setSource(bank, ids[2], "다다");
  assert.deepEqual(S.remaining(bank, "en"), [ids[1], ids[2], ids[3]]);
});

test("A10.2.5.4 1줄 남으면 99%", () => {
  assert.equal(S.progress(hundred(99).bank, "en").percent, 99);
  assert.equal(S.progress(hundred(100).bank, "en").percent, 100);
});

test("A10.2.5.5 칸 하나 쓰면 진행이 바뀜", () => {
  const { bank, ids } = hundred(10);
  assert.equal(S.progress(write(bank, ids[50], "en", "x"), "en").percent, 11);
});
