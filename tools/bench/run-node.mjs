// node tools/bench/run-node.mjs — 노드에서 1~4번(그리기 없이). 공식 숫자는 크롬: node tools/bench/run-chrome.mjs
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test1, test23, test4 } from "./cases.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { loadPyodide } = await import(path.join(ROOT, "docs/vendor/pyodide/pyodide.mjs"));
const py = await loadPyodide({ indexURL: path.join(ROOT, "docs/vendor/pyodide") + "/" });
console.log(JSON.stringify({ where: "node " + process.version, "1": test1(), ...(await test23(py)), "4": await test4() }, null, 1));
