// 실제 브라우저로 앱을 띄워서 확인하는 테스트.
//
// 준비: docs/vendor/pyodide/ 에 pyodide 패키지 파일을 넣어 두세요 (npm pack pyodide@314.0.7).
// 실행: node --test tests/e2e.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8765;
const URL_ = `http://localhost:${PORT}/?engine=local`;
const SHOTS = process.env.SHOTS_DIR;
const IPAD = { viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 1 };

const haveEngine = existsSync(path.join(ROOT, "docs/vendor/pyodide/pyodide.asm.wasm"));
let server;
let browser;

before(async () => {
  if (!haveEngine) return;
  server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
    cwd: path.join(ROOT, "docs"), stdio: "ignore",
  });
  await new Promise((r) => setTimeout(r, 800));
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.kill();
});

async function openApp(options = {}) {
  const context = await browser.newContext({ ...IPAD, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(URL_);
  await page.waitForFunction(() => window.bulssi?.engine.state === "ready", null, { timeout: 60000 });
  return { context, page, errors };
}

async function setCode(page, code) {
  await page.evaluate((c) => {
    const { editor } = window.bulssi;
    editor.ta.value = c;
    editor.ta.dispatchEvent(new Event("input", { bubbles: true }));
  }, code);
}

const consoleText = (page) => page.locator("#console").innerText();
const waitIdle = (page) => page.waitForFunction(() => {
  const s = window.bulssi.engine.state;
  return s === "ready" || s === "failed";
}, null, { timeout: 30000 });
const waitAsk = (page) => page.waitForFunction(() => window.bulssi.engine.state === "waiting", null, { timeout: 30000 });

async function answer(page, text) {
  await waitAsk(page);
  await page.fill("#answer-input", text);
  await page.click(".btn-send");
}

test("기본 실행, input 대화, 변수 (replay 방식)", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  assert.match(await page.locator("#engine-text").innerText(), /Python 3\.\d+ 준비됨/);

  // 처음 열면 '첫 만남' 예제가 들어 있어요.
  assert.match(await page.locator("#file-name-text").innerText(), /첫 만남/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-start.png` });

  await page.click("#btn-run");
  await answer(page, "지민");
  await answer(page, "12");
  await waitIdle(page);
  const text = await consoleText(page);
  assert.match(text, /이름이 뭐예요\?/);
  assert.match(text, /반가워요, 지민님!/);
  assert.match(text, /10년 뒤에는 22살이 되겠네요\./);
  assert.equal((text.match(/반가워요/g) || []).length, 1, "replay해도 출력은 한 번만");
  assert.match(text, /끝났어요/);

  await page.click("#tab-vars");
  const vars = await page.locator("#vars").innerText();
  assert.match(vars, /name[\s\S]*str[\s\S]*'지민'/);
  assert.match(vars, /age[\s\S]*int[\s\S]*12/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-vars.png` });
  assert.deepEqual(errors, []);
  await context.close();
});

test("서비스 워커가 켜진 앱에서도 반복문 속 input이 잘 돼요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp();
  // 서비스 워커가 페이지를 맡은 상태(홈 화면 앱과 같은 상태)로 다시 열어요.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
  await page.reload();
  await page.waitForFunction(() => window.bulssi?.engine.state === "ready", null, { timeout: 60000 });

  await setCode(page, [
    "import random",
    "secret = random.randint(1, 10**9)",
    "print('시작', secret)",
    "total = 0",
    "passed = 0",
    "for i in range(5):",
    "    score = int(input('점수 입력: '))",
    "    total = total + score",
    "    if score >= 60:",
    "        passed = passed + 1",
    "print('합계', total, '통과', passed, secret)",
  ].join("\n"));
  await page.click("#btn-run");
  await waitAsk(page);
  await page.waitForTimeout(20000); // 답을 늦게 해도 오류가 나지 않아야 해요
  assert.equal(await page.locator(".error-card").count(), 0);
  for (const score of ["80", "50", "90", "70", "40"]) await answer(page, score);
  await waitIdle(page);
  const text = await consoleText(page);
  const secret = text.match(/시작 (\d+)/)[1];
  assert.match(text, new RegExp(`합계 330 통과 3 ${secret}`));
  assert.equal((text.match(/시작/g) || []).length, 1);
  assert.equal(await page.locator(".ask").count(), 5);
  assert.equal(await page.locator(".reply").count(), 5);
  assert.deepEqual(errors, []);
  await context.close();
});

