// 장르마다 핵심 규칙 하나를 블록만으로 다시 만든 것 — A3.2.4.2 와 A3.6.1.2 가 같이 써요.
import * as V from "../../../docs/apps/design/blocks-values.js";
import * as M from "../../../docs/apps/design/blocks-model.js";
import { B, L, palette, player, sceneBoard } from "./blocks-helpers.mjs";

const start = (actions, extra) => L(B("ev.start"), actions, extra);
const g = (name, args) => B(`genre.${name}`, args);
const hit = (other) => B("ev.collide", { other });

/** { 장르: { boards, actors, frames, read: [값 이름], expect: {값 이름: 값} } } */
export const RULES = {
  플랫폼: {
    boards: () => [player([L(hit("동전"), [g("platform.coin", { n: 10 })])])],
    actors: [{ tag: "player" }, { tag: "동전" }], read: ["점수"], expect: { 점수: 10 },
  },
  모험: {
    boards: () => [player([L(hit("열쇠"), [g("adventure.key")]),
      L(hit("문"), [g("adventure.door")], { conds: [g("adventure.hasKey")] })])],
    actors: [{ tag: "player" }, { tag: "열쇠" }, { tag: "문" }], read: ["열쇠"], expect: { 열쇠: 0 },
  },
  슈팅: {
    boards: () => [sceneBoard([start([g("shooter.wave")]), L(g("shooter.waved"), [g("shooter.ring", { count: 6 })])])],
    actors: [], read: ["물결"], expect: { 물결: 1 },
  },
  격투: {
    boards: () => [sceneBoard([start([g("fight.roundEnd")]), L(g("fight.ended"), [B("do.sound", { sound: "boom" })])])],
    actors: [], read: ["승"], expect: { 승: 1 },
  },
  로그라이크: {
    boards: () => [sceneBoard([start([g("rogue.room")]), L(g("rogue.roomed"), [g("rogue.spawn", { n: 3 }), g("rogue.offer")])])],
    actors: [], read: ["방", "보상"], expect: { 방: 1 },
  },
  퍼즐: {
    boards: () => [sceneBoard([start([g("puzzle.fill", { size: 36, kinds: 2 }), g("puzzle.match"), g("puzzle.drop")])])],
    actors: [], read: ["판", "맞춘_칸", "점수"],
  },
  카드: {
    boards: () => [sceneBoard([start([g("card.turnEnd")]),
      L(g("card.turnStarted"), [g("card.draw", { n: 2 }), g("card.spend", { n: 1 })])])],
    actors: [], values: { 덱: ["가", "나", "다"] }, read: ["손", "덱", "마나", "턴"],
    expect: { 손: ["가", "나"], 덱: ["다"], 마나: 2, 턴: 2 },
  },
  리듬: {
    boards: () => [sceneBoard([start([g("rhythm.judge", { diff: 0.01 })]),
      L(g("rhythm.judged"), [g("rhythm.combo")], { conds: [B("if.compare", { a: { expr: "판정" }, cmp: "=", b: "완벽" })] })])],
    actors: [], read: ["콤보", "점수", "판정"], expect: { 콤보: 1, 점수: 101, 판정: "완벽" },
  },
  노벨: {
    boards: () => [sceneBoard([start([g("novel.line", { name: "별", text: "안녕" }), g("novel.choose", { a: "간다", b: "안 간다" }),
      g("novel.pick", { index: 1 })]), L(g("novel.chosen"), [g("novel.like", { n: 2 })])])],
    actors: [], read: ["호감도", "고른_것"], expect: { 호감도: 2, 고른_것: ["간다"] },
  },
  경영: {
    boards: () => [sceneBoard([start([g("tycoon.customer")]),
      L(g("tycoon.came"), [g("tycoon.sell", { price: 100 })], { conds: [g("tycoon.stock")] })])],
    actors: [], read: ["돈", "재고", "손님_수"], expect: { 돈: 100, 재고: 4, 손님_수: 1 },
  },
};

export function genreProject(genre) {
  const rule = RULES[genre];
  let project = M.newProject({ genre });
  const boards = rule.boards();
  const pal = palette(project);
  const names = boards.flatMap((b) => M.allLines(b)).flatMap((l) => [l.event, ...l.conds, ...l.actions])
    .filter(Boolean).map((b) => b.name);
  for (const name of names) project = V.ensureGenreValues(project, pal, name);
  for (const [name, initial] of Object.entries(rule.values ?? {})) {
    project = { ...project, variables: project.variables.map((v) => (v.name === name ? { ...v, initial } : v)) };
  }
  // 식에 쓴 값 이름이 이제 있으니 그대로 저장 꼴로 읽혀요.
  return { ...project, boards };
}
