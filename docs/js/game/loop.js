// 게임 반복 (워커 안). 파이썬 워커와 C/C++ 워커가 같이 써요.
//
// 매 프레임: 화면에서 받은 입력을 모아 언어 쪽 step(dt, data) 에 넘기고, 돌려받은 명령 꾸러미로 그려요.
// 반복은 JS 가 돌리기 때문에 프레임 사이에 [멈춤]·입력 메시지를 바로 받을 수 있어요.
//
// 언어 쪽이 할 일:
//   step(dt, data) → { cmds, requests, sounds, size?, ui?, quit? } 또는 { error: true }
//   end(reason)    → 보통 실행이 끝났을 때와 같은 결과 { status, error, variables, ... }  (reason: quit / stopped)
//   extra(data)    → (있으면) 이번 프레임 입력에 더 넣을 것 (예: 다 온 AI 답)

import { Renderer } from "./render.js";

const now = () => performance.now();
const nextFrame = (fn) => (self.requestAnimationFrame ? self.requestAnimationFrame(fn) : setTimeout(() => fn(now()), 1000 / 60));

function freshInput() {
  return {
    held: new Set(), pressed: new Set(), released: new Set(), pointers: new Map(), taps: [], downs: [], ups: [],
    pointer: null, down: false, touch: false,
  };
}

/** 명령 꾸러미 하나를 적용해요 (크기 바꾸기, 부탁, 그리기, 소리, 화면 버튼) */
export function applyFrame(renderer, out) {
  if (out.size) {
    const [w, h] = out.size;
    if (w !== renderer.width || h !== renderer.height) renderer.resize(w, h);
    postMessage({ type: "game-size", width: w, height: h });
  }
  for (const req of out.requests || []) renderer.request(req);
  if (out.cmds && out.cmds.length) renderer.draw(out.cmds);
  if (out.sounds && out.sounds.length) postMessage({ type: "game-sound", list: out.sounds });
  if (out.ui) postMessage({ type: "game-ui", ui: out.ui });
  if (out.saved && out.saved.length) postMessage({ type: "game-saved", list: out.saved });
}

/** 반복 없이 그린 그림 한 장 */
export function showStill(canvas, dpr, picture) {
  const renderer = new Renderer(canvas, dpr);
  applyFrame(renderer, picture);
  postMessage({ type: "game-start", width: renderer.width, height: renderer.height, still: true });
}

export class GameLoop {
  constructor() {
    this.game = null;
  }

  get running() {
    return this.game !== null;
  }

  /** 게임을 시작해요. 끝나면 {type: "done", runId, result} 를 보내요. */
  start({ runId, canvas, dpr, first, step, end, extra }) {
    const renderer = new Renderer(canvas, dpr);
    this.game = {
      runId, renderer, step, end, extra, input: freshInput(), started: now(), last: now(), frame: 0,
      fps: 0, fpsCount: 0, fpsSince: now(), stop: null,
    };
    applyFrame(renderer, first);
    postMessage({ type: "game-start", width: renderer.width, height: renderer.height });
    nextFrame((t) => this.tick(t));
  }

  tick(time) {
    const g = this.game;
    if (!g) return;
    if (g.stop) return this.finish(g.stop);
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
    if (g.extra) g.extra(data);
    inp.pressed = new Set();
    inp.released = new Set();
    inp.taps = [];
    inp.downs = [];
    inp.ups = [];
    for (const problem of g.renderer.takeProblems()) postMessage({ type: "output", stream: "stderr", text: `${problem}\n` });
    let out;
    try {
      out = g.step(dt, data);
    } catch (err) {
      postMessage({ type: "output", stream: "stderr", text: `게임 엔진 오류: ${err && err.message ? err.message : err}\n` });
      return this.finish("quit");
    }
    if (out.error) return this.finish("quit");
    try {
      applyFrame(g.renderer, out);
    } catch (err) {
      postMessage({ type: "output", stream: "stderr", text: `그리기 오류: ${err && err.message ? err.message : err}\n` });
    }
    if (out.quit) return this.finish("quit");
    nextFrame((t2) => this.tick(t2));
  }

  finish(reason) {
    const g = this.game;
    this.game = null;
    if (!g) return;
    let result;
    try {
      result = g.end(reason);
    } catch (err) {
      result = { status: "error", variables: [], error: { type: "EngineError", message: String(err), line: null, suggestion: null, traceback: String(err) } };
    }
    postMessage({ type: "game-end" });
    postMessage({ type: "done", runId: g.runId, result });
  }

  /** 새로 실행하기 전에 남은 게임을 조용히 끝내요 (결과는 보내지 않아요) */
  abandon() {
    const g = this.game;
    if (!g) return;
    this.game = null;
    try { g.end("stopped"); } catch { /* 무시 */ }
  }

  /** 게임 메시지(game-input / game-stop / game-peek)면 처리하고 true */
  handle(msg) {
    if (msg.type === "game-input") this.onInput(msg.events);
    else if (msg.type === "game-stop") { if (this.game) this.game.stop = "stopped"; }
    else if (msg.type === "game-peek") {
      postMessage({ type: "game-pixel", id: msg.id, rgba: this.game ? this.game.renderer.peek(msg.x, msg.y) : null });
    } else return false;
    return true;
  }

  /** 화면에서 온 입력들 */
  onInput(events) {
    if (!this.game) return;
    const inp = this.game.input;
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
}
