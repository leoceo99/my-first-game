// A1.1 문서 편집 — 잎 하나 = 시험 하나. 시험 이름 앞의 번호가 잎 번호예요.
// 나뭇가지: design/plan/branches/A-design/A1.1.md
// 화면이 있어야 하는 잎(그림 끌어 놓기, 도식 그리기, 끌기 화면 등)은 화면을 만든 뒤 브라우저 시험으로 따로 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../../docs/apps/design/doc-model.js";

const doc = (...specs) => ({
  id: "d", title: "t",
  blocks: specs.map(([type, text = "", extra = {}]) => M.block(type, text, extra)),
});
const types = (d) => d.blocks.map((b) => b.type);

// ── A1.1.1 글 블록
test("A1.1.1.1 빈 문서에 문단 하나", () => {
  const d = M.newDoc();
  assert.equal(d.blocks.length, 1);
  assert.equal(d.blocks[0].type, "paragraph");
});

test("A1.1.1.2 Enter로 같은 종류", () => {
  const r = M.pressEnter(doc(["bullet", "지붕"]), 0, 2);
  assert.deepEqual(types(r.doc), ["bullet", "bullet"]);
  assert.equal(r.focus, 1);
});

test("A1.1.1.2 제목에서 Enter → 다음은 문단", () => {
  const r = M.pressEnter(doc(["h1", "고양이 배달부"]), 0, 7);
  assert.deepEqual(types(r.doc), ["h1", "paragraph"]);
});

test("A1.1.1.3 빈 항목 Enter로 목록 끝", () => {
  const r = M.pressEnter(doc(["bullet", "a"], ["bullet", ""]), 1, 0);
  assert.deepEqual(types(r.doc), ["bullet", "paragraph"]);
});

test("A1.1.1.4 Backspace 되돌리기·합치기", () => {
  let d = doc(["paragraph", "앞"], ["h2", "뒤"]);
  d = M.backspaceAtStart(d, 1).doc;
  assert.deepEqual(types(d), ["paragraph", "paragraph"]);
  const r = M.backspaceAtStart(d, 1);
  assert.equal(r.doc.blocks.length, 1);
  assert.equal(r.doc.blocks[0].text, "앞뒤");
  assert.equal(r.caret, 1);
});

test("A1.1.1.5 들여쓰기 한계", () => {
  let d = doc(["bullet", "x"]);
  for (let i = 0; i < 3; i++) d = M.indent(d, 0, 1).doc;
  assert.equal(d.blocks[0].level, 3); // 4단계
  const r = M.indent(d, 0, 1);
  assert.equal(r.doc.blocks[0].level, 3);
  assert.equal(r.bumped, true);
});

test("A1.1.1.6 바꾸기 목록 — 글은 같고 종류만", () => {
  const d = M.changeType(doc(["paragraph", "첫 지도"]), 0, "check");
  assert.equal(d.blocks[0].type, "check");
  assert.equal(d.blocks[0].text, "첫 지도");
});

test("A1.1.1.7 체크 켜고 끄기", () => {
  const d0 = doc(["check", "a"]);
  const d2 = M.toggleCheck(M.toggleCheck(d0, 0), 0);
  assert.equal(d2.blocks[0].checked, false);
  assert.equal(M.toggleCheck(d0, 0).blocks[0].checked, true);
});

test("A1.1.1 예외: 구분선 Enter → 아래 새 문단, 코드 안 Enter는 줄바꿈", () => {
  assert.deepEqual(types(M.pressEnter(doc(["divider"]), 0, 0).doc), ["divider", "paragraph"]);
  const c = M.pressEnter(doc(["code", "a"]), 0, 1);
  assert.deepEqual(types(c.doc), ["code"]);
  assert.equal(c.doc.blocks[0].text, "a\n");
  const out = M.pressEnter(c.doc, 0, 2);
  assert.deepEqual(types(out.doc), ["code", "paragraph"]);
  assert.equal(out.doc.blocks[0].text, "a");
});

// ── A1.1.2 쉬운 쓰기
test("A1.1.2.1 기호 9개 바꿈", () => {
  const cases = { "# a": "h1", "## a": "h2", "### a": "h3", "- a": "bullet", "1. a": "number",
    "[] a": "check", "> a": "quote", "```": "code", "---": "divider" };
  for (const [text, type] of Object.entries(cases)) {
    const r = M.applyShortcut(doc(["paragraph", text]), 0);
    assert.equal(r.doc.blocks[0].type, type, text);
  }
});

test("A1.1.2.2 바꿈 되돌리기", () => {
  const r = M.applyShortcut(doc(["paragraph", "# "]), 0);
  assert.equal(r.changed, true);
  assert.equal(r.undo.blocks[0].type, "paragraph");
  assert.equal(r.undo.blocks[0].text, "# ");
});

