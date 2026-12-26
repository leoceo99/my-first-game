// D1.1 소리 틀 — 잎 하나 = 시험 하나. 시험 이름 앞의 번호가 잎 번호예요.
// 나뭇가지: design/plan/branches/D-sound/D1.1.md
// 화면·소리 장치·클립보드가 있어야 하는 잎(D1.1.1.2, .5, .7, D1.1.2.4, D1.1.3.5, D1.1.4.4, D1.1.5.6)은 화면을 만든 뒤 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../../docs/apps/sound/presets.js";
import * as L from "../../../docs/apps/sound/library.js";
import * as T from "../../../docs/apps/sound/text.js";
import { render, isAudible } from "../../../docs/apps/sound/synth.js";
import { KNOB_KEYS } from "../../../docs/apps/sound/params.js";
import { shakeOne } from "../../../docs/apps/sound/shake.js";

const samplesOf = (s) => render(s.params, s.seed);
const ids = P.CATEGORIES.map((c) => c.id);

// ── D1.1.1 바탕 단추
test("D1.1.1.1 단추 11개 — 차례로 누르면 모두 들리는 소리", () => {
  assert.equal(ids.length, 11);
  let s = L.newSession(7);
  for (const id of ids) {
    s = L.press(s, id);
    assert.ok(isAudible(samplesOf(s.current)), id);
  }
});

test("D1.1.1.3 누를 때마다 새 소리 — 10번이면 값 묶음 10개가 모두 다름", () => {
  for (const id of ids) {
    let s = L.newSession(3);
    const seen = new Set();
    for (let i = 0; i < 10; i++) {
      s = L.press(s, id);
      seen.add(JSON.stringify(s.current.params));
    }
    assert.equal(seen.size, 10, id);
  }
});

test("D1.1.1.4 이전으로 — 세 번 만든 뒤 [이전] 두 번이면 첫 소리와 표본이 같음", () => {
  let s = L.press(L.newSession(1), "jump");
  const first = samplesOf(s.current);
  s = L.press(L.press(s, "jump"), "jump");
  s = L.goPrev(L.goPrev(s));
  assert.deepEqual(samplesOf(s.current), first);
});

test("D1.1.1.6 저장 묻기 — 저장 안 한 채 나가면 확인 글", () => {
  const s = L.press(L.newSession(), "coin");
  assert.equal(L.leaveAsk(s), L.LEAVE_ASK);
  assert.equal(L.leaveAsk(L.markSaved(s)), null);
  assert.equal(L.leaveAsk(L.newSession()), null);
});

// ── D1.1.2 더 많은 틀
test("D1.1.2.1 묶음 셋 — 총·마법·타격에 6개씩", () => {
  assert.deepEqual(P.templatesByGroup().map((g) => [g.group, g.items.length]), [["총", 6], ["마법", 6], ["타격", 6]]);
  assert.equal(new Set(P.TEMPLATES.map((t) => t.id)).size, 18);
});

test("D1.1.2.2 틀 고르면 바로 소리 — 18개 모두 들림", () => {
  for (const t of P.TEMPLATES) assert.ok(isAudible(samplesOf(P.generate(t.id, 5))), t.name);
});

test("D1.1.2.3 값 범위 안 — 한 틀을 100번 만들어도 벗어나지 않음", () => {
  for (const t of P.TEMPLATES) {
    for (let seed = 0; seed < 100; seed++) {
      const params = P.fromRanges(t.ranges, seed);
      for (const [key, spec] of Object.entries(t.ranges)) {
        if (Array.isArray(spec)) assert.ok(params[key] >= spec[0] - 0.05 && params[key] <= spec[1] + 0.05, `${t.id} ${key} ${params[key]}`);
        else if (typeof spec === "object") assert.ok(spec.pick.includes(params[key]));
        else assert.equal(params[key], spec);
      }
    }
  }
  assert.doesNotThrow(() => P.fromRanges({ nothing: [0, 1], pitch: 440 }, 1));
});

test("D1.1.2.5 갈래 기록 — 저장한 소리에 틀 id가 남음", () => {
  const s = L.press(L.newSession(), "slash");
  const r = L.saveEffect(L.newLibrary(), "베기", s.current);
  assert.equal(r.effect.preset, "slash");
  assert.equal(r.effect.category, "hit");
});

test("D1.1.2.6 이펙트 이름 짝 — C7.5 와 겹치는 순간은 같은 낱말", () => {
  const names = P.TEMPLATES.map((t) => t.name);
  for (const w of ["총구 불꽃", "칼 베기", "폭발", "보호막", "치유", "번개", "불 공", "얼음"]) assert.ok(names.includes(w), w);
});

// ── D1.1.3 장르 추천
const names = (genre) => P.recommend(genre).map((x) => x.name);

