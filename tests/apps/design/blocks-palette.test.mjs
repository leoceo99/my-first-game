// A3.2 블록 모음 — 잎 하나 = 시험 하나. 엔진에 명령이 생겨야 하는 잎(A3.2.1.5 애니메이션 이벤트,
// A3.2.3.6 능력·효과)은 그때 해요.
// 나뭇가지: design/plan/branches/A-design/A3.2.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../../docs/apps/design/blocks-model.js";
import * as V from "../../../docs/apps/design/blocks-values.js";
import * as P from "../../../docs/apps/design/blocks-palette.js";
import { registerCode } from "../../../docs/apps/design/blocks-code.js";
import { GENRES, genreBlocks, BUNDLE_OPS } from "../../../docs/apps/design/blocks-genre.js";
import { commands, B, L, withValues, player, sceneBoard, boot, palette } from "./blocks-helpers.mjs";
import { RULES, genreProject } from "./blocks-genre-rules.mjs";

const sound = (name) => B("do.sound", { sound: name });
const sounds = (game) => game.named("sound").map((c) => c.args[0]);
const project = (items, extra) => M.newProject({ boards: [player(items)], ...extra });

test("A3.2 블록은 commands.json 의 명령 이름만 써요", () => {
  const pal = palette(M.newProject());
  const index = P.commandIndex(commands);
  const used = [...pal.list.flatMap((d) => d.uses), ...Object.values(BUNDLE_OPS).flat()];
  assert.deepEqual(used.filter((name) => !index.has(name)), []);
  for (const d of pal.list.filter((x) => x.op === "cmd")) assert.equal(index.get(d.cmd).phase, 1, d.cmd);
  const common = pal.list.filter((d) => !d.genre);
  assert.ok(common.length >= 80, `공통 블록 ${common.length}개`);
  assert.equal(new Set(pal.list.map((d) => d.name)).size, pal.list.length);
});

test("A3.2.1.1 2초마다 → 10초에 5번, 시작할 때 1번", () => {
  const { game, rt } = boot(project([L(B("ev.every", { time: 2 }), [sound("coin")]), L(B("ev.start"), [sound("jump")])]));
  rt.run(600);
  assert.equal(sounds(game).filter((s) => s === "coin").length, 5);
  assert.equal(sounds(game).filter((s) => s === "jump").length, 1);
});

test("A3.2.1.2 키 누를 때 1번, 뗄 때 1번", () => {
  const { game, rt } = boot(project([
    L(B("ev.keydown", { key: "space" }), [sound("jump")]), L(B("ev.keyup", { key: "space" }), [sound("click")]),
  ]));
  game.press("space");
  rt.run(30);
  game.release("space");
  rt.run(30);
  assert.deepEqual(sounds(game), ["jump", "click"]);
});

test("A3.2.1.3 3초 닿아 있어도 1번", () => {
  const { game, rt, objects: [hero, spike] } = boot(project([
    L(B("ev.collide", { other: "가시" }), [sound("hit")]), L(B("ev.separate", { other: "가시" }), [sound("click")]),
  ]), [{ tag: "player" }, { tag: "가시" }]);
  game.touch(hero, spike);
  rt.run(180);
  assert.deepEqual(sounds(game), ["hit"]);
  game.untouch(hero, spike);
  rt.run(10);
  assert.deepEqual(sounds(game), ["hit", "click"]);
});

test("A3.2.1.4 구역 — 들어감·나감 각 1번", () => {
  const { game, rt, objects: [hero, zone] } = boot(project([
    L(B("ev.zone_in", { other: "구역" }), [sound("coin")]), L(B("ev.zone_out", { other: "구역" }), [sound("jump")]),
  ]), [{ tag: "player" }, { tag: "구역" }]);
  game.touch(hero, zone);
  rt.run(20);
  game.untouch(hero, zone);
  rt.run(20);
  assert.deepEqual(sounds(game), ["coin", "jump"]);
});

test("A3.2.1.6 보낸 신호를 받은 판만 실행", () => {
  const p = M.newProject({ boards: [
    sceneBoard([L(B("ev.start"), [B("do.signal", { signal: "열림" })])]),
    sceneBoard([L(B("ev.signal", { signal: "열림" }), [sound("coin")])]),
    sceneBoard([L(B("ev.signal", { signal: "닫힘" }), [sound("jump")])]),
  ] });
  assert.deepEqual(sounds(boot(p).game), ["coin"]);
});