test("A1.1.2.3 줄 가운데 기호 무시", () => {
  const r = M.applyShortcut(doc(["paragraph", "색 #ff0"]), 0);
  assert.equal(r.changed, false);
});

test("A1.1.2.4 코드 블록 안 무시", () => {
  const r = M.applyShortcut(doc(["code", "- 항목"]), 0);
  assert.equal(r.changed, false);
  assert.equal(r.doc.blocks[0].type, "code");
});

test("A1.1.2.5 글 꼴 — 굵게·기울임·코드, 닫히지 않으면 글자", () => {
  assert.deepEqual(M.parseInline("a **b** *c* `d`"), [
    { text: "a " }, { text: "b", bold: true }, { text: " " }, { text: "c", italic: true },
    { text: " " }, { text: "d", code: true },
  ]);
  assert.deepEqual(M.parseInline("**열림"), [{ text: "**열림" }]);
});

test("A1.1.2.6 설정으로 끄기", () => {
  const r = M.applyShortcut(doc(["paragraph", "# a"]), 0, { enabled: false });
  assert.equal(r.changed, false);
});

// ── A1.1.3 표
test("A1.1.3.1 기호 줄로 표", () => {
  const t = M.tableFromPipeLine("|a|b|");
  assert.deepEqual(t.table.cells, [["a", "b"]]);
  assert.equal(M.tableFromPipeLine("a|b"), null);
});

test("A1.1.3.2 Tab으로 새 줄", () => {
  const r = M.tabNext(M.tableBlock(3, 3), 2, 2);
  assert.equal(r.block.table.cells.length, 4);
  assert.deepEqual([r.row, r.col], [3, 0]);
});

test("A1.1.3.3 줄·칸 넣기·빼기", () => {
  let b = M.tableBlock(3, 3);
  b = M.addRow(b, 1).block;
  b = M.addCol(b, 0).block;
  assert.deepEqual([b.table.cells.length, b.table.cells[0].length], [4, 4]);
  b = M.removeRow(b, 0).block;
  b = M.removeCol(b, 0).block;
  assert.deepEqual([b.table.cells.length, b.table.cells[0].length], [3, 3]);
  const one = M.tableBlock(1, 1);
  assert.equal(M.removeRow(one, 0).reason, "last");
});

test("A1.1.3.4 넓이 끌기 최소 40px", () => {
  const b = M.setColWidth(M.tableBlock(1, 2), 0, 20);
  assert.equal(b.table.widths[0], 40);
});

test("A1.1.3.5 50줄 한계 안내", () => {
  const b = M.tableBlock(50, 2);
  const r = M.addRow(b);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "too-big");
});

test("A1.1.3.6 붙여 넣기 — 줄·칸 그대로, 12칸 넘으면 자름", () => {
  const r = M.tableFromPaste("a\tb\tc\td\n1\t2\t3\t4\n5\t6\t7\t8\n");
  assert.deepEqual([r.block.table.cells.length, r.block.table.cells[0].length], [3, 4]);
  assert.equal(r.cut, false);
  const wide = M.tableFromPaste(Array.from({ length: 14 }, (_, i) => i).join("\t"));
  assert.equal(wide.block.table.cells[0].length, 12);
  assert.equal(wide.cut, true);
});

// ── A1.1.5 넣기 목록
test("A1.1.5.1 줄 앞 / 로 열기", () => {
  assert.equal(M.canOpenInsert("paragraph", ""), true);
  assert.equal(M.canOpenInsert("paragraph", "글 "), true);
});

test("A1.1.5.2 낱말 속 / 무시, 코드 안 무시", () => {
  assert.equal(M.canOpenInsert("paragraph", "1"), false);
  assert.equal(M.canOpenInsert("code", ""), false);
});

test("A1.1.5.3 초성 거르기", () => {
  assert.equal(M.filterInsert("ㅍ").all[0].key, "table");
  assert.equal(M.filterInsert("table").all[0].key, "table");
});

test("A1.1.5.4 항목 15개, 20자 넘으면 닫힘", () => {
  assert.equal(M.INSERT_ITEMS.length, 15);
  assert.equal(M.filterInsert("가".repeat(21)), null);
});

test("A1.1.5.6 최근 위로", () => {
  const recent = M.rememberRecent([], "diagram");
  const r = M.filterInsert("", recent);
  assert.equal(r.recent[0].key, "diagram");
  assert.ok(!r.all.some((it) => it.key === "diagram"));
});

