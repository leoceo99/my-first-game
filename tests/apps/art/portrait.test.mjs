// C2.5 인물 표정 세트 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/C-art/C2.5.md
// PSD 읽기(C2.5.1.3, C12)·노벨 장면·게임 화면(C2.5.2.5, C2.5.4.4, C2.5.4.5)이 있어야 하는 잎은 나중에 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../../../docs/apps/art/portrait.js";
import { solid, pixel } from "./helpers.mjs";

function girl() {
  let p = R.newPortrait("소녀", solid(10, 20, [10, 10, 10, 255]));
  const ids = {};
  for (const [key, group, color, y] of [["eye", "눈", [1, 0, 0, 255], 2], ["mouth", "입", [0, 2, 0, 255], 6], ["cloth", "옷", [0, 0, 3, 255], 10]]) {
    const r = R.addPortraitLayer(p, group, key, solid(2, 2, color), { x: 4, y });
    p = r.portrait;
    ids[key] = r.id;
  }
  return { p, ids };
}
const withExpression = (name = "기본") => {
  const g = girl();
  return { ...g, p: R.addExpression(g.p, name, Object.values(g.ids)).portrait };
};

// ── C2.5.1 바탕과 층
test("C2.5.1.1 층 겹치기 — 눈 층이 바탕 위에 보임", () => {
  const { p } = girl();
  const img = R.renderPortrait(p, R.visibleLayers(p));
  assert.deepEqual(pixel(img, 4, 2), [1, 0, 0, 255]);
  assert.deepEqual(pixel(img, 0, 0), [10, 10, 10, 255]);
});

test("C2.5.1.2 그룹 — 눈·입·옷 그룹으로 묶임", () => {
  assert.deepEqual(Object.keys(R.groupLayers(girl().p)), ["눈", "입", "옷"]);
});

test("C2.5.1.4 32 한계 — 33번째 안 만들어짐", () => {
  let p = R.newPortrait("a", solid(2, 2));
  for (let i = 0; i < 32; i++) p = R.addPortraitLayer(p, "눈", `${i}`, solid(1, 1)).portrait;
  const r = R.addPortraitLayer(p, "눈", "넘침", solid(1, 1));
  assert.equal(r.ok, false);
  assert.equal(r.portrait.layers.length, 32);
});

test("C2.5.1.5 큰 인물 — 20MB 넘으면 안내", () => {
  const sized = (w, h) => R.newPortrait("a", { width: w, height: h });
  assert.equal(R.sizeNotice(sized(1024, 2048)), null);
  assert.equal(R.sizeNotice(sized(2048, 4096)), "인물이 커요. 줄여 저장할까요?");
});

// ── C2.5.2 표정
test("C2.5.2.1 저장 — 표정을 누르면 그 조합이 그대로", () => {
  const { p, ids } = girl();
  const q = R.addExpression(p, "웃음", [ids.eye, ids.cloth]).portrait;
  assert.deepEqual(R.visibleLayers(q, "웃음").map((l) => l.name), ["eye", "cloth"]);
});

test("C2.5.2.2 빈 이름 — \"표정 N\"", () => {
  let p = R.addExpression(girl().p, "", []).portrait;
  p = R.addExpression(p, "  ", []).portrait;
  assert.deepEqual(R.expressionNames(p), ["표정 1", "표정 2"]);
});

test("C2.5.2.3 24 한계 — 25번째 안 만들어짐", () => {
  let p = girl().p;
  for (let i = 0; i < 24; i++) p = R.addExpression(p, "", []).portrait;
  const r = R.addExpression(p, "넘침", []);
  assert.equal(r.reason, "표정은 24개까지예요");
  assert.equal(r.portrait.expressions.length, 24);
});

test("C2.5.2.4 이름 바꾸기 — 대본의 표정 이름이 같이 바뀜", () => {
  const { p } = withExpression("기쁨");
  const script = [{ character: "소녀", expression: "기쁨" }, { character: "소년", expression: "기쁨" }];
  const r = R.renameExpression(p, "기쁨", "환희", script);
  assert.deepEqual(r.script.map((l) => l.expression), ["환희", "기쁨"]);
  assert.deepEqual(R.expressionNames(r.portrait), ["환희"]);
});

// ── C2.5.3 깜빡임·입
const moving = () => {
  const { p } = withExpression();
  return { ...p, blink: { open: "뜸", half: "반", closed: "감" }, mouth: ["닫", "벌", "크게"] };
};

test("C2.5.3.1 간격 — 100번 재서 모두 2~6초 안", () => {
  const all = Array.from({ length: 100 }, () => R.blinkInterval());
  assert.ok(all.every((v) => v >= 2000 && v <= 6000));
  assert.deepEqual([R.blinkInterval(() => 0), R.blinkInterval(() => 1)], [2000, 6000]);
});

