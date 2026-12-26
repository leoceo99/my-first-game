// 언어 엔진(Web Worker)을 켜고, 코드를 실행하고, 입력을 전달하고, 멈추게 해요.
// 파이썬은 Pyodide 엔진(worker.js), C는 우리가 만든 C 실행기(c-worker.js)를 써요.
//
// 상태: "loading" → "ready" ⇄ "running" ⇄ "waiting"(input 답을 기다림), 또는 "failed"

import { NATIVE } from "./native.js";

export const PYODIDE_VERSION = "314.0.7";
// 같은 엔진 파일을 두 곳에서 받을 수 있어요. 앞의 곳이 막혀 있으면 다음 곳을 써요.
// 앞의 것은 Pyodide 공식 주소(Claude 미리보기에서도 허용돼요), 뒤의 것은 npm 사본이에요.
const CDN_BASES = [
  `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`,
  `https://cdn.jsdelivr.net/npm/pyodide@${PYODIDE_VERSION}/`,
];

/**
 * 엔진 파일 위치 목록.
 * 앱 안에서는 앱에 같이 넣은 사본을 써요 (인터넷 없이도 돼요). 테스트할 때는 ?engine=local 로 같은 사본을 써요.
 */
export function engineBases() {
  const local = new URL("../vendor/pyodide/", import.meta.url).href;
  if (NATIVE) return [local, ...CDN_BASES];
  try {
    if (new URLSearchParams(location.search).get("engine") === "local") return [local];
  } catch { /* 주소를 읽을 수 없는 환경 */ }
  return CDN_BASES;
}

// 파이썬 코드가 게임 엔진을 쓰는지 (import game / from game import)
// import game / import random, game / import game as g / from game import … (runner.py 의 _GAME_IMPORT 와 같아요)
const GAME_RE = /^[ \t]*(?:import[ \t]+(?:[\w.]+(?:[ \t]+as[ \t]+\w+)?[ \t]*,[ \t]*)*(?:game|turtle)\b|from[ \t]+(?:game|turtle)[ \t]+import\b)/m;

// C/C++ 코드가 게임 명령을 쓰는지 (#include "game.h" / <game.h>)
const C_GAME_RE = /^[ \t]*#[ \t]*include[ \t]*[<"]game\.h[>"]/m;

export class Engine {
  constructor(handlers, lang = "python") {
    this.handlers = handlers;
    this.lang = lang;
    this.state = "off";
    this.worker = null;
    this.label = "";
    this.current = null;
    this.pendingCode = null;
    this.runCounter = 0;
    this.readyWaiters = [];
    this.converts = new Map();
    this.gameRunning = false;
    this.peeks = new Map();
  }

  /** 엔진이 준비될 때까지 기다려요 (꺼져 있으면 켜요) */
  whenReady() {
    if (this.state === "ready") return Promise.resolve();
    if (this.state === "off" || this.state === "failed") this.start();
    return new Promise((resolve, reject) => this.readyWaiters.push({ resolve, reject }));
  }

  /** 파이썬 코드를 C++ 코드로 바꿔요 → {ok, code, notes} */
  async convert(code) {
    await this.whenReady();
    const id = ++this.runCounter;
    return new Promise((resolve) => {
      this.converts.set(id, resolve);
      this.worker.postMessage({ type: "convert", id, code });
    });
  }

  get busy() {
    return this.state === "running" || this.state === "waiting";
  }

  setState(state) {
    this.state = state;
    if (state === "ready" || state === "failed") {
      const waiters = this.readyWaiters;
      this.readyWaiters = [];
      for (const w of waiters) (state === "ready" ? w.resolve() : w.reject(new Error("엔진을 시작하지 못했어요")));
    }
    this.handlers.onState?.(state);
  }

  start() {
    this.worker?.terminate();
    if (this.gameRunning) {
      this.gameRunning = false;
      this.handlers.onGameEnd?.();
    }
    const file = this.lang === "c" || this.lang === "cpp" ? "../c-worker.js" : "../worker.js";
    const worker = new Worker(new URL(file, import.meta.url), { type: "module" });
    this.worker = worker;
    this.current = null;
    this.setState("loading");
    worker.onmessage = (event) => {
      if (worker === this.worker) this.onMessage(event.data);
    };
    worker.onerror = (event) => {
      if (worker !== this.worker) return;
      event.preventDefault?.();
      this.setState("failed");
      this.handlers.onFatal?.(event.message || "엔진을 시작하지 못했어요.");
    };
    worker.postMessage({
      type: "init",
      lang: this.lang,
      bases: engineBases(),
      // runner.txt는 .py 파일을 올릴 수 없는 곳(예: 미리보기 페이지)에 올린 같은 파일이에요.
      runnerUrls: ["../py/runner.py", "../py/runner.txt"].map((p) => new URL(p, import.meta.url).href),
    });
  }

