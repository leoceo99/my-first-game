// C/C++ 게임 명령 (#include "game.h"). 파이썬의 import game (py/game.py) 과 같은 명령 목록(JSON)을 만들어요.
//
//   C:   game_circle(100, 100, 20, "gold");
//   C++: game::circle(100, 100, 20, "gold");   (using namespace game; 이면 circle(...))
//
// 게임 반복: void update(double dt) 와 void draw(void) 를 만들면, main 이 끝난 뒤 1초에 60번 불러요.
// 그리기만 하고 update/draw 가 없으면 그림 한 장으로 보여 줘요.

import { T, ptr, Ptr, Store, arr, runtimeError, compileError, utf8, convert } from "./types.js";
import { BUILTINS } from "./runtime.js";

/** char * 문자열이나 std::string 을 받는 매개변수 (compile.js 의 callBuiltin 이 JS 글자로 바꿔 넘겨요) */
export const TEXT = { k: "gametext", size: 8, name: "글자" };

const H = "game.h";
const D = T.double;
const I = T.int;
const charPtr = ptr(T.char);
const dblPtr = ptr(T.double);

const SOUNDS = ["coin", "jump", "hit", "boom", "laser", "powerup", "click"];
const WAVES = ["sine", "square", "sawtooth", "triangle"];
const BLENDS = {
  normal: "source-over", add: "lighter", multiply: "multiply", screen: "screen",
  overlay: "overlay", darken: "darken", lighten: "lighten",
};

class GameState {
  constructor() {
    this.width = 960;
    this.height = 540;
    this.sizeChanged = false;
    this.cmds = [];
    this.requests = [];
    this.sounds = [];
    this.ui = null;
    this.quit = false;
    this.depth = 0;
    this.cameras = 0;
    this.lights = [];
    this.held = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.pointers = [];
    this.taps = [];
    this.pointerPos = null;
    this.pointerDown = false;
    this.images = new Map(); // 이름 → [너비, 높이]
    this.sheets = new Map();
    this.time = 0;
    this.frame = 0;
    this.fps = 0;
    this.colors = new Map(); // rgb() 가 만든 글자 (같은 색은 같은 주소)
  }

  begin(data) {
    this.cmds = [];
    this.requests = [];
    this.sounds = [];
    this.depth = 0;
    this.cameras = 0;
    this.lights = [];
    this.held = new Set(data.keys || []);
    this.pressed = new Set(data.pressed || []);
    this.released = new Set(data.released || []);
    this.pointers = data.pointers || [];
    this.taps = data.taps || [];
    this.pointerPos = data.pointer || null;
    this.pointerDown = Boolean(data.down);
    for (const [name, size] of Object.entries(data.images || {})) this.images.set(name, size);
    this.time = Number(data.time || 0);
    this.frame = Number(data.frame || 0);
    this.fps = Number(data.fps || 0);
  }

  end() {
    const cmds = this.cmds;
    for (let i = 0; i < this.depth; i++) cmds.push(["pop"]); // push 만 하고 pop 을 잊어도 다음 프레임이 꼬이지 않게
    const out = { cmds, requests: this.requests, sounds: this.sounds };
    if (this.sizeChanged) {
      out.size = [this.width, this.height];
      this.sizeChanged = false;
    }
    if (this.ui) {
      out.ui = this.ui;
      this.ui = null;
    }
    if (this.quit) out.quit = true;
    this.cmds = [];
    this.requests = [];
    this.sounds = [];
    this.depth = 0;
    return out;
  }

  get hasOutput() {
    return this.cmds.length > 0 || this.requests.length > 0 || this.sounds.length > 0;
  }
}