test("C2.5.3.2 깜빡임 차례 — 뜸→반→감→반→뜸", () => {
  const p = moving();
  assert.deepEqual([0, 20, 40, 60, 80, 500].map((ms) => R.blinkLayer(p, "기본", ms)), ["뜸", "반", "감", "반", "뜸", "뜸"]);
});

test("C2.5.3.3 입 — 글이 다 나오면 입이 닫힘", () => {
  const p = moving();
  assert.deepEqual([0, 125, 250, 375].map((ms) => R.mouthLayer(p, ms, true)), ["닫", "벌", "크게", "닫"]);
  assert.equal(R.mouthLayer(p, 250, false), "닫");
});

test("C2.5.3.4 끄기 — 표시한 표정은 안 깜빡임", () => {
  const p = moving();
  p.expressions = [{ ...p.expressions[0], noBlink: true }];
  assert.equal(R.blinkLayer(p, "기본", 40), null);
});

test("C2.5.3.5 안 정함 — 층이 없으면 오류 없이 멈춘 얼굴", () => {
  const { p } = withExpression();
  assert.equal(R.blinkLayer(p, "기본", 40), null);
  assert.equal(R.mouthLayer(p, 40, true), null);
});

// ── C2.5.4 크기와 자리
const SCREEN = { width: 1280, height: 720 };
const tall = R.newPortrait("a", { width: 300, height: 600 });

test("C2.5.4.1 발 중앙 — 크기를 바꿔도 발이 같은 줄", () => {
  for (const scale of [10, 50, 100]) {
    const r = R.placePortrait(tall, SCREEN, "center", { scale });
    assert.equal(r.y + r.height, 720);
    assert.equal(r.x + r.width / 2, 640);
  }
  assert.equal(R.placePortrait(tall, SCREEN, "center", { scale: 999 }).width, 600);
});

test("C2.5.4.2 세 자리 — 정한 가로 자리에 놓임", () => {
  const centers = ["left", "center", "right"].map((s) => { const r = R.placePortrait(tall, SCREEN, s); return r.x + r.width / 2; });
  assert.deepEqual(centers, [320, 640, 960]);
});

test("C2.5.4.3 화면 밖 — 알림이 뜸", () => {
  assert.equal(R.placePortrait(tall, SCREEN).notice, null);
  assert.equal(R.placePortrait(tall, SCREEN, "left", { scale: 130 }).notice, "머리가 화면 밖으로 나가요");
});

// ── C2.5.5 여러 벌
const uniform = () => {
  const g = withExpression();
  let p = R.addOutfit(g.p, "평상복").portrait;
  p = R.swapOutfitLayer(p, "평상복", g.ids.cloth, solid(2, 2, [9, 9, 9, 255]));
  return { ...g, p };
};

test("C2.5.5.1 벌 바꾸기 — 옷 층만 달라짐", () => {
  const { p } = uniform();
  const a = R.visibleLayers(p, "기본", "기본");
  const b = R.visibleLayers(p, "기본", "평상복");
  assert.deepEqual(a.map((l, i) => l.image !== b[i].image), [false, false, true]);
});

test("C2.5.5.2 표정 공통 — 모든 벌에 같은 이름", () => {
  const { p } = uniform();
  for (const o of p.outfits) assert.equal(R.visibleLayers(p, "기본", o.name).length, 3);
  assert.deepEqual(R.expressionNames(p), ["기본"]);
});

test("C2.5.5.3 따라 바뀜 — 기본 눈을 고치면 안 바꾼 벌도 바뀜", () => {
  const { p, ids } = uniform();
  const eye = solid(2, 2, [7, 7, 7, 255]);
  const q = R.setLayerImage(p, ids.eye, eye);
  assert.equal(R.visibleLayers(q, "기본", "평상복")[0].image, eye);
});

test("C2.5.5.4 대신 쓰기 — 없는 층이 빈 얼굴이 되지 않음", () => {
  const { p } = uniform();
  const layers = R.visibleLayers(p, "기본", "평상복");
  assert.ok(layers.every((l) => l.image));
  assert.deepEqual(pixel(R.renderPortrait(p, layers), 4, 2), [1, 0, 0, 255]);
});

test("C2.5.5.5 8 한계 — 9번째 안 만들어짐", () => {
  let p = girl().p;
  for (let i = 1; i < 8; i++) p = R.addOutfit(p, `벌 ${i}`).portrait;
  const r = R.addOutfit(p, "넘침");
  assert.equal(r.ok, false);
  assert.equal(r.portrait.outfits.length, 8);
});