test("오류 안내와 오류 줄 표시", { skip: !haveEngine }, async () => {
  const { context, page } = await openApp({ serviceWorkers: "block" });
  await setCode(page, "age = input('나이? ')\nnext_year = age + 1\nprint(next_year)\n");
  await page.click("#btn-run");
  await answer(page, "13");
  await waitIdle(page);
  const card = page.locator(".error-card");
  assert.match(await card.locator("h3").innerText(), /값의 종류가 맞지 않아요/);
  assert.match(await card.innerText(), /\+ 로 바로 붙일 수 없어요/);
  assert.match(await card.innerText(), /2번째 줄 보기/);
  assert.equal(await page.locator(".ed-errline").isVisible(), true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-error.png` });

  await setCode(page, "print('안녕'\n");
  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await page.locator(".error-card h3").innerText(), /문법이 맞지 않아요/);
  await context.close();
});

test("무한 반복을 멈추고 다시 실행할 수 있어요", { skip: !haveEngine }, async () => {
  const { context, page } = await openApp({ serviceWorkers: "block" });
  await setCode(page, "n = 0\nwhile True:\n    n += 1\n    if n % 100000 == 0:\n        print(n)\n");
  await page.click("#btn-run");
  await page.waitForFunction(() => document.querySelector("#console").innerText.includes("300000"), null, { timeout: 30000 });
  assert.equal(await page.isDisabled("#btn-stop"), false);
  await page.click("#btn-stop");
  assert.match(await consoleText(page), /멈췄어요/);
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 60000 });
  await setCode(page, "print(6 * 7)");
  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await consoleText(page), /42/);
  await context.close();
});

test("기호 키, 자동 들여쓰기, 스마트 따옴표 고치기", { skip: !haveEngine }, async () => {
  const { context, page } = await openApp({ serviceWorkers: "block" });
  await setCode(page, "");
  await page.click(".ed-input");
  await page.keyboard.type("for i in range");
  await page.click(".keybar .key:text-is('( )')");
  await page.keyboard.type("3");
  await page.click(".keybar .key:text-is(')')"); // 닫는 괄호 위를 지나가요
  await page.click(".keybar .key:text-is(':')");
  await page.keyboard.press("Enter");
  await page.keyboard.type("print(i)");
  assert.equal(await page.evaluate(() => window.bulssi.editor.value), "for i in range(3):\n    print(i)");

  await page.keyboard.press("Enter");
  await page.keyboard.press("Backspace");
  await page.keyboard.insertText("print(“끝”)");
  assert.equal(await page.evaluate(() => window.bulssi.editor.value), 'for i in range(3):\n    print(i)\nprint("끝")');

  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await consoleText(page), /0\n1\n2\n끝/);
  await context.close();
});

test("코드는 이 기기에 저장되고 예제로 새 코드를 만들 수 있어요", { skip: !haveEngine }, async () => {
  const { context, page } = await openApp({ serviceWorkers: "block" });
  await setCode(page, "print('저장 테스트')");
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('구구단')");
  assert.match(await page.locator("#file-name-text").innerText(), /구구단/);
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForFunction(() => window.bulssi?.engine, null, { timeout: 30000 });
  assert.match(await page.locator("#file-name-text").innerText(), /구구단/);
  await page.click("#btn-drawer");
  await page.locator("#file-list .item-name").first().waitFor({ state: "visible" });
  const names = await page.locator("#file-list .item-name").allInnerTexts();
  assert.deepEqual(names, ["구구단", "첫 만남"]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/4-drawer.png` });
  await page.click("#file-list button:has-text('첫 만남')");
  assert.equal(await page.evaluate(() => window.bulssi.editor.value), "print('저장 테스트')");
  await context.close();
});

