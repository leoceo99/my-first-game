// 파이썬 시험(tests/test_*.py)을 Pyodide 안에서, 엔진 바탕(JS)을 켜고 돌려요 — 바탕 확정 시험 6번.
//   node tests/helpers/pyodide_tests.mjs test_game_world test_game
// 끝에 JSON 한 줄: {ran, failures, errors, coreSteps}
import path from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { World } from "../../docs/js/engine-core/physics.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { loadPyodide } = await import(path.join(ROOT, "docs/vendor/pyodide/pyodide.mjs"));
const py = await loadPyodide({ indexURL: path.join(ROOT, "docs/vendor/pyodide") + "/" });

let coreSteps = 0;
class CountingWorld extends World {
  step(dt, opts) { coreSteps++; return super.step(dt, opts); }
}
py.registerJsModule("_bulssi_core", { World: CountingWorld });

py.FS.mkdirTree("/repo/docs/py");
py.FS.mkdirTree("/repo/docs/js");
py.FS.mkdirTree("/repo/tests");
for (const f of readdirSync(path.join(ROOT, "docs/py"))) if (f.endsWith(".py")) py.FS.writeFile(`/repo/docs/py/${f}`, readFileSync(path.join(ROOT, "docs/py", f)));
for (const f of readdirSync(path.join(ROOT, "tests"))) if (f.endsWith(".py")) py.FS.writeFile(`/repo/tests/${f}`, readFileSync(path.join(ROOT, "tests", f)));
py.FS.writeFile("/repo/docs/js/examples.js", readFileSync(path.join(ROOT, "docs/js/examples.js")));

const names = process.argv.slice(2).length ? process.argv.slice(2) : ["test_game_world", "test_game"];
const out = await py.runPythonAsync(`
import sys, unittest, io, json
sys.path.insert(0, "/repo/tests")
suite = unittest.TestSuite()
for n in ${JSON.stringify(names)}:
    suite.addTests(unittest.defaultTestLoader.loadTestsFromName(n))
buf = io.StringIO()
r = unittest.TextTestRunner(stream=buf, verbosity=1).run(suite)
json.dumps({"ran": r.testsRun, "failures": len(r.failures), "errors": len(r.errors),
            "detail": [t.id() + "\\n" + tb[-1500:] for t, tb in (r.failures + r.errors)][:5]})
`);
const res = JSON.parse(out);
res.coreSteps = coreSteps;
console.log(JSON.stringify(res));
process.exit(res.failures || res.errors ? 1 : 0);
