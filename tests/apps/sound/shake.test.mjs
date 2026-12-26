// D1.2 흔들기 — 잎 하나 = 시험 하나.
// 나뭇가지: design/plan/branches/D-sound/D1.2.md
// 화면·키 입력이 있어야 하는 잎(D1.2.2.1, .3, .7, D1.2.3.4, D1.2.5.6)은 화면을 만든 뒤 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../docs/apps/sound/shake.js";
import * as E from "../../../docs/apps/sound/edit.js";
import * as L from "../../../docs/apps/sound/library.js";
import { generate, CATEGORIES } from "../../../docs/apps/sound/presets.js";
import { newParams, KNOBS, KNOB_KEYS } from "../../../docs/apps/sound/params.js";
import { render, isAudible } from "../../../docs/apps/sound/synth.js";

const source = generate("coin", 4);
const many = (params, strength, locks = []) =>
  Array.from({ length: 100 }, (_, seed) => S.shakeOne(params, { strength, locks, seed }));

/** 손잡이 눈금에서 원래 값과 얼마나 다른지(범위에 대한 비율). */
function moved(key, a, b) {
  const k = KNOBS[key];
  const f = k.log ? Math.log : (v) => v;
  return Math.abs(f(a) - f(b)) / (f(k.max) - f(k.min));
}
function within(strength, amount) {
  for (const c of CATEGORIES) {
    const base = generate(c.id, 2).params;
    for (const p of many(base, strength)) {
      for (const key of KNOB_KEYS) {
        const slack = KNOBS[key].step / (KNOBS[key].max - KNOBS[key].min);
        assert.ok(moved(key, base[key], p[key]) <= amount + slack + 1e-9, `${c.id} ${key}`);
      }
    }
  }
}

// ── D1.2.1 세기
test("D1.2.1.1 세 칸 — ←/→ 로 세 값만 오감", () => {
  let v = S.DEFAULT_STRENGTH;
  const seen = [v];
  for (const d of [-1, 1, 1, 1, -1, -1, -1]) seen.push((v = S.stepStrength(v, d)));
  assert.deepEqual(seen, ["weak", "weak", "mid", "strong", "strong", "mid", "weak", "weak"]);
});

test("D1.2.1.2 약의 범위 — 100번 모두 ±10% 안", () => within("weak", 0.1));

test("D1.2.1.3 강의 범위 — ±50%를 넘지 않음", () => within("strong", 0.5));

test("D1.2.1.4 범위 끝 — 30Hz에서 흔들어도 30 아래가 없음", () => {
  for (const p of many(newParams({ pitch: 30 }), "strong")) assert.ok(p.pitch >= 30);
  assert.ok(many(newParams({ pitch: 30 }), "strong").some((p) => p.pitch > 30));
  for (const p of many(newParams({ pitch: 4000 }), "strong")) assert.ok(p.pitch <= 4000);
});

test("D1.2.1.5 모양 유지 — 약·중은 안 바뀌고 강은 가끔", () => {
  for (const s of ["weak", "mid"]) assert.ok(many(source.params, s).every((p) => p.wave === source.params.wave));
  const changed = many(source.params, "strong").filter((p) => p.wave !== source.params.wave).length;
  assert.ok(changed > 0 && changed < 40);
});

test("D1.2.1.6 세기 기억 — 다시 읽어도 고른 세기", () => {
  assert.equal(L.deserialize(L.serialize({ ...L.newLibrary(), strength: "mid" })).strength, "mid");
});

test("D1.2.1.7 소리 없음 — 결과 없이 안내", () => {
  const r = S.shake(null);
  assert.equal(r.items.length, 0);
  assert.equal(r.notice, "먼저 소리를 하나 만들어 보세요");
});

// ── D1.2.2 8개 한 줄
test("D1.2.2.2 200ms — 8개 만들기(같은 씨앗이면 같은 8개)", () => {
  S.shake(source, { seed: 1 }); // 첫 실행 준비
  const t = performance.now();
  const a = S.shake(source, { seed: 9 });
  assert.ok(performance.now() - t < 200);
  assert.equal(a.items.length, 8);
  assert.deepEqual(a, S.shake(source, { seed: 9 }));
  assert.notDeepEqual(a.items, S.shake(source, { seed: 10 }).items);
});

test("D1.2.2.4 가져오기 — 지금 값이 그 칸과 같음", () => {
  const batch = S.shake(source, { seed: 2 });
  assert.equal(S.itemByKey(batch, "3"), batch.items[2]);
  assert.equal(S.itemByKey(batch, "9"), null);
  const ed = E.take(E.openEditor(source), batch.items[2]);
  assert.deepEqual(E.current(ed), batch.items[2]);
});

test("D1.2.2.5 되돌리기 — 가져오기 앞 소리로", () => {
  const ed = E.take(E.openEditor(source), S.shake(source, { seed: 2 }).items[0]);
  assert.deepEqual(E.current(E.undoEdit(ed)), { params: source.params, seed: source.seed });
});

test("D1.2.2.6 안 들리는 것 0 — 100번 흔든 800개 모두 들림", () => {
  let count = 0;
  for (let seed = 0; seed < 100; seed++) {
    const src = generate(CATEGORIES[seed % 11].id, seed);
    for (const item of S.shake(src, { strength: ["weak", "mid", "strong"][seed % 3], seed }).items) {
      assert.ok(isAudible(render(item.params, item.seed)));
      count++;
    }
  }
  assert.equal(count, 800);
});