/** 0 이상 1 미만 (mulberry32 — docs/py/game.py _rand01 과 같은 계산). 씨앗이 없으면 처음 쓸 때 아무 씨앗 */
function rand01(g) {
  if (g.rng == null) g.rng = Math.floor(Math.random() * 2 ** 32) >>> 0;
  const a = (g.rng = (g.rng + 0x6d2b79f5) >>> 0);
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function gameOf(rt) {
  if (!rt.game) rt.game = new GameState();
  return rt.game;
}

// 실수를 파이썬처럼 글자로 (0 → "0.0", 0.35 → "0.35") — 파이썬 game 과 같은 색 글자가 나오게
const pyFloat = (x) => (Number.isInteger(x) && Math.abs(x) < 1e16 ? x.toFixed(1) : String(x));
const num = (v, dflt) => (v === undefined ? dflt : Number(v));
const str = (v, dflt) => (v === undefined ? dflt : v);

function colorText(rt, text) {
  const g = gameOf(rt);
  let st = g.colors.get(text);
  if (!st) {
    if (g.colors.size > 2048) g.colors.clear(); // 색을 아주 많이 만들어도 메모리가 끝없이 늘지 않게
    const bytes = utf8(text);
    st = new Store(bytes.length + 1, "색 글자", arr(T.char, bytes.length + 1));
    bytes.forEach((b, i) => { st.cells[i] = convert(b, T.int, T.char); });
    st.cells[bytes.length] = 0;
    st.readonly = true;
    g.colors.set(text, st);
  }
  return new Ptr(st, 0);
}

const clampByte = (v) => Math.max(0, Math.min(255, Math.trunc(Number(v))));

function keyName(name) {
  return String(name).toLowerCase();
}

/** (x, y) 를 double * 두 곳에 써요 (NULL 이면 건너뛰어요) */
function writeXY(rt, px, py, xy, line) {
  if (px) rt.storeAt(px, xy[0], line);
  if (py) rt.storeAt(py, xy[1], line);
}

function cmd(rt, c) {
  gameOf(rt).cmds.push(c);
}

function alignOf(a, line) {
  const v = str(a, "left");
  if (!["left", "center", "right"].includes(v)) throw runtimeError(line, `글자 정렬 "${v}"를 알 수 없어요`, "\"left\", \"center\", \"right\" 중 하나를 써요.");
  return v;
}

function textCmd(rt, [s, x, y, size, color, align, bold, width], line) {
  cmd(rt, ["text", s, x, y, num(size, 24), str(color, "white"), alignOf(align, line), Boolean(num(bold, 0)), Math.max(0, num(width, 0)), -1]);
}

/** 그림 이름 확인 */
function imageSize(rt, name) {
  return gameOf(rt).images.get(name) || null;
}

function sheetPart(rt, name, frame, line) {
  const g = gameOf(rt);
  const sheet = g.sheets.get(name);
  if (!sheet) throw runtimeError(line, `'${name}'은(는) game_load_sheet 로 불러온 그림이 아니에요`, "칸 번호(frame)는 load_sheet 로 불러온 그림에만 써요.");
  const size = g.images.get(name);
  if (!size) return null;
  const [fw, fh] = sheet;
  const cols = Math.max(1, Math.floor(size[0] / fw));
  const n = Math.trunc(frame);
  return [(n % cols) * fw, Math.floor(n / cols) * fh, fw, fh];
}

function imageCmd(rt, name, x, y, w, h, angle, alpha, flip, part, center = 1) {
  const size = imageSize(rt, name);
  let W = num(w, 0);
  let Hh = num(h, 0);
  const base = part ? [part[2], part[3]] : size || [0, 0];
  if (W <= 0 && Hh <= 0) [W, Hh] = base;
  else if (W <= 0) W = base[1] ? (base[0] * Hh) / base[1] : 0;
  else if (Hh <= 0) Hh = base[0] ? (base[1] * W) / base[0] : 0;
  cmd(rt, ["image", name, x, y, W, Hh, num(angle, 0), num(alpha, 1), Boolean(num(flip, 0)), Boolean(num(center, 1)), part]);
}

/** 그림 배열 (const char *rows[]) 에서 n 줄을 읽어요 */
function readRows(rt, p, n, line) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const rowPtr = rt.load(new Ptr(p.store, p.off + i), line);
    if (rowPtr === null) throw runtimeError(line, `game_pixel_art 의 ${i + 1}번째 줄이 NULL 이에요`);
    rows.push(new TextDecoder().decode(Uint8Array.from(rt.readCString(rowPtr, line))));
  }
  return rows;
}