// ── A1.1.6 블록 옮기기
test("A1.1.6.1 Alt+화살표 옮기기", () => {
  const d = doc(["paragraph", "1"], ["paragraph", "2"], ["paragraph", "3"]);
  const r = M.moveBlocks(d, 1, 1, -1);
  assert.deepEqual(r.doc.blocks.map((b) => b.text), ["2", "1", "3"]);
  assert.equal(M.moveBlocks(d, 0, 0, -1).doc, d); // 맨 위는 그대로
});

test("A1.1.6.2 여러 블록 함께", () => {
  const d = doc(["paragraph", "1"], ["paragraph", "2"], ["paragraph", "3"]);
  const r = M.moveBlocks(d, 0, 1, 1);
  assert.deepEqual(r.doc.blocks.map((b) => b.text), ["3", "1", "2"]);
});

test("A1.1.6.3 끌어 옮기기", () => {
  const d = doc(["paragraph", "1"], ["paragraph", "2"], ["paragraph", "3"], ["paragraph", "4"]);
  assert.deepEqual(M.dropBlocks(d, 0, 0, 3).blocks.map((b) => b.text), ["2", "3", "1", "4"]);
  assert.deepEqual(M.dropBlocks(d, 3, 3, 0).blocks.map((b) => b.text), ["4", "1", "2", "3"]);
});

test("A1.1.6.4 접기 범위", () => {
  const d = doc(["h1", "시스템"], ["paragraph"], ["h2", "전투"], ["paragraph"], ["h1", "인물"], ["paragraph"]);
  assert.deepEqual(M.foldRange(d, 0), [1, 3]);
  assert.deepEqual(M.foldRange(d, 2), [3, 3]);
  assert.deepEqual(M.visibleIndexes(d, [d.blocks[0].id]), [0, 4, 5]);
});

test("A1.1.6.5 접힌 채 옮기기 — 범위째 옮김", () => {
  const d = doc(["paragraph", "앞"], ["h1", "제목"], ["paragraph", "속"]);
  const [s, e] = M.foldRange(d, 1);
  const r = M.moveBlocks(d, 1, e, -1);
  assert.deepEqual(r.doc.blocks.map((b) => b.text), ["제목", "속", "앞"]);
  assert.equal(s, 2);
});

test("A1.1.6.6 찾기로 펴기", () => {
  const d = doc(["h1", "제목"], ["paragraph", "숨은 글"]);
  const folded = [d.blocks[0].id];
  assert.deepEqual(M.unfoldFor(d, folded, 1), []);
});

// ── A1.1.7 내보내기
test("A1.1.7.1 마크다운 블록 짝", () => {
  const d = doc(["h1", "제목"], ["bullet", "점"], ["number", "하나"], ["number", "둘"],
    ["check", "할 일", { checked: true }], ["quote", "말"], ["code", "x = 1"], ["divider"], ["paragraph", "끝"]);
  const md = M.toMarkdown(d);
  for (const line of ["# 제목", "- 점", "1. 하나", "2. 둘", "- [x] 할 일", "> 말", "```", "x = 1", "---", "끝"]) {
    assert.ok(md.split("\n").includes(line), line);
  }
});

test("A1.1.7.2 조각 굳히기", () => {
  const d = doc(["paragraph", "체력 [[번개.체력]]"]);
  assert.match(M.toMarkdown(d, { resolve: (r) => (r === "번개.체력" ? 120 : undefined) }), /체력 120/);
});

test("A1.1.7.3 그림 옆 폴더", () => {
  const d = doc(["figure", "", { figure: { file: "a.png", alt: "지붕" } }]);
  assert.match(M.toMarkdown(d, { figureDir: "기획_그림" }), /!\[지붕\]\(기획_그림\/a\.png\)/);
});

test("A1.1.7.5 끊긴 조각 — 멈추지 않고 (지워진 값)", () => {
  const md = M.toMarkdown(doc(["paragraph", "[[없는.칸]]"]));
  assert.match(md, /\(지워진 값\)/);
});

test("A1.1.7 표 → 마크다운 표", () => {
  const t = M.tableBlock(2, 2);
  t.table.cells = [["영웅", "체력"], ["번개", "200"]];
  const md = M.toMarkdown({ id: "d", title: "", blocks: [t] });
  assert.match(md, /\| 영웅 \| 체력 \|\n\|---\|---\|\n\| 번개 \| 200 \|/);
});

// ── 나무 ⑤ 정한 값
test("A1.1 문서 5만 자 한계", () => {
  const d = doc(["paragraph", "가".repeat(50001)]);
  assert.equal(M.isTooLong(d), true);
  assert.equal(M.isTooLong(doc(["paragraph", "가".repeat(50000)])), false);
});
