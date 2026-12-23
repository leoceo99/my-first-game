// A10.3 검사 — 잎 하나 = 시험 하나. 나뭇가지: design/plan/branches/A-design/A10.3.md
// 넓이는 화면 쪽 measure를 받아 쓰므로, 여기서는 글자마다 정해진 px인 가짜 자를 써요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../docs/apps/design/strings.js";
import * as C from "../../../docs/apps/design/check.js";

const bankOf = (specs, langs = ["en"]) => {
  let { bank, added } = S.addStrings(S.createBank(), specs.map((s, i) => ({ key: `ui.a${i}`, ...s })));
  for (const l of langs) bank = S.addLanguage(bank, l).bank;
  return { bank, ids: added.map((e) => e.id) };
};
const write = (bank, id, text, lang = "en") => S.setTranslation(bank, id, lang, text).bank;
const measure = (text, { size }) => [...text].length * (size === "폰" ? 10 : 8);
const layout = (size, width, key = "ui.a0", extra = {}) => ({ screenId: "set", name: "설정 화면", size, boxes: [{ key, width, ...extra }] });
const groups = (r) => r.issues.map((i) => i.group);

// ── A10.3.1 빠짐
test("A10.3.1.1 빈 칸 3개 → 빠짐 3", () => {
  let { bank, ids } = bankOf(["가", "나", "다", "라"].map((source) => ({ source })));
  bank = write(write(bank, ids[0], "a"), ids[1], "   ");
  assert.equal(C.missingIds(bank, "en").length, 3);
});

test("A10.3.1.2 새 언어의 빠짐 = 대상 글 수", () => {
  const { bank } = bankOf([{ source: "가" }, { source: "나" }], ["ja"]);
  assert.equal(C.missingIds(bank, "ja").length, S.translatable(bank).length);
});

test("A10.3.1.3 \"번역 안 함\"은 안 셈", () => {
  const { bank } = bankOf([{ source: "가" }, { source: "번개", noTranslate: true }]);
  assert.equal(C.missingIds(bank, "en").length, 1);
});

test("A10.3.1.4 그 언어의 빈 줄만", () => {
  let { bank, ids } = bankOf([{ source: "가" }, { source: "나" }], ["en", "ja"]);
  bank = write(write(bank, ids[0], "a"), ids[1], "び", "ja");
  assert.deepEqual(C.missingIds(bank, "en"), [ids[1]]);
  assert.deepEqual(C.missingIds(bank, "ja"), [ids[0]]);
});

test("A10.3.1.5 빌드 전에 알리되 빌드는 됨", () => {
  const { bank } = bankOf([{ source: "가" }]);
  const r = C.buildCheck(bank);
  assert.equal(r.blocked, false);
  assert.deepEqual(r.warnings, ["English에 빠진 번역 1개 — 원문으로 보여요"]);
  assert.equal(S.buildStrings(bank).en["ui.a0"], "가");
});

// ── A10.3.2 넘침
test("A10.3.2.1 긴 영어 단추 글을 찾음", () => {
  let { bank, ids: [id] } = bankOf([{ source: "다시" }]);
  bank = write(bank, id, "Try again");
  const found = C.overflowIssues(bank, "en", [layout("1366", 64)], measure);
  assert.deepEqual(found.map((i) => [i.key, i.over]), [["ui.a0", 8]]);
});

test("A10.3.2.2 폰에서만 넘치면 폰만", () => {
  let { bank, ids: [id] } = bankOf([{ source: "다시" }]);
  bank = write(bank, id, "Retry");
  const found = C.overflowIssues(bank, "en", [layout("1366", 45), layout("폰", 45)], measure);
  assert.deepEqual(found.map((i) => i.size), ["폰"]);
  // 줄 바꿈 상자는 높이(줄 수)를 넘을 때만.
  assert.deepEqual(C.overflowIssues(bank, "en", [layout("폰", 45, "ui.a0", { maxLines: 2 })], measure), []);
});