test("C 코드: 예제 실행, scanf 대화, 변수, 오류 안내, 중괄호 자동 들여쓰기", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('C 첫 만남')");
  assert.equal(await page.locator("#lang-badge").innerText(), "C");
  await page.waitForFunction(() => window.bulssi.engine.lang === "c" && window.bulssi.engine.state === "ready");
  assert.match(await page.locator("#engine-text").innerText(), /C 준비됨/);

  await page.click("#btn-run");
  await answer(page, "영희");
  await answer(page, "15");
  await waitIdle(page);
  const text = await consoleText(page);
  assert.match(text, /반가워요, 영희님!/);
  assert.match(text, /10년 뒤에는 25살이 되겠네요\./);
  assert.equal(await page.locator(".ask").count(), 2);
  assert.match(await page.locator(".ask").first().innerText(), /이름이 뭐예요\?/);
  await page.click("#tab-vars");
  const vars = await page.locator("#vars").innerText();
  assert.match(vars, /name[\s\S]*char \[20\][\s\S]*"영희"/);
  assert.match(vars, /age[\s\S]*int[\s\S]*15/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/6-c-run.png` });

  await setCode(page, '#include <stdio.h>\n\nint main(void) {\n    int x;\n    scanf("%d", x);\n    return 0;\n}\n');
  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await page.locator(".error-card h3").innerText(), /&를 붙여야/);
  assert.match(await page.locator(".error-card").innerText(), /C 컴파일 오류/);
  assert.match(await page.locator(".error-card").innerText(), /5번째 줄 보기/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/7-c-error.png` });

  // 새 C 코드는 기본 틀로 시작하고, { 다음 엔터는 자동으로 들여 써요.
  await page.click("#btn-drawer");
  await page.click("#btn-new-c");
  assert.match(await page.evaluate(() => window.bulssi.editor.value), /int main\(void\) \{/);
  await setCode(page, "");
  await page.click(".ed-input");
  await page.keyboard.type("if (1) {");
  await page.keyboard.press("Enter");
  await page.keyboard.type("x = 1;");
  await page.keyboard.press("Enter");
  await page.keyboard.type("}");
  assert.equal(await page.evaluate(() => window.bulssi.editor.value), "if (1) {\n    x = 1;\n}");
  assert.deepEqual(errors, []);
  await context.close();
});

test("세로 화면", { skip: !haveEngine || !SHOTS }, async () => {
  const { context, page } = await openApp({ serviceWorkers: "block", viewport: { width: 820, height: 1180 } });
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('성적표')");
  await page.click("#btn-run");
  await waitIdle(page);
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/5-portrait.png` });
  }
  await context.close();
});

test("C 코드: 키 바, 색칠, 실행 오류, 무한 반복 멈추기", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('C 일부러 틀린 코드')");
  await page.waitForFunction(() => window.bulssi.engine.lang === "c" && window.bulssi.engine.state === "ready", null, { timeout: 10000 });
  // C용 키 바에는 세미콜론 키가 있고, #include 가 색칠돼요
  assert.equal(await page.locator(".keybar .key:text-is(';')").count(), 1);
  assert.equal(await page.locator(".ed-highlight .tok-decorator").first().innerText(), "#include ");

  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await page.locator(".error-card h3").innerText(), /값을 넣지 않은 변수 'sum'/);
  assert.match(await page.locator(".error-card").innerText(), /C 실행 오류/);
  assert.equal(await page.locator(".ed-errline").isVisible(), true);

  // 무한 반복은 멈춤 버튼으로 끝내고, C 엔진은 바로 다시 준비돼요
  await setCode(page, "#include <stdio.h>\nint main(void) {\n    while (1) { }\n}\n");
  await page.click("#btn-run");
  await page.waitForTimeout(500);
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 10000 });
  assert.match(await consoleText(page), /멈췄어요/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("C: 입력 끝(EOF) 버튼, 파일은 변수 탭에 남아요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('C 연결 리스트')");
  await page.waitForFunction(() => window.bulssi.engine.lang === "c" && window.bulssi.engine.state === "ready", null, { timeout: 10000 });
  await page.click("#btn-run");
  await answer(page, "5 7");
  await waitAsk(page);
  await page.click("#btn-eof");
  await waitIdle(page);
  assert.match(await consoleText(page), /거꾸로: 7 5/);
  assert.match(await page.locator(".reply-eof").innerText(), /입력 끝/);

  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('C 파일에 저장하기')");
  await page.click("#btn-run");
  await answer(page, "첫 일기");
  await waitIdle(page);
  await page.click("#btn-run");
  await answer(page, "둘째 일기");
  await waitIdle(page);
  assert.match(await consoleText(page), /1\. 첫 일기[\s\S]*2\. 둘째 일기/);
  await page.click("#tab-vars");
  const vars = await page.locator("#vars").innerText();
  assert.match(vars, /diary\.txt/);
  assert.match(vars, /첫 일기\s*둘째 일기/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/8-c-files.png` });
  assert.deepEqual(errors, []);
  await context.close();
});

