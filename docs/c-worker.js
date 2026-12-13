/* 불씨 C 엔진 (모듈 Web Worker).
 *
 * 우리가 만든 C 실행기(js/c/)로 코드를 실행해요. 파이썬 엔진과 같은 메시지를 주고받아요.
 * scanf 같은 입력은 파이썬과 같은 "다시 실행" 방식이에요.
 * #include "game.h" 로 게임을 만들면 파이썬과 같은 게임 반복(js/game/loop.js)과 그림판을 써요.
 */
import { runC } from "./js/c/index.js";
import { GameLoop, showStill } from "./js/game/loop.js";

const loop = new GameLoop();

function run(msg) {
  loop.abandon(); // 혹시 남아 있던 게임은 조용히 정리해요
  let result;
  try {
    result = runC(msg.code, {
      answers: msg.answers,
      startTime: msg.time,
      tzOffset: new Date().getTimezoneOffset(),
      dialect: msg.lang === "cpp" ? "cpp" : "c",
      files: msg.files || {},
      onOutput: (text) => postMessage({ type: "output", stream: "stdout", text }),
      onInput: (prompt) => postMessage({ type: "input", prompt }),
    });
  } catch (err) {
    result = {
      status: "error",
      error: { type: "C 실행기 오류", title: "실행기 내부 오류가 났어요", detail: String(err && err.message ? err.message : err), message: "", line: null },
      variables: [],
    };
  }
  if (result.status === "game" || result.picture) {
    if (!msg.canvas) {
      if (result.session) result.session.end("stopped");
      result = {
        status: "error",
        variables: [],
        error: { type: "게임 오류", title: "이 기기의 브라우저에서는 게임 그림판을 쓸 수 없어요", detail: "iPadOS 16.4 이상이 필요해요.", message: "", line: null },
      };
    } else if (result.status === "game") {
      const { step, end } = result.session;
      loop.start({ runId: msg.runId, canvas: msg.canvas, dpr: msg.dpr, first: result.first, step, end });
      return; // 게임이 끝날 때 done 을 보내요
    } else {
      showStill(msg.canvas, msg.dpr, result.picture);
      delete result.picture;
    }
  }
  postMessage({ type: "done", runId: msg.runId, result });
}

self.onmessage = (event) => {
  const msg = event.data;
  if (msg.type === "init") {
    postMessage({ type: "ready", label: msg.lang === "cpp" ? "C++" : "C" });
    return;
  }
  if (msg.type === "run") run(msg);
  else loop.handle(msg);
};
