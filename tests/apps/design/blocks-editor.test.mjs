// A3.1 블록 편집기 — 잎 하나 = 시험 하나. 화면이 필요한 잎(A3.1.1.7 60 FPS)은 화면을 만든 뒤에 해요.
// 나뭇가지: design/plan/branches/A-design/A3.1.md
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../../docs/apps/design/blocks-model.js";
import * as V from "../../../docs/apps/design/blocks-values.js";
import * as Ed from "../../../docs/apps/design/blocks-editor.js";
import { searchBlocks, paletteSections } from "../../../docs/apps/design/blocks-palette.js";
import { B, L, E, withValues, player, sceneBoard, boot, palette, generate } from "./blocks-helpers.mjs";

const counter = () => withValues([{ name: "점수" }, { name: "목숨", initial: 1 }]);
const sound = (name) => B("do.sound", { sound: name });
const soundsOf = (game) => game.named("sound").map((c) => c.args[0]);

test("A3.1.1.1 Enter → 줄 +1", () => {
  const board = player([L(B("ev.start"), [sound("coin")])]);
  const r = M.addLine(board, board.items[0].id);
  assert.equal(M.lineCount(r.board), 2);
  assert.equal(M.lineCount(board), 1);
  assert.equal(r.board.items[1].id, r.focus);
});

test("A3.1.1.2 둘째 사건을 놓으면 첫 사건과 바뀜", () => {
  let board = player([L(B("ev.start"))]);
  board = M.setEvent(board, board.items[0].id, B("ev.tap")).board;
  assert.equal(board.items[0].event.name, "ev.tap");
});

test("A3.1.1.3 위 동작이 먼저 실행", () => {
  const [p] = counter();
  p.boards = [player([L(B("ev.start"), [sound("coin"), sound("jump"), sound("hit")])])];
  assert.deepEqual(soundsOf(boot(p).game), ["coin", "jump", "hit"]);
});

test("A3.1.1.4 그리고·또는 — 두 방식의 실행 결과가 맞음", () => {
  const [p, v] = counter();
  const conds = () => [B("if.compare", { a: v.점수, cmp: "=", b: 0 }), B("if.compare", { a: v.목숨, cmp: "=", b: 0 })];
  p.boards = [player([
    L(B("ev.start"), [sound("coin")], { conds: conds(), join: "and" }),
    L(B("ev.start"), [sound("jump")], { conds: conds(), join: "or" }),
  ])];
  assert.deepEqual(soundsOf(boot(p).game), ["jump"]);
});

test("A3.1.1.5 빈칸 줄 건너뜀 — 게임이 안 멈추고 기록 1줄", () => {
  const [p] = counter();
  p.boards = [player([L(B("ev.frame"), [B("do.sound")]), L(B("ev.frame"), [sound("coin")])])];
  const { game, rt } = boot(p);
  rt.run(10);
  assert.equal(soundsOf(game).length, 10);
  assert.deepEqual(rt.log.map((e) => e.text), ["⚠ 빈칸이라 건너뜀"]);
});

test("A3.1.1.6 끈 줄은 실행 안 됨", () => {
  const [p] = counter();
  let board = player([L(B("ev.frame"), [sound("coin")])]);
  board = M.toggleOn(board, board.items[0].id);
  p.boards = [board];
  const { game, rt } = boot(p);
  rt.run(5);
  assert.deepEqual(soundsOf(game), []);
});

test("A3.1.1 ⑥ 한 판 500줄까지", () => {
  const board = player(Array.from({ length: 500 }, () => M.newLine()));
  const r = M.addLine(board);
  assert.equal(M.lineCount(r.board), 500);
  assert.equal(r.message, "줄이 500개예요. 판을 나눠 보세요");
});

test("A3.1.2.1 Tab 들여쓰기 — 위 줄의 하위 목록에 들어감", () => {
  const a = L(B("ev.start")), b = M.newLine();
  const board = M.indentItem(player([a, b]), b.id).board;
  assert.equal(board.items.length, 1);
  assert.equal(board.items[0].children[0].id, b.id);
  assert.equal(M.outdentItem(board, b.id).board.items.length, 2);
  assert.equal(M.indentItem(player([a, b]), a.id).board.items.length, 2);
});

