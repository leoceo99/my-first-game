// 불씨 화면을 움직이는 메인 코드.

import { CodeEditor } from "./editor.js";
import { Engine } from "./engine.js";
import { Store } from "./store.js";
import { EXAMPLES } from "./examples.js";
import { explainError } from "./errors.js";
import { NATIVE, tellNative } from "./native.js";
import { GameView } from "./game/view.js";
import { currentConnection, refreshAiStatus, openAiSettings } from "./ai-settings.js";

const $ = (selector) => document.querySelector(selector);
const app = $("#app");
const store = new Store(EXAMPLES[0]);

const LANGS = {
  python: { name: "Python", ext: "py", mime: "text/x-python", engine: "파이썬", newCode: "" },
  c: {
    name: "C", ext: "c", mime: "text/x-csrc", engine: "C",
    newCode: "#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n",
  },
  // C++: C 실행기 위에 단계별로 쌓는 중이에요 (design/cpp-plan.md)
  cpp: {
    name: "C++", ext: "cpp", mime: "text/x-c++src", engine: "C++",
    newCode: "#include <iostream>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n",
  },
};
const VISIBLE_LANGS = Object.keys(LANGS).filter((lang) => !LANGS[lang].hidden);
const langOf = () => store.current().lang;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------- 알림과 대화상자 ----------
let toastTimer = null;
function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 2200);
}

/** 화면 안에 그리는 대화상자. 입력칸이 있으면 글자를, 없으면 true를, 취소하면 null을 돌려줘요. */
function dialog({ title, message = "", value = null, okText = "확인", danger = false }) {
  const modal = $("#modal");
  const input = $("#modal-input");
  const ok = $("#modal-ok");
  $("#modal-title").textContent = title;
  $("#modal-message").textContent = message;
  $("#modal-message").hidden = !message;
  input.hidden = value === null;
  input.value = value ?? "";
  ok.textContent = okText;
  ok.classList.toggle("modal-ok-danger", danger);
  modal.hidden = false;
  (value === null ? ok : input).focus();
  if (value !== null) input.select();

  return new Promise((resolve) => {
    const finish = (result) => {
      modal.hidden = true;
      $("#modal-form").onsubmit = null;
      $("#modal-cancel").onclick = null;
      modal.onkeydown = null;
      resolve(result);
    };
    $("#modal-form").onsubmit = (e) => {
      e.preventDefault();
      finish(value === null ? true : input.value);
    };
    $("#modal-cancel").onclick = () => finish(null);
    modal.onkeydown = (e) => { if (e.key === "Escape") finish(null); };
  });
}

// ---------- 편집기 ----------
function showSaveState() {
  const node = $("#save-state");
  if (store.persistent) {
    node.textContent = "이 기기에 저장돼요";
    delete node.dataset.warn;
  } else {
    node.textContent = "저장할 수 없는 환경이에요";
    node.dataset.warn = "";
  }
}

const editor = new CodeEditor($("#editor"), {
  onChange: (code) => {
    store.updateCode(code);
    showSaveState();
  },
  onRunShortcut: () => runCode(),
});

function applyFontSize(size) {
  const clamped = Math.min(28, Math.max(12, size));
  document.documentElement.style.setProperty("--code-size", `${clamped}px`);
  store.setSetting("fontSize", clamped);
  editor.render();
  if (editor.errorLine) editor.markError(editor.errorLine);
}

let shownLang = null;
function openFile(file) {
  for (const e of Object.values(engines)) if (e.busy) { e.stop(); }
  editor.setLanguage(file.lang);
  editor.value = file.code;
  $("#file-name-text").textContent = file.name;
  $("#lang-badge").textContent = LANGS[file.lang].name;
  $("#lang-badge").dataset.lang = file.lang;
  document.title = `${file.name} · 불씨`;
  resetOutput(true);
  $("#answer-form").hidden = true;
  if (shownLang !== file.lang) {
    shownLang = file.lang;
    renderKeybar();
  }
  const e = cur();
  if (e.state === "off") e.start();
  else updateChip(e);
  $("#btn-convert").hidden = file.lang !== "python";
  renderFileList();
}

