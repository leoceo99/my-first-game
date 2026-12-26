// B4.1 엔진 바탕 — 물리를 파이썬 엔진(game_world.py)과 견줘요. 같은 장면을 둘 다 돌려 틱마다 값이 같아야 해요.
// (옮기는 동안 옛 파이썬 길이 기준이에요. 속도 시험 5·6번이 통과하기 전엔 그 길을 지우지 않아요.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { World } from "../../../docs/js/engine-core/physics.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function runPython(sc) {
  const r = spawnSync("python3", [path.join(ROOT, "tests/helpers/physics_ref.py")], { input: JSON.stringify(sc), encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  return JSON.parse(r.stdout);
}

function runCore(sc) {
  const w = new World(16);
  w.gx = (sc.gravity || [0, 0])[0]; w.gy = (sc.gravity || [0, 0])[1];
  w.bounds = sc.bounds || null;
  for (const m of sc.maps || []) w.addMap(m);
  const ids = (sc.actors || []).map((a) => w.add(a));
  const back = new Map(ids.map((id, k) => [id, k]));
  const frames = [];
  for (let f = 0; f < (sc.frames || 60); f++) {
    w.step(sc.dt || 1 / 60);
    frames.push({
      s: ids.map((i) => [w.x[i], w.y[i], w.vx[i], w.vy[i], w.onGround[i], w.onCeiling[i], w.onWall[i]]),
      hits: w.beginPairs.map(([a, b]) => [back.get(a), back.get(b)]),
    });
  }
  return frames;
}

function same(sc, tol = 0) {
  const py = runPython(sc), js = runCore(sc);
  assert.equal(js.length, py.length);
  for (let f = 0; f < py.length; f++) {
    for (let k = 0; k < py[f].s.length; k++) {
      const p = py[f].s[k], j = js[f].s[k];
      for (let c = 0; c < p.length; c++) {
        if (Math.abs(p[c] - j[c]) > tol * Math.max(1, Math.abs(p[c]))) {
          assert.fail(`틱 ${f + 1} 물체 ${k} 칸 ${["x", "y", "vx", "vy", "onGround", "onCeiling", "onWall"][c]}: 파이썬 ${p[c]} · 바탕 ${j[c]}`);
        }
      }
    }
    assert.deepEqual(js[f].hits, py[f].hits, `틱 ${f + 1} 닿기 시작`);
  }
}

// 같은 씨앗이면 같은 수 (장면 만들기용)
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

test("B4.1.3 지도 바닥에 떨어져 서요", () => same({
  gravity: [0, 1000], frames: 90,
  maps: [{ rows: ["......", "......", "######"], size: 40, solid: "#" }],
  actors: [{ x: 100, y: 20, w: 20, h: 30, body: "dynamic" }],
}));

test("B4.1.3 벽·천장·튕김·한쪽 발판", () => same({
  gravity: [0, 900], frames: 180,
  maps: [{ rows: ["##########", "#........#", "#...--...#", "#........#", "##########"], size: 32, solid: "#", oneway: "-" }],
  actors: [
    { x: 60, y: 120, w: 16, h: 24, body: "dynamic", vx: 300, vy: -500, bounce: 0.5 },
    { x: 160, y: 140, w: 16, h: 16, body: "dynamic", vy: -700 },
    { x: 200, y: 60, shape: "circle", w: 20, h: 20, body: "dynamic", vx: -200, bounce: 0.8 },
  ],
}));

test("B4.1.3 움직이는 발판에 올라타요", () => same({
  gravity: [0, 1000], frames: 150, bounds: [0, 0, 640, 480],
  actors: [
    { x: 200, y: 300, w: 120, h: 16, body: "kinematic", vx: 80 },
    { x: 200, y: 250, w: 20, h: 30, body: "dynamic", friction: 0.5 },
    { x: 400, y: 460, w: 640, h: 40, body: "static" },
  ],
}));

test("B4.1.3 상자 쌓기·밀기·무게", () => same({
  gravity: [0, 1200], frames: 200, bounds: [0, 0, 480, 360],
  actors: [
    ...[0, 1, 2, 3].map((k) => ({ x: 200 + k * 3, y: 100 - k * 40, w: 30, h: 30, body: "dynamic", mass: 1 + k })),
    { x: 80, y: 300, w: 30, h: 30, body: "dynamic", vx: 400, mass: 3 },
    { x: 300, y: 340, shape: "circle", w: 24, h: 24, body: "dynamic", vx: -150, bounce: 0.6 },
  ],
}));

test("B4.1.3 끌림·빠르기 한도·센서·몸 없음", () => same({
  gravity: [0, 600], frames: 120, bounds: [0, 0, 400, 300],
  actors: [
    { x: 50, y: 50, w: 10, h: 10, body: "dynamic", vx: 900, drag: 2, maxSpeed: 500 },
    { x: 100, y: 100, w: 40, h: 40, body: "dynamic", sensor: true },
    { x: 120, y: 120, w: 10, h: 10, vx: 30, vy: 10 },
    { x: 200, y: 280, w: 400, h: 20, body: "static", oneway: true },
  ],
}));

test("B4.1.3 비: 섞인 물체 60개 300틱", () => {
  const r = rng(7);
  const actors = [];
  for (let i = 0; i < 60; i++) {
    const circle = r() < 0.4, s = 8 + Math.floor(r() * 20);
    actors.push({ x: 40 + r() * 560, y: 20 + r() * 200, w: s, h: circle ? s : 8 + Math.floor(r() * 20), shape: circle ? "circle" : "rect",
      body: "dynamic", vx: (r() - 0.5) * 400, vy: (r() - 0.5) * 200, bounce: r() < 0.3 ? 0.5 : 0, friction: r() < 0.5 ? 0.3 : 0, mass: 1 + Math.floor(r() * 3) });
  }
  actors.push({ x: 320, y: 300, w: 200, h: 16, body: "static" });
  same({ gravity: [0, 1000], frames: 300, bounds: [0, 0, 640, 480], actors,
    maps: [{ rows: ["................", "................", "....##....--....", "................"], size: 40, solid: "#", oneway: "-", y: 160 }] });
});
