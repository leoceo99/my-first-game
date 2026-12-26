// B4.1 확정 시험 1~4번 (design/plan/branches/B-dev/B4.1.md 맨 위 "확정 시험의 기준").
// 노드(run-node.mjs)와 크롬 일꾼(worker.mjs)이 같이 써요. ctx 가 있으면 1,000개 그리기까지 해요.
import { Core } from "./core.mjs";
import { runC } from "../../docs/js/c/index.js";

const FPS_MS = 1000 / 60;
const stats = (t) => {
  const s = [...t].sort((a, b) => a - b), n = s.length;
  return { med: +s[n >> 1].toFixed(3), p99: +s[Math.floor(n * 0.99)].toFixed(3), max: +s[n - 1].toFixed(3), slow_pct: +(100 * t.filter((x) => x > FPS_MS).length / n).toFixed(2) };
};
const N = 1000, FRAMES = 600; // 10초 = 600 프레임
// 화면이 있으면 프레임마다 브라우저에 돌려줘요(진짜 게임 반복처럼 — 그림이 화면에 나갈 틈). 잰 것은 일한 시간만.
const yieldFrame = (ctx) => (ctx && self.requestAnimationFrame ? new Promise((r) => self.requestAnimationFrame(r)) : null);

function bodies(core, n) {
  for (let i = 0; i < n; i++) {
    const j = core.add((i * 37) % 940, (i * 91) % 520, 12, 12, 1 | 2);
    core.vx[j] = ((i * 13) % 200) - 100; core.vy[j] = ((i * 7) % 200) - 100;
  }
}

function paint(ctx, core) {
  if (!ctx) return;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, 960, 540);
  ctx.fillStyle = "#fc0";
  const c = core.cmds;
  for (let k = 0; k < core.ncmd * 5; k += 5) ctx.fillRect(c[k], c[k + 1], c[k + 2], c[k + 3]);
}

// 1. JS 바탕만: 물체 2만 개 빈 틱 1ms 안
export function test1() {
  const c = new Core(20000);
  for (let i = 0; i < 20000; i++) c.add((i * 37) % 940, (i * 91) % 520, 8, 8, 0);
  for (let i = 0; i < 120; i++) c.tick(1 / 60);
  const t = [];
  for (let i = 0; i < FRAMES; i++) { const a = performance.now(); c.tick(1 / 60); t.push(performance.now() - a); }
  const r = stats(t);
  return { ...r, pass: r.p99 < 1 };
}

const PY_GAME = (n) => `
import js, array, time
core = js.benchCore
N = ${n}
X = array.array('d', bytes(8 * N)); Y = array.array('d', bytes(8 * N))

class Thing:
    __slots__ = ("i", "t")
    def __init__(self, i):
        self.i = i; self.t = 0.0
    @property
    def x(self): return X[self.i]
    @x.setter
    def x(self, v): X[self.i] = v
    @property
    def y(self): return Y[self.i]
    @y.setter
    def y(self, v): Y[self.i] = v
    def update(self, dt):
        self.t += dt
        x = self.x; y = self.y          # 읽기 2
        self.x = x + 0.01               # 쓰기 2
        self.y = y - 0.01

things = [Thing(i) for i in range(N)]
cx = core.x.subarray(0, N); cy = core.y.subarray(0, N)

def step(dt):
    t0 = time.perf_counter()
    cx.assign_to(X); cy.assign_to(Y)    # JS → 파이썬: 부르기 2번
    t1 = time.perf_counter()
    for t in things: t.update(dt)
    t2 = time.perf_counter()
    cx.assign(X); cy.assign(Y)          # 파이썬 → JS: 부르기 2번
    t3 = time.perf_counter()
    return (t1 - t0) + (t3 - t2)

def call_cost(k):
    f = js.Math.abs
    t0 = time.perf_counter()
    for _ in range(k): f(1)
    return (time.perf_counter() - t0) / k
`;

// 2·3. 파이썬 1,000개 update + 몸·그리기 60fps 10초, 경계 합 2ms·한 번 2µs 안
export async function test23(py, ctx) {
  const core = new Core(N); bodies(core, N);
  globalThis.benchCore = core;
  await py.runPythonAsync(PY_GAME(N));
  const step = py.globals.get("step");
  const frame = () => { const b = step(1 / 60); core.tick(1 / 60); paint(ctx, core); return b * 1000; };
  for (let i = 0; i < 60; i++) { frame(); await yieldFrame(ctx); }
  const t = [], b = [];
  for (let i = 0; i < FRAMES; i++) { const a = performance.now(); b.push(frame()); t.push(performance.now() - a); await yieldFrame(ctx); }
  const bound = b.reduce((x, y) => x + y, 0) / FRAMES;
  const callUs = py.globals.get("call_cost")(20000) * 1e6;
  const r2 = stats(t);
  return {
    "2": { ...r2, pass: r2.slow_pct < 1 },
    "3": { boundary_ms_per_tick: +bound.toFixed(3), call_us: +callUs.toFixed(2), pass: bound < 2 && callUs < 2 },
  };
}

// 4. C++ 게임: 같은 1,000개 update(불씨 C 해석기) 60fps, 경계 합 1ms 안
export async function test4(ctx) {
  const src = `#include "game.h"
double X[${N}], Y[${N}];
struct Thing {
    int i; double t;
    void update(double dt) { t += dt; double x = X[i]; double y = Y[i]; X[i] = x + 0.01; Y[i] = y - 0.01; }
};
Thing things[${N}];
void update(double dt) { for (int k = 0; k < ${N}; k++) things[k].update(dt); }
void draw() {}
int main() { for (int k = 0; k < ${N}; k++) { things[k].i = k; things[k].t = 0; } return 0; }`;
  const r = runC(src, { dialect: "cpp" });
  if (r.status !== "game") return { error: JSON.stringify(r.error || r.status), pass: false };
  const s = r.session;
  const core = new Core(N); bodies(core, N);
  // 경계: 해석기의 전역 배열 칸(JS 배열)과 바탕 배열 사이 복사 — 같은 크기 JS 배열로 잼(해석기 안을 열지 않고)
  const cellsX = new Array(N).fill(0), cellsY = new Array(N).fill(0);
  const copy = () => {
    const a = performance.now();
    for (let i = 0; i < N; i++) { cellsX[i] = core.x[i]; cellsY[i] = core.y[i]; }
    for (let i = 0; i < N; i++) { core.x[i] = cellsX[i]; core.y[i] = cellsY[i]; }
    return performance.now() - a;
  };
  const frame = () => { const b = copy(); s.step(1 / 60, { frame: 0 }); core.tick(1 / 60); paint(ctx, core); return b; };
  for (let i = 0; i < 60; i++) { frame(); await yieldFrame(ctx); }
  const t = [], b = [];
  for (let i = 0; i < FRAMES; i++) { const a = performance.now(); b.push(frame()); t.push(performance.now() - a); await yieldFrame(ctx); }
  s.end("stopped");
  const r4 = stats(t), bound = b.reduce((x, y) => x + y, 0) / FRAMES;
  return { ...r4, boundary_ms_per_tick: +bound.toFixed(3), pass: r4.slow_pct < 1 && bound < 1 };
}
