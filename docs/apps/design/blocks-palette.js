// 기획실 A3.2 블록 모음 — commands.json(B4.11.1 명령 원본)에서 블록 목록을 만들고 찾아요.
// 나뭇가지: design/plan/branches/A-design/A3.2.md, A3.1.md(A3.1.3 놓기)
// 규칙: 블록은 엔진 바탕을 직접 부르지 않고 명령 이름만 써요. 정의마다 uses 에 쓰는 명령 이름을 적어요.
// commands.json 은 여기서 읽지 않고 인자로 받아요(브라우저에선 fetch, 시험에선 fs).
import { genreBlocks, BUNDLE_OPS } from "./blocks-genre.js";
import { codeBlockDefs } from "./blocks-code.js";

export const BUILTIN_SOUNDS = ["coin", "jump", "hit", "boom", "laser", "powerup", "click"];
export const SEARCH_LIMIT = 8;
export const NOT_FOUND = "이런 블록이 없어요. 함수로 만들거나 코드로 만들 수 있어요";

/** 칸: kind = number·time·text·bool·any·value(값 고르기)·who(누구)·tag(물체 이름)·key·signal·scene·sound·compare·group */
export const slot = (name, label, kind, fallback) =>
  (fallback === undefined ? { name, label, kind, required: true } : { name, label, kind, required: false, default: fallback });
const who = slot("who", "누구", "who", "self");
const def = (category, name, label, slots, extra = {}) =>
  ({ category, name, label, slots, uses: [], aliases: [], desc: label, ...extra });
const ev = (id, label, slots, extra) => def("event", `ev.${id}`, label, slots, { op: id, ...extra });
const cond = (id, label, slots, extra) => def("condition", `if.${id}`, label, slots, { op: id, ...extra });
const act = (id, label, slots, extra) => def("action", `do.${id}`, label, slots, { op: id, ...extra });

export const EVENTS = [
  ev("start", "시작할 때", [], { desc: "시작할 때 — 장면이 시작될 때 한 번", aliases: ["start"] }),
  ev("frame", "매 프레임", [], { desc: "매 프레임 — 1초에 60번", aliases: ["update", "frame"] }),
  ev("every", "n초마다", [slot("time", "시간", "time")], { uses: ["every"], desc: "n초마다 — 정한 시간마다 되풀이", aliases: ["타이머", "every"] }),
  ev("after", "n초 뒤", [slot("time", "시간", "time")], { uses: ["after"], desc: "n초 뒤 — 정한 시간이 지나면 한 번", aliases: ["타이머", "after"] }),
  ev("keydown", "키 누름", [slot("key", "키", "key")], { uses: ["key_pressed"], desc: "키 누름 — 누른 순간 한 번", aliases: ["단추", "key"] }),
  ev("keyup", "키 뗌", [slot("key", "키", "key")], { uses: ["key_released"], aliases: ["단추", "release"] }),
  ev("collide", "닿았을 때", [slot("other", "물체", "tag"), who], { other: true, uses: ["on_collide"], desc: "닿았을 때 — 두 물체가 처음 닿는 순간 한 번", aliases: ["충돌", "collide"] }),
  ev("separate", "떨어질 때", [slot("other", "물체", "tag"), who], { other: true, uses: ["World.get", "Actor.touching"], aliases: ["닿음 끝"] }),
  ev("zone_in", "구역에 들어감", [slot("other", "구역", "tag"), who], { other: true, uses: ["on_collide"], aliases: ["zone", "영역"] }),
  ev("zone_out", "구역에서 나감", [slot("other", "구역", "tag"), who], { other: true, uses: ["World.get", "Actor.touching"], aliases: ["zone", "영역"] }),
  ev("changed", "값이 바뀜", [slot("value", "값", "value")], { aliases: ["change"] }),
  ev("hp0", "체력이 0", [], { desc: "체력이 0 — 체력 값이 0 이하로 내려간 순간 한 번", aliases: ["죽음", "hp"] }),
  ev("anim", "애니메이션 이벤트", [slot("name", "이름", "text")], { needs: ["애니메이션 이벤트"], aliases: ["animation"] }),
  ev("signal", "신호 받음", [slot("signal", "신호", "signal")], { aliases: ["signal"] }),
  ev("tap", "화면 누름", [], { uses: ["tapped"], aliases: ["터치", "tap", "클릭"] }),
];

