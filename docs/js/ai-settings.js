// "AI 연결" 설정 창. 열쇠는 이 기기(localStorage)에만 저장해요.

import { PROVIDERS, loadSettings, saveSettings, activeConnection, describeConnection, askAsync } from "./ai.js";

const $ = (selector) => document.querySelector(selector);

/** 지금 실행에 넘길 연결 (없으면 null) */
export function currentConnection() {
  try {
    return activeConnection(loadSettings());
  } catch {
    return null; // 저장소를 못 쓰는 환경
  }
}

/** 서랍의 "AI 연결" 단추 글자와 점 색을 바꿔요 */
export function refreshAiStatus() {
  const conn = currentConnection();
  $("#ai-status").textContent = describeConnection(conn);
  $("#ai-dot").classList.toggle("on", !!conn);
}

/** 설정 창을 열어요. toast 는 짧은 알림 함수예요. */
export function openAiSettings({ toast } = {}) {
  const modal = $("#ai-modal");
  const provider = $("#ai-provider");
  const key = $("#ai-key");
  const model = $("#ai-model");
  const base = $("#ai-base");
  const result = $("#ai-result");
  let settings = loadSettings();
  // 회사를 바꿔 가며 입력해도 잃지 않게, 창을 닫기 전까지 고친 값을 여기 모아 둬요
  const draft = { keys: { ...settings.keys }, models: { ...settings.models }, baseUrl: settings.baseUrl };

  if (!provider.options.length) {
    for (const [id, info] of Object.entries(PROVIDERS)) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = info.name;
      provider.append(option);
    }
  }

  const showResult = (text, kind = "") => {
    result.textContent = text;
    result.className = `ai-result ${kind}`;
  };
  let shown = settings.provider; // 지금 칸에 보이는 회사
  const remember = () => {
    const p = shown;
    draft.keys[p] = key.value.trim();
    draft.models[p] = model.value.trim();
    draft.baseUrl = base.value.trim();
  };
  const fill = () => {
    const p = provider.value;
    shown = p;
    const info = PROVIDERS[p];
    key.value = draft.keys[p] || "";
    key.placeholder = info.keyHint;
    model.value = draft.models[p] || "";
    model.placeholder = info.model || "모델 이름";
    base.value = draft.baseUrl || "";
    $("#ai-base-row").hidden = p !== "custom";
    const link = $("#ai-keylink");
    link.hidden = !info.keyUrl;
    if (info.keyUrl) link.href = info.keyUrl;
    const list = $("#ai-models");
    list.replaceChildren(...info.models.map((m) => Object.assign(document.createElement("option"), { value: m })));
    showResult("");
  };
  const collect = () => {
    remember();
    return { provider: provider.value, keys: draft.keys, models: draft.models, baseUrl: draft.baseUrl };
  };

  provider.value = settings.provider;
  fill();
  modal.hidden = false;
  (key.value ? model : key).focus();

  return new Promise((resolve) => {
    const finish = (saved) => {
      modal.hidden = true;
      $("#ai-form").onsubmit = null;
      provider.onchange = null;
      $("#ai-cancel").onclick = null;
      $("#ai-test").onclick = null;
      $("#ai-forget").onclick = null;
      modal.onkeydown = null;
      key.value = ""; // 창이 닫혀 있는 동안 화면에 열쇠를 남기지 않아요
      refreshAiStatus();
      resolve(saved);
    };
    provider.onchange = () => {
      remember(); // 이전 회사 칸의 값을 모아 두고
      fill(); // 새 회사 칸을 채워요
    };
    $("#ai-form").onsubmit = (e) => {
      e.preventDefault();
      settings = collect();
      saveSettings(settings);
      const conn = activeConnection(settings);
      if (toast) toast(conn ? `AI 연결을 저장했어요: ${describeConnection(conn)}` : "저장했어요. 열쇠를 넣으면 연결돼요");
      finish(true);
    };
    $("#ai-cancel").onclick = () => finish(false);
    modal.onkeydown = (e) => { if (e.key === "Escape") finish(false); };
    $("#ai-forget").onclick = () => {
      const p = provider.value;
      draft.keys[p] = "";
      key.value = "";
      settings = loadSettings();
      settings.keys[p] = "";
      saveSettings(settings);
      showResult(`${PROVIDERS[p].name} 열쇠를 이 기기에서 지웠어요.`, "ok");
      refreshAiStatus();
    };
    $("#ai-test").onclick = async () => {
      const conn = activeConnection(collect());
      if (!conn) {
        showResult(provider.value === "custom" ? "주소와 모델을 넣어 주세요." : "열쇠를 먼저 넣어 주세요.", "bad");
        return;
      }
      const button = $("#ai-test");
      button.disabled = true;
      showResult("물어보는 중이에요…");
      try {
        const answer = await askAsync(conn, {
          messages: [{ role: "user", content: "Reply with just the word OK." }],
          max_tokens: 1024,
          effort: "low",
        });
        if (answer.error) showResult(answer.error, "bad");
        else showResult(`연결됐어요! (${describeConnection(conn)}) 답: ${answer.text.trim().slice(0, 60) || "(빈 답)"}`, "ok");
      } finally {
        button.disabled = false;
      }
    };
  });
}