test("파이썬 asyncio·sys.stdin, 파이썬이 만든 파일을 C가 읽고, .cpp 파일은 C++ 모드로 열려요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.click("#btn-drawer");
  await page.click("#btn-new-python");
  await setCode(page, [
    "import asyncio, sys",
    "async def twice(x):",
    "    await asyncio.sleep(0)",
    "    return x * 2",
    "print(asyncio.run(twice(21)))",
    "line = sys.stdin.readline().strip()",
    "open('shared.txt', 'w').write(line + '\\n')",
    "print('저장', line)",
  ].join("\n"));
  await page.click("#btn-run");
  await answer(page, "파이썬에서 왔어요");
  await waitIdle(page);
  assert.match(await consoleText(page), /42[\s\S]*저장 파이썬에서 왔어요/);

  await page.click("#btn-drawer");
  await page.click("#btn-new-c");
  await setCode(page, [
    "#include <stdio.h>",
    "int main(void) {",
    "    char s[100];",
    "    FILE *f = fopen(\"shared.txt\", \"r\");",
    "    fgets(s, sizeof s, f);",
    "    printf(\"C가 읽음: %s\", s);",
    "    return 0;",
    "}",
  ].join("\n"));
  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await consoleText(page), /C가 읽음: 파이썬에서 왔어요/);

  await page.locator("#file-import").setInputFiles({
    name: "hello.cpp", mimeType: "text/x-c++src",
    buffer: Buffer.from("#include <cstdio>\nstruct P { int x; };\nint main() { P p = {7}; bool ok = true; printf(\"C++ %d %d\\n\", p.x, ok); }\n"),
  });
  await page.waitForFunction(() => document.querySelector("#lang-badge").textContent === "C++");
  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await consoleText(page), /C\+\+ 7 1/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("C++: 새 C++ 코드 버튼, 예제의 cin/cout 대화, 입력 끝, C++ 키 바", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('C++ 평균 계산기')");
  await page.waitForFunction(() => window.bulssi.engine.lang === "cpp" && window.bulssi.engine.state === "ready", null, { timeout: 10000 });
  assert.equal(await page.locator("#lang-badge").innerText(), "C++");
  await page.click("#btn-run");
  await answer(page, "90");
  await answer(page, "80");
  await waitAsk(page);
  await page.click("#btn-eof");
  await waitIdle(page);
  const out = await consoleText(page);
  assert.match(out, / 1번째: 90점[\s\S]* 2번째: 80점[\s\S]*평균: 85\.0점 \(2명\)/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/9-cpp.png` });

  await page.click("#btn-drawer");
  await page.click("#btn-new-cpp");
  assert.match(await page.evaluate(() => window.bulssi.editor.value), /#include <iostream>\nusing namespace std;/);
  // C++ 키 바에는 << 와 >> 키가 있어요
  assert.equal(await page.locator(".keybar .key:text-is('<<')").count(), 1);
  assert.equal(await page.locator(".keybar .key:text-is('>>')").count(), 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test("C++: string과 vector 예제 (getline, 입력 끝), 변수 탭", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('C++ 할 일 목록')");
  await page.waitForFunction(() => window.bulssi.engine.lang === "cpp" && window.bulssi.engine.state === "ready", null, { timeout: 10000 });
  await page.click("#btn-run");
  await answer(page, "우유 사기");
  await answer(page, "숙제 끝내기");
  await waitAsk(page);
  await page.click("#btn-eof");
  await waitIdle(page);
  assert.match(await consoleText(page), /할 일 2개[\s\S]*1\. 우유 사기[\s\S]*2\. 숙제 끝내기[\s\S]*가장 긴 할 일: 숙제 끝내기/);
  await page.click("#tab-vars");
  const vars = await page.locator("#vars").innerText();
  assert.match(vars, /vector<string>/);
  assert.match(vars, /"우유 사기", "숙제 끝내기"/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/10-cpp-vector.png` });
  assert.deepEqual(errors, []);
  await context.close();
});