// ---------- 기호 키 바 ----------
const TOOL_KEYS = [
  { label: "←", title: "왼쪽으로", kind: "tool", run: () => editor.moveCaret(-1) },
  { label: "→", title: "오른쪽으로", kind: "tool", run: () => editor.moveCaret(1) },
  { label: "↶", title: "되돌리기", kind: "tool", run: () => editor.undo() },
  { label: "↷", title: "다시 하기", kind: "tool", run: () => editor.redo() },
];
const INDENT_KEYS = [
  { label: "⇥", title: "들여쓰기", kind: "tool", run: () => editor.indent() },
  { label: "⇤", title: "내어쓰기", kind: "tool", run: () => editor.outdent() },
];
const text = (label, insert = label) => ({ label, run: () => editor.insertText(insert) });

const PY_SYMBOL_KEYS = [
  { label: "⇥", title: "들여쓰기", kind: "tool", run: () => editor.indent() },
  { label: "⇤", title: "내어쓰기", kind: "tool", run: () => editor.outdent() },
  { label: ":" },
  { label: "( )", run: () => editor.insertPair("(", ")") },
  { label: ")", },
  { label: "[ ]", run: () => editor.insertPair("[", "]") },
  { label: "{ }", run: () => editor.insertPair("{", "}") },
  { label: '" "', run: () => editor.insertPair('"', '"') },
  { label: "' '", run: () => editor.insertPair("'", "'") },
  { label: "=" }, { label: "==" }, { label: "+" }, { label: "-" }, { label: "*" }, { label: "/" },
  { label: "%" }, { label: "<" }, { label: ">" }, { label: "," }, { label: "." }, { label: "_" },
  { label: "#" },
  { gap: true },
  ...TOOL_KEYS,
];

const fn = (name) => ({ label: `${name}()`, kind: "fn", run: () => editor.insertPair(`${name}(`, ")") });
const word = (text, insert = `${text} `) => ({ label: text, kind: "word", run: () => editor.insertText(insert) });
const PY_WORD_KEYS = [
  fn("print"), fn("input"), fn("int"), fn("range"), fn("len"), fn("str"),
  { gap: true },
  word("if"), word("elif"), word("else", "else:"), word("for"), word("in"), word("while"),
  word("def"), word("return"), word("break", "break"), word("import"),
  word("True", "True"), word("False", "False"), word("and"), word("or"), word("not"),
  { gap: true },
  ...INDENT_KEYS,
  { label: "↶", title: "되돌리기", kind: "tool", run: () => editor.undo() },
];

const C_SYMBOL_KEYS = [
  ...INDENT_KEYS,
  { label: ";" },
  { label: "{ }", run: () => editor.insertPair("{", "}") },
  { label: "( )", run: () => editor.insertPair("(", ")") },
  { label: ")" },
  { label: "[ ]", run: () => editor.insertPair("[", "]") },
  { label: '" "', run: () => editor.insertPair('"', '"') },
  { label: "' '", run: () => editor.insertPair("'", "'") },
  text("%d"), text("\\n"), { label: "&" }, text("->"), { label: "." },
  { label: "=" }, { label: "==" }, { label: "+" }, { label: "-" }, { label: "*" }, { label: "/" },
  { label: "%" }, { label: "<" }, { label: ">" }, { label: "!" }, { label: "|" }, { label: "," },
  { label: "#" },
  { gap: true },
  ...TOOL_KEYS,
];

const C_WORD_KEYS = [
  fn("printf"), fn("scanf"),
  { gap: true },
  word("int"), word("double"), word("char"), word("if"), word("else"), word("for"), word("while"),
  word("return"), word("break", "break;"), word("void"), word("struct"), word("typedef"),
  { label: "#include", kind: "word", run: () => editor.insertText("#include <stdio.h>\n") },
  { label: "main", kind: "fn", run: () => editor.insertText("int main(void) {\n    \n    return 0;\n}\n") },
  { gap: true },
  ...INDENT_KEYS,
  { label: "↶", title: "되돌리기", kind: "tool", run: () => editor.undo() },
];

const CPP_SYMBOL_KEYS = C_SYMBOL_KEYS.map((key) => {
  if (key.label === "%d") return text("<< ");
  if (key.label === "\\n") return text(">> ");
  return key;
});

