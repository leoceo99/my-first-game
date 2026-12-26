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
import { GameLoop, showStill } from "./js/game/loop.js";
import { askAsync, askSync } from "./js/ai.js";
import { World as CoreWorld } from "./js/engine-core/physics.js";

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
      // 엔진 바탕(B4.1 한 벌): game_world.py 가 import 할 때 찾아요. 물리는 JS 바탕이 해요
      pyodide.registerJsModule("_bulssi_core", { World: CoreWorld });
      pyodide.globals.get("install_game")(gameSource, worldSource);
      // import turtle (py/turtle.py): 게임 엔진 위에서 거북이 그림을 그려요
      pyodide.globals.get("install_turtle")(await fetchRunner(runnerUrls.map((u) => u.replace("runner.", "turtle."))));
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

/** 기획실 표·저장 칸을 실행 전에 게임 모듈에 넣어요 (없으면 비워요 — 앞 실행 것이 남지 않게) */
function setGameData(gameData, saves) {
  try {
    const game = pyodide.pyimport("game");
    game._set_data(JSON.stringify(gameData || { tables: {} }));
    game._set_saves(JSON.stringify(saves || {}));
    game.destroy();
  } catch { /* 게임 엔진이 없으면 그냥 넘어가요 */ }
}

async function run({ runId, code, answers, seed, files, canvas, dpr, ai, gameData, saves }) {
  aiConn = ai || null;
  let result;
  loop.abandon(); // 혹시 남아 있던 게임은 조용히 정리해요
  try {
    if (!answers || answers.length === 0) await loadImports(code);
    setGameData(gameData, saves);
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
      aiDone = {};
      loop.start({
        runId, canvas, dpr, first: result.first,
        step: (dt, data) => JSON.parse(gameStepFn(dt, JSON.stringify(data))),
        end: (reason) => JSON.parse(gameEndFn(reason)),
        extra: (data) => {
          if (Object.keys(aiDone).length) {
            data.ai = aiDone; // 다 온 AI 답 (ai.ask_later)
            aiDone = {};
          }
        },
      });
      return; // 게임이 끝날 때 done 을 보내요
    } else {
      showStill(canvas, dpr, result.picture); // 반복 없이 그린 그림 한 장
    }
  }
  postMessage({ type: "done", runId, result });
}

// ---------- 게임 반복 (js/game/loop.js, C/C++ 워커와 같이 써요) ----------
const loop = new GameLoop();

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
  else loop.handle(msg);
};