test("파이썬 → C++ 바꾸기: 버튼 하나로 새 C++ 파일이 생기고 같은 결과가 나와요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 60000 });
  await setCode(page, [
    "def total(nums):",
    "    s = 0",
    "    for x in nums:",
    "        s += x",
    "    return s",
    "",
    "name = input(\"이름? \")",
    "scores = [90, 85, 77]",
    "scores.append(int(input(\"점수? \")))",
    "print(f\"{name}님의 합계: {total(scores)}\")",
    "print(\"평균\", total(scores) / len(scores), -7 // 2)",
  ].join("\n"));
  assert.equal(await page.locator("#btn-convert").isVisible(), true);
  await page.click("#btn-convert");
  await page.waitForFunction(() => window.bulssi.engine.lang === "cpp", null, { timeout: 30000 });
  assert.equal(await page.locator("#lang-badge").innerText(), "C++");
  assert.match(await page.evaluate(() => window.bulssi.editor.value), /int total\(const vector<int> &nums\)/);
  assert.equal(await page.locator("#btn-convert").isVisible(), false);
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 10000 });
  await page.click("#btn-run");
  await answer(page, "민지");
  await answer(page, "100");
  await waitIdle(page);
  const out = await consoleText(page);
  assert.match(out, /민지님의 합계: 352/);
  assert.match(out, /평균 88\.0 -4/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/11-convert.png` });
  assert.deepEqual(errors, []);
  await context.close();
});

test("앱 모드: 내장 엔진만 쓰고, 서비스 워커 없이, 복사·내보내기는 기기에 부탁", { skip: !haveEngine }, async () => {
  const context = await browser.newContext(IPAD);
  // 앱 껍데기가 하는 일을 흉내 내요: 표시 넣기 + 기기 쪽 메시지 받기
  await context.addInitScript(() => {
    window.BULSSI_NATIVE = { platform: "ios", version: "test" };
    window.__native = [];
    window.webkit = { messageHandlers: { bulssi: { postMessage: (m) => window.__native.push(m) } } };
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) } });
  });
  // 인터넷이 없어도 돼야 해요: 엔진 CDN 은 막아요
  const cdn = [];
  await context.route(/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/, (route) => { cdn.push(route.request().url()); route.abort(); });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${PORT}/`); // ?engine=local 없이
  await page.waitForFunction(() => window.bulssi?.engine.state === "ready", null, { timeout: 60000 });
  assert.equal(cdn.filter((u) => u.includes("pyodide")).length, 0);

  await setCode(page, "print(sum(range(10)))");
  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await consoleText(page), /45/);
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);

  await page.evaluate(() => { document.querySelector("#btn-copy").click(); document.querySelector("#btn-export").click(); });
  await page.waitForFunction(() => window.__native.length >= 3);
  const sent = Object.fromEntries((await page.evaluate(() => window.__native)).map((m) => [m.type, m]));
  assert.deepEqual(Object.keys(sent).sort(), ["copy", "engine", "saveFile"]);
  assert.equal(sent.engine.state, "ready"); // 엔진이 켜지면 기기 쪽에도 알려요
  assert.equal(sent.copy.text, "print(sum(range(10)))");
  assert.match(sent.saveFile.name, /\.py$/);
  assert.equal(sent.saveFile.text, "print(sum(range(10)))");
  assert.deepEqual(errors, []);
  await context.close();
});

// ---------- 게임 엔진 (N1) ----------
const waitGame = (page) => page.waitForFunction(() => window.bulssi.engine.gameRunning, null, { timeout: 30000 });
const peek = (page, x, y) => page.evaluate(([px, py]) => window.bulssi.engine.peek(px, py), [x, y]);

