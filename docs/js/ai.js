// AI 연결 (A1): 사용자가 넣은 열쇠로 AI 에게 묻기.
//
// - 열쇠는 이 기기(localStorage)에만 저장해요. 파이썬 코드에는 열쇠를 주지 않고, 워커의 JS 가 요청을 보낼 때만 붙여요.
// - 여러 회사를 같은 모양으로 써요: 파이썬은 { system, messages, max_tokens, effort } 만 넘기고,
//   여기서 회사마다 다른 주소·머리말·본문으로 바꿔요. 답도 { text } 하나로 맞춰요.
// - 이 파일은 화면(설정 창의 "연결 확인")과 워커(파이썬의 ai.ask) 양쪽에서 써요. DOM 을 쓰지 않아요.

export const PROVIDERS = {
  claude: {
    name: "Claude (Anthropic)",
    model: "claude-opus-5-5",
    models: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"],
    keyHint: "sk-ant-…",
    keyUrl: "https://console.anthropic.com/settings/keys",
  },
  openai: {
    name: "OpenAI",
    model: "gpt-5-mini",
    models: [],
    keyHint: "sk-…",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  gemini: {
    name: "Google Gemini",
    model: "gemini-2.5-flash",
    models: [],
    keyHint: "AIza…",
    keyUrl: "https://aistudio.google.com/apikey",
  },
  custom: {
    name: "OpenAI 호환 주소 (직접 입력)",
    model: "",
    models: [],
    keyHint: "열쇠 (필요 없으면 비워 둬요)",
    keyUrl: "",
  },
};

const STORE_KEY = "bulssi.ai";
const ANTHROPIC_VERSION = "2026-10-21";
// 안전 장치가 답을 거절하면 서버가 알맞은 다른 모델로 다시 답하게 해요 (이 모델들만 받아요)
const CLAUDE_FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-1", "claude-fable-5-2"]);
const CLAUDE_EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);

/** 저장된 설정 { provider, keys: {회사: 열쇠}, models: {회사: 모델}, baseUrl } */
export function loadSettings(storage = globalThis.localStorage) {
  let data = {};
  try {
    data = JSON.parse(storage?.getItem(STORE_KEY) || "{}") || {};
  } catch { /* 망가진 값은 버려요 */ }
  return {
    provider: PROVIDERS[data.provider] ? data.provider : "claude",
    keys: typeof data.keys === "object" && data.keys ? data.keys : {},
    models: typeof data.models === "object" && data.models ? data.models : {},
    baseUrl: typeof data.baseUrl === "string" ? data.baseUrl : "",
  };
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  storage?.setItem(STORE_KEY, JSON.stringify(settings));
}

/** 워커에게 넘길 지금 연결 (열쇠가 없으면 null). custom 은 주소만 있어도 돼요. */
export function activeConnection(settings) {
  const p = settings.provider;
  const key = (settings.keys[p] || "").trim();
  const model = (settings.models[p] || PROVIDERS[p].model || "").trim();
  const baseUrl = (settings.baseUrl || "").trim().replace(/\/+$/, "");
  if (p === "custom" ? !baseUrl || !model : !key) return null;
  return { provider: p, key, model, baseUrl };
}

/** 이름표 (설정 창·실행 결과에 보여 줄 때) */
export function describeConnection(conn) {
  if (!conn) return "연결 안 됨";
  return `${PROVIDERS[conn.provider].name} · ${conn.model}`;
}

/**
 * 공통 요청 → 회사별 HTTP 요청 { url, headers, body }
 * req: { system?, messages: [{role: "user"|"assistant", content}], max_tokens?, model?, effort? }
 */
export function buildRequest(conn, req) {
  const model = req.model || conn.model;
  const maxTokens = req.max_tokens || 16000;
  const messages = req.messages.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content) }));
  switch (conn.provider) {
    case "claude": {
      const body = { model, max_tokens: maxTokens, messages };
      if (req.system) body.system = String(req.system);
      if (req.effort && CLAUDE_EFFORTS.has(req.effort)) body.output_config = { effort: req.effort };
      const headers = {
        "content-type": "application/json",
        "x-api-key": conn.key,
        "anthropic-version": ANTHROPIC_VERSION,
        "anthropic-dangerous-direct-browser-access": "true",
      };
      if (CLAUDE_FALLBACK_MODELS.has(model)) {
        headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
        body.fallbacks = "default";
      }
      return { url: "https://api.anthropic.com/v1/messages", headers, body };
    }
    case "gemini": {
      const body = {
        contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: maxTokens },
      };
      if (req.system) body.systemInstruction = { parts: [{ text: String(req.system) }] };
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        headers: { "content-type": "application/json", "x-goog-api-key": conn.key },
        body,
      };
    }
    case "openai":
    case "custom": {
      const all = req.system ? [{ role: "system", content: String(req.system) }, ...messages] : messages;
      const body = { model, messages: all };
      // OpenAI 의 새 모델은 max_completion_tokens, 다른 호환 서버들은 대부분 max_tokens 를 받아요
      if (conn.provider === "openai") body.max_completion_tokens = maxTokens;
      else body.max_tokens = maxTokens;
      const headers = { "content-type": "application/json" };
      if (conn.key) headers.authorization = `Bearer ${conn.key}`;
      const base = conn.provider === "openai" ? "https://api.openai.com/v1" : conn.baseUrl;
      return { url: `${base}/chat/completions`, headers, body };
    }
    default:
      throw new Error(`모르는 AI 회사: ${conn.provider}`);
  }
}

