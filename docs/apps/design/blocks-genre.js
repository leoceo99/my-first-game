// 기획실 A3.2.4 장르 블록 — 1차 장르 열 개의 "묶음 블록 정의". 모두 기본 블록(명령·값)으로 풀려요.
// 나뭇가지: design/plan/branches/A-design/A3.2.md(A3.2.4)
// expand(args) 가 돌려주는 기본 블록의 값 이름({ valueName })과 식({ formula })은 lowerBlock 이 id 로 바꿔요.
// values = 이 블록이 쓰는 값(블록을 처음 넣을 때 ensureGenreValues 가 만들어요).

export const GENRES = ["플랫폼", "모험", "슈팅", "격투", "로그라이크", "퍼즐", "카드", "리듬", "노벨", "경영"];

const S = (name, label, kind, fallback) =>
  (fallback === undefined ? { name, label, kind, required: true } : { name, label, kind, required: false, default: fallback });
const V = (name, of = null) => ({ valueName: name, of });
const E = (formula) => ({ formula });
const B = (name, args = {}) => ({ name, args });
const num = (name, initial = 0, scope = "game") => ({ name, type: "int", initial, scope });
const list = (name, initial = []) => ({ name, type: "list", initial, scope: "game" });
const text = (name, initial = "") => ({ name, type: "text", initial, scope: "game" });

const make = (genre, category, id, label, slots, values, expand) => ({
  genre, category, name: `genre.${id}`, label, slots, values, expand, op: "bundle",
  uses: [], aliases: [genre], desc: `${label} (${genre})`,
});
const action = (genre, id, label, slots, values, expand) => make(genre, "action", id, label, slots, values, expand);
const condition = (genre, id, label, slots, values, expand) => make(genre, "condition", id, label, slots, values, expand);
/** 장르 사건은 "신호 받음"으로 풀려요. */
const event = (genre, id, label, signal) =>
  ({ ...make(genre, "event", id, label, [], [], () => [B("ev.signal", { signal })]) });
const signal = (name) => B("do.signal", { signal: name });
const atLeast = (name, v) => B("if.compare", { a: E(name), cmp: "≥", b: v });