test("A10.3.2.3 한계 40에 41자 → 목록", () => {
  let { bank, ids: [id] } = bankOf([{ source: "설명", limit: 40 }]);
  bank = write(bank, id, "a".repeat(41));
  const r = C.runCheck(bank);
  assert.deepEqual(r.issues.map((i) => i.message), ["한계 40자 → 41자"]);
});

test("A10.3.2.6 줄이면 목록에서 빠짐", () => {
  let { bank, ids: [id] } = bankOf([{ source: "다시" }]);
  bank = write(bank, id, "Try again");
  const r = C.runCheck(bank, { layouts: [layout("1366", 64)], measure });
  assert.deepEqual(groups(r), ["overflow"]);
  assert.deepEqual(C.recheck(r, write(bank, id, "Retry"), [id]).issues, []);
});

// ── A10.3.3 자리 깨짐
const broken = (source, text) => {
  let { bank, ids: [id] } = bankOf([{ source }]);
  bank = write(bank, id, text);
  return { bank, id, messages: C.runCheck(bank).issues.filter((i) => i.group === "broken").map((i) => i.message) };
};

test("A10.3.3.1 {피해} 없는 번역을 찾음", () => {
  assert.deepEqual(broken("적에게 {피해} 피해", "Deal damage").messages, ["{피해}가 없어요"]);
});

test("A10.3.3.2 {damage} → 모르는 자리", () => {
  assert.ok(broken("적에게 {피해} 피해", "Deal {damage} damage").messages
    .includes("원문에 없는 자리 {damage}이 있어요"));
});

test("A10.3.3.3 짝 안 맞는 괄호를 찾음", () => {
  assert.deepEqual(broken("{n}마리", "{n left").messages, ["괄호가 짝이 안 맞아요"]);
});

test("A10.3.3.4 안 닫은 효과 표시를 찾음", () => {
  assert.deepEqual(broken("<떨림>가자</떨림>", "<떨림>Go").messages, ["떨림 표시가 닫히지 않았어요"]);
  assert.deepEqual(broken("잠깐<쉼 1>만", "Wait<쉼 1>").messages, []);
});

test("A10.3.3.5 깨진 번역은 게임에서 오류 없이 원문", () => {
  const { bank } = broken("적에게 {피해} 피해", "Deal {피해 damage");
  assert.equal(S.translator(bank, "en")("ui.a0", { 피해: 5 }), "적에게 5 피해");
});

test("A10.3.3.6 일부러 넣은 깨짐 다섯을 모두 찾음", () => {
  let { bank, ids } = bankOf([
    { source: "{피해} 피해" }, { source: "{피해} 피해" }, { source: "{n}마리" },
    { source: "{n, plural, other {#마리}}" }, { source: "<느리게>안녕</느리게>" },
  ]);
  ["damage", "{피해} {x}", "{n", "{n, plural, one {#}}", "<느리게>Hi"]
    .forEach((text, i) => { bank = write(bank, ids[i], text); });
  const found = new Set(C.runCheck(bank).issues.filter((i) => i.group === "broken").map((i) => i.id));
  assert.equal(found.size, 5);
});

// ── A10.3.4 그 밖
test("A10.3.4.1 앞뒤 빈칸을 찾고 뺌", () => {
  let { bank, ids: [id] } = bankOf([{ source: "시작" }]);
  bank = write(bank, id, " Start  now ");
  assert.equal(C.runCheck(bank).issues[0].message, "앞에 빈칸이 있어요");
  const next = C.trimSpaces(bank, "en", [id]);
  assert.equal(S.translationOf(next, id, "en").text, "Start now");
  assert.deepEqual(C.runCheck(next).issues, []);
});

test("A10.3.4.2 용어 사전과 다른 번역을 찾음", () => {
  let { bank, ids: [id] } = bankOf([{ source: "번개가 왔다" }]);
  bank = write(bank, id, "Lightning is here");
  const glossary = [{ term: "번개", translations: { en: "Beongae" } }];
  assert.deepEqual(C.runCheck(bank, { glossary }).issues.map((i) => i.message), ["'번개'는 'Beongae'로 써야 해요"]);
});