test("A3.1.2.2 위가 거짓이면 하위 실행 0", () => {
  const [p, v] = counter();
  p.boards = [player([L(B("ev.frame"), [sound("coin")], {
    conds: [B("if.compare", { a: v.점수, cmp: ">", b: 5 })],
    children: [M.newLine({ actions: [sound("jump")] })],
  })])];
  const { game, rt } = boot(p);
  rt.run(3);
  assert.deepEqual(soundsOf(game), []);
});

test("A3.1.2.3 바뀐 값 반영 — 목숨 1→0 뒤 '= 0' 하위 줄 실행", () => {
  const [p, v] = counter();
  p.boards = [player([L(B("ev.start"), [B("do.sub", { value: v.목숨 })], {
    children: [M.newLine({ conds: [B("if.compare", { a: v.목숨, cmp: "=", b: 0 })], actions: [sound("boom")] })],
  })])];
  assert.deepEqual(soundsOf(boot(p).game), ["boom"]);
});

test("A3.1.2.4 사건 줄은 Tab 해도 그대로, 안내", () => {
  const board = player([L(B("ev.start")), L(B("ev.tap"))]);
  const r = M.indentItem(board, board.items[1].id);
  assert.equal(r.board, board);
  assert.equal(r.message, "사건은 맨 바깥 줄에만 둘 수 있어요");
});

test("A3.1.2.5 깊이 5 — 6단계는 안 됨", () => {
  const lines = Array.from({ length: 6 }, () => M.newLine());
  let board = player(lines), message;
  for (let i = 1; i < 6; i++) {
    for (let d = 0; d < i; d++) ({ board, message = message } = M.indentItem(board, lines[i].id));
  }
  let depth = 0;
  M.eachItem(board.items, (x, c) => { depth = Math.max(depth, c.depth); });
  assert.equal(depth, 5);
  assert.equal(message, "5단계까지예요");
});

test("A3.1.2.6 접어도 실행은 같음", () => {
  const [p] = counter();
  const top = L(B("ev.start"), [sound("coin")], { children: [M.newLine({ actions: [sound("jump")] })] });
  p.boards = [player([top])];
  assert.equal(M.visibleItems(p.boards[0]).length, 2);
  assert.equal(M.visibleItems(p.boards[0], new Set([top.id])).length, 1);
  assert.equal(M.childCountText(top), "하위 줄 1");
  assert.deepEqual(soundsOf(boot(p).game), ["coin", "jump"]);
});

const pal = () => palette(M.newProject());

test("A3.1.3.1 '닿' → '닿았을 때'가 첫 줄", () => {
  assert.equal(searchBlocks(pal(), "닿", { side: "left" }).results[0].label, "닿았을 때");
  assert.ok(searchBlocks(pal(), "타이머", { side: "left" }).results.length >= 2);
  assert.match(searchBlocks(pal(), "없는블록zz").message, /이런 블록이 없어요/);
  assert.ok(searchBlocks(pal(), "").results.length <= 8);
});

test("A3.1.3.2 초성 'ㄷㅇ'으로 찾힘", () => {
  assert.ok(searchBlocks(pal(), "ㄷㅇ", { side: "left" }).results.some((d) => d.label === "닿았을 때"));
  assert.equal(searchBlocks(pal(), "jump", { side: "right" }).results[0].name, "do.jump");
  assert.equal(searchBlocks(pal(), "", { side: "right", recent: ["do.remove"] }).results[0].name, "do.remove");
});

test("A3.1.3.3 끌어 놓은 자리에 블록", () => {
  const board = player([]);
  const r = Ed.dropBlock(pal(), board, { lineId: null, column: "action" }, "do.restart");
  assert.equal(r.ok, true);
  assert.equal(r.board.items[0].actions[0].name, "do.restart");
  const again = Ed.dropBlock(pal(), r.board, { lineId: r.lineId, column: "action", index: 0 }, "do.clear");
  assert.deepEqual(again.board.items[0].actions.map((b) => b.name), ["do.clear", "do.restart"]);
});

test("A3.1.3.4 동작을 조건 칸에 못 놓음", () => {
  const board = player([M.newLine()]);
  const r = Ed.dropBlock(pal(), board, { lineId: board.items[0].id, column: "condition" }, "do.restart");
  assert.equal(r.ok, false);
  assert.equal(r.board, board);
});