export function genreBlocks() {
  return [
    // 플랫폼
    action("플랫폼", "platform.checkpoint", "체크포인트 저장하기", [],
      [num("저장_x", 0, "object"), num("저장_y", 0, "object")],
      () => [B("do.set", { value: V("저장_x", "나"), to: E("나.x") }), B("do.set", { value: V("저장_y", "나"), to: E("나.y") })]),
    action("플랫폼", "platform.return", "체크포인트로 돌아가기", [],
      [num("저장_x", 0, "object"), num("저장_y", 0, "object")],
      () => [B("do.moveTo", { x: E("나.저장_x"), y: E("나.저장_y") })]),
    action("플랫폼", "platform.stomp", "밟아서 없애기", [S("power", "튀는 힘", "number", 300)], [],
      (a) => [B("do.remove", { who: "other" }), B("do.jump", { power: a.power }), B("do.sound", { sound: "hit" })]),
    action("플랫폼", "platform.die", "목숨 잃기", [], [num("목숨", 3), num("저장_x", 0, "object"), num("저장_y", 0, "object")],
      () => [B("do.sub", { value: V("목숨"), n: 1 }), B("do.moveTo", { x: E("나.저장_x"), y: E("나.저장_y") })]),
    action("플랫폼", "platform.coin", "동전 얻기", [S("n", "점수", "number", 10)], [num("점수")],
      (a) => [B("do.add", { value: V("점수"), n: a.n }), B("do.remove", { who: "other" }), B("do.sound", { sound: "coin" })]),
    // 위에서 보는 모험
    action("모험", "adventure.key", "열쇠 얻기", [], [num("열쇠")],
      () => [B("do.add", { value: V("열쇠"), n: 1 }), B("do.remove", { who: "other" }), B("do.sound", { sound: "coin" })]),
    condition("모험", "adventure.hasKey", "열쇠가 있음", [], [num("열쇠")], () => [atLeast("열쇠", 1)]),
    action("모험", "adventure.door", "문 열기", [], [num("열쇠")],
      () => [B("do.sub", { value: V("열쇠"), n: 1 }), B("do.remove", { who: "other" }), B("do.sound", { sound: "click" })]),
    action("모험", "adventure.talk", "말 걸기", [], [], () => [signal("말 걸기")]),
    event("모험", "adventure.talked", "말 걸었을 때", "말 걸기"),
    // 슈팅
    action("슈팅", "shooter.ring", "탄막 쏘기", [S("count", "발", "number", 8), S("speed", "속도", "number", 200)], [],
      (a) => [B("do.ring", { tag: "탄", count: a.count, speed: a.speed })]),
    action("슈팅", "shooter.shot", "총알 쏘기", [S("speed", "속도", "number", 500)], [],
      (a) => [B("do.shot", { tag: "총알", speed: a.speed }), B("do.sound", { sound: "laser" })]),
    action("슈팅", "shooter.wave", "다음 물결 부르기", [], [num("물결")],
      () => [B("do.add", { value: V("물결"), n: 1 }), signal("물결")]),
    event("슈팅", "shooter.waved", "물결이 시작될 때", "물결"),
    action("슈팅", "shooter.clean", "화면 밖 총알 지우기", [], [], () => [B("do.offscreen", { tag: "총알" })]),
    // 격투
    action("격투", "fight.roundStart", "라운드 시작하기", [S("hp", "체력", "number", 100)], [num("라운드"), num("체력", 100, "object")],
      (a) => [B("do.add", { value: V("라운드"), n: 1 }), B("do.set", { value: V("체력", "나"), to: a.hp }), signal("라운드 시작")]),
    event("격투", "fight.started", "라운드가 시작될 때", "라운드 시작"),
    action("격투", "fight.roundEnd", "라운드 끝내기", [], [num("승")],
      () => [B("do.add", { value: V("승"), n: 1 }), signal("라운드 끝")]),
    event("격투", "fight.ended", "라운드가 끝날 때", "라운드 끝"),
    action("격투", "fight.hit", "때리기", [S("damage", "피해", "number", 10), S("push", "밀기", "number", 150)], [num("체력", 100, "object")],
      (a) => [B("do.sub", { value: V("체력", "상대"), n: a.damage }), B("do.push", { vx: a.push, who: "other" }), B("do.sound", { sound: "hit" }), signal("맞음")]),
    event("격투", "fight.wasHit", "맞았을 때", "맞음"),
    // 로그라이크
    action("로그라이크", "rogue.room", "방 만들기", [], [num("방")],
      () => [B("do.clearTag", { tag: "적" }), B("do.add", { value: V("방"), n: 1 }), signal("방")]),
    event("로그라이크", "rogue.roomed", "방이 만들어질 때", "방"),
    action("로그라이크", "rogue.spawn", "적 흩뿌리기", [S("n", "수", "number", 3)], [],
      (a) => [B("do.scatter", { tag: "적", n: a.n })]),
    action("로그라이크", "rogue.offer", "보상 셋 고르기", [], [list("보상_모음", ["칼", "방패", "물약", "장화", "반지"]), list("보상")],
      () => [B("do.listPick", { from: V("보상_모음"), to: V("보상"), n: 3 })]),
    action("로그라이크", "rogue.take", "보상 받기", [S("index", "몇 번째", "number", 1)], [list("보상"), list("가방")],
      (a) => [B("do.listTake", { from: V("보상"), to: V("가방"), index: a.index })]),
    // 퍼즐 (칸 판은 목록 값 "판", 가로 칸 수는 "판_가로")
    action("퍼즐", "puzzle.fill", "칸 채우기", [S("size", "칸 수", "number", 36), S("kinds", "종류", "number", 5)], [list("판"), num("판_가로", 6)],
      (a) => [B("do.fill", { board: V("판"), size: a.size, kinds: a.kinds })]),
    action("퍼즐", "puzzle.swap", "칸 바꾸기", [S("a", "칸", "number"), S("b", "칸", "number")], [list("판")],
      (a) => [B("do.swap", { board: V("판"), a: a.a, b: a.b })]),
    action("퍼즐", "puzzle.match", "칸 맞춤", [], [list("판"), num("판_가로", 6), num("맞춘_칸"), num("점수")],
      () => [B("do.match3", { board: V("판"), width: E("판_가로"), into: V("맞춘_칸") }), B("do.add", { value: V("점수"), n: E("맞춘_칸 * 10") })]),
    action("퍼즐", "puzzle.drop", "칸 떨어뜨리기", [], [list("판"), num("판_가로", 6)],
      () => [B("do.drop", { board: V("판"), width: E("판_가로") })]),
    condition("퍼즐", "puzzle.matched", "맞춘 칸이 있음", [], [num("맞춘_칸")], () => [atLeast("맞춘_칸", 1)]),
    // 카드 대전
    action("카드", "card.draw", "카드 뽑기", [S("n", "장", "number", 1)], [list("덱"), list("손")],
      (a) => [B("do.listMove", { from: V("덱"), to: V("손"), n: a.n })]),
    action("카드", "card.turnEnd", "턴 끝", [], [num("턴", 1)], () => [B("do.add", { value: V("턴"), n: 1 }), signal("턴 시작")]),
    event("카드", "card.turnStarted", "턴이 시작될 때", "턴 시작"),
    action("카드", "card.spend", "마나 쓰기", [S("n", "마나", "number", 1)], [num("마나", 3)],
      (a) => [B("do.sub", { value: V("마나"), n: a.n })]),
    action("카드", "card.refill", "마나 채우기", [S("n", "마나", "number", 3)], [num("마나", 3)],
      (a) => [B("do.set", { value: V("마나"), to: a.n })]),
    condition("카드", "card.enough", "마나가 충분함", [S("n", "마나", "number", 1)], [num("마나", 3)],
      (a) => [atLeast("마나", a.n)]),
    // 리듬
    action("리듬", "rhythm.judge", "판정하기", [S("diff", "어긋난 초", "number")], [text("판정")],
      (a) => [B("do.judge", { diff: a.diff, into: V("판정") }), signal("판정")]),
    event("리듬", "rhythm.judged", "판정했을 때", "판정"),
    action("리듬", "rhythm.combo", "콤보 잇기", [], [num("콤보"), num("점수")],
      () => [B("do.add", { value: V("콤보"), n: 1 }), B("do.add", { value: V("점수"), n: E("100 + 콤보") })]),
    action("리듬", "rhythm.break", "콤보 끊기", [], [num("콤보")], () => [B("do.set", { value: V("콤보"), to: 0 })]),
    condition("리듬", "rhythm.atLeast", "콤보가 n 이상", [S("n", "콤보", "number", 10)], [num("콤보")],
      (a) => [atLeast("콤보", a.n)]),
    // 비주얼 노벨
    action("노벨", "novel.line", "대사 보이기", [S("name", "이름", "text"), S("text", "글", "text")], [],
      (a) => [B("do.say", { text: a.text, name: a.name })]),
    action("노벨", "novel.choose", "고르기", [S("a", "첫째", "text"), S("b", "둘째", "text")], [list("선택지")],
      (a) => [B("do.set", { value: V("선택지"), to: [] }), B("do.listAdd", { value: V("선택지"), item: a.a }), B("do.listAdd", { value: V("선택지"), item: a.b }), signal("고르기")]),
    event("노벨", "novel.chosen", "골랐을 때", "골랐음"),
    action("노벨", "novel.pick", "이것으로 고르기", [S("index", "몇 번째", "number", 1)], [list("선택지"), list("고른_것")],
      (a) => [B("do.listTake", { from: V("선택지"), to: V("고른_것"), index: a.index }), signal("골랐음")]),
    action("노벨", "novel.like", "호감도 더하기", [S("n", "얼마", "number", 1)], [num("호감도")],
      (a) => [B("do.add", { value: V("호감도"), n: a.n })]),
    // 경영
    action("경영", "tycoon.customer", "손님 오기", [S("x", "x", "number", 0), S("y", "y", "number", 0)], [num("손님_수")],
      (a) => [B("do.make", { tag: "손님", x: a.x, y: a.y }), B("do.add", { value: V("손님_수"), n: 1 }), signal("손님")]),
    event("경영", "tycoon.came", "손님이 왔을 때", "손님"),
    action("경영", "tycoon.sell", "팔기", [S("price", "값", "number", 100)], [num("돈"), num("재고", 5)],
      (a) => [B("do.sub", { value: V("재고"), n: 1 }), B("do.add", { value: V("돈"), n: a.price }), B("do.sound", { sound: "coin" })]),
    condition("경영", "tycoon.stock", "재고가 있음", [], [num("재고", 5)], () => [atLeast("재고", 1)]),
    action("경영", "tycoon.restock", "재고 채우기", [S("n", "개", "number", 5), S("cost", "값", "number", 50)], [num("돈"), num("재고", 5)],
      (a) => [B("do.add", { value: V("재고"), n: a.n }), B("do.sub", { value: V("돈"), n: a.cost })]),
  ];
}

/** 장르 블록만 쓰는 안쪽 기본 동작(모음에는 안 보여요)과 그 동작이 쓰는 명령. */
export const BUNDLE_OPS = {
  ring: ["World.get", "Actor", "Actor.push"], shot: ["Actor", "Actor.push"], offscreen: ["World.get", "Actor.on_screen", "Actor.remove"],
  clearTag: ["World.get", "Actor.remove"], scatter: ["Actor"], listPick: [], listTake: [], listMove: [],
  fill: [], swap: [], match3: [], drop: [], judge: [],
};