const CPP_WORD_KEYS = [
  word("cout", "cout << "), word("cin", "cin >> "), word("endl", "endl"),
  { gap: true },
  word("int"), word("double"), word("char"), word("bool"), word("if"), word("else"), word("for"), word("while"),
  word("return"), word("break", "break;"), word("void"), word("class"), word("public:", "public:\n"), word("string"), word("vector", "vector<"),
  { label: "#include", kind: "word", run: () => editor.insertText("#include <iostream>\nusing namespace std;\n") },
  { label: "main", kind: "fn", run: () => editor.insertText("int main() {\n    \n    return 0;\n}\n") },
  { gap: true },
  ...INDENT_KEYS,
  { label: "↶", title: "되돌리기", kind: "tool", run: () => editor.undo() },
];

const KEYSETS = {
  python: { symbols: PY_SYMBOL_KEYS, words: PY_WORD_KEYS },
  c: { symbols: C_SYMBOL_KEYS, words: C_WORD_KEYS },
  cpp: { symbols: CPP_SYMBOL_KEYS, words: CPP_WORD_KEYS },
};

let keyMode = "symbols";
function renderKeybar() {
  const bar = $("#keybar");
  bar.textContent = "";
  const seg = el("div", "seg");
  for (const [mode, label] of [["symbols", "기호"], ["words", "단어"]]) {
    const b = el("button", "", label);
    b.type = "button";
    b.setAttribute("aria-pressed", String(keyMode === mode));
    b.addEventListener("click", () => { keyMode = mode; renderKeybar(); });
    seg.append(b);
  }
  bar.append(seg);
  for (const key of KEYSETS[langOf()][keyMode]) {
    if (key.gap) {
      bar.append(el("span", "gap"));
      continue;
    }
    const b = el("button", `key ${key.kind || ""}`, key.label);
    b.type = "button";
    b.tabIndex = -1;
    if (key.title) b.setAttribute("aria-label", key.title);
    // 버튼을 눌러도 키보드가 내려가지 않도록 편집기 초점을 지켜요.
    b.addEventListener("pointerdown", (e) => e.preventDefault());
    b.addEventListener("click", () => {
      editor.focus();
      if (key.run) key.run();
      else editor.typeSymbol(key.label);
    });
    bar.append(b);
  }
}

// ---------- 실행 결과 창 ----------
const consoleEl = $("#console");
const welcomeTemplate = consoleEl.querySelector(".welcome").cloneNode(true);
let lastOut = null;

function nearBottom() {
  return consoleEl.scrollHeight - consoleEl.scrollTop - consoleEl.clientHeight < 80;
}
function append(node) {
  const stick = nearBottom();
  consoleEl.append(node);
  lastOut = null;
  if (stick) consoleEl.scrollTop = consoleEl.scrollHeight;
  return node;
}

const MAX_OUTPUT_CHARS = 300000;
let outputChars = 0;
function writeOutput(stream, text) {
  const stick = nearBottom();
  if (!lastOut || lastOut.dataset.stream !== stream) {
    lastOut = el("pre", `out out-${stream}`);
    lastOut.dataset.stream = stream;
    lastOut.append(document.createTextNode(""));
    consoleEl.append(lastOut);
  }
  lastOut.firstChild.appendData(text);
  outputChars += text.length;
  // 출력이 너무 많으면 오래된 것부터 지워서 앱이 느려지지 않게 해요.
  while (outputChars > MAX_OUTPUT_CHARS) {
    const first = consoleEl.querySelector(".out");
    if (!first) break;
    const data = first.firstChild;
    const cut = Math.min(data.length, outputChars - MAX_OUTPUT_CHARS);
    data.deleteData(0, cut);
    outputChars -= cut;
    if (data.length === 0 && first !== lastOut) first.remove();
  }
  if (stick) consoleEl.scrollTop = consoleEl.scrollHeight;
}

function resetOutput(showWelcome = false) {
  consoleEl.textContent = "";
  if (showWelcome) consoleEl.append(welcomeTemplate.cloneNode(true));
  lastOut = null;
  outputChars = 0;
  renderVariables(null);
}

