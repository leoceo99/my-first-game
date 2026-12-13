/* 불씨 파이썬 엔진 (모듈 Web Worker).
 *
 * 화면과 따로 돌아가기 때문에, 사용자 코드가 무한 반복에 빠져도 화면은 멈추지 않고
 * [멈춤]을 누르면 이 워커를 통째로 끝낼 수 있어요.
 *
 * 화면 → 워커: {type: "init", bases, runnerUrls} / {type: "run", runId, code, answers, seed, canvas?, dpr?}
 *              (run 에는 ai: {provider, key, model, baseUrl} 도 — 설정에서 AI 를 연결했을 때만)
 *              게임 중: {type: "game-input", events} / {type: "game-stop"} / {type: "game-peek", id, x, y}
 * 워커 → 화면: {type: "progress"|"ready"|"fatal"|"output"|"input"|"done", ...}
 *              게임: {type: "game-start"|"game-size"|"game-sound"|"game-ui"|"game-stats"|"game-end"|"game-pixel", ...}
 */
import { Renderer } from "./js/game/render.js";
import { askAsync, askSync } from "./js/ai.js";

let pyodide = null;
let runFn = null;
let gameStepFn = null; // 게임 한 프레임 (py/runner.py game_step)
let gameEndFn = null;
let convertFn = null; // 파이썬 → C++ 변환기 (py/convert.py)

// input()은 "다시 실행" 방식으로 처리해요: 답이 필요하면 실행을 멈추고 질문을 보내고,
// 답을 받으면 지금까지의 답을 모두 넣어 처음부터 다시 실행해요 (이미 본 출력은 숨겨요).
// 서비스 워커로 실제로 기다리는 방식은 아이패드(WebKit)에서 기다리는 도중 끊겨서 쓰지 않아요.
const bridge = {
  post_output(stream, text) {
    postMessage({ type: "output", stream, text });
  },
  post_input_request(prompt) {
    postMessage({ type: "input", prompt });
  },
};

// ---------- AI 연결 (import ai) ----------
// 열쇠는 여기(JS)에만 있고 파이썬에는 주지 않아요. 파이썬은 질문(JSON)만 넘겨요.
let aiConn = null;
let aiJobCount = 0;
let aiDone = {}; // 게임 중 ai.ask_later 의 다 온 답 (다음 프레임에 파이썬에게 넘겨요)
const aiModule = {
  configured: () => Boolean(aiConn),
  // 기다려서 묻기: 워커에서는 동기 XHR 을 쓸 수 있어서 파이썬의 ai.ask() 가 답을 바로 돌려받아요
  request: (json) => JSON.stringify(aiConn ? askSync(aiConn, JSON.parse(json)) : { error: "AI 가 연결되지 않았어요" }),
  start: (json) => {
    const id = ++aiJobCount;
    const conn = aiConn;
    const finish = (out) => { aiDone[id] = out; };
    if (!conn) finish({ error: "AI 가 연결되지 않았어요" });
    else askAsync(conn, JSON.parse(json)).then(finish, (err) => finish({ error: String(err && err.message ? err.message : err) }));
    return id;
  },
};

function progress(text) {
  postMessage({ type: "progress", text });
}

async function loadEngine(bases) {
  const problems = [];
  for (const [i, base] of bases.entries()) {
    const where = bases.length > 1 ? ` (${i + 1}/${bases.length})` : "";
    try {
      // 엔진은 데이터 파일을 받지 못하면 오류 없이 영원히 기다려요.
      // 그래서 먼저 작은 파일로 이 주소에서 받을 수 있는지 확인해요.
      progress(`엔진 주소 확인 중${where}`);
      const check = await fetch(`${base}pyodide-lock.json`);
      if (!check.ok) throw new Error(`HTTP ${check.status}`);
      progress(`엔진 받는 중${where}`);
      const { loadPyodide } = await import(`${base}pyodide.mjs`);
      return await loadPyodide({ indexURL: base });
    } catch (err) {
      problems.push(`${base}: ${err && err.message ? err.message : err}`);
    }
  }
  throw new Error(problems.join(" / "));
}

