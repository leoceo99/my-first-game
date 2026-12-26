// 바탕 확정 시험 6번: 지금 게임 예제가 엔진 바탕(JS 물리) 위에서 그대로 돌아요.
// Pyodide 안에서 같은 예제·같은 입력을 ① 옛 파이썬 물리 ② JS 바탕으로 돌려 150프레임 그림 명령이 모두 같아야 해요.
// 그리고 파이썬 시험(test_game_world·test_game·test_turtle)이 바탕을 켠 채로 통과해야 해요.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { World } from "../../../docs/js/engine-core/physics.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
let py = null;
let coreSteps = 0;
let useCore = true;

before(async () => {
  const { loadPyodide } = await import(path.join(ROOT, "docs/vendor/pyodide/pyodide.mjs"));
  py = await loadPyodide({ indexURL: path.join(ROOT, "docs/vendor/pyodide") + "/" });
  class Counting extends World { step(dt, o) { coreSteps++; return super.step(dt, o); } }
  py.registerJsModule("_bulssi_core", { World: Counting });
  for (const d of ["/repo/docs/py", "/repo/docs/js", "/repo/tests/helpers"]) py.FS.mkdirTree(d);
  for (const f of readdirSync(path.join(ROOT, "docs/py"))) if (f.endsWith(".py")) py.FS.writeFile(`/repo/docs/py/${f}`, readFileSync(path.join(ROOT, "docs/py", f)));
  for (const f of readdirSync(path.join(ROOT, "tests"))) if (f.endsWith(".py")) py.FS.writeFile(`/repo/tests/${f}`, readFileSync(path.join(ROOT, "tests", f)));
  py.FS.writeFile("/repo/tests/helpers/examples_frames.py", readFileSync(path.join(ROOT, "tests/helpers/examples_frames.py")));
  py.FS.writeFile("/repo/docs/js/examples.js", readFileSync(path.join(ROOT, "docs/js/examples.js")));
  await py.runPythonAsync(`
import sys
sys.path[:0] = ["/repo/tests", "/repo/tests/helpers"]
import examples_frames, test_game
def frames_with(core_on):
    # 게임 모듈을 새로 깔 때 game_world.py 가 바탕을 찾아요 — 끄려면 그 이름을 None 으로
    import runner
    src_g = open("/repo/docs/py/game.py").read(); src_w = open("/repo/docs/py/game_world.py").read()
    if not core_on:
        src_w = src_w.replace("from _bulssi_core import World as _CoreWorld", "raise ImportError")
    test_game.GAME_SOURCE, test_game.WORLD_SOURCE = src_g, src_w
    return examples_frames.run_all("/repo")
`);
}, { timeout: 120000 });

test("B4.1 확정 6: 게임 예제가 옛 물리와 바탕에서 150프레임 똑같이 그려요", { timeout: 300000 }, async () => {
  const fn = py.globals.get("frames_with");
  const before = coreSteps;
  const withCore = JSON.parse(fn(true));
  const used = coreSteps - before;
  const withoutCore = JSON.parse(fn(false));
  assert.ok(used > 300, `바탕이 쓰이지 않았어요 (${used}번)`);
  assert.deepEqual(Object.keys(withCore).sort(), Object.keys(withoutCore).sort());
  assert.ok(Object.keys(withCore).length >= 7, "게임 예제가 7개보다 적어요");
  for (const name of Object.keys(withoutCore)) {
    const a = withoutCore[name], b = withCore[name];
    assert.equal(b.length, a.length, `${name}: 프레임 수`);
    for (let f = 0; f < a.length; f++) assert.deepEqual(b[f], a[f], `${name}: ${f}번째 프레임이 달라요`);
  }
});

test("B4.1 확정 6: 파이썬 엔진 시험이 바탕을 켠 채로 통과해요", { timeout: 300000 }, async () => {
  const before = coreSteps;
  const out = JSON.parse(await py.runPythonAsync(`
import unittest, io, json, test_game
test_game.GAME_SOURCE = open("/repo/docs/py/game.py").read()
test_game.WORLD_SOURCE = open("/repo/docs/py/game_world.py").read()
import test_game_world
test_game_world.start = test_game.start
suite = unittest.TestSuite()
for n in ["test_game_world", "test_game", "test_turtle"]:
    suite.addTests(unittest.defaultTestLoader.loadTestsFromName(n))
r = unittest.TextTestRunner(stream=io.StringIO()).run(suite)
json.dumps({"ran": r.testsRun, "bad": [t.id() + "\\n" + tb[-800:] for t, tb in r.failures + r.errors]})
`));
  assert.deepEqual(out.bad, []);
  assert.ok(out.ran >= 45, `시험 ${out.ran}개`);
  assert.ok(coreSteps - before > 500, "바탕이 쓰이지 않았어요");
});