/** "O=orange G=#2f7d32" → { O: "orange", G: "#2f7d32" } */
function parsePalette(text, line) {
  const out = {};
  for (const part of String(text || "").split(/[\s,]+/).filter(Boolean)) {
    const m = part.match(/^(.)[=:](.+)$/u);
    if (!m) throw runtimeError(line, `색 목록 "${part}"를 읽을 수 없어요`, "\"O=orange G=#2f7d32\" 처럼 글자=색 을 띄어 써요.");
    out[m[1]] = m[2];
  }
  return out;
}

function ensureRange(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

const B = (ret, params, impl, min = params.length) => ({ header: H, ret, params, min, impl });

export const GAME_BUILTINS = {
  // ---------- 그림판 ----------
  game_screen: B(T.void, [I, I], (rt, [w, h], line) => {
    if (!(w >= 16 && w <= 4096 && h >= 16 && h <= 4096)) throw runtimeError(line, "그림판 크기는 16 ~ 4096 사이로 정해요");
    const g = gameOf(rt);
    g.width = w;
    g.height = h;
    g.sizeChanged = true;
  }),
  game_width: B(I, [], (rt) => gameOf(rt).width),
  game_height: B(I, [], (rt) => gameOf(rt).height),
  game_quit: B(T.void, [], (rt) => { gameOf(rt).quit = true; }),

  // ---------- 색 ----------
  game_rgb: B(charPtr, [I, I, I], (rt, [r, g, b]) => colorText(rt, `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`)),
  game_rgba: B(charPtr, [I, I, I, D], (rt, [r, g, b, a]) => colorText(rt, `rgba(${clampByte(r)},${clampByte(g)},${clampByte(b)},${pyFloat(ensureRange(a, 0, 1))})`)),

  // ---------- 그리기 ----------
  game_clear: B(T.void, [TEXT], (rt, [c]) => cmd(rt, ["clear", str(c, "black")]), 0),
  game_rect: B(T.void, [D, D, D, D, TEXT, D, D], (rt, [x, y, w, h, c, l, r]) => cmd(rt, ["rect", x, y, w, h, str(c, "white"), num(l, 0), num(r, 0)]), 4),
  game_circle: B(T.void, [D, D, D, TEXT, D], (rt, [x, y, r, c, l]) => cmd(rt, ["circle", x, y, Math.max(0, r), str(c, "white"), num(l, 0)]), 3),
  game_ellipse: B(T.void, [D, D, D, D, TEXT, D], (rt, [x, y, rx, ry, c, l]) => cmd(rt, ["ellipse", x, y, Math.max(0, rx), Math.max(0, ry), str(c, "white"), num(l, 0)]), 4),
  game_line: B(T.void, [D, D, D, D, TEXT, D], (rt, [x1, y1, x2, y2, c, w]) => cmd(rt, ["line", x1, y1, x2, y2, str(c, "white"), num(w, 2)]), 4),
  // 점들: double xy[] = {x1, y1, x2, y2, x3, y3}; game_polygon(xy, 3, "red");
  game_polygon: B(T.void, [dblPtr, I, TEXT, D], (rt, [p, n, c, l], line) => {
    if (n < 3) throw runtimeError(line, "다각형은 점이 3개 이상 필요해요", "두 번째 값은 점의 개수예요 (숫자 개수의 절반).");
    const flat = [];
    for (let i = 0; i < n * 2; i++) flat.push(Number(rt.load(new Ptr(p.store, p.off + i), line)));
    cmd(rt, ["poly", flat, str(c, "white"), num(l, 0)]);
  }, 2),
  game_text: B(T.void, [TEXT, D, D, D, TEXT, TEXT, I, D], (rt, args, line) => textCmd(rt, args, line), 3),

  // 빛: game_light(x, y, 반지름) 를 여러 번 부른 뒤 game_darkness(0.85) 로 어둠을 덮어요
  game_light: B(T.void, [D, D, D, D], (rt, [x, y, r, soft]) => {
    gameOf(rt).lights.push([x, y, Math.max(0, r), ensureRange(num(soft, 0.6), 0, 1)]);
  }, 3),
  game_darkness: B(T.void, [D, TEXT], (rt, [a, c]) => {
    const g = gameOf(rt);
    cmd(rt, ["dark", str(c, "#03020a"), ensureRange(num(a, 0.85), 0, 1), g.lights]);
    g.lights = [];
  }, 0),

  // ---------- 변환 ----------
  game_push: B(T.void, [], (rt) => { gameOf(rt).depth += 1; cmd(rt, ["push"]); }),
  game_pop: B(T.void, [], (rt, _a, line) => {
    const g = gameOf(rt);
    if (g.depth <= 0) throw runtimeError(line, "game_pop() 이 game_push() 보다 많아요");
    g.depth -= 1;
    cmd(rt, ["pop"]);
  }),
  game_translate: B(T.void, [D, D], (rt, [x, y]) => cmd(rt, ["translate", x, y])),
  game_rotate: B(T.void, [D], (rt, [deg]) => cmd(rt, ["rotate", (deg * Math.PI) / 180])),
  game_scale: B(T.void, [D, D], (rt, [sx, sy]) => cmd(rt, ["scale", sx, num(sy, sx)]), 1),
  game_opacity: B(T.void, [D], (rt, [a]) => cmd(rt, ["alpha", ensureRange(a, 0, 1)])),
  game_blend: B(T.void, [TEXT], (rt, [m], line) => {
    const mode = str(m, "normal");
    if (!BLENDS[mode]) throw runtimeError(line, `겹쳐 그리는 방식 "${mode}"를 알 수 없어요`, `${Object.keys(BLENDS).join(", ")} 중 하나예요.`);
    cmd(rt, ["blend", BLENDS[mode]]);
  }, 0),
  // game_camera(x, y, 확대) … game_camera_end(): 사이에 그린 것은 (x, y) 를 화면 가운데에 두고 보여요
  game_camera: B(T.void, [D, D, D, D], (rt, [x, y, zoom, angle]) => {
    const g = gameOf(rt);
    g.depth += 1;
    g.cameras += 1;
    cmd(rt, ["push"]);
    cmd(rt, ["translate", g.width / 2, g.height / 2]);
    const a = num(angle, 0);
    if (a) cmd(rt, ["rotate", (-a * Math.PI) / 180]);
    const z = num(zoom, 1);
    cmd(rt, ["scale", z, z]);
    cmd(rt, ["translate", -x, -y]);
  }, 2),
  game_camera_end: B(T.void, [], (rt, _a, line) => {
    const g = gameOf(rt);
    if (g.cameras <= 0) throw runtimeError(line, "game_camera_end() 가 game_camera() 보다 많아요");
    g.cameras -= 1;
    g.depth -= 1;
    cmd(rt, ["pop"]);
  }),

  // 도화지: game_paper_begin("bg", 0, 0, 1) … game_paper_end(); 사이에 그린 것이 'bg' 그림에 남아요 (크기 0 이면 그림판 크기)
  game_paper_begin: B(T.void, [TEXT, I, I, I], (rt, [name, w, h, wipe], line) => {
    const g = gameOf(rt);
    if (g.paper) throw runtimeError(line, "game_paper_begin 을 두 번 불렀어요", "먼저 game_paper_end() 로 닫아 주세요.");
    g.paper = { name, w: num(w, 0) > 0 ? w : g.width, h: num(h, 0) > 0 ? h : g.height, wipe: Boolean(num(wipe, 0)), saved: [g.cmds, g.depth] };
    g.cmds = [];
    g.depth = 0;
  }, 1),
  game_paper_end: B(T.void, [], (rt, _a, line) => {
    const g = gameOf(rt);
    const p = g.paper;
    if (!p) throw runtimeError(line, "game_paper_end() 앞에 game_paper_begin() 이 없어요");
    const cmds = g.cmds;
    for (let i = 0; i < g.depth; i++) cmds.push(["pop"]);
    [g.cmds, g.depth] = p.saved;
    g.paper = null;
    g.requests.push(["paper", p.name, p.w, p.h, p.wipe, cmds]);
    g.images.set(p.name, [p.w, p.h]);
  }),

  // ---------- 그림 ----------
  game_load_image: B(T.void, [TEXT, TEXT], (rt, [name, url]) => { gameOf(rt).requests.push(["load", name, url]); }),
  game_load_sheet: B(T.void, [TEXT, TEXT, I, I], (rt, [name, url, fw, fh]) => {
    const g = gameOf(rt);
    g.requests.push(["load", name, url]);
    g.sheets.set(name, [Math.max(1, fw), Math.max(1, fh)]);
  }),
  // const char *cat[] = {"..O..", ".OOO."}; game_pixel_art("cat", cat, 2, "O=orange", 4);
  game_pixel_art: B(T.void, [TEXT, ptr(charPtr), I, TEXT, I], (rt, [name, p, n, colors, pixel], line) => {
    if (n < 1) throw runtimeError(line, "game_pixel_art 에는 줄이 하나 이상 필요해요", "세 번째 값은 줄 수예요.");
    const rows = readRows(rt, p, n, line);
    const palette = parsePalette(colors, line);
    for (const row of rows) for (const ch of row) if (!". ".includes(ch) && !palette[ch]) palette[ch] = "white";
    const px = Math.max(1, num(pixel, 1));
    const width = Math.max(...rows.map((r) => [...r].length));
    gameOf(rt).requests.push(["pixels", name, rows, palette, px]);
    gameOf(rt).images.set(name, [width * px, rows.length * px]);
  }, 3),
  // 마지막 center: 1(기본)이면 (x, y) 가 그림의 가운데, 0 이면 왼쪽 위
  game_image: B(T.void, [TEXT, D, D, D, D, D, D, I, I], (rt, [name, x, y, w, h, angle, alpha, flip, center]) => imageCmd(rt, name, x, y, w, h, angle, alpha, flip, null, center), 3),
  game_image_frame: B(T.void, [TEXT, D, D, I, D, D, D, I], (rt, [name, x, y, frame, w, h, angle, flip], line) => {
    const part = sheetPart(rt, name, frame, line);
    if (part) imageCmd(rt, name, x, y, w, h, angle, 1, flip, part);
  }, 4),
  game_image_width: B(D, [TEXT], (rt, [name]) => (imageSize(rt, name) || [0, 0])[0]),
  game_image_height: B(D, [TEXT], (rt, [name]) => (imageSize(rt, name) || [0, 0])[1]),

  // ---------- 입력 ----------
  game_key: B(I, [TEXT], (rt, [k]) => (gameOf(rt).held.has(keyName(k)) ? 1 : 0)),
  game_key_pressed: B(I, [TEXT], (rt, [k]) => (gameOf(rt).pressed.has(keyName(k)) ? 1 : 0)),
  game_key_released: B(I, [TEXT], (rt, [k]) => (gameOf(rt).released.has(keyName(k)) ? 1 : 0)),
  // double x, y; if (game_pointer(&x, &y)) { ... }
  game_pointer: B(I, [dblPtr, dblPtr], (rt, [px, py], line) => {
    const pos = gameOf(rt).pointerPos;
    if (!pos) return 0;
    writeXY(rt, px, py, pos, line);
    return 1;
  }),
  game_pointer_down: B(I, [], (rt) => (gameOf(rt).pointerDown ? 1 : 0)),
  game_tapped: B(I, [dblPtr, dblPtr], (rt, [px, py], line) => {
    const taps = gameOf(rt).taps;
    if (!taps.length) return 0;
    writeXY(rt, px, py, taps[0], line);
    return 1;
  }),
  game_touch_count: B(I, [], (rt) => gameOf(rt).pointers.length),
  game_touch: B(I, [I, dblPtr, dblPtr], (rt, [i, px, py], line) => {
    const t = gameOf(rt).pointers[i];
    if (!t) return 0;
    writeXY(rt, px, py, [t[1], t[2]], line);
    return 1;
  }),
  game_touch_controls: B(T.void, [I, TEXT], (rt, [on, buttons]) => {
    gameOf(rt).ui = { controls: Boolean(num(on, 1)), buttons: [...str(buttons, "AB")].slice(0, 3) };
  }, 0),

  // ---------- 소리 ----------
  game_sound: B(T.void, [TEXT, D], (rt, [name, vol], line) => {
    // 들어 있는 소리, 사운드실에서 만든 소리 이름(D1.5.2 — 예: "hero.jump"), 소리 파일 주소 모두 돼요. 빈칸만 안 돼요.
    if (!name || /\s/.test(name)) {
      throw runtimeError(line, "소리 이름에는 빈칸이 없어야 해요", `예: "hero.jump", "내점프". 들어 있는 소리: ${SOUNDS.join(", ")}`);
    }
    gameOf(rt).sounds.push(["sound", name, ensureRange(num(vol, 1), 0, 2)]);
  }, 1),
  game_tone: B(T.void, [D, D, TEXT, D], (rt, [freq, sec, wave, vol], line) => {
    const w = str(wave, "square");
    if (!WAVES.includes(w)) throw runtimeError(line, `소리 모양 "${w}"를 알 수 없어요`, `${WAVES.join(", ")} 중 하나예요.`);
    gameOf(rt).sounds.push(["tone", freq, ensureRange(num(sec, 0.15), 0.01, 5), w, ensureRange(num(vol, 0.3), 0, 1)]);
  }, 1),

  // ---------- 시간·도우미 ----------
  game_time: B(D, [], (rt) => gameOf(rt).time),
  game_frame: B(I, [], (rt) => gameOf(rt).frame),
  game_fps: B(D, [], (rt) => gameOf(rt).fps),
  game_overlaps: B(I, [D, D, D, D, D, D, D, D], (rt, [ax, ay, aw, ah, bx, by, bw, bh]) => (ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah ? 1 : 0)),
  game_circles_touch: B(I, [D, D, D, D, D, D], (rt, [x1, y1, r1, x2, y2, r2]) => ((x1 - x2) ** 2 + (y1 - y2) ** 2 <= (r1 + r2) ** 2 ? 1 : 0)),
  game_distance: B(D, [D, D, D, D], (rt, [x1, y1, x2, y2]) => Math.hypot(x2 - x1, y2 - y1)),
  game_clamp: B(D, [D, D, D], (rt, [v, lo, hi]) => (v < lo ? lo : v > hi ? hi : v)),
  game_lerp: B(D, [D, D, D], (rt, [a, b, t]) => a + (b - a) * t),
  // 씨앗 있는 무작위(B4.2) — 파이썬 game.random 과 같은 mulberry32: 같은 씨앗이면 같은 수
  game_random: B(D, [D, D], (rt, [lo, hi]) => lo + rand01(gameOf(rt)) * (hi - lo)),
  game_random_int: B(I, [I, I], (rt, [lo, hi], line) => {
    if (hi < lo) throw runtimeError(line, "random_int(작은 수, 큰 수) 처럼 써요", "");
    return lo + Math.floor(rand01(gameOf(rt)) * (hi - lo + 1));
  }),
  game_seed: B(T.void, [I], (rt, [n]) => { gameOf(rt).rng = n >>> 0; }),
};

Object.assign(BUILTINS, GAME_BUILTINS);

// ---------- 게임 반복 ----------

/**
 * main 이 끝난 뒤: update/draw 가 있으면 게임, 그리기만 했으면 그림 한 장.
 * 돌려주는 것: null(게임 아님) / { picture } / { first, session }
 */
export function afterMain(rt, program) {
  const g = rt.game;
  const update = program.findFunction("update");
  const draw = program.findFunction("draw");
  if (!program.includes.has(H)) return null;
  if (!update && !draw) {
    if (!g || !g.hasOutput) return null;
    const picture = g.end();
    picture.size = [g.width, g.height];
    return { picture };
  }
  const state = gameOf(rt);
  const first = state.end();
  first.size = [state.width, state.height];
  return { first, update, draw, state };
}

/** update 의 매개변수: 없거나, 실수 하나(double dt) */
export function checkCallbacks(update, draw) {
  const bad = (fi, want) => compileError(fi.line, `${fi.name} 함수의 모양이 달라요`, want);
  if (update) {
    const ps = update.type.params;
    if (ps.length > 1 || (ps.length === 1 && ps[0].type.k !== "float")) {
      throw bad(update, "void update(double dt) 또는 void update(void) 로 만들어요. dt 는 지난 프레임부터 흐른 시간(초)이에요.");
    }
  }
  if (draw && draw.type.params.length) throw bad(draw, "void draw(void) 로 만들어요 (매개변수 없이).");
}
