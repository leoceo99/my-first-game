// node tools/bench/run-chrome.mjs — 크롬(플레이라이트)에서 B4.1 확정 시험 1~4번. 결과는 JSON으로 찍어요.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = 8790;
const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/tools/bench/bench.html`);
  await page.waitForFunction(() => window.result, null, { timeout: 180000 });
  console.log(JSON.stringify(await page.evaluate(() => window.result), null, 1));
} finally {
  await browser.close();
  server.kill();
}