test("A3.2.1.7 끝없는 값 바뀜에도 게임이 안 멈춤", () => {
  const [p, v] = withValues([{ name: "수" }]);
  p.boards = [sceneBoard([L(B("ev.start"), [B("do.add", { value: v.수 })]),
    L(B("ev.changed", { value: v.수 }), [B("do.add", { value: v.수 })])])];
  const { rt } = boot(p);
  rt.run(1);
  assert.equal(rt.value("수"), 9);
  assert.ok(rt.log.some((e) => e.warn && e.text.includes("8번")));
});

const truth = (conds, p, objects, options) => {
  const board = player([L(B("ev.start"), [sound("coin")], { conds })]);
  return sounds(boot({ ...p, boards: [board] }, objects, options).game).length === 1;
};

test("A3.2.2.1 값 비교 여섯 — 경계값", () => {
  const p = M.newProject();
  const check = (cmp) => [4, 5, 6].map((a) => truth([B("if.compare", { a, cmp, b: 5 })], p));
  assert.deepEqual(["=", "≠", "<", "≤", ">", "≥"].map(check), [
    [false, true, false], [true, false, true], [true, false, false],
    [true, true, false], [false, false, true], [false, true, true],
  ]);
  assert.deepEqual([1, 2, 5, 6].map((a) => truth([B("if.between", { a, lo: 2, hi: 5 })], p)), [false, true, true, false]);
});

test("A3.2.2.2 반대('아님')면 결과가 뒤집힘", () => {
  const cond = B("if.compare", { a: 1, cmp: "=", b: 1 });
  const board = player([L(B("ev.start"), [], { conds: [cond] })]);
  const flipped = M.toggleNot(board, board.items[0].id, cond.id).items[0].conds[0];
  assert.equal(flipped.not, true);
  assert.equal(truth([flipped], M.newProject()), false);
});

test("A3.2.2.3 기절 태그·상태일 때만 참", () => {
  const p = M.newProject();
  assert.equal(truth([B("if.tag", { tag: "기절" })], p, [{ tag: "player 기절" }]), true);
  assert.equal(truth([B("if.tag", { tag: "기절" })], p, [{ tag: "player" }]), false);
});

test("A3.2.2.4 확률 0은 늘 거짓, 100은 늘 참", () => {
  const p = M.newProject({ boards: [sceneBoard([
    L(B("ev.frame"), [sound("coin")], { conds: [B("if.chance", { percent: 0 })] }),
    L(B("ev.frame"), [sound("jump")], { conds: [B("if.chance", { percent: 100 })] }),
  ])] });
  const { game, rt } = boot(p);
  rt.run(100);
  assert.deepEqual([...new Set(sounds(game))], ["jump"]);
  assert.equal(sounds(game).length, 100);
});

test("A3.2.2.5 같은 씨앗이면 다시 돌려도 같은 결과", () => {
  const p = M.newProject({ boards: [sceneBoard([L(B("ev.frame"), [sound("coin")], { conds: [B("if.chance", { percent: 30 })] })])] });
  const run = (seed) => {
    const { game, rt } = boot(p, [], { seed });
    rt.run(200);
    return game.calls.map((c) => c.frame);
  };
  assert.deepEqual(run(7), run(7));
  assert.notDeepEqual(run(7), run(8));
});

test("A3.2.2.6 없어진 물체는 거짓, 게임 계속", () => {
  const { game, rt } = boot(project([
    L(B("ev.frame"), [sound("coin")], { conds: [B("if.exists", { tag: "용" })] }),
    L(B("ev.frame"), [sound("hit")], { conds: [B("if.distance", { tag: "용", n: 100 })] }),
    L(B("ev.frame"), [sound("jump")]),
  ]));
  rt.run(3);
  assert.deepEqual(sounds(game), ["jump", "jump", "jump"]);
});