function showError(error) {
  // C 실행기는 처음부터 한국어 설명을 주고, 파이썬 오류는 여기서 설명으로 바꿔요.
  const { title, detail } = error.title ? error : explainError(error);
  const card = el("div", "error-card");
  card.append(el("h3", "", title));
  card.append(el("p", "", detail));
  const row = el("div", "row");
  if (error.line) {
    const go = el("button", "btn btn-ghost", `${error.line}번째 줄 보기`);
    go.type = "button";
    go.addEventListener("click", () => editor.markError(error.line));
    row.append(go);
  }
  row.append(el("span", "error-type", error.message ? `${error.type}: ${error.message}` : error.type));
  card.append(row);
  if (error.traceback) {
    const more = el("details");
    more.append(el("summary", "", "파이썬 원래 오류 메시지 보기"));
    more.append(el("pre", "", error.traceback));
    card.append(more);
  }
  append(card);
}

function showFatal(engine, message) {
  const card = el("div", "error-card");
  card.append(el("h3", "", `${LANGS[engine.lang].engine} 엔진을 불러오지 못했어요`));
  card.append(el("p", "", "처음 한 번은 인터넷이 필요해요. 연결을 확인하고 다시 시도해 주세요."));
  const row = el("div", "row");
  const retry = el("button", "btn btn-primary", "다시 시도");
  retry.type = "button";
  retry.addEventListener("click", () => { card.remove(); engine.start(); });
  row.append(retry, el("span", "error-type", message));
  card.append(row);
  append(card);
}

function renderFiles(box) {
  const files = Object.entries(store.vfs);
  if (files.length === 0) return;
  box.append(el("h4", "vars-heading", `파일 ${files.length}개 (프로그램이 만든 것, 파이썬·C가 함께 써요)`));
  const list = el("ul", "var-list");
  for (const [name, text] of files) {
    const item = el("li", "var-item");
    const type = el("span", "var-type", `${new TextEncoder().encode(text).length}바이트`);
    type.dataset.kind = "file";
    const del = el("button", "btn btn-ghost btn-file-del", "지우기");
    del.type = "button";
    del.addEventListener("click", () => {
      store.deleteFile(name);
      renderVariables(lastVariables);
      toast(`'${name}' 파일을 지웠어요`);
    });
    const preview = text.length > 400 ? `${text.slice(0, 400)}…` : text;
    item.append(el("span", "var-name", name), type, del, el("span", "var-value file-text", preview || "(빈 파일)"));
    list.append(item);
  }
  box.append(list);
}

let lastVariables = null;
function renderVariables(variables) {
  lastVariables = variables;
  const box = $("#vars");
  box.textContent = "";
  $("#vars-count").textContent = variables ? variables.length : 0;
  if (!variables || variables.length === 0) {
    box.append(el("p", "vars-empty", variables ? "만들어진 변수가 없어요." : "코드를 실행하면 만들어진 변수가 여기에 나와요."));
    renderFiles(box);
    return;
  }
  const list = el("ul", "var-list");
  for (const v of variables) {
    const item = el("li", "var-item");
    const type = el("span", "var-type", v.type);
    type.dataset.kind = v.kind || v.type;
    item.append(el("span", "var-name", v.name), type, el("span", "var-value", v.value));
    list.append(item);
  }
  box.append(list);
  renderFiles(box);
}

function switchTab(name) {
  for (const tab of ["console", "game", "vars"]) {
    $(`#tab-${tab}`).setAttribute("aria-selected", String(tab === name));
    $(`#${tab}`).hidden = tab !== name;
  }
}

// ---------- 게임 화면 ----------
const gameView = new GameView($("#game"));

// ---------- 실행 ----------
const STATE_TEXT = {
  off: "준비 전",
  loading: "준비 중",
  ready: "준비됨",
  running: "실행 중",
  waiting: "답을 기다려요",
  failed: "엔진 오류",
};

function updateChip(engine) {
  const chip = $("#engine-chip");
  chip.dataset.state = engine.state;
  const name = engine.label || LANGS[engine.lang].engine;
  $("#engine-text").textContent = engine.state === "running" || engine.state === "waiting"
    ? STATE_TEXT[engine.state]
    : `${name} ${STATE_TEXT[engine.state]}`;
  $("#btn-stop").disabled = !engine.busy;
}

