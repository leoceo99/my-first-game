// node --test tests/  — C/C++ 게임 명령 (#include "game.h", docs/js/c/game.js). 파이썬 game 과 같은 명령 목록이 나와야 해요.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runC } from "../docs/js/c/index.js";

function run(code, dialect = "c") {
  let out = "";
  const result = runC(code, { dialect, onOutput: (t) => { out += t; } });
  return { result, out: () => out };
}

test("C: update/draw 게임 반복, 키 입력, 톡 누르기, printf", () => {
  const { result, out } = run(`#include <stdio.h>
#include "game.h"
double x = 10;
void update(double dt) {
    if (game_key("right")) x += 100 * dt;
}
void draw(void) {
    game_clear("black");
    game_circle(x, 100, 5, game_rgb(255, 200, 0));
    double px, py;
    if (game_tapped(&px, &py)) printf("톡 %.0f %.0f\\n", px, py);
}
int main(void) {
    game_screen(320, 200);
    return 0;
}`);
  assert.equal(result.status, "game");
  assert.deepEqual(result.first.size, [320, 200]);
  const frame = result.session.step(0.5, { keys: ["right"], taps: [[3, 4]], frame: 1 });
  // 파이썬 tests/test_game.py 의 첫 테스트와 같은 명령이에요
  assert.deepEqual(frame.cmds, [["clear", "black"], ["circle", 60, 100, 5, "rgb(255,200,0)", 0]]);
  assert.equal(out(), "톡 3 4\n");
  const done = result.session.end("stopped");
  assert.equal(done.status, "stopped");
  assert.equal(done.game, true);
  assert.deepEqual(done.variables.map((v) => [v.name, v.value]), [["x", "60.0"]]);
});

test("C++: game:: 이름, using namespace game, std::string 글자, 기본값, quit", () => {
  const { result } = run(`#include <string>
#include "game.h"
using namespace std;
int n = 0;
void draw() {
    game::clear();
    string s = "점수 " + to_string(n);
    game::text(s, 10, 10, 30, "gold", "center", true);
    n++;
    if (n == 2) game::quit();
}
int main() {}`, "cpp");
  assert.equal(result.status, "game");
  assert.deepEqual(result.session.step(1 / 60, {}).cmds, [["clear", "black"], ["text", "점수 0", 10, 10, 30, "gold", "center", true, 0, -1]]);
  const second = result.session.step(1 / 60, {});
  assert.equal(second.quit, true);
  assert.equal(result.session.end("quit").status, "ok");

  const ns = run(`#include "game.h"
using namespace game;
void draw() { rect(1, 2, 3, 4, "red", 2); }
int main() {}`, "cpp").result;
  assert.deepEqual(ns.session.step(0, {}).cmds, [["rect", 1, 2, 3, 4, "red", 2, 0]]);
});

test("update/draw 없이 그리면 그림 한 장", () => {
  const { result } = run(`#include "game.h"
int main(void) { game_rect(1, 2, 3, 4); return 0; }`);
  assert.equal(result.status, "ok");
  assert.deepEqual(result.picture.cmds, [["rect", 1, 2, 3, 4, "white", 0, 0]]);
  assert.deepEqual(result.picture.size, [960, 540]);
  // game.h 를 넣지 않은 보통 프로그램은 그대로
  assert.equal(run("int main(void) { return 0; }").result.picture, undefined);
});

test("그림 배열·다각형·빛·카메라·소리", () => {
  const { result } = run(`#include "game.h"
const char *cat[] = {"..O..", ".OOO."};
int main(void) {
    game_pixel_art("cat", cat, 2, "O=orange", 4);
    game_image("cat", 50, 60);
    double xy[] = {0, 0, 10, 0, 5, 5};
    game_polygon(xy, 3, "red");
    game_light(1, 2, 3);
    game_darkness(0.5);
    game_camera(10, 20, 2);
    game_rect(0, 0, 1, 1);
    game_camera_end();
    game_sound("coin");
    game_tone(440);
    return 0;
}`);
  assert.equal(result.status, "ok", JSON.stringify(result.error));
  const p = result.picture;
  assert.deepEqual(p.requests, [["pixels", "cat", ["..O..", ".OOO."], { O: "orange" }, 4]]);
  assert.deepEqual(p.cmds, [
    ["image", "cat", 50, 60, 20, 8, 0, 1, false, true, null],
    ["poly", [0, 0, 10, 0, 5, 5], "red", 0],
    ["dark", "#03020a", 0.5, [[1, 2, 3, 0.6]]],
    ["push"], ["translate", 480, 270], ["scale", 2, 2], ["translate", -10, -20], ["rect", 0, 0, 1, 1, "white", 0, 0], ["pop"],
  ]);
  assert.deepEqual(p.sounds, [["sound", "coin", 1], ["tone", 440, 0.15, "square", 0.3]]);
});

