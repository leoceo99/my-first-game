// A10.7 글씨체 — 잎 하나 = 시험 하나. 나뭇가지: design/plan/branches/A-design/A10.7.md
// 그려 보는 잎과 아트실과 같은 자리(C10.6.5) 잎은 화면·아트실이 생긴 뒤에 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../docs/apps/design/strings.js";
import * as F from "../../../docs/apps/design/strings-fonts.js";

const setup = (source = "배달 완료!") => {
  const r = S.addString(S.createBank(), { key: "ui.done", source });
  return { bank: S.addLanguage(r.bank, "ja").bank, id: r.id };
};
const font = (id) => F.BASE_FONTS.find((f) => f.id === id);

test("A10.7.1.1 일본어를 더하면 짝이 채워짐", () => {
  const pairs = F.fillPairs({}, "t1", ["ko", "ja"]);
  assert.deepEqual([pairs.t1.ja.title, pairs.t1.ja.body], ["galmuri", "noto-jp"]);
});

test("A10.7.1.3 언어를 바꾸면 글씨체도 바뀜", () => {
  const pairs = F.fillPairs({}, "t1", ["ko", "ja"]);
  assert.equal(F.fontFor(pairs, "t1", "ko", "body").font.id, "noto-kr");
  assert.equal(F.fontFor(pairs, "t1", "ja", "body").font.id, "noto-jp");
  const manual = F.setPair(pairs, "t1", "ko", "title", "noto-kr");
  assert.equal(F.changeTheme(manual, "t1", "t2").t2.ko.title, "noto-kr");
});

test("A10.7.1.5 지운 글씨체는 기본 짝, 네모 글자 0", () => {
  const pairs = F.setPair({}, "t1", "ko", "body", "my-font");
  const r = F.fontFor(pairs, "t1", "ko", "body");
  assert.deepEqual([r.font.id, r.replaced], ["noto-kr", true]);
  assert.ok(F.glyphRuns("배달 완료!", r.font).every((x) => !x.tofu));
});

test("A10.7.2.1 영어 전용 글씨체에 한글 → 목록", () => {
  const r = F.missingGlyphs(setup().bank, "ko", font("press-start"));
  assert.ok(r.missing.some((m) => m.char === "배"));
  assert.ok(!r.missing.some((m) => m.char === "!"));
});

test("A10.7.2.2 없는 글자를 쓴 줄", () => {
  const r = F.missingGlyphs(setup().bank, "ko", font("press-start"));
  assert.deepEqual(r.missing.find((m) => m.char === "배").keys, ["ui.done"]);
});

test("A10.7.2.3 없는 글자는 기본 글씨체로 — 네모 글자 0", () => {
  const runs = F.glyphRuns("GO 配達 배달", font("press-start"));
  assert.ok(runs.every((r) => !r.tofu));
  assert.equal(runs.map((r) => r.text).join(""), "GO 配達 배달");
  assert.equal(runs[0].fontId, "press-start");
});

test("A10.7.2.4 번역을 고치면 수가 바뀜", () => {
  const { bank, id } = setup();
  const before = F.missingGlyphs(bank, "ja", font("noto-jp"));
  const next = S.setTranslation(bank, id, "ja", "配達完了！").bank;
  assert.ok(before.missing.length > 0);
  assert.equal(F.missingGlyphs(next, "ja", font("noto-jp")).label, "글자가 다 있어요");
});

const unknown = { id: "mine", name: "내가 넣은 글씨", license: null, covers: [[0, 0x10ffff]] };

test("A10.7.4.1 기본 묶음은 모두 \"넣어도 됨\"", () => {
  assert.ok(F.BASE_FONTS.every((f) => F.licenseStatus(f) === "ok"));
});

test("A10.7.4.2 모름 글씨체는 내보내기 전 검사가 막음", () => {
  const { bank } = setup();
  const pairs = F.setPair({}, "t1", "ko", "body", "mine");
  const r = F.fontExportCheck(F.usedFonts(bank, pairs, "t1", [...F.BASE_FONTS, unknown]));
  assert.equal(r.blocked, true);
  assert.equal(r.problems[0].message, "'내가 넣은 글씨'는 게임에 넣을 수 있는지 몰라요. 내보내기 전에 정해 주세요");
});

test("A10.7.4.3 OFL로 정하면 막힘 없음", () => {
  assert.equal(F.fontExportCheck([{ ...unknown, license: "OFL" }]).blocked, false);
  assert.equal(F.fontExportCheck([{ ...unknown, permission: "만든 사람에게 허락받음" }]).blocked, false);
});

test("A10.7.4.4 안 쓰는 글씨체는 빌드에 없음", () => {
  const { bank } = setup();
  const used = F.usedFonts(bank, {}, "t1", [...F.BASE_FONTS, unknown]).map((f) => f.id).sort();
  assert.deepEqual(used, ["galmuri", "noto-jp", "noto-kr"]);
});

test("A10.7.4.5 쓰는 글씨체 라이선스 글이 나옴", () => {
  const { bank } = setup();
  assert.match(F.fontCredits(F.usedFonts(bank, {}, "t1")), /Noto Sans JP — OFL/);
});