export const CONDITIONS = [
  cond("compare", "값 비교", [slot("a", "값", "any"), slot("cmp", "비교", "compare", "="), slot("b", "값", "any")], { aliases: ["같음", "크다", "작다", "compare"] }),
  cond("between", "사이에 있음", [slot("a", "값", "number"), slot("lo", "부터", "number"), slot("hi", "까지", "number")], { aliases: ["between"] }),
  cond("exists", "물체가 있음", [slot("tag", "물체", "tag")], { uses: ["World.count"] }),
  cond("count", "수가 n개", [slot("tag", "물체", "tag"), slot("cmp", "비교", "compare", "="), slot("n", "개", "number")], { uses: ["World.count"] }),
  cond("state", "상태가 ~임", [slot("state", "상태", "text")]),
  cond("tag", "태그가 있음", [slot("tag", "태그", "text"), who], { uses: ["Actor.has_tag"], aliases: ["이름표", "기절", "무적"] }),
  cond("chance", "확률 n%", [slot("percent", "확률", "number")], { desc: "확률 n% — 올 때마다 n% 가능성으로 참", aliases: ["랜덤", "무작위", "random"] }),
  cond("onscreen", "화면 안에 있음", [who], { uses: ["Actor.on_screen"] }),
  cond("onground", "땅에 있음", [who], { needs: ["Actor.on_ground(땅에 있음)"], aliases: ["바닥"] }),
  cond("keydown", "키를 누르고 있음", [slot("key", "키", "key")], { uses: ["key"], aliases: ["단추"] }),
  cond("distance", "거리가 n 안", [slot("tag", "물체", "tag"), slot("n", "거리", "number"), who], { uses: ["Actor.distance_to", "World.get"] }),
  cond("timer", "타이머가 도는 중", [slot("name", "타이머", "text")], { needs: ["타이머 상태·멈춤"] }),
  cond("has", "목록에 있음", [slot("value", "목록", "value"), slot("item", "무엇", "any")], { aliases: ["contains"] }),
];

export const ACTIONS = [
  act("move", "움직이기", [slot("dx", "옆으로", "number", 0), slot("dy", "아래로", "number", 0), who], { uses: ["Actor.move"] }),
  act("moveTo", "자리로 옮기기", [slot("x", "x", "number"), slot("y", "y", "number"), who], { uses: ["Actor.pos"] }),
  act("goto", "옮기기", [slot("target", "어디로", "tag"), who], { uses: ["World.first", "Actor.pos"], aliases: ["이동", "순간이동", "teleport"] }),
  act("toward", "따라가기", [slot("target", "누구를", "tag"), slot("speed", "속도", "number"), who], { uses: ["World.first", "Actor.move_toward"], aliases: ["쫓기", "속도"] }),
  act("push", "밀기", [slot("vx", "옆 속도", "number", 0), slot("vy", "아래 속도", "number", 0), who], { uses: ["Actor.push"], aliases: ["넉백", "속도"] }),
  act("jump", "점프하기", [slot("power", "힘", "number", 420), who], { uses: ["Actor.push"], aliases: ["jump", "뛰기"] }),
  act("lookAt", "향하기", [slot("target", "누구를", "tag"), who], { uses: ["World.first", "Actor.look_at"] }),
  act("make", "만들기", [slot("tag", "이름", "tag"), slot("x", "x", "number", 0), slot("y", "y", "number", 0)], { uses: ["Actor"], aliases: ["생성", "소환"] }),
  act("remove", "없애기", [who], { uses: ["Actor.remove"], aliases: ["삭제", "제거"] }),
  act("set", "값 바꾸기", [slot("value", "값", "value"), slot("to", "무엇으로", "any")]),
  act("add", "값 더하기", [slot("value", "값", "value"), slot("n", "얼마", "number", 1)], { aliases: ["점수"] }),
  act("sub", "값 빼기", [slot("value", "값", "value"), slot("n", "얼마", "number", 1)]),
  act("listAdd", "목록에 더하기", [slot("value", "목록", "value"), slot("item", "무엇", "any")]),
  act("listRemove", "목록에서 빼기", [slot("value", "목록", "value"), slot("item", "무엇", "any")]),
  act("sound", "소리 내기", [slot("sound", "소리", "sound"), slot("volume", "크기", "number", 1)], { uses: ["sound"], aliases: ["sound", "효과음"] }),
  act("tone", "음 내기", [slot("freq", "높이", "number"), slot("time", "길이", "time", 0.15)], { uses: ["tone"] }),
  act("burst", "이펙트 뿌리기", [slot("x", "x", "number"), slot("y", "y", "number"), slot("count", "개수", "number", 16), slot("color", "색", "text", "orange")], { uses: ["burst"], aliases: ["파티클", "effect"] }),
  act("shake", "카메라 흔들기", [slot("strength", "세기", "number", 8), slot("time", "시간", "time", 0.3)], { uses: ["Camera.shake"] }),
  act("go", "장면 바꾸기", [slot("scene", "장면", "scene")], { uses: ["go"] }),
  act("restart", "다시 시작하기", [], { uses: ["restart"] }),
  act("signal", "신호 보내기", [slot("signal", "신호", "signal")]),
  act("wait", "n초 기다리기", [slot("time", "시간", "time")], { uses: ["after"], aliases: ["대기", "wait", "타이머"] }),
  act("return", "돌려주기", [slot("value", "값", "any")]),
  act("group", "묶음 켜기/끄기", [slot("group", "묶음", "group"), slot("on", "켜기", "bool", true)]),
  act("say", "대사 띄우기", [slot("text", "글", "text"), slot("name", "이름", "text", "")], { uses: ["say"] }),
  act("animate", "움직이는 그림 틀기", [slot("frames", "그림들", "text"), slot("fps", "빠르기", "number", 8), who], { uses: ["Actor.animate"] }),
  act("tile", "지도 칸 바꾸기", [slot("col", "칸", "number"), slot("row", "줄", "number"), slot("ch", "글자", "text")], { uses: ["Tilemap.set"] }),
  act("clear", "물체 모두 없애기", [], { uses: ["World.clear"] }),
  act("timerStop", "타이머 멈춤", [slot("name", "타이머", "text")], { needs: ["타이머 상태·멈춤"] }),
  act("ability", "능력 쓰기", [slot("name", "능력", "text"), who], { needs: ["능력 쓰기(A4.1)"] }),
  act("effect", "효과 주기", [slot("name", "효과", "text"), who], { needs: ["효과 주기(A4.2)"] }),
];