test("A10.3.4.3 한글이 남은 영어 칸을 찾음", () => {
  let { bank, ids } = bankOf([{ source: "끝내기" }, { source: "저장하기" }, { source: "100%" }]);
  bank = write(write(write(bank, ids[0], "끝내기"), ids[1], "Save 하기"), ids[2], "100%");
  assert.deepEqual(C.runCheck(bank).issues.map((i) => i.id), [ids[0], ids[1]]);
});

test("A10.3.4.4 괜찮음은 다시 검사해도 안 나옴, 원문이 바뀌면 다시", () => {
  let { bank, ids: [id] } = bankOf([{ source: "OK" }]);
  bank = write(bank, id, "OK");
  const [issue] = C.runCheck(bank).issues;
  const next = C.dismiss(bank, issue);
  assert.deepEqual(C.runCheck(next).issues, []);
  assert.equal(C.runCheck(write(S.setSource(next, id, "Yes"), id, "Yes")).issues.length, 1);
});

test("A10.3.4.5 \"번역 안 함\"은 안 나옴", () => {
  let { bank, ids: [id] } = bankOf([{ source: "번개", noTranslate: true }]);
  bank = write(bank, id, " 번개 ");
  assert.deepEqual(C.runCheck(bank).issues, []);
});

// ── A10.3.5 결과 목록
const mixed = () => {
  let { bank, ids } = bankOf([{ source: "{n}마리" }, { source: "시작" }, { source: "끝" }], ["en", "ja"]);
  bank = write(write(bank, ids[0], "left"), ids[1], " Start");
  return { bank, ids, result: C.runCheck(bank) };
};

test("A10.3.5.1 묶음의 수 합 = 줄 수, 차례는 깨짐→빠짐→넘침→그 밖", () => {
  const { bank, result } = mixed();
  const sum = C.summary(result, bank).reduce((n, s) => n + s.broken + s.missing + s.overflow + s.other, 0);
  assert.equal(sum, result.issues.length);
  assert.deepEqual(result.issues.filter((i) => i.lang === "en").map((i) => i.group), ["broken", "missing", "other"]);
});

test("A10.3.5.3 F8로 모든 문제를 차례로", () => {
  const { result } = mixed();
  const seen = new Set();
  let i = -1;
  for (let k = 0; k < result.issues.length; k++) seen.add((i = C.nextIssue(result, i)));
  assert.equal(seen.size, result.issues.length);
  assert.equal(C.nextIssue(result, i), 0);
  assert.equal(C.nextIssue(result, 0, -1), result.issues.length - 1);
});

test("A10.3.5.4 고친 칸은 1초 안에 목록에서 사라짐", () => {
  let { bank, ids } = bankOf(Array.from({ length: 5000 }, (_, i) => ({ source: `글${i}` })));
  const result = C.runCheck(bank);
  bank = write(bank, ids[0], "a");
  assert.equal(C.isStale(result, bank), true);
  const start = performance.now();
  const next = C.recheck(result, bank, [ids[0]]);
  assert.ok(performance.now() - start < 1000);
  assert.equal(next.issues.length, 4999);
});

test("A10.3.5.5 새 언어를 채우면 \"문제 없어요\"까지", () => {
  let { bank, ids } = bankOf([{ source: "적에게 {피해} 피해" }, { source: "시작" }], []);
  bank = S.addLanguage(bank, "ja").bank;
  assert.equal(C.runCheck(bank).issues.length, 2);
  bank = write(write(bank, ids[0], "敵に{피해}ダメージ", "ja"), ids[1], "スタート", "ja");
  assert.equal(C.resultText(C.runCheck(bank)), "문제 없어요");
});

test("A10.1.5.4 \"번역 안 함\"을 켜면 빠짐 검사에서 빠짐", () => {
  const { bank, ids: [id] } = bankOf([{ source: "번개" }]);
  assert.equal(C.missingIds(bank, "en").length, 1);
  assert.deepEqual(C.missingIds(S.setNote(bank, id, { noTranslate: true }), "en"), []);
});