/** 회사별 답(JSON) → { text } 또는 { error } */
export function parseResponse(conn, status, json) {
  if (status < 200 || status >= 300) return { error: explainHttp(conn, status, json) };
  try {
    switch (conn.provider) {
      case "claude": {
        if (json.stop_reason === "refusal") return { error: "AI 가 이 질문에는 답하지 않았어요 (안전 장치). 다르게 물어봐 주세요." };
        const text = (json.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
        return { text, stop: json.stop_reason, model: json.model };
      }
      case "gemini": {
        const cand = (json.candidates || [])[0];
        if (!cand) return { error: "AI 가 답을 주지 않았어요 (안전 장치에 걸렸을 수 있어요)." };
        const text = ((cand.content && cand.content.parts) || []).map((p) => p.text || "").join("");
        return { text, stop: cand.finishReason };
      }
      default: {
        const choice = (json.choices || [])[0];
        if (!choice) return { error: "AI 가 답을 주지 않았어요." };
        return { text: choice.message?.content || "", stop: choice.finish_reason, model: json.model };
      }
    }
  } catch (err) {
    return { error: `AI 의 답을 읽지 못했어요: ${err.message}` };
  }
}

function serverMessage(json) {
  if (!json || typeof json !== "object") return "";
  const e = json.error;
  if (typeof e === "string") return e;
  if (e && typeof e.message === "string") return e.message;
  if (typeof json.message === "string") return json.message;
  return "";
}

export function explainHttp(conn, status, json) {
  const name = PROVIDERS[conn.provider]?.name || conn.provider;
  const detail = serverMessage(json);
  const tail = detail ? ` (${name}: ${detail})` : "";
  if (status === 0) return `${name} 에 연결하지 못했어요. 인터넷 연결을 확인해 주세요${conn.provider === "custom" ? ". 주소가 맞는지, 그 서버가 브라우저 요청(CORS)을 받는지도 확인해요" : ""}.`;
  if (status === 401 || status === 403) return `열쇠가 맞지 않거나 쓸 수 없는 열쇠예요. 설정 → AI 연결에서 열쇠를 확인해 주세요${tail}.`;
  if (status === 404) return `모델이나 주소를 찾지 못했어요. 설정 → AI 연결에서 모델 이름(${conn.model})을 확인해 주세요${tail}.`;
  if (status === 429) return `잠깐 너무 많이 물어봤거나 사용량(크레딧)이 다 됐어요. 조금 뒤에 다시 해 보세요${tail}.`;
  if (status === 400) return `요청이 잘못됐어요${tail}.`;
  if (status >= 500) return `${name} 서버에 잠깐 문제가 있어요 (HTTP ${status}). 조금 뒤에 다시 해 보세요${tail}.`;
  return `AI 요청이 실패했어요 (HTTP ${status})${tail}.`;
}

/** 한 번 묻기 (비동기, fetch). 화면의 "연결 확인"과 게임 중 ai.ask_later 가 써요. */
export async function askAsync(conn, req, fetchFn = globalThis.fetch) {
  const { url, headers, body } = buildRequest(conn, req);
  let response;
  try {
    response = await fetchFn(url, { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    return { error: explainHttp(conn, 0, null) };
  }
  let json = null;
  try {
    json = await response.json();
  } catch { /* 본문이 JSON 이 아니에요 */ }
  return parseResponse(conn, response.status, json);
}

/** 한 번 묻기 (멈춰서 기다리기, 워커 전용 동기 XHR). 파이썬의 ai.ask 가 써요. */
export function askSync(conn, req, XHR = globalThis.XMLHttpRequest) {
  const { url, headers, body } = buildRequest(conn, req);
  const xhr = new XHR();
  try {
    xhr.open("POST", url, false);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.send(JSON.stringify(body));
  } catch {
    return { error: explainHttp(conn, 0, null) };
  }
  let json = null;
  try {
    json = JSON.parse(xhr.responseText);
  } catch { /* 본문이 JSON 이 아니에요 */ }
  return parseResponse(conn, xhr.status, json);
}