test("A3.2.3.1 움직이기·점프 — 정한 만큼", () => {
  const { game, objects: [hero] } = boot(project([L(B("ev.start"), [B("do.move", { dx: 5, dy: -3 }), B("do.jump", { power: 300 })])]));
  assert.deepEqual([hero.x, hero.y], [5, -3]);
  assert.deepEqual(game.named("Actor.push")[0].args, [0, -300]);
});

test("A3.2.3.2 만들기·없애기 — 물체 수 +1, -1", () => {
  const { game, rt } = boot(project([
    L(B("ev.keydown", { key: "a" }), [B("do.make", { tag: "돌" })]),
    L(B("ev.keydown", { key: "b" }), [B("do.remove", { who: { tag: "돌" } })]),
  ]));
  game.press("a");
  rt.run(1);
  assert.equal(game.get("돌").length, 1);
  game.press("b");
  rt.run(1);
  assert.equal(game.get("돌").length, 0);
});

test("A3.2.3.3 소리·이펙트 — 이름의 것이 한 번", () => {
  const { game, rt } = boot(project([L(B("ev.start"), [sound("boom"), B("do.burst", { x: 1, y: 2 })])]));
  rt.run(10);
  assert.deepEqual(game.calls.map((c) => [c.name, c.args[0]]), [["sound", "boom"], ["burst", 1]]);
  const bad = project([L(B("ev.start"), [sound("뿅")])]);
  assert.equal(M.checkProject(bad, palette(bad))[0].message, "'뿅' 소리가 없어요 [고르기]");
});

test("A3.2.3.4 기다리기 — 1초 뒤에 다음 동작", () => {
  const { game, rt } = boot(project([L(B("ev.start"), [sound("coin"), B("do.wait", { time: 1 }), sound("jump")])]));
  rt.run(59);
  assert.deepEqual(sounds(game), ["coin"]);
  rt.run(1);
  assert.deepEqual(sounds(game), ["coin", "jump"]);
});

test("A3.2.3.5 장면을 바꾸면 남은 기다림 동작 실행 0", () => {
  const p = M.newProject({ scenes: ["처음", "끝"], boards: [sceneBoard([
    L(B("ev.start"), [B("do.wait", { time: 1 }), sound("jump")]),
    L(B("ev.after", { time: 0.5 }), [B("do.go", { scene: "끝" })]),
  ])] });
  const { game, rt } = boot(p);
  rt.run(120);
  assert.equal(rt.scene, "끝");
  assert.deepEqual(sounds(game), []);
});

test("A3.2.3.7 없앤 물체에 동작해도 게임이 안 멈춤", () => {
  const { game, rt } = boot(project([L(B("ev.start"), [B("do.remove"), B("do.move", { dx: 1 }), sound("coin")])]));
  rt.run(5);
  assert.equal(game.named("Actor.move").length, 0);
  assert.deepEqual(sounds(game), ["coin"]);
});

test("A3.2.4.1 열 장르 모두 블록 5개 이상", () => {
  assert.equal(GENRES.length, 10);
  for (const genre of GENRES) {
    const n = genreBlocks().filter((d) => d.genre === genre).length;
    assert.ok(n >= 5 && n <= 15, `${genre} ${n}`);
  }
});

test("A3.2.4.2 장르마다 핵심 규칙 하나가 블록만으로 통과", () => {
  for (const genre of GENRES) {
    const rule = RULES[genre];
    const p = genreProject(genre);
    assert.deepEqual(M.checkProject(p, palette(p)), [], genre);
    const { game, rt, objects } = boot(p, rule.actors);
    objects.slice(1).forEach((o) => game.touch(objects[0], o));
    rt.run(10);
    for (const [name, value] of Object.entries(rule.expect ?? {})) assert.deepEqual(rt.value(name), value, `${genre} ${name}`);
    assert.ok(!rt.log.some((e) => e.warn), `${genre} ${rt.log.find((e) => e.warn)?.text}`);
  }
  const puzzle = boot(genreProject("퍼즐"), []).rt;
  assert.equal(puzzle.value("판").length, 36);
  assert.ok(puzzle.value("맞춘_칸") >= 3);
});