/** 장르 블록이 풀릴 때만 쓰는 안쪽 동작(모음·찾기에는 안 나와요). */
const HIDDEN = Object.entries({
  ring: ["tag", "count", "speed"], shot: ["tag", "speed"], offscreen: ["tag"], clearTag: ["tag"], scatter: ["tag", "n"],
  listPick: ["from", "to", "n"], listTake: ["from", "to", "index"], listMove: ["from", "to", "n"],
  fill: ["board", "size", "kinds"], swap: ["board", "a", "b"], match3: ["board", "width", "into"],
  drop: ["board", "width"], judge: ["diff", "into"],
}).map(([id, names]) => act(id, id, names.map((n) => slot(n, n, "any")), { uses: BUNDLE_OPS[id] }));

// ── commands.json → 명령 블록 ───────────────────────────────

/** 명령마다 [블록 이름, 갈래(action·condition·value)] */
const COMMAND_LABELS = {
  screen: "화면 크기 정하기", quit: "게임 끝내기", clear: "화면 칠하기", rect: "사각형 그리기", circle: "원 그리기",
  ellipse: "타원 그리기", line: "선 그리기", polygon: "다각형 그리기", text: "글자 그리기", image: "그림 그리기",
  darkness: "어둡게 덮기", push: "그리기 상태 넣기", pop: "그리기 상태 되돌리기", translate: "그리기 옮기기",
  rotate: "그리기 돌리기", scale: "그리기 크게 하기", opacity: "투명도 정하기", blend: "겹치는 방식 정하기",
  load_image: "그림 불러오기", load_sheet: "그림 묶음 불러오기", pixel_art: "점 그림 만들기", key: "키를 누르는 중",
  key_pressed: "키를 막 눌렀음", key_released: "키를 막 뗐음", pointer_down: "화면을 누르는 중",
  touch_controls: "화면 버튼 띄우기", overlaps: "사각형이 겹침", circles_touch: "원이 닿음", button: "버튼을 눌렀음",
  bar: "막대 그리기", panel: "글 상자 그리기", talking: "대화 중임", "Actor.overlaps": "겹쳐 있음",
  "Actor.contains": "점이 안에 있음", "Actor.stop_animation": "움직이는 그림 멈추기", "Tilemap.is_solid": "벽 칸임",
  "Tilemap.draw": "지도 그리기", "Tilemap.remove": "지도 빼기", "Camera.look_at": "카메라 맞추기",
  "Camera.follow": "카메라 따라가기", "Camera.stop": "카메라 멈추기", "World.burst": "세계에 알갱이 뿌리기",
  "World.solid_at": "그 자리가 벽임",
};
const CONDITION_COMMANDS = new Set(["key", "key_pressed", "key_released", "pointer_down", "talking", "overlaps",
  "circles_touch", "button", "Actor.has_tag", "Actor.overlaps", "Actor.contains", "Actor.on_screen",
  "Tilemap.is_solid", "World.solid_at"]);