function makeEngine(lang) {
  const engine = new Engine({
    onState() {
      if (langOf() === lang) updateChip(engine);
      // 앱 안에서는 엔진이 켜졌는지(또는 실패했는지) 기기 쪽 기록에도 남겨요
      if (NATIVE && (engine.state === "ready" || engine.state === "failed")) {
        tellNative("engine", { lang, state: engine.state, label: engine.label || "" });
      }
    },
    onProgress(text) {
      if (langOf() !== lang) return;
      if (engine.state === "loading") $("#engine-text").textContent = text;
      const note = consoleEl.querySelector(".note[data-loading]");
      if (note) note.textContent = `${LANGS[lang].engine} 엔진을 불러오는 중이에요: ${text}. 처음에는 조금 걸릴 수 있어요.`;
    },
    onOutput: writeOutput,
    onInput(prompt) {
      append(el("div", "ask", prompt || "입력을 기다려요"));
      const form = $("#answer-form");
      form.hidden = false;
      $("#answer-label").textContent = prompt.trim() ? `답하기: ${prompt.trim()}` : "프로그램이 답을 기다려요";
      switchTab("console");
      $("#answer-input").focus({ preventScroll: true });
    },
    onDone(result, run) {
      $("#answer-form").hidden = true;
      if (result.files) store.setFiles(result.files);
      if (result.status === "stopped") {
        append(el("div", "run-end stopped", "게임을 멈췄어요"));
      } else if (result.status === "error") {
        if (result.game) switchTab("console"); // 게임 중 오류는 실행 결과 탭에서 보여줘요
        showError(result.error);
        if (result.error.line) editor.markError(result.error.line);
        append(el("div", "run-end error", "오류로 멈췄어요"));
      } else if (result.status === "exit") {
        append(el("div", "run-end", `${lang === "python" ? "sys.exit" : "exit"}(${result.exitCode})로 끝났어요`));
      } else {
        const time = run.asked === 0 && typeof result.seconds === "number" ? ` · ${result.seconds.toFixed(2)}초` : "";
        const code = result.exitCode ? ` (종료 코드 ${result.exitCode})` : "";
        append(el("div", `run-end ${result.exitCode ? "" : "ok"}`, `끝났어요${code}${time}`));
      }
      renderVariables(result.variables);
    },
    onFatal: (message) => showFatal(engine, message),
    onGameStart(msg) {
      if (langOf() !== lang) return;
      $("#tab-game").hidden = false;
      switchTab("game");
      gameView.attach(engine);
      gameView.start(msg);
    },
    onGameSize: (w, h) => gameView.setSize(w, h),
    onGameSound: (list) => gameView.sound.play(list),
    onGameUi: (ui) => gameView.ui(ui),
    onGameStats: (fps) => gameView.stats(fps),
    onGameEnd: () => gameView.end(),
    onStopped() {
      append(el("div", "run-end stopped", "멈췄어요 (게임이 한 프레임 안에서 끝나지 않아서 엔진을 다시 켰어요)"));
    },
  }, lang);
  return engine;
}

const engines = { python: makeEngine("python"), c: makeEngine("c"), cpp: makeEngine("cpp") };
const cur = () => engines[langOf()];

function runCode() {
  const engine = cur();
  if (engine.busy) engine.stop();
  const file = store.current();
  store.saveNow();
  editor.clearError();
  resetOutput();
  $("#answer-form").hidden = true;
  switchTab("console");
  append(el("div", "run-head", `${file.name} 실행`));
  gameView.sound.unlock(); // 아이패드는 누른 순간에만 소리를 켤 수 있어요
  const ai = engine.lang === "python" ? currentConnection() : null;
  if (engine.run(editor.value, { files: store.vfs, gameView, ai }) === "queued") {
    const note = el("p", "note", `${LANGS[engine.lang].engine} 엔진을 불러오는 중이에요. 처음에는 조금 걸릴 수 있어요.`);
    note.dataset.loading = "";
    append(note);
  }
}

function stopCode() {
  const stopped = cur().stop();
  if (!stopped) return;
  if (stopped === "game") return; // 게임은 끝나면서 "게임을 멈췄어요"를 알려 줘요
  $("#answer-form").hidden = true;
  append(el("div", "run-end stopped", "멈췄어요"));
}

