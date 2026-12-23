// 크롬 일꾼 안에서 1~4번(그리기는 OffscreenCanvas 2D).
import { test1, test23, test4 } from "./cases.mjs";
import { loadPyodide } from "../../docs/vendor/pyodide/pyodide.mjs";
onmessage = async ({ data }) => {
  const ctx = data.canvas.getContext("2d");
  const py = await loadPyodide({ indexURL: new URL("../../docs/vendor/pyodide/", import.meta.url).href });
  const out = { where: navigator.userAgent.match(/Chrome\/[\d.]+/)?.[0], cores: navigator.hardwareConcurrency };
  out["1"] = test1();
  Object.assign(out, await test23(py, ctx));
  out["4"] = await test4(ctx);
  postMessage(out);
};