/** 값만 돌려주거나, 함수를 넘겨야 하거나, 엔진이 부르는 것은 블록으로 만들지 않아요(값·사건으로 써요). */
const NOT_BLOCKS = new Set(["run", "after", "every", "tween", "on_collide", "frame", "fps", "keys", "pointer",
  "tapped", "touches", "image_size", "distance", "clamp", "lerp", "scene", "joystick", "Actor.angle_to",
  "Actor.distance_to", "Actor.touching", "Actor.update", "Actor.on_hit", "Actor.draw", "Tilemap.get",
  "Tilemap.cell", "Tilemap.at", "Tilemap.center", "Tilemap.find", "Camera.to_world", "Camera.to_screen",
  "Camera.view", "Camera.pointer", "Camera.tapped", "World.add", "World.remove", "World.get", "World.first",
  "World.count", "World.at", "World.on_collide", "World.needs_loop", "World.step", "World.draw"]);

/** 명령 이름 → { name, group, ko, args, py, phase } (클래스 속 메서드·속성도 "Actor.move" 처럼) */
export function commandIndex(commands) {
  const index = new Map();
  for (const c of commands.commands) {
    index.set(c.name, c);
    for (const m of c.members ?? []) {
      index.set(`${c.name}.${m.name}`, { ...m, name: `${c.name}.${m.name}`, group: c.group, phase: m.phase ?? c.phase });
    }
  }
  return index;
}

const slotKind = (fallback) => {
  if (fallback === undefined) return "any";
  if (/^-?[\d.]+$/.test(fallback)) return "number";
  if (/^'.*'$/.test(fallback)) return "text";
  if (fallback === "True" || fallback === "False") return "bool";
  return "any";
};
const slotDefault = (fallback) => {
  if (/^-?[\d.]+$/.test(fallback)) return Number(fallback);
  if (/^'.*'$/.test(fallback)) return fallback.slice(1, -1);
  if (fallback === "True" || fallback === "False") return fallback === "True";
  return null; // None·튜플: 적지 않으면 명령의 기본값
};

function commandBlocks(index, covered) {
  const out = [];
  for (const c of index.values()) {
    if (c.phase !== 1 || !["function", "method"].includes(c.kind)) continue;
    if (NOT_BLOCKS.has(c.name) || covered.has(c.name) || c.name.startsWith("Scene.")) continue;
    const slots = (c.args ?? []).filter(([n]) => n !== "fn" && !n.startsWith("*")).map(([n, fallback]) =>
      (fallback === undefined ? slot(n, n, "any") : { name: n, label: n, kind: slotKind(fallback), required: false, default: slotDefault(fallback) }));
    if (c.name.startsWith("Actor.")) slots.push(who);
    out.push(def(CONDITION_COMMANDS.has(c.name) ? "condition" : "action", `cmd:${c.name}`,
      COMMAND_LABELS[c.name] ?? c.name, slots, {
        op: "cmd", cmd: c.name, uses: [c.name], desc: c.ko || c.name, group: c.group,
        aliases: [c.name.split(".").at(-1)], draws: c.group === "그리기" || ["bar", "panel", "button"].includes(c.name),
      }));
  }
  return out;
}

const KIND_OF_PARAM = { int: "number", number: "number", text: "text", bool: "bool", object: "who" };

function functionBlocks(project) {
  return (project?.functions ?? []).map((f) => def("action", `fn:${f.id}`, f.name, [
    ...f.params.map((p) => slot(p.name, p.name, KIND_OF_PARAM[p.kind] ?? "any")),
    ...(f.returns ? [slot("into", "결과를 담을 값", "value", null)] : []),
  ], { op: "call", fnId: f.id, mine: true, desc: f.desc?.split("\n")[0] ?? f.name }));
}