// ---------- 파이썬 → C++ 바꾸기 ----------
async function convertToCpp() {
  const file = store.current();
  if (file.lang !== "python") return;
  const py = engines.python;
  if (py.busy) {
    toast("실행이 끝난 뒤에 바꿀 수 있어요");
    return;
  }
  const button = $("#btn-convert");
  button.disabled = true;
  toast("C++로 바꾸는 중이에요…");
  try {
    const result = await py.convert(editor.value);
    if (!result.ok) {
      await dialog({ title: "C++로 바꾸지 못했어요", message: result.notes.join("\n") });
      return;
    }
    openFile(store.create(`${file.name} (C++)`, result.code, "cpp"));
    if (result.notes.length) {
      await dialog({ title: "C++로 바꿨어요. 확인해 볼 것", message: `${result.notes.join("\n")}\n\n[실행]을 눌러 파이썬과 같은 결과가 나오는지 확인해 보세요.` });
    } else {
      toast("C++로 바꿨어요! [실행]을 눌러 같은 결과가 나오는지 보세요");
    }
  } catch (err) {
    toast(`바꾸지 못했어요: ${err && err.message ? err.message : err}`);
  } finally {
    button.disabled = false;
  }
}

$("#btn-convert").addEventListener("click", convertToCpp);
$("#btn-run").addEventListener("click", runCode);
$("#btn-stop").addEventListener("click", stopCode);
$("#tab-console").addEventListener("click", () => switchTab("console"));
$("#tab-vars").addEventListener("click", () => switchTab("vars"));
$("#tab-game").addEventListener("click", () => switchTab("game"));

$("#answer-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const engine = cur();
  if (engine.state !== "waiting") return;
  const input = $("#answer-input");
  const value = input.value;
  input.value = "";
  append(el("div", "reply", value || " "));
  $("#answer-form").hidden = true;
  engine.answer(value);
});

// 입력 끝(EOF): C의 getchar() == EOF, scanf() == EOF, 파이썬의 EOFError
$("#btn-eof").addEventListener("click", () => {
  const engine = cur();
  if (engine.state !== "waiting") return;
  append(el("div", "reply reply-eof", "입력 끝 (EOF)"));
  $("#answer-form").hidden = true;
  engine.answer(null);
});

// ---------- 내 코드 서랍 ----------
function timeAgo(ms) {
  const diff = (Date.now() - ms) / 1000;
  if (diff < 60) return "방금 전";
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  const d = new Date(ms);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

function renderFileList() {
  const list = $("#file-list");
  list.textContent = "";
  const current = store.current();
  for (const file of store.files()) {
    const li = el("li");
    const b = el("button");
    b.type = "button";
    b.setAttribute("aria-current", String(file.id === current.id));
    const lines = file.code ? file.code.split("\n").length : 0;
    b.append(el("span", "item-name", file.name), el("span", "item-meta", `${LANGS[file.lang].name} · ${timeAgo(file.updated)} · ${lines}줄`));
    b.addEventListener("click", () => {
      openFile(store.select(file.id));
      closeDrawer();
    });
    li.append(b);
    list.append(li);
  }
}

function renderExamples() {
  const list = $("#example-list");
  list.textContent = "";
  for (const lang of VISIBLE_LANGS) {
    list.append(el("li", "example-group", `${LANGS[lang].name} 예제`));
    for (const example of EXAMPLES.filter((x) => x.lang === lang)) {
      const li = el("li");
      const b = el("button");
      b.type = "button";
      b.append(el("span", "item-name", example.name), el("span", "item-meta", example.about));
      b.addEventListener("click", () => {
        openFile(store.create(example.name, example.code, example.lang));
        closeDrawer();
        toast(`'${example.name}' 예제를 새 코드로 열었어요`);
      });
      li.append(b);
      list.append(li);
    }
  }
}

function openDrawer() {
  renderFileList();
  const drawer = $("#drawer");
  drawer.inert = false;
  drawer.classList.add("open");
  $("#scrim").hidden = false;
  $("#btn-drawer").setAttribute("aria-expanded", "true");
  $("#btn-drawer-close").focus();
}

function closeDrawer() {
  const drawer = $("#drawer");
  drawer.classList.remove("open");
  drawer.inert = true;
  $("#scrim").hidden = true;
  $("#btn-drawer").setAttribute("aria-expanded", "false");
}

$("#btn-drawer").addEventListener("click", openDrawer);
$("#btn-ai").addEventListener("click", () => {
  closeDrawer();
  openAiSettings({ toast });
});
refreshAiStatus();
$("#btn-drawer-close").addEventListener("click", closeDrawer);
$("#scrim").addEventListener("click", closeDrawer);

for (const lang of VISIBLE_LANGS) {
  $(`#btn-new-${lang}`).addEventListener("click", () => {
    openFile(store.create(`새 ${LANGS[lang].name} 코드`, LANGS[lang].newCode, lang));
    closeDrawer();
    editor.focus();
  });
}

$("#file-import").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const code = (await file.text()).replace(/\r\n/g, "\n");
  const lang = /\.(c|h)$/i.test(file.name) ? "c" : /\.(cpp|cc|cxx|hpp)$/i.test(file.name) ? "cpp" : "python";
  openFile(store.create(file.name.replace(/\.(py|txt|c|h|cpp|cc|cxx|hpp)$/i, "") || "가져온 코드", code, lang));
  closeDrawer();
  toast(`'${file.name}'을 가져왔어요`);
});