test("A3.2.4.3 카드 게임엔 카드 블록만", () => {
  const p = M.newProject({ genre: "카드" });
  const pal = palette(p);
  const section = P.paletteSections(pal, p).find((s) => s.name === "장르 (카드)");
  assert.ok(section.blocks.length >= 5);
  assert.ok(section.blocks.every((d) => d.genre === "카드"));
  assert.ok(P.searchBlocks(pal, "콤보", { genre: "카드" }).results.every((d) => !d.genre || d.genre === "카드"));
  assert.equal(P.paletteSections(pal, M.newProject()).some((s) => s.name.startsWith("장르")), false);
});

test("A3.2.4.4 카드 뽑기 → 손의 카드 +n", () => {
  const p = genreProject("카드");
  p.boards = [sceneBoard([L(B("ev.keydown", { key: "d" }), [B("genre.card.draw", { n: 2 })])])];
  const { game, rt } = boot(p);
  game.press("d");
  rt.run(1);
  assert.equal(rt.value("손").length, 2);
  assert.equal(rt.value("덱").length, 1);
});

test("A3.2.4.5 체크포인트 — 저장한 자리로 돌아감", () => {
  let p = M.newProject({ genre: "플랫폼" });
  p = V.ensureGenreValues(p, palette(p), "genre.platform.checkpoint");
  p.boards = [player([
    L(B("ev.keydown", { key: "s" }), [B("genre.platform.checkpoint")]),
    L(B("ev.keydown", { key: "r" }), [B("genre.platform.return")]),
  ])];
  const { game, rt, objects: [hero] } = boot(p, [{ tag: "player", x: 100, y: 50 }]);
  game.press("s");
  rt.run(1);
  hero.x = 500;
  hero.y = 300;
  game.press("r");
  rt.run(1);
  assert.deepEqual([hero.x, hero.y], [100, 50]);
});

test("A3.2.4.6 틀이 없으면 빨간 표시와 안내, 게임 계속", () => {
  const p = M.newProject({ boards: [sceneBoard([L(B("ev.start"), [B("genre.card.draw")]), L(B("ev.start"), [sound("coin")])])] });
  assert.equal(M.checkProject(p, palette(p))[0].message, "이 블록은 카드 틀이 있어야 해요");
  assert.deepEqual(sounds(boot(p).game), ["coin"]);
});

const CODE = `
@블록("넉백 주기")
def 넉백(대상: 물체, 힘: float = 5):
    """맞은 물체를 밀어요."""
    pass
`;

test("A3.2.7.1 함수를 만들면 모음에 있음", () => {
  const { project: p } = M.createFunction(M.newProject(), { name: "다치게 하기", items: [] });
  assert.ok(palette(p).list.some((d) => d.mine && d.label === "다치게 하기"));
});

test("A3.2.7.2 코드 블록이 저장 2초 안에 나타남", () => {
  const begin = performance.now();
  const { blocks } = registerCode([], CODE);
  const { project: p } = M.createFunction(M.newProject(), { name: "넉백 주기", items: [] });
  const mine = palette(p, blocks).list.filter((d) => d.mine);
  assert.ok(performance.now() - begin < 2000);
  assert.deepEqual(mine.map((d) => d.label), ["넉백 주기", "넉백 주기 (코드)"]);
  assert.equal(mine[1].desc, "맞은 물체를 밀어요.");
});

test("A3.2.7.3 만든 곳 열기 — 함수 판 또는 코드 줄", () => {
  const { project: p, fn } = M.createFunction(M.newProject(), { name: "반짝", items: [] });
  const pal = palette(p, registerCode([], CODE, "player.py").blocks);
  assert.deepEqual(P.sourceOf(pal, `fn:${fn.id}`), { kind: "function", id: fn.id });
  assert.deepEqual(P.sourceOf(pal, "code:넉백"), { kind: "code", file: "player.py", line: 3 });
});

test("A3.2.7.4 오류 있는 코드 — 목록 그대로, 알림", () => {
  const { blocks } = registerCode([], CODE);
  const r = registerCode(blocks, `${CODE}\ndef 깨짐(:\n    pass\n`);
  assert.equal(r.blocks, blocks);
  assert.equal(r.message, "코드에 오류가 있어요");
});

test("A3.2.7.5 내 함수가 0개면 안내 글", () => {
  const p = M.newProject();
  assert.match(P.paletteSections(palette(p), p).find((s) => s.name === "내 함수").empty, /아직 내 함수가 없어요/);
});
