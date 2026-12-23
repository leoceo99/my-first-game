// A10.5 언어 바꿔 보기 — 잎 하나 = 시험 하나. 나뭇가지: design/plan/branches/A-design/A10.5.md
// 화면에 그리는 빠르기·눌러 열기 잎은 화면을 만든 뒤 브라우저 시험으로 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../docs/apps/design/strings.js";
import * as P from "../../../docs/apps/design/strings-preview.js";

const setup = () => {
  let { bank, added } = S.addStrings(S.createBank(), [
    { key: "ui.hud.score", source: "점수 {score}" },
    { key: "ui.menu.quit", source: "끝내기" },
    { key: "dlg.roof.0001", source: "지붕으로 올라가자" },
    { key: "ui.title.settings", source: "설정 화면으로 가기" },
  ]);
  bank = S.addLanguage(bank, "en").bank;
  added.forEach((e, i) => {
    bank = S.setTranslation(bank, e.id, "en", ["Score {score}", "Quit", "To the roof", "Settings"][i]).bank;
  });
  return { bank, ids: added.map((e) => e.id) };
};
const items = [{ key: "ui.hud.score", values: { score: 1200 } }, { key: "ui.menu.quit" }, { key: "dlg.roof.0001" }];
const texts = (bank, list, opts) => P.renderView(bank, list, opts).items.map((i) => i.text);

test("A10.5.1.1 언어를 바꿔도 점수·위치 안 바뀜", () => {
  const session = { lang: "ko", state: { score: 1200, x: 3, y: 4 } };
  const next = P.switchLanguage(session, "en");
  assert.equal(next.lang, "en");
  assert.deepEqual(next.state, { score: 1200, x: 3, y: 4 });
  assert.equal(session.lang, "ko");
});

test("A10.5.1.2 HUD·메뉴·대사가 모두 바뀜", () => {
  const { bank } = setup();
  assert.deepEqual(texts(bank, items, { lang: "ko" }), ["점수 1200", "끝내기", "지붕으로 올라가자"]);
  assert.deepEqual(texts(bank, items, { lang: "en" }), ["Score 1200", "Quit", "To the roof"]);
});

test("A10.5.1.4 대화 중이면 지금 줄이 새 언어로 처음부터", () => {
  const { bank } = setup();
  const next = P.switchLanguage({ lang: "ko", dialog: { key: "dlg.roof.0001", shown: 5 } }, "en");
  assert.deepEqual(next.dialog, { key: "dlg.roof.0001", shown: 0 });
  assert.equal(P.renderItem(bank, next.dialog, next).text, "To the roof");
});

test("A10.5.2.1 10자 → 14자 + 괄호", () => {
  const { bank, ids } = setup();
  const long = S.setSource(bank, ids[3], "0123456789");
  const out = P.renderItem(long, { key: "ui.title.settings" }, { mode: "pseudo" }).text;
  assert.equal(out, "[0123456789~~~~]");
  assert.equal(P.pseudo("a"), "[a~~]");
});

test("A10.5.2.2 바로 쓴 글은 괄호 없이 보임", () => {
  const { bank } = setup();
  assert.deepEqual(texts(bank, [{ text: "끝내기" }], { mode: "pseudo" }), ["끝내기"]);
});

test("A10.5.2.3 자리 값은 그대로", () => {
  const { bank } = setup();
  assert.equal(P.renderItem(bank, items[0], { mode: "pseudo" }).text, "[점수 1200~~]");
});

test("A10.5.2.5 끄면 처음 글로", () => {
  const { bank } = setup();
  const before = texts(bank, items, {});
  texts(bank, items, { mode: "pseudo" });
  assert.deepEqual(texts(bank, items, { mode: "normal" }), before);
});

test("A10.5.3.1 모든 글이 키로", () => {
  const { bank } = setup();
  assert.deepEqual(texts(bank, items.slice(1), { mode: "keys" }), ["ui.menu.quit", "dlg.roof.0001"]);
});

test("A10.5.3.3 글 모음에 없는 글은 표시(분홍 점선)", () => {
  const { bank } = setup();
  assert.deepEqual(P.renderItem(bank, { text: "바로 쓴 글" }, { mode: "keys" }), { text: "바로 쓴 글", mark: "unlisted" });
});

test("A10.5.3.4 출시 게임에서는 단축키가 안 먹음", () => {
  const { bank } = setup();
  assert.equal(P.shortcutAction("Ctrl+Alt+K"), "keys");
  assert.equal(P.shortcutAction("Ctrl+Alt+K", { release: true }), null);
  assert.equal(P.renderItem(bank, items[1], { mode: "keys", release: true }).text, "끝내기");
  assert.equal(P.nextLanguage(bank, "en", { release: true }), "ko");
  assert.equal(P.nextLanguage(bank, "en"), "pseudo");
});

test("A10.5.3.5 점수 키 뒤에 지금 점수", () => {
  const { bank } = setup();
  assert.equal(P.renderItem(bank, items[0], { mode: "keys" }).text, "ui.hud.score(1200)");
});

const holes = () => {
  const { bank, ids } = setup();
  return S.setTranslation(bank, ids[1], "en", "").bank;
};

test("A10.5.4.1 빈 번역이 원문으로", () => {
  assert.equal(P.renderItem(holes(), items[1], { lang: "en" }).text, "끝내기");
});

test("A10.5.4.2 밑줄은 빠진 글에만", () => {
  assert.deepEqual(P.renderView(holes(), items, { lang: "en" }).items.map((i) => i.mark), [null, "missing", null]);
  assert.equal(P.renderItem(holes(), items[1], { lang: "en", showMissing: false }).mark, null);
});

test("A10.5.4.3 출시 게임에 밑줄 없음", () => {
  const view = P.renderView(holes(), items, { lang: "en", release: true });
  assert.ok(view.items.every((i) => i.mark === null));
  assert.equal(view.banner, null);
});

test("A10.5.4.5 띠의 수 = 밑줄 수", () => {
  const view = P.renderView(holes(), items, { lang: "en" });
  assert.equal(view.missingCount, view.items.filter((i) => i.mark === "missing").length);
  assert.equal(view.banner, "빠진 번역 1개가 이 화면에 있어요");
});