  onMessage(msg) {
    switch (msg.type) {
      case "progress":
        this.handlers.onProgress?.(msg.text);
        break;
      case "ready":
        this.label = msg.label || `Python ${String(msg.python).split(".").slice(0, 2).join(".")}`;
        this.setState("ready");
        if (this.pendingCode !== null) {
          const code = this.pendingCode;
          this.pendingCode = null;
          this.run(code, this.pendingExtra || {});
        }
        break;
      case "fatal":
        this.setState("failed");
        this.handlers.onFatal?.(msg.message);
        break;
      case "output":
        if (this.current) this.handlers.onOutput?.(msg.stream, msg.text);
        break;
      case "input":
        if (!this.current) return;
        this.current.asked += 1;
        this.setState("waiting");
        this.handlers.onInput?.(msg.prompt);
        break;
      case "game-start":
        if (!this.current) return;
        this.gameRunning = !msg.still;
        this.handlers.onGameStart?.(msg);
        break;
      case "game-size":
        this.handlers.onGameSize?.(msg.width, msg.height);
        break;
      case "game-sound":
        this.handlers.onGameSound?.(msg.list);
        break;
      case "game-saved":
        // 게임이 game.save 한 칸: 화면(앱)이 게임 몫 저장소에 써요. data 가 null 이면 지운 칸
        for (const [slot, data] of msg.list) this.handlers.onGameSave?.(slot, data);
        break;
      case "game-ui":
        this.handlers.onGameUi?.(msg.ui);
        break;
      case "game-stats":
        this.handlers.onGameStats?.(msg.fps);
        break;
      case "game-end":
        this.gameRunning = false;
        this.handlers.onGameEnd?.();
        break;
      case "game-pixel": {
        const resolve = this.peeks.get(msg.id);
        this.peeks.delete(msg.id);
        resolve?.(msg.rgba);
        break;
      }
      case "converted": {
        const resolve = this.converts.get(msg.id);
        this.converts.delete(msg.id);
        resolve?.(msg.result);
        break;
      }
      case "done": {
        if (!this.current || msg.runId !== this.current.runId) return;
        if (msg.result.status === "waiting") return; // replay 방식: 답을 기다리는 중
        const run = this.current;
        this.current = null;
        this.setState("ready");
        this.handlers.onDone?.(msg.result, run);
        break;
      }
      default:
        break;
    }
  }

  /** 코드를 실행해요. 엔진이 아직 준비 중이면 준비되자마자 실행하고 "queued"를 돌려줘요. */
  run(code, extra = {}) {
    if (this.state !== "ready") {
      this.pendingCode = code;
      this.pendingExtra = extra;
      if (this.state === "failed" || this.state === "off") this.start();
      return "queued";
    }
    this.current = {
      runId: ++this.runCounter,
      code,
      answers: [],
      asked: 0,
      seed: Math.floor(Math.random() * 2 ** 31),
      time: Math.floor(Date.now() / 1000),
      files: extra.files || {},
      gameData: extra.gameData || null, // 기획실 표 {tables} (B4.10.3) — 게임이 data.표[줄].칸 으로 읽어요
      saves: extra.saves || null,       // 이 게임 몫 저장 칸 {칸: 저장 꼴} (B4.10.1)
      gameView: extra.gameView || null,
      ai: extra.ai || null, // AI 연결 (열쇠 포함): 워커에게만 넘겨요
    };
    this.send();
    return "started";
  }

  send() {
    const run = this.current;
    this.setState("running");
    const msg = {
      type: "run", runId: run.runId, code: run.code, answers: run.answers, seed: run.seed, time: run.time, files: run.files,
      gameData: run.gameData, saves: run.saves, lang: this.lang, ai: run.ai,
    };
    const transfer = [];
    // 게임 코드면 새 그림판을 만들어 워커에게 넘겨요 (워커가 직접 그려요)
    const isGame = this.lang === "python" ? GAME_RE.test(run.code) : C_GAME_RE.test(run.code);
    if (run.gameView && isGame) {
      const made = run.gameView.newCanvas();
      if (made) {
        msg.canvas = made.canvas;
        msg.dpr = made.dpr;
        transfer.push(made.canvas);
      }
    }
    this.worker.postMessage(msg, transfer);
  }

  /** 게임 중 워커에게 입력 등을 보내요 */
  sendGame(msg) {
    if (this.gameRunning && this.worker) this.worker.postMessage(msg);
  }

  /** 테스트용: 게임 그림판 (x, y) 자리의 색 [r, g, b, a] */
  peek(x, y) {
    if (!this.gameRunning) return Promise.resolve(null);
    const id = ++this.runCounter;
    return new Promise((resolve) => {
      this.peeks.set(id, resolve);
      this.worker.postMessage({ type: "game-peek", id, x, y });
    });
  }

  /** input()에 대한 답을 보내요 (null이면 입력 끝, EOF). 지금까지의 답을 모두 넣어 처음부터 다시 실행해요. */
  answer(value) {
    if (this.state !== "waiting" || !this.current) return;
    this.current.answers.push(value);
    this.send();
  }

  /**
   * 실행을 멈춰요. 계산 중이었다면 엔진을 새로 켜야 해서 잠시 "loading"이 돼요.
   * 게임 중이면 게임 반복만 끝내고 "game" 을 돌려줘요 (엔진은 그대로라 바로 다시 실행할 수 있어요).
   */
  stop() {
    this.pendingCode = null;
    if (!this.busy) return false;
    if (this.gameRunning && this.current) {
      const runId = this.current.runId;
      this.worker.postMessage({ type: "game-stop" });
      // 한 프레임 안에서 끝나지 않는 계산(무한 반복)에 빠졌다면 워커가 대답을 못 해요. 그때는 엔진을 새로 켜요.
      setTimeout(() => {
        if (this.current && this.current.runId === runId && this.gameRunning) {
          this.current = null;
          this.start();
          this.handlers.onStopped?.();
        }
      }, 1500);
      return "game";
    }
    if (this.state === "waiting") {
      this.current = null; // 답을 기다릴 때는 이미 실행이 끝나 있어서 그냥 버리면 돼요.
      this.setState("ready");
    } else {
      this.start();
    }
    return true;
  }
}