async function fetchRunner(urls) {
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.text();
    } catch { /* 다음 주소를 시도해요 */ }
  }
  throw new Error("실행 도구(runner.py)를 불러오지 못했어요");
}

async function init({ bases, runnerUrls }) {
  try {
    pyodide = await loadEngine(bases);
    progress("파이썬 시작 중");
    const source = await fetchRunner(runnerUrls);
    pyodide.runPython(source);
    runFn = pyodide.globals.get("run");
    gameStepFn = pyodide.globals.get("game_step");
    gameEndFn = pyodide.globals.get("game_end");
    try {
      // import game 으로 쓰는 게임 엔진 (py/game.py + py/game_world.py 가 한 모듈)
      const [gameSource, worldSource] = await Promise.all([
        fetchRunner(runnerUrls.map((u) => u.replace("runner.", "game."))),
        fetchRunner(runnerUrls.map((u) => u.replace("runner.", "game_world."))),
      ]);
      pyodide.globals.get("install_game")(gameSource, worldSource);
    } catch {
      // 게임 엔진을 못 받아도 보통 실행은 돼요. import game 을 쓰면 ModuleNotFoundError 가 나요
    }
    try {
      // import ai (py/ai.py): 실제 요청은 위의 aiModule(JS)이 보내요
      pyodide.registerJsModule("_bulssi_ai", aiModule);
      pyodide.globals.get("install_ai")(await fetchRunner(runnerUrls.map((u) => u.replace("runner.", "ai."))));
    } catch {
      // AI 모듈을 못 받아도 보통 실행은 돼요. import ai 를 쓰면 ModuleNotFoundError 가 나요
    }
    try {
      // 변환기는 실행기와 이름이 섞이지 않게 따로 된 이름 공간에서 불러와요
      const convertSource = await fetchRunner(runnerUrls.map((u) => u.replace("runner.", "convert.")));
      const ns = pyodide.globals.get("dict")();
      pyodide.runPython(convertSource, { globals: ns });
      convertFn = ns.get("convert_json");
    } catch {
      convertFn = null; // 변환기를 못 받아도 실행은 할 수 있어요
    }
    const python = pyodide.runPython("import sys; sys.version.split()[0]");
    postMessage({ type: "ready", python });
  } catch (err) {
    postMessage({ type: "fatal", message: String(err && err.message ? err.message : err) });
  }
}

const triedPackages = new Set();

/** import numpy 처럼 외부 패키지를 쓰면, 실행 전에 엔진 저장소에서 받아 와요 (한 번만). */
async function loadImports(code) {
  try {
    const wanted = pyodide.pyimport("pyodide.code").find_imports(code).toJs();
    const fresh = wanted.filter((name) => !triedPackages.has(name));
    if (fresh.length === 0) return;
    fresh.forEach((name) => triedPackages.add(name));
    await pyodide.loadPackagesFromImports(code, {
      messageCallback: (m) => { if (/^Loading /.test(m)) postMessage({ type: "output", stream: "stdout", text: `(${m.replace("Loading ", "패키지 받는 중: ")})\n` }); },
      errorCallback: () => {},
    });
  } catch {
    // 받지 못한 패키지는 실행할 때 ModuleNotFoundError로 알려 줘요
  }
}