test("게임: 키보드로 움직이고, 멈춤은 엔진을 다시 켜지 않아요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await setCode(page, [
    "import game",
    "game.screen(400, 200)",
    "x = 50",
    "def update(dt):",
    "    global x",
    "    if game.key('right'):",
    "        x += 400 * dt",
    "def draw():",
    "    game.clear('#000000')",
    "    game.rect(x - 10, 90, 20, 20, (255, 0, 0))",
  ].join("\n"));
  await page.click("#btn-run");
  await waitGame(page);
  assert.equal(await page.locator("#tab-game").getAttribute("aria-selected"), "true");
  await page.waitForTimeout(300);
  assert.deepEqual(await peek(page, 50, 100), [255, 0, 0, 255]);
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(500);
  await page.keyboard.up("ArrowRight");
  await page.waitForTimeout(150);
  assert.deepEqual(await peek(page, 50, 100), [0, 0, 0, 255]); // 오른쪽으로 갔어요
  await page.waitForFunction(() => /FPS/.test(document.querySelector(".game-fps").textContent));

  const states = [];
  await page.exposeFunction("__state", (s) => states.push(s));
  await page.evaluate(() => {
    const e = window.bulssi.engine;
    const orig = e.handlers.onState;
    e.handlers.onState = (...a) => { window.__state(e.state); return orig?.(...a); };
  });
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 3000 });
  assert.ok(!states.includes("loading"), `엔진을 다시 켜면 안 돼요: ${states}`);
  assert.match(await consoleText(page), /게임을 멈췄어요/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("게임: 터치로 톡 누르기와 print, 화면 버튼", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await setCode(page, [
    "import game",
    "game.screen(200, 100)",
    "game.touch_controls(True)",
    "def update():",
    "    t = game.tapped()",
    "    if t:",
    "        print('톡', round(t[0]), round(t[1]))",
    "    if game.key_pressed('space'):",
    "        print('A 버튼')",
  ].join("\n"));
  await page.click("#btn-run");
  await waitGame(page);
  await page.waitForFunction(() => !document.querySelector(".game-pad").hidden);
  const box = await page.locator(".game-canvas").boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 4);
  const a = await page.locator(".pad-action[data-key=space]").boundingBox();
  await page.touchscreen.tap(a.x + a.width / 2, a.y + a.height / 2);
  await page.waitForTimeout(300);
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready");
  const out = await consoleText(page);
  assert.match(out, /톡 100 25/);
  assert.match(out, /A 버튼/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("게임: update 안의 오류는 줄 번호와 함께 실행 결과 탭에", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await setCode(page, "import game\n\ndef update(dt):\n    if game.frame() > 5:\n        game.circle(1, 2, 'big')\n");
  await page.click("#btn-run");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 30000 });
  assert.equal(await page.locator("#tab-console").getAttribute("aria-selected"), "true");
  assert.match(await consoleText(page), /5번째 줄/);
  assert.match(await consoleText(page), /숫자/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("게임 N2: 타일맵·물리로 떨어지고, 조이스틱(키보드)으로 움직이고, 버튼을 눌러요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await setCode(page, [
    "import game",
    "game.screen(400, 200)",
    "game.world.gravity = 1000",
    "game.Tilemap(['..........'] * 4 + ['##########'], size=40, tiles={'#': (0, 0, 255)})",
    "box = game.Actor(200, 20, 40, 40, color=(255, 0, 0), body='dynamic')",
    "clicks = 0",
    "def update(dt):",
    "    jx, jy = game.joystick()",
    "    box.vx = jx * 300",
    "def draw():",
    "    global clicks",
    "    game.clear((0, 0, 0))",
    "    game.world.draw()",
    "    if game.button('B', 330, 10, 60, 40, color=(0, 255, 0)):",
    "        clicks += 1",
    "        print('눌림', clicks)",
  ].join("\n"));
  await page.click("#btn-run");
  await waitGame(page);
  await page.waitForTimeout(900);
  assert.deepEqual(await peek(page, 20, 185), [0, 0, 255, 255]); // 타일
  assert.deepEqual(await peek(page, 200, 145), [255, 0, 0, 255]); // 떨어져서 바닥 위에 섰어요
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(350);
  await page.keyboard.up("ArrowRight");
  await page.waitForTimeout(150);
  assert.deepEqual(await peek(page, 200, 145), [0, 0, 0, 255]); // 오른쪽으로 갔어요
  const box = await page.locator(".game-canvas").boundingBox();
  await page.touchscreen.tap(box.x + (360 / 400) * box.width, box.y + (30 / 200) * box.height);
  await page.waitForTimeout(300);
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready");
  assert.match(await consoleText(page), /눌림 1/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("게임 예제가 모두 오류 없이 돌아가요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  const { EXAMPLES } = await import(path.join(ROOT, "docs/js/examples.js"));
  const games = EXAMPLES.filter((e) => /^import (\w+, )*game/m.test(e.code));
  assert.ok(games.length >= 4);
  for (const example of games) {
    await setCode(page, example.code);
    await page.click("#btn-run");
    await page.waitForFunction(() => !document.querySelector("#game").hidden, null, { timeout: 30000 });
    await page.keyboard.down("ArrowLeft");
    await page.waitForTimeout(400);
    await page.keyboard.up("ArrowLeft");
    await page.waitForTimeout(400);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/game-${games.indexOf(example)}.png` });
    if (await page.evaluate(() => window.bulssi.engine.busy)) await page.click("#btn-stop");
    await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 5000 });
    const out = await consoleText(page);
    assert.doesNotMatch(out, /오류|Error/, `${example.name}: ${out}`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("AI 연결: 설정 창에서 열쇠를 넣고, ai.ask·chat·input 다시 실행·게임 중 ask_later (가짜 Claude)", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  const posts = [];
  await context.route("https://api.anthropic.com/**", async (route) => {
    const request = route.request();
    const cors = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "POST, OPTIONS",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = JSON.parse(request.postData());
    posts.push({ headers: request.headers(), body });
    const last = body.messages[body.messages.length - 1].content;
    return route.fulfill({
      status: 200, headers: cors, contentType: "application/json",
      body: JSON.stringify({ model: body.model, stop_reason: "end_turn", content: [{ type: "text", text: `[${last}]` }] }),
    });
  });

  // 처음에는 연결 안 됨 → 친절한 오류
  await setCode(page, "import ai\nprint(ai.ready())\nai.ask('안녕')");
  await page.click("#btn-run");
  await waitIdle(page);
  assert.match(await consoleText(page), /False/);
  assert.match(await consoleText(page), /AI 연결/);

  // 서랍 → AI 연결 → 열쇠 넣고 연결 확인 → 저장
  await page.click("#btn-drawer");
  assert.match(await page.locator("#ai-status").textContent(), /연결 안 됨/);
  await page.click("#btn-ai");
  await page.selectOption("#ai-provider", "claude");
  await page.fill("#ai-key", "sk-ant-test");
  await page.click("#ai-test");
  await page.waitForFunction(() => /연결됐어요/.test(document.querySelector("#ai-result").textContent));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ai-settings.png` });
  await page.click("#ai-save");
  assert.equal(await page.locator("#ai-modal").isHidden(), true);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].headers["x-api-key"], "sk-ant-test");
  assert.equal(posts[0].headers["anthropic-beta"], "server-side-fallback-2026-07-01");
  assert.equal(posts[0].body.fallbacks, "default");
  assert.equal(posts[0].body.model, "claude-opus-5-5");
  await page.click("#btn-drawer");
  assert.match(await page.locator("#ai-status").textContent(), /claude-opus-5-5/);
  await page.click("#btn-drawer-close");

  // ai.ask + chat + input: 다시 실행해도 같은 질문을 또 보내지 않아요
  await setCode(page, [
    "import ai",
    "print(ai.ask('안녕', effort='low'))",
    "npc = ai.chat('할머니')",
    "npc.ask('버섯?')",
    "name = input('이름? ')",
    "print(npc.ask(name), len(npc.history))",
  ].join("\n"));
  await page.click("#btn-run");
  await answer(page, "철수");
  await waitIdle(page);
  const out = await consoleText(page);
  assert.match(out, /\[안녕\]/);
  assert.match(out, /\[철수\] 4/);
  assert.equal(posts.length, 4); // 확인 1 + 질문 3 (input 다시 실행 때 또 묻지 않아요)
  assert.equal(posts[1].body.output_config.effort, "low");
  assert.equal(posts[3].body.system, "할머니");
  assert.equal(posts[3].body.messages.length, 3);

  // 게임 중에는 ask_later 로 기다리지 않고 묻기
  await setCode(page, [
    "import ai, game",
    "job = None",
    "shown = False",
    "def update(dt):",
    "    global job, shown",
    "    if game.frame() == 3:",
    "        job = ai.ask_later('상인 인사')",
    "    if job and job.done and not shown:",
    "        shown = True",
    "        print('받음', job.text, game.frame() > 3)",
  ].join("\n"));
  await page.click("#btn-run");
  await waitGame(page);
  await page.waitForFunction(() => /받음/.test(document.querySelector("#console").innerText), null, { timeout: 10000 });
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready");
  assert.match(await consoleText(page), /받음 \[상인 인사\] True/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("C/C++ 게임: game.h 로 같은 그림판에 그리고, 키보드로 움직이고, 예제가 돌아가요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.click("#btn-drawer");
  await page.click("#btn-new-c");
  await setCode(page, [
    "#include <stdio.h>",
    "#include \"game.h\"",
    "double x = 100;",
    "void update(double dt) {",
    "    if (game_key(\"right\")) x += 200 * dt;",
    "    if (game_key_pressed(\"space\")) printf(\"점프 %d\\n\", game_frame() > 0);",
    "}",
    "void draw(void) {",
    "    game_clear(\"black\");",
    "    game_rect(x - 20, 80, 40, 40, game_rgb(255, 0, 0));",
    "}",
    "int main(void) { game_screen(400, 200); return 0; }",
  ].join("\n"));
  await page.click("#btn-run");
  await waitGame(page);
  await page.waitForTimeout(300);
  assert.deepEqual(await peek(page, 100, 100), [255, 0, 0, 255]);
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(400);
  await page.keyboard.up("ArrowRight");
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  assert.deepEqual(await peek(page, 100, 100), [0, 0, 0, 255]);
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready");
  assert.match(await consoleText(page), /점프 1/);
  assert.match(await consoleText(page), /게임을 멈췄어요/);

  // 프레임 안의 오류는 줄 번호와 함께
  await setCode(page, "#include \"game.h\"\nint *p = 0;\nvoid update(double dt) {\n    if (game_frame() > 3) *p = 1;\n}\nint main(void) { return 0; }\n");
  await page.click("#btn-run");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 30000 });
  assert.match(await consoleText(page), /NULL/);

  // 예제 (C, C++)
  for (const name of ["C 게임: 움직이는 공", "C++ 게임: 별 피하기"]) {
    await page.click("#btn-drawer");
    await page.click(`.example-list button:has-text('${name}')`);
    await page.click("#btn-run");
    await waitGame(page);
    await page.keyboard.down("ArrowLeft");
    await page.waitForTimeout(500);
    await page.keyboard.up("ArrowLeft");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/cgame-${name.startsWith("C++") ? "cpp" : "c"}.png` });
    await page.click("#btn-stop");
    await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 5000 });
    const out = await consoleText(page);
    assert.doesNotMatch(out, /오류/, `${name}: ${out}`);
    assert.match(out, /게임을 멈췄어요/);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

test("거북이: import turtle 로 그리는 모습이 보이고, 키로 움직이고, 예제가 돌아가요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await setCode(page, [
    "import turtle",
    "turtle.bgcolor('black')",
    "t = turtle.Turtle()",
    "t.speed(0)",
    "t.color('red')",
    "t.pensize(9)",
    "t.forward(100)",
    "def go():",
    "    t.forward(50)",
    "    print('앞으로', t.xcor())",
    "turtle.onkey(go, 'Up')",
    "turtle.listen()",
  ].join("\n"));
  await page.click("#btn-run");
  await waitGame(page);
  await page.waitForTimeout(300);
  // 거북이 (50, 0) = 그림판 (530, 270): 빨간 선
  assert.deepEqual(await peek(page, 530, 270), [255, 0, 0, 255]);
  assert.deepEqual(await peek(page, 620, 270), [0, 0, 0, 255]);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(300);
  assert.deepEqual(await peek(page, 600, 270), [255, 0, 0, 255]);
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready");
  assert.match(await consoleText(page), /앞으로 150/);

  // 예제: 다 그리면 저절로 끝나요 (그림은 남아요)
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('거북이: 별과 꽃')");
  await page.click("#btn-run");
  await waitGame(page);
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 30000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/turtle-flower.png` });
  assert.doesNotMatch(await consoleText(page), /오류/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("변환기 N3: 파이썬 게임을 C++로 바꾸면 game.h 게임으로 같은 그림이 나와요", { skip: !haveEngine }, async () => {
  const { context, page, errors } = await openApp({ serviceWorkers: "block" });
  await page.click("#btn-drawer");
  await page.click(".example-list button:has-text('게임: 움직이는 공')");
  await page.click("#btn-run");
  await waitGame(page);
  await page.waitForTimeout(300);
  const pyPixel = await peek(page, 480, 270);   // 금색 공
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready");
  await page.click("#btn-convert");
  await page.waitForFunction(() => window.bulssi.engine.lang === "cpp", null, { timeout: 30000 });
  assert.match(await page.evaluate(() => window.bulssi.editor.value), /#include "game\.h"[\s\S]*void update\(double dt\)/);
  await page.waitForFunction(() => window.bulssi.engine.state === "ready", null, { timeout: 10000 });
  await page.click("#btn-run");
  await waitGame(page);
  await page.waitForTimeout(300);
  assert.deepEqual(await peek(page, 480, 270), pyPixel);
  await page.keyboard.down("ArrowRight");
  await page.waitForTimeout(500);
  await page.keyboard.up("ArrowRight");
  assert.notDeepEqual(await peek(page, 480, 270), pyPixel);   // 공이 오른쪽으로 갔어요
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/convert-game.png` });
  await page.click("#btn-stop");
  await page.waitForFunction(() => window.bulssi.engine.state === "ready");
  assert.doesNotMatch(await consoleText(page), /오류/);
  assert.deepEqual(errors, []);
  await context.close();
});