test("친절한 오류: 값 개수, update 모양, 숫자를 글자 자리에, 프레임 안의 오류, 게임 중 scanf", () => {
  const e1 = run(`#include "game.h"
int main(void) { game_circle(1, 2); return 0; }`).result;
  assert.equal(e1.status, "error");
  assert.match(e1.error.title, /3~5개/);

  const e2 = run(`#include "game.h"
void update(int dt) {}
int main(void) { return 0; }`).result;
  assert.match(e2.error.title, /update 함수의 모양/);
  assert.equal(e2.error.line, 2);

  const e3 = run(`#include "game.h"
int main(void) { game_text(5, 1, 2); return 0; }`).result;
  assert.match(e3.error.title, /글자/);
  assert.match(e3.error.detail, /sprintf/);

  const e4 = run(`#include "game.h"
int *p = 0;
void update(double dt) { if (game_frame() == 2) *p = 1; }
int main(void) { return 0; }`).result;
  assert.equal(e4.session.step(0.1, { frame: 1 }).error, undefined);
  assert.equal(e4.session.step(0.1, { frame: 2 }).error, true);
  const end4 = e4.session.end("quit");
  assert.equal(end4.status, "error");
  assert.equal(end4.error.line, 3);

  const e5 = run(`#include <stdio.h>
#include "game.h"
void update(void) { int a; scanf("%d", &a); }
int main(void) { return 0; }`).result;
  assert.equal(e5.session.step(0.1, {}).error, true);
  assert.match(e5.session.end("quit").error.title, /입력/);
});

test("exit() 로 게임 끝내기", () => {
  const { result } = run(`#include <stdlib.h>
#include "game.h"
void update(double dt) { if (game_frame() == 3) exit(7); }
int main(void) { return 0; }`);
  result.session.step(0.1, { frame: 1 });
  assert.equal(result.session.step(0.1, { frame: 3 }).quit, true);
  const done = result.session.end("quit");
  assert.equal(done.status, "exit");
  assert.equal(done.exitCode, 7);
});

test("C++: 도화지 game_paper_begin / game_paper_end — 파이썬 game.paper 와 같은 부탁", () => {
  const { result } = run(`#include "game.h"
void draw() {
    game::image("bg", 0, 0);
}
int main() {
    game::screen(200, 100);
    game::paper_begin("bg", 0, 0, 1);
    game::push();
    game::circle(10, 10, 5, "red");
    game::paper_end();
}`, "cpp");
  assert.equal(result.status, "game");
  const req = result.first.requests[0];
  assert.deepEqual(req.slice(0, 5), ["paper", "bg", 200, 100, true]);
  assert.deepEqual(req[5].at(-1), ["pop"]);
  const frame = result.session.step(1 / 60, { frame: 1 });
  assert.equal(frame.cmds[0][0], "image");
  assert.equal(frame.cmds[0][4], 200);   // 크기를 안 주면 도화지 크기
  result.session.end("stopped");
});

test("C++: 사운드실 소리 이름(D1.5.2)과 빈칸 규칙", () => {
  const ok = run(`#include "game.h"
void draw() { game::sound("hero.jump"); game::sound("내점프", 0.5); }
int main() { return 0; }`, "cpp");
  assert.equal(ok.result.status, "game");
  assert.deepEqual(ok.result.session.step(1 / 60, { frame: 1 }).sounds, [["sound", "hero.jump", 1], ["sound", "내점프", 0.5]]);
  const bad = run(`#include "game.h"
int main() { game::sound("내 점프"); return 0; }`, "cpp");
  assert.equal(bad.result.status, "error");
  assert.match(bad.result.error.title, /빈칸/);
});

test("C++: 씨앗 무작위(B4.2.3.1) — game::seed 뒤 수가 파이썬 game.random 과 같아요", () => {
  const r = run(`#include "game.h"
#include <iostream>
int main() { game::seed(42); for (int i = 0; i < 4; i++) std::cout << game::random_int(1, 1000) << " "; return 0; }`, "cpp");
  assert.equal(r.result.status, "ok");
  assert.equal(r.out().trim(), "602 449 853 670");
});