test("A3.1.3.5 넣으면 첫 빈칸이 골라짐", () => {
  const board = player([M.newLine()]);
  const r = Ed.dropBlock(pal(), board, { lineId: board.items[0].id, column: "event" }, "ev.collide");
  assert.equal(r.slot, "other");
  assert.equal(Ed.nextEmptySlot(pal(), r.block, "other"), "who");
});

test("A3.1.3.6 마우스 없이 줄·하위 줄·설정까지", () => {
  const [p] = counter();
  let s = Ed.createEditor(p, palette(p), player([]));
  const type = (text) => { s = Ed.applyKey(s, { text }); };
  const press = (...keys) => keys.forEach((k) => { s = Ed.applyKey(s, k); });
  type("닿았"); press("Enter"); type("가시"); press("Enter");
  press("ArrowRight"); type("값 빼기"); press("Enter"); type("목숨"); press("Tab"); type("1"); press("Enter");
  press("Enter", "Tab", "ArrowRight"); type("소리"); press("Enter"); type("hit"); press("Enter");
  const [line] = s.board.items;
  assert.equal(line.event.args.other, "가시");
  assert.equal(line.actions[0].args.n, 1);
  assert.equal(line.children[0].actions[0].args.sound, "hit");
  assert.deepEqual(M.lineProblems(p, palette(p), s.board, line), []);
  press("Ctrl+z");
  assert.equal(s.board.items[0].children[0].actions[0].args.sound, undefined);
});

test("A3.1.4.1 고른 물체에만 반응", () => {
  const [p] = counter();
  p.boards = [player([L(B("ev.collide", { other: "가시" }), [sound("hit")])])];
  const { game, rt, objects: [hero, spike, coin] } = boot(p, [{ tag: "player" }, { tag: "가시" }, { tag: "동전" }]);
  game.touch(hero, coin);
  rt.run(3);
  assert.equal(soundsOf(game).length, 0);
  game.touch(hero, spike);
  rt.run(3);
  assert.equal(soundsOf(game).length, 1);
});

test("A3.1.4.2 '7*2' → 14만큼", () => {
  const [p, v] = counter();
  const board = player([L(B("ev.start"), [B("do.add", { value: v.점수 })])]);
  const block = board.items[0].actions[0];
  p.boards = [V.setSlot(p, palette(p), board, block.id, "n", "7*2").board];
  assert.equal(boot(p).rt.value("점수"), 14);
});

test("A3.1.4.3 숫자 칸에 글 → 빨간 점선(문제)", () => {
  const [p, v] = counter();
  const board = player([L(B("ev.start"), [B("do.add", { value: v.점수 })])]);
  const r = V.setSlot(p, palette(p), board, board.items[0].actions[0].id, "n", "많이");
  assert.equal(r.message, "숫자 칸이에요. 글은 넣을 수 없어요");
  const problems = M.lineProblems(p, palette(p), r.board, r.board.items[0]);
  assert.deepEqual(problems.map((x) => [x.code, x.slot]), [["type", "n"]]);
});

test("A3.1.4.4 닿은 그 물체(상대)에만 동작", () => {
  const [p] = counter();
  p.boards = [player([L(B("ev.collide", { other: "동전" }), [B("do.remove", { who: "other" })])])];
  const { game, rt, objects: [hero, a, b] } = boot(p, [{ tag: "player" }, { tag: "동전" }, { tag: "동전" }]);
  game.touch(hero, b);
  rt.run(1);
  assert.deepEqual([hero.alive, a.alive, b.alive], [true, true, false]);
  const bad = player([L(B("ev.start"), [B("do.remove", { who: "other" })])]);
  assert.equal(M.lineProblems(p, palette(p), bad, bad.items[0])[0].message, "이 사건에는 '상대'가 없어요");
});

test("A3.1.4.5 단추로 값을 만들면 빨강이 풀림", () => {
  const [p, v] = counter();
  let board = player([L(B("ev.start"), [B("do.add", { value: v.점수 })])]);
  board = V.setSlot(p, palette(p), board, board.items[0].actions[0].id, "n", "보너스 * 2").board;
  const project = { ...p, boards: [board] };
  assert.equal(M.checkProject(project, palette(project))[0].code, "missing");
  const made = V.createMissingValue(project, "보너스", { initial: 5 }).project;
  assert.deepEqual(M.checkProject(made, palette(made)), []);
  assert.equal(boot(made).rt.value("점수"), 10);
});