$("#btn-copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(editor.value);
    toast("코드를 복사했어요");
  } catch {
    // 앱 안에서는 기기의 복사 기능을 직접 써요
    if (NATIVE) { tellNative("copy", { text: editor.value }); toast("코드를 복사했어요"); return; }
    toast("이 환경에서는 복사할 수 없어요");
  }
});

$("#btn-export").addEventListener("click", () => {
  const file = store.current();
  const info = LANGS[file.lang];
  // 앱 안에서는 기기의 저장·공유 창으로 내보내요
  if (NATIVE) { tellNative("saveFile", { name: `${file.name}.${info.ext}`, text: editor.value }); return; }
  const url = URL.createObjectURL(new Blob([editor.value], { type: `${info.mime};charset=utf-8` }));
  const a = el("a");
  a.href = url;
  a.download = `${file.name}.${info.ext}`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});

$("#btn-delete").addEventListener("click", async () => {
  const file = store.current();
  const ok = await dialog({
    title: `'${file.name}'을 삭제할까요?`,
    message: "삭제한 코드는 되돌릴 수 없어요.",
    okText: "삭제",
    danger: true,
  });
  if (!ok) return;
  openFile(store.remove(file.id));
  toast("삭제했어요");
});

$("#btn-rename").addEventListener("click", async () => {
  const file = store.current();
  const name = await dialog({ title: "코드 이름 바꾸기", value: file.name, okText: "바꾸기" });
  if (name === null) return;
  store.rename(file.id, name);
  openFileName();
});

function openFileName() {
  const file = store.current();
  $("#file-name-text").textContent = file.name;
  document.title = `${file.name} · 불씨`;
  renderFileList();
}

$("#btn-font-down").addEventListener("click", () => applyFontSize(store.settings.fontSize - 1));
$("#btn-font-up").addEventListener("click", () => applyFontSize(store.settings.fontSize + 1));

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("#drawer").classList.contains("open")) closeDrawer();
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && e.target !== editor.ta) {
    e.preventDefault();
    runCode();
  }
});

// ---------- 아이패드 화면 키보드 대응 ----------
function fitViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement.style;
  root.setProperty("--app-h", `${vv.height}px`);
  root.setProperty("--app-top", `${vv.offsetTop}px`);
  app.classList.toggle("kb-open", vv.height < window.innerHeight * 0.78);
}
window.visualViewport?.addEventListener("resize", fitViewport);
window.visualViewport?.addEventListener("scroll", fitViewport);
document.addEventListener("focusin", (e) => {
  app.classList.toggle("focus-editor", e.target === editor.ta);
  app.classList.toggle("focus-answer", e.target.id === "answer-input");
});
document.addEventListener("focusout", () => {
  setTimeout(() => {
    if (!app.contains(document.activeElement) || document.activeElement === document.body) {
      app.classList.remove("focus-editor", "focus-answer");
    }
  }, 0);
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") store.saveNow();
});

// ---------- 시작 ----------
function registerServiceWorker() {
  try {
    // 앱 안에서는 파일이 모두 앱에 들어 있어서 서비스 워커가 필요 없어요
    if ("serviceWorker" in navigator && window.isSecureContext && !NATIVE) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  } catch { /* 서비스 워커를 쓸 수 없는 환경 (예: 미리보기 창) */ }
}

document.documentElement.style.setProperty("--code-size", `${store.settings.fontSize}px`);
renderExamples();
showSaveState();
openFile(store.current());
fitViewport();
registerServiceWorker();

// 테스트에서 상태를 살펴볼 수 있게 열어 둬요.
window.bulssi = { engines, editor, store, gameView, get engine() { return cur(); } };
