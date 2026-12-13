// node --test tests/  — AI 연결(A1)의 요청 만들기·답 읽기 (docs/js/ai.js). 진짜 요청은 보내지 않아요.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildRequest, parseResponse, activeConnection, loadSettings, saveSettings, askAsync, askSync,
} from "../docs/js/ai.js";

const claude = { provider: "claude", key: "sk-ant-test", model: "claude-opus-5-5", baseUrl: "" };
const req = { system: "짧게", messages: [{ role: "user", content: "안녕" }, { role: "assistant", content: "네" }, { role: "user", content: "또" }], max_tokens: 100, effort: "low" };

function memoryStorage() {
  const data = {};
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
}

test("Claude 요청: 주소, 머리말, 본문 (서버 쪽 대신 답하기 포함)", () => {
  const { url, headers, body } = buildRequest(claude, req);
  assert.equal(url, "https://api.anthropic.com/v1/messages");
  assert.equal(headers["x-api-key"], "sk-ant-test");
  assert.equal(headers["anthropic-version"], "2026-10-21");
  assert.equal(headers["anthropic-dangerous-direct-browser-access"], "true");
  assert.equal(headers["anthropic-beta"], "server-side-fallback-2026-07-01");
  assert.deepEqual(body, {
    model: "claude-opus-5-5", max_tokens: 100, system: "짧게",
    messages: req.messages, output_config: { effort: "low" }, fallbacks: "default",
  });
});

test("Claude: 대신 답하기를 못 받는 모델에는 붙이지 않고, 모델을 이번만 바꿀 수 있어요", () => {
  const { headers, body } = buildRequest(claude, { messages: [{ role: "user", content: "x" }], model: "claude-haiku-5-5" });
  assert.equal(body.model, "claude-haiku-5-5");
  assert.equal(body.max_tokens, 16000);
  assert.equal(headers["anthropic-beta"], undefined);
  assert.equal(body.fallbacks, undefined);
  assert.equal(body.system, undefined);
  assert.equal(body.output_config, undefined);
});

test("Claude 답: 글 조각만 모으고, 거절은 알아듣게", () => {
  const ok = parseResponse(claude, 200, {
    model: "claude-opus-5-5", stop_reason: "end_turn",
    content: [{ type: "thinking", thinking: "" }, { type: "text", text: "안녕" }, { type: "text", text: "하세요" }],
  });
  assert.equal(ok.text, "안녕하세요");
  const refused = parseResponse(claude, 200, { stop_reason: "refusal", content: [] });
  assert.match(refused.error, /안전 장치/);
});

test("HTTP 오류는 한국어로 풀어 줘요", () => {
  assert.match(parseResponse(claude, 401, { error: { type: "authentication_error", message: "invalid x-api-key" } }).error, /열쇠가 맞지 않거나.*invalid x-api-key/);
  assert.match(parseResponse(claude, 404, null).error, /claude-opus-5-5/);
  assert.match(parseResponse(claude, 429, null).error, /너무 많이/);
  assert.match(parseResponse(claude, 529, null).error, /HTTP 529/);
});

test("OpenAI / 직접 입력 주소 / Gemini 요청과 답", () => {
  const openai = buildRequest({ provider: "openai", key: "sk-1", model: "gpt-5-mini" }, req);
  assert.equal(openai.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(openai.headers.authorization, "Bearer sk-1");
  assert.equal(openai.body.max_completion_tokens, 100);
  assert.deepEqual(openai.body.messages[0], { role: "system", content: "짧게" });
  assert.equal(parseResponse({ provider: "openai" }, 200, { choices: [{ message: { content: "답" }, finish_reason: "stop" }] }).text, "답");

  const custom = buildRequest({ provider: "custom", key: "", model: "llama3", baseUrl: "http://localhost:11434/v1" }, req);
  assert.equal(custom.url, "http://localhost:11434/v1/chat/completions");
  assert.equal(custom.headers.authorization, undefined);
  assert.equal(custom.body.max_tokens, 100);

  const gemini = buildRequest({ provider: "gemini", key: "AIza", model: "gemini-2.5-flash" }, req);
  assert.equal(gemini.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
  assert.equal(gemini.headers["x-goog-api-key"], "AIza");
  assert.deepEqual(gemini.body.contents.map((c) => c.role), ["user", "model", "user"]);
  assert.deepEqual(gemini.body.systemInstruction, { parts: [{ text: "짧게" }] });
  assert.equal(parseResponse({ provider: "gemini" }, 200, { candidates: [{ content: { parts: [{ text: "가" }, { text: "나" }] } }] }).text, "가나");
});

test("설정 저장·불러오기와 지금 연결", () => {
  const storage = memoryStorage();
  assert.equal(activeConnection(loadSettings(storage)), null); // 처음엔 연결 안 됨
  saveSettings({ provider: "claude", keys: { claude: " sk-ant-x " }, models: {}, baseUrl: "" }, storage);
  assert.deepEqual(activeConnection(loadSettings(storage)), { provider: "claude", key: "sk-ant-x", model: "claude-opus-5-5", baseUrl: "" });
  saveSettings({ provider: "custom", keys: {}, models: { custom: "llama3" }, baseUrl: "http://x/v1/" }, storage);
  assert.deepEqual(activeConnection(loadSettings(storage)), { provider: "custom", key: "", model: "llama3", baseUrl: "http://x/v1" });
  storage.setItem("bulssi.ai", "{망가짐");
  assert.equal(loadSettings(storage).provider, "claude");
});

test("askAsync 와 askSync 는 같은 요청을 보내고 같은 모양으로 답해요", async () => {
  let seen = null;
  const fetchFn = async (url, init) => {
    seen = { url, ...init };
    return { status: 200, json: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "OK" }] }) };
  };
  assert.equal((await askAsync(claude, req, fetchFn)).text, "OK");
  assert.equal(seen.url, "https://api.anthropic.com/v1/messages");
  assert.equal(JSON.parse(seen.body).model, "claude-opus-5-5");
  assert.match((await askAsync(claude, req, async () => { throw new TypeError("Failed to fetch"); })).error, /인터넷/);

  class FakeXHR {
    open(method, url, async) { this.args = [method, url, async]; this.headers = {}; }
    setRequestHeader(k, v) { this.headers[k] = v; }
    send(body) {
      assert.deepEqual(this.args, ["POST", "https://api.anthropic.com/v1/messages", false]);
      assert.equal(this.headers["x-api-key"], "sk-ant-test");
      assert.equal(JSON.parse(body).system, "짧게");
      this.status = 200;
      this.responseText = JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: "동기" }] });
    }
  }
  assert.equal(askSync(claude, req, FakeXHR).text, "동기");
});