test("A3.1.4.6 60프레임 = 1초", () => {
  const [p] = counter();
  const board = player([L(B("ev.every"), [sound("coin")]), L(B("ev.every", { time: 1 }), [sound("jump")])]);
  p.boards = [V.setSlot(p, palette(p), board, board.items[0].event.id, "time", "60프레임").board];
  const { game, rt } = boot(p);
  rt.run(59);
  assert.equal(soundsOf(game).length, 0);
  rt.run(1);
  assert.deepEqual(soundsOf(game), ["coin", "jump"]);
});

const three = () => player([L(B("ev.start"), [sound("coin")]), L(B("ev.start"), [sound("jump")]), L(B("ev.start"), [sound("hit")])]);
const grouped = (board) => M.groupItems(board, board.items.slice(0, 2).map((x) => x.id), "목숨 규칙");

test("A3.1.5.1 묶기·풀기 — 줄 차례·내용 그대로", () => {
  const board = three();
  const r = grouped(board);
  assert.equal(r.board.items[0].kind, "group");
  assert.deepEqual(M.ungroup(r.board, r.focus), board);
  assert.equal(grouped({ ...r.board, items: [...r.board.items, ...three().items] }).board.items[0].kind, "group");
});

test("A3.1.5.2 끈 묶음의 줄 실행 0", () => {
  const [p] = counter();
  const r = grouped(three());
  p.boards = [M.toggleOn(r.board, r.focus)];
  assert.deepEqual(soundsOf(boot(p).game), ["hit"]);
});

test("A3.1.5.3 게임 중 동작으로 켜면 바로 움직임", () => {
  const [p] = counter();
  const r = grouped(player([L(B("ev.frame"), [sound("coin")]), M.newLine({ event: B("ev.frame"), actions: [sound("jump")] }),
    L(B("ev.keydown", { key: "g" }), [B("do.group", { group: "목숨 규칙", on: true })])]));
  p.boards = [M.toggleOn(r.board, r.focus)];
  const { game, rt } = boot(p);
  rt.run(2);
  assert.equal(game.calls.length, 0);
  game.press("g");
  rt.run(1);
  rt.run(1);
  assert.deepEqual(soundsOf(game), ["coin", "jump"]);
});

test("A3.1.5.4 접으면 줄 수 표시가 맞음", () => {
  const r = grouped(three());
  const group = r.board.items[0];
  assert.equal(M.groupHead(group, true), "목숨 규칙 (2줄)");
  assert.equal(M.visibleItems(r.board, new Set([group.id])).length, 2);
});

test("A3.1.5.5 다시 열어도 이름·켜짐이 남음", () => {
  const r = grouped(three());
  const saved = JSON.parse(JSON.stringify(M.toggleOn(r.board, r.focus)));
  assert.deepEqual([saved.items[0].name, saved.items[0].on], ["목숨 규칙", false]);
});

const hurt = () => {
  let [p] = withValues([{ name: "남은" }, { name: "체력", initial: 100, scope: "object" }]);
  const body = [M.newLine({ actions: [B("do.sub", { value: p.variables[1] && { value: p.variables[1].id, of: "누구" } })] })];
  const params = [{ name: "누구", kind: "object" }, { name: "얼마", kind: "number" }];
  body[0].actions[0].args.n = { expr: "얼마" };
  body.push(M.newLine({ actions: [B("do.return", { value: { expr: `누구.#${p.variables[1].id}` } })] }));
  const made = M.createFunction(p, { name: "다치게 하기", params, returns: "number", items: body });
  p = made.project;
  const call = B(`fn:${made.fn.id}`, { 누구: "self", 얼마: 10, into: { value: p.variables[0].id, of: null } });
  p.boards = [player([L(B("ev.start"), [call])])];
  return { p, fn: made.fn };
};

test("A3.1.6.1 만들고 부르면 줄이 실행", () => {
  const [p] = counter();
  const { project, fn } = M.createFunction(p, { name: "반짝", items: [M.newLine({ actions: [sound("powerup")] })] });
  project.boards = [player([L(B("ev.start"), [B(`fn:${fn.id}`)])])];
  assert.deepEqual(soundsOf(boot(project).game), ["powerup"]);
  assert.equal(M.createFunction(p, { name: "나쁨", items: [L(B("ev.start"))] }).message, "함수 안에는 사건 줄을 둘 수 없어요");
});