test("D1.1.3.1 추천 줄 — 2D 플랫폼은 점프·동전·맞음", () => {
  assert.deepEqual(names("platformer"), ["점프", "동전", "맞음"]);
});

test("D1.1.3.2 추천 없음 — 빈 게임은 빈 목록", () => {
  assert.deepEqual(P.recommend(undefined), []);
  assert.deepEqual(P.recommend("empty"), []);
});

test("D1.1.3.3 4개 한도 — 목록이 6개여도 4개", () => {
  assert.equal(P.recommend(["coin", "jump", "없는것", "hit", "laser", "click", "tone"]).length, 4);
});

test("D1.1.3.4 전체 목록 유지 — 추천한 단추도 아래 목록에 있음", () => {
  for (const r of P.recommend("platformer")) assert.ok(P.CATEGORIES.includes(r));
  assert.equal(P.CATEGORIES.length, 11);
});

test("D1.1.3.6 장르 바꿈 — 추천이 바뀜", () => {
  assert.notDeepEqual(names("platformer"), names("novel"));
  assert.deepEqual(names("novel"), ["선택음", "클릭"]);
});

// ── D1.1.4 최근·즐겨찾기
const made = (n, lib = L.newLibrary()) => {
  let s = L.newSession(n);
  for (let i = 0; i < n; i++) {
    s = L.press(s, "coin");
    lib = L.addRecent(lib, s.current);
  }
  return lib;
};

test("D1.1.4.1 20개 한도 — 21개를 만들면 가장 오래된 것이 빠짐", () => {
  const lib = made(21);
  assert.equal(lib.recent.length, 20);
  assert.equal(lib.recent.at(-1).name, "동전_2");
});

test("D1.1.4.2 별표는 남음 — 30개를 더 만들어도 있음", () => {
  let lib = made(1);
  const id = lib.recent[0].id;
  lib = made(30, L.toggleStar(lib, id).lib);
  assert.ok(L.favorites(lib).some((r) => r.id === id));
  assert.equal(lib.recent.length, 21);
});

test("D1.1.4.3 다시 열기 — 글로 적었다 읽어도 목록이 같음", () => {
  let lib = made(5);
  lib = L.toggleStar(lib, lib.recent[2].id).lib;
  assert.deepEqual(L.deserialize(L.serialize(lib)), lib);
});

test("D1.1.4.5 목록에서 빼기 — 저장한 효과음은 남음", () => {
  const s = L.press(L.newSession(), "coin");
  const r = L.saveEffect(L.newLibrary(), "동전", s.current);
  let lib = L.addRecent(r.lib, s.current, r.effect.id);
  lib = L.removeRecent(lib, lib.recent[0].id);
  assert.equal(lib.recent.length, 0);
  assert.equal(lib.effects.length, 1);
});

test("D1.1.4.6 빈 목록 문구", () => {
  assert.equal(L.recentNotice(L.newLibrary()), "아직 만든 소리가 없어요");
  assert.equal(L.recentNotice(made(1)), null);
});

// ── D1.1.5 글로 주고받기
test("D1.1.5.1 왕복 같음 — 복사해 붙이면 표본이 똑같음", () => {
  for (const id of [...ids, ...P.TEMPLATES.map((t) => t.id)]) {
    const sound = P.generate(id, 11);
    const r = T.fromText(T.toText(sound));
    assert.ok(r.ok, id);
    assert.equal(r.notice, null);
    assert.deepEqual(samplesOf(r.sound), samplesOf(sound), id);
  }
});

test("D1.1.5.2 500자 아래 — 11갈래 각 100개", () => {
  for (const id of ids) {
    for (let seed = 0; seed < 100; seed++) {
      const g = P.generate(id, seed);
      const params = shakeOne(g.params, { strength: "strong", seed });
      assert.ok(KNOB_KEYS.every((k) => Number.isFinite(params[k])));
      assert.ok(T.toText({ ...g, params }).length < 500);
    }
  }
});

test("D1.1.5.3 깨진 글 — 반을 자르면 안내, 지금 소리 그대로", () => {
  const s = L.press(L.newSession(), "jump");
  const text = T.toText(s.current);
  for (const cut of [text.slice(0, text.length / 2), text.slice(0, -1), "안녕", ""]) {
    const r = L.paste(s, cut);
    assert.equal(r.notice, "소리 글이 아니에요");
    assert.equal(r.session, s);
  }
});

test("D1.1.5.4 새 판 글 — sfx2 는 안내", () => {
  assert.equal(T.fromText("sfx2:jump:1:w=square~").notice, T.NEWER_TEXT);
});

test("D1.1.5.5 범위 밖 값 — 높이 99999 는 4000Hz", () => {
  const r = T.fromText("sfx1:jump:1:w=square,p=99999~");
  assert.equal(r.sound.params.pitch, 4000);
  assert.equal(r.notice, T.CLAMPED_TEXT);
});