async function run({ runId, code, answers, seed, files, canvas, dpr, ai }) {
  aiConn = ai || null;
  let result;
  stopGame(); // 혹시 남아 있던 게임은 조용히 정리해요
  try {
    if (!answers || answers.length === 0) await loadImports(code);
    const json = runFn(code, JSON.stringify(answers || []), seed, "replay", bridge, JSON.stringify(files || {}));
    result = JSON.parse(json);
  } catch (err) {
    result = {
      status: "error",
      error: { type: "EngineError", message: String(err), line: null, suggestion: null, traceback: String(err) },
      variables: [],
    };
  }
  if (result.status === "game" || result.picture) {
    if (!canvas) {
      result = {
        status: "error",
        variables: [],
        error: {
          type: "GameError",
          message: "이 기기의 브라우저에서는 게임 그림판을 쓸 수 없어요 (iPadOS 16.4 이상이 필요해요).",
          line: null, suggestion: null, traceback: "",
        },
      };
      if (gameEndFn) gameEndFn("stopped");
    } else if (result.status === "game") {
      startGame(runId, canvas, dpr, result.first);
      return; // 게임이 끝날 때 done 을 보내요
    } else {
      // 반복 없이 그린 그림 한 장
      const renderer = new Renderer(canvas, dpr);
      applyFrame(renderer, result.picture);
      postMessage({ type: "game-start", width: renderer.width, height: renderer.height, still: true });
    }
  }
  postMessage({ type: "done", runId, result });
}

// ---------- 게임 반복 ----------
// 매 프레임: 화면에서 받은 입력을 모아 파이썬 game_step() 에 넘기고, 돌려받은 명령으로 그려요.
// 반복은 JS 가 돌리기 때문에 프레임 사이에 [멈춤]·입력 메시지를 바로 받을 수 있어요.
let game = null;

const now = () => performance.now();
const nextFrame = (fn) => (self.requestAnimationFrame ? self.requestAnimationFrame(fn) : setTimeout(() => fn(now()), 1000 / 60));

function freshInput() {
  return {
    held: new Set(), pressed: new Set(), released: new Set(), pointers: new Map(), taps: [], downs: [], ups: [],
    pointer: null, down: false, touch: false,
  };
}

function startGame(runId, canvas, dpr, first) {
  const renderer = new Renderer(canvas, dpr);
  aiDone = {};
  game = {
    runId, renderer, input: freshInput(), started: now(), last: now(), frame: 0,
    fps: 0, fpsCount: 0, fpsSince: now(), stop: null,
  };
  applyFrame(renderer, first);
  postMessage({ type: "game-start", width: renderer.width, height: renderer.height });
  nextFrame(tick);
}

/** 명령 꾸러미 하나를 적용해요 (크기 바꾸기, 부탁, 그리기, 소리, 화면 버튼) */
function applyFrame(renderer, out) {
  if (out.size) {
    const [w, h] = out.size;
    if (w !== renderer.width || h !== renderer.height) renderer.resize(w, h);
    postMessage({ type: "game-size", width: w, height: h });
  }
  for (const req of out.requests || []) renderer.request(req);
  if (out.cmds && out.cmds.length) renderer.draw(out.cmds);
  if (out.sounds && out.sounds.length) postMessage({ type: "game-sound", list: out.sounds });
  if (out.ui) postMessage({ type: "game-ui", ui: out.ui });
}

function tick(time) {
  const g = game;
  if (!g) return;
  if (g.stop) return finishGame(g.stop);
  const t = typeof time === "number" ? time : now();
  const dt = Math.min(Math.max((t - g.last) / 1000, 0), 0.1); // 오래 멈췄다 돌아와도 한 번에 너무 많이 움직이지 않게
  g.last = t;
  g.frame += 1;
  g.fpsCount += 1;
  if (t - g.fpsSince >= 500) {
    g.fps = (g.fpsCount * 1000) / (t - g.fpsSince);
    g.fpsCount = 0;
    g.fpsSince = t;
    postMessage({ type: "game-stats", fps: g.fps });
  }
  const inp = g.input;
  const data = {
    keys: [...inp.held], pressed: [...inp.pressed], released: [...inp.released],
    pointers: [...inp.pointers.entries()].map(([id, p]) => [id, p.x, p.y]),
    taps: inp.taps, downs: inp.downs, ups: inp.ups, pointer: inp.pointer, down: inp.down, touch: inp.touch,
    images: g.renderer.takeSizes(), time: (t - g.started) / 1000, frame: g.frame, fps: g.fps,
  };
  if (Object.keys(aiDone).length) {
    data.ai = aiDone;
    aiDone = {};
  }
  inp.pressed = new Set();
  inp.released = new Set();
  inp.taps = [];
  inp.downs = [];
  inp.ups = [];
  for (const problem of g.renderer.takeProblems()) postMessage({ type: "output", stream: "stderr", text: `${problem}\n` });
  let out;
  try {
    out = JSON.parse(gameStepFn(dt, JSON.stringify(data)));
  } catch (err) {
    postMessage({ type: "output", stream: "stderr", text: `게임 엔진 오류: ${err && err.message ? err.message : err}\n` });
    return finishGame("quit");
  }
  if (out.error) return finishGame("quit");
  try {
    applyFrame(g.renderer, out);
  } catch (err) {
    postMessage({ type: "output", stream: "stderr", text: `그리기 오류: ${err && err.message ? err.message : err}\n` });
  }
  if (out.quit) return finishGame("quit");
  nextFrame(tick);
}