test("A3.1.6.2 10을 넣으면 체력 10 감소", () => {
  const { p } = hurt();
  const { rt, objects: [hero] } = boot(p);
  assert.equal(rt.value("체력", hero), 90);
});

test("A3.1.6.3 결과 값이 남은 체력", () => {
  assert.equal(boot(hurt().p).rt.value("남은"), 90);
});

test("A3.1.6.4 모음 '내 함수'에 이름", () => {
  const { p } = hurt();
  const mine = paletteSections(palette(p), p).find((s) => s.name === "내 함수");
  assert.deepEqual(mine.blocks.map((d) => d.label), ["다치게 하기"]);
});

test("A3.1.6.5 끝없는 부르기 — 게임이 안 멈추고 알림", () => {
  const [p] = counter();
  const { project, fn } = M.createFunction(p, { name: "빙글", items: [] });
  project.functions[0].items = [M.newLine({ actions: [B(`fn:${fn.id}`)] })];
  project.boards = [player([L(B("ev.start"), [B(`fn:${fn.id}`)]), L(B("ev.start"), [sound("coin")])])];
  const { game, rt } = boot(project);
  assert.deepEqual(soundsOf(game), ["coin"]);
  assert.ok(rt.log.some((e) => e.text.includes("함수가 끝없이 자기를 부르고 있어요")));
  assert.equal(M.checkProject(project, palette(project))[0].code, "cycle");
});

test("A3.1.6.6 지우면 부르던 곳이 빨강, 게임은 돎", () => {
  const { p, fn } = hurt();
  assert.equal(M.functionUses(p, fn.id).length, 1);
  assert.match(M.setParams(p, fn.id, [{ name: "얼마", kind: "number" }]).message, /1곳/);
  const gone = M.deleteFunction(p, fn.id);
  assert.equal(M.checkProject(gone, palette(gone))[0].message, "지운 함수예요");
  gone.boards[0].items.push(L(B("ev.start"), [sound("coin")]));
  assert.deepEqual(soundsOf(boot(gone).game), ["coin"]);
});

test("A3.1.7.1 // 로 메모 줄 1개", () => {
  const board = player([M.newLine()]);
  const r = M.typeInEmptyLine(board, board.items[0].id, "// 가시에 닿으면 처음으로");
  assert.deepEqual(r.board.items.map((x) => [x.kind, x.text]), [["memo", "가시에 닿으면 처음으로"]]);
});

test("A3.1.7.2 메모를 넣어도 결과 같음", () => {
  const [p] = counter();
  p.boards = [three()];
  const before = soundsOf(boot(p).game);
  p.boards[0].items.splice(1, 0, M.newMemo("설명"));
  assert.deepEqual(soundsOf(boot(p).game), before);
});

test("A3.1.7.3 메모는 번호를 안 셈", () => {
  const board = three();
  const last = board.items[2].id;
  board.items.splice(0, 0, M.newMemo("설명"));
  assert.equal(M.lineNumbers(board).get(last), 3);
});

test("A3.1.7.4 파이썬에 # 설명 줄", () => {
  const [p] = counter();
  p.boards = [sceneBoard([M.newMemo("가시 규칙"), L(B("ev.start"), [sound("coin")])])];
  assert.match(generate(p).code, /# 가시 규칙/);
});

test("A3.1.7.5 빈 메모는 나가면 지워짐", () => {
  const board = player([M.newMemo("")]);
  assert.equal(M.leaveMemo(board, board.items[0].id).items.length, 0);
});

test("A3.1 ⑧ 모르는 블록·남는 칸·없는 물체·동작 없음", () => {
  const p = M.newProject({ objects: ["player"] });
  p.boards = [player([
    L(B("ev.start"), [B("do.fly")]), L(B("ev.start"), [B("do.restart", { extra: 1 })]),
    L(B("ev.collide", { other: "용" }), [B("do.restart")]), L(B("ev.start")),
  ])];
  assert.deepEqual(M.checkProject(p, palette(p)).map((x) => [x.number, x.code]),
    [[1, "unknown"], [2, "count"], [3, "object"], [4, "noAction"]]);
  assert.doesNotThrow(() => boot(p).rt.run(3));
  assert.ok(E(p, "1 + 2"));
});