// ── D1.2.3 고정
test("D1.2.3.1 잠근 값 고정 — 100번 흔들어도 같음", () => {
  for (const p of many(source.params, "strong", ["pitch", "wave"])) {
    assert.equal(p.pitch, source.params.pitch);
    assert.equal(p.wave, source.params.wave);
  }
  const long = newParams({ attack: 1, sustain: 1, decay: 1 });
  for (const p of many(long, "strong", ["decay"])) {
    assert.equal(p.decay, 1);
    assert.ok(p.attack + p.sustain + p.decay <= 3.001);
  }
});

test("D1.2.3.2 손으로는 바뀜 — 잠근 손잡이를 끌면 바뀜", () => {
  const ed = E.turn(E.openEditor({ ...source, locks: ["pitch"] }), "pitch", 500);
  assert.equal(E.current(ed).params.pitch, 500);
});

test("D1.2.3.3 모두 잠금 — 안내, 결과 0개", () => {
  const locks = ["wave", ...KNOB_KEYS].reduce(S.toggleLock, []);
  const r = S.shake(source, { locks });
  assert.equal(r.items.length, 0);
  assert.equal(r.notice, "흔들 값이 없어요 — 자물쇠를 하나 푸세요");
});

test("D1.2.3.5 저장 — 다시 열어도 잠금이 남음", () => {
  const r = L.saveEffect(L.newLibrary(), "동전", { ...source, locks: ["pitch"] });
  assert.deepEqual(L.deserialize(L.serialize(r.lib)).effects[0].locks, ["pitch"]);
});

test("D1.2.3.6 접힘 표시 — 속 값을 잠그면 제목에 표시", () => {
  assert.equal(S.moreTitle(["pitch"]), "더 보기");
  assert.equal(S.moreTitle(S.toggleLock([], "vibDepth")), "더 보기 🔒");
  assert.deepEqual(S.toggleLock(["pitch"], "pitch"), []);
});

// ── D1.2.4 남기기
const items = (n, seed = 1) => S.shake(source, { seed }).items.slice(0, n);
const keep = (lib, n, opts) => L.keepShaken(lib, "발소리", items(n), { category: "coin", ...opts });

test("D1.2.4.1 표시한 것만 — 4칸이면 효과음 4개", () => {
  const r = keep(L.newLibrary(), 4);
  assert.equal(r.lib.effects.length, 4);
  assert.equal(r.notice, "4개를 저장했어요");
  assert.deepEqual(r.saved.map((e) => e.params), items(4).map((i) => i.params));
});

test("D1.2.4.2 번호 이름 — 발소리_01~04", () => {
  assert.deepEqual(keep(L.newLibrary(), 4).saved.map((e) => e.name), ["발소리_01", "발소리_02", "발소리_03", "발소리_04"]);
});

test("D1.2.4.3 이벤트 묶기 — 소리 4개, 반복 피함 1", () => {
  const [event] = keep(L.newLibrary(), 4).lib.events;
  assert.equal(event.name, "발소리");
  assert.equal(event.sounds.length, 4);
  assert.equal(event.pick, "random");
  assert.equal(event.avoidRepeat, 1);
});

test("D1.2.4.4 묶지 않기 — 이벤트가 안 생김", () => {
  assert.equal(keep(L.newLibrary(), 4, { group: false }).lib.events.length, 0);
});

test("D1.2.4.5 이름 겹침 — 05부터 이어 붙임", () => {
  const a = keep(L.newLibrary(), 4).lib;
  assert.equal(keep(a, 2).notice, L.KEEP_DUP);
  const b = keep(a, 2, { append: true });
  assert.deepEqual(b.saved.map((e) => e.name), ["발소리_05", "발소리_06"]);
  assert.equal(b.lib.events[0].sounds.length, 6);
});

test("D1.2.4.6 32개 한도 — 33번째는 이벤트에 안 들어가고 알림", () => {
  let lib = L.newLibrary();
  for (let i = 0; i < 4; i++) lib = keep(lib, 8, { append: true }).lib;
  const r = keep(lib, 1, { append: true });
  assert.equal(r.lib.effects.length, 33);
  assert.equal(r.lib.events[0].sounds.length, 32);
  assert.match(r.notice, /32개/);
});

// ── D1.2.5 되돌아가기
const shaken = (n) => {
  let box = S.newBatches("s1");
  for (let i = 1; i <= n; i++) box = S.pushBatch(box, S.shake(source, { seed: i }));
  return box;
};

test("D1.2.5.1 앞 3묶음 — 다섯 번 흔들면 [이전]은 3번까지", () => {
  let box = shaken(5);
  let n = 0;
  while (S.canPrev(box)) { box = S.prevBatch(box); n++; }
  assert.equal(n, 3);
  assert.equal(S.batchLabel(box), "묶음 1 / 4");
});

test("D1.2.5.2 값 그대로 — 돌아간 묶음이 처음 것과 같음", () => {
  const first = S.currentBatch(shaken(1));
  assert.deepEqual(S.currentBatch(S.prevBatch(shaken(2))), first);
});

test("D1.2.5.3 끝에서 꺼짐", () => {
  const box = shaken(2);
  assert.equal(S.canNext(box), false);
  assert.equal(S.canPrev(S.prevBatch(box)), false);
  assert.equal(S.canPrev(shaken(1)), false);
});

test("D1.2.5.4 새로 흔들기 — 앞 묶음에서 흔들어도 맨 뒤에", () => {
  let box = S.prevBatch(S.prevBatch(shaken(4)));
  box = S.pushBatch(box, S.shake(source, { seed: 99 }));
  assert.equal(box.at, 3);
  assert.equal(S.currentBatch(box).seed, 99);
  assert.equal(box.list[0].seed, 2);
});

test("D1.2.5.5 효과음 바꿈 — 묶음이 빔", () => {
  const box = shaken(2);
  assert.equal(S.openSource(box, "s1"), box);
  assert.equal(S.currentBatch(S.openSource(box, "s2")), null);
});