/**
 * 블록 목록. options = { project?(장르·내 함수), code?(코드에서 등록한 블록: blocks-code.js) }
 * 돌려주는 값: { list, byName, commands(명령 이름 모음), sounds }
 */
export function buildPalette(commands, { project = null, code = [] } = {}) {
  const index = commandIndex(commands);
  const curated = [...EVENTS, ...CONDITIONS, ...ACTIONS];
  const covered = new Set(curated.filter((d) => d.category !== "event").flatMap((d) => (d.name === "if.keydown" ? [] : d.uses)));
  const mine = functionBlocks(project);
  const names = new Set(mine.map((d) => d.label));
  const coded = codeBlockDefs(code).map((d) => (names.has(d.label) ? { ...d, label: `${d.label} (코드)` } : d));
  const list = [...curated, ...commandBlocks(index, covered), ...genreBlocks(), ...mine, ...coded];
  return { list, byName: new Map([...list, ...HIDDEN].map((d) => [d.name, d])), commands: new Set(index.keys()), sounds: BUILTIN_SOUNDS };
}

export const getDef = (palette, name) => palette.byName.get(name) ?? null;
export const allSlots = (def) => def.slots;

/** 왼쪽(사건·조건)과 오른쪽(동작) 자리 막기. role = "event"|"condition"|"action" */
export const matchesSlot = (def, role) => def.category === role;

/** 모음의 칸: 사건·조건·동작·장르·내 함수. 장르 칸은 그 장르 게임에만. */
export function paletteSections(palette, project) {
  const plain = (category) => palette.list.filter((d) => d.category === category && !d.genre && !d.mine);
  const sections = [
    { name: "사건", blocks: plain("event") },
    { name: "조건", blocks: plain("condition") },
    { name: "동작", blocks: plain("action") },
  ];
  if (project.genre) sections.push({ name: `장르 (${project.genre})`, blocks: palette.list.filter((d) => d.genre === project.genre) });
  const mine = palette.list.filter((d) => d.mine);
  sections.push({ name: "내 함수", blocks: mine, empty: mine.length ? null : "아직 내 함수가 없어요. 줄을 묶어 함수로 만들어 보세요" });
  return sections;
}

/** 모음에서 "만든 곳 열기": 함수 판 또는 코드 줄. */
export function sourceOf(palette, name) {
  const d = getDef(palette, name);
  if (d?.fnId) return { kind: "function", id: d.fnId };
  if (d?.code) return { kind: "code", file: d.code.file, line: d.code.line };
  return null;
}

// ── A3.1.3 찾기 ─────────────────────────────────────────────

const CHOSEONG = [..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"];
export const choseong = (text) => [...text].map((ch) => {
  const n = ch.codePointAt(0) - 0xac00;
  return n >= 0 && n < 11172 ? CHOSEONG[Math.floor(n / 588)] : ch;
}).join("");
const squash = (s) => String(s).toLowerCase().replace(/\s+/g, "");

/**
 * 찾기. side = "left"(사건·조건) | "right"(동작). recent = 최근에 쓴 블록 이름(최대 3개가 먼저).
 * 돌려주는 값: { results(8줄까지), message }
 */
export function searchBlocks(palette, query, { side = null, recent = [], genre = null, limit = SEARCH_LIMIT } = {}) {
  const q = squash(query);
  const onlyInitials = q && [...q].every((ch) => CHOSEONG.includes(ch));
  const fits = (d) => (side === "left" ? d.category === "event" || d.category === "condition"
    : side === "right" ? d.category === "action" : true) && (!d.genre || d.genre === genre);
  const score = (d) => {
    const label = squash(d.label);
    if (!q) return 0;
    if (label.startsWith(q)) return 1;
    if (label.includes(q)) return 2;
    if (onlyInitials && choseong(label).includes(q)) return 3;
    if (d.aliases.some((a) => squash(a).includes(q))) return 4;
    return null;
  };
  const first = recent.slice(0, 3);
  const rank = (d) => (first.includes(d.name) ? first.indexOf(d.name) : 3);
  const results = palette.list.filter(fits).map((d, i) => ({ d, i, s: score(d) }))
    .filter((x) => x.s !== null)
    .sort((a, b) => rank(a.d) - rank(b.d) || a.s - b.s || a.i - b.i)
    .slice(0, limit).map((x) => x.d);
  return { results, message: results.length ? null : NOT_FOUND };
}

export const pushRecent = (recent, name) => [name, ...recent.filter((n) => n !== name)].slice(0, 3);