function finishGame(reason) {
  const g = game;
  game = null;
  if (!g) return;
  let result;
  try {
    result = JSON.parse(gameEndFn(reason));
  } catch (err) {
    result = { status: "error", variables: [], error: { type: "EngineError", message: String(err), line: null, suggestion: null, traceback: String(err) } };
  }
  postMessage({ type: "game-end" });
  postMessage({ type: "done", runId: g.runId, result });
}

/** 새로 실행하기 전에 남은 게임을 조용히 끝내요 (결과는 보내지 않아요) */
function stopGame() {
  if (!game) return;
  game = null;
  try { gameEndFn("stopped"); } catch { /* 무시 */ }
}

/** 화면에서 온 입력 하나 */
function onInput(events) {
  if (!game) return;
  const inp = game.input;
  for (const e of events) {
    switch (e.t) {
      case "kd":
        if (!inp.held.has(e.k)) inp.pressed.add(e.k);
        inp.held.add(e.k);
        break;
      case "ku":
        if (inp.held.delete(e.k)) inp.released.add(e.k);
        break;
      case "pd":
        inp.pointers.set(e.id, { x: e.x, y: e.y });
        inp.pointer = [e.x, e.y];
        inp.down = true;
        inp.taps.push([e.x, e.y]);
        inp.downs.push([e.id, e.x, e.y]);
        if (e.touch) inp.touch = true;
        break;
      case "pm":
        if (inp.pointers.has(e.id)) inp.pointers.set(e.id, { x: e.x, y: e.y });
        inp.pointer = [e.x, e.y];
        break;
      case "pu":
        inp.pointers.delete(e.id);
        inp.ups.push([e.id, e.x, e.y]);
        inp.down = inp.pointers.size > 0;
        if (e.mouse) inp.pointer = [e.x, e.y];
        else if (!inp.down) inp.pointer = null;
        break;
      case "pl": // 마우스가 그림판 밖으로
        if (!inp.down) inp.pointer = null;
        break;
      case "blur": // 창을 떠나면 누르고 있던 키를 모두 뗀 걸로
        for (const k of inp.held) inp.released.add(k);
        inp.held.clear();
        inp.pointers.clear();
        inp.down = false;
        break;
      default:
        break;
    }
  }
}

function convert({ id, code }) {
  let result;
  try {
    if (!convertFn) throw new Error("변환기를 불러오지 못했어요");
    result = JSON.parse(convertFn(code));
  } catch (err) {
    result = { ok: false, code: "", notes: [`변환 중에 문제가 생겼어요: ${err && err.message ? err.message : err}`] };
  }
  postMessage({ type: "converted", id, result });
}

self.onmessage = (event) => {
  const msg = event.data;
  if (msg.type === "init") init(msg);
  else if (msg.type === "run") run(msg);
  else if (msg.type === "convert") convert(msg);
  else if (msg.type === "game-input") onInput(msg.events);
  else if (msg.type === "game-stop") { if (game) game.stop = "stopped"; }
  else if (msg.type === "game-peek") {
    postMessage({ type: "game-pixel", id: msg.id, rgba: game ? game.renderer.peek(msg.x, msg.y) : null });
  }
};
