// 앱(아이패드·안드로이드) 껍데기 안에서 돌고 있는지 알려 줘요.
// 껍데기가 페이지보다 먼저 window.PYBRIDGE_NATIVE = { platform: "ios" | "android", version } 를 넣어 둬요.
// (앱의 주소 pybridge://localhost, https://appassets.androidplatform.net 로도 알아봐요)

export const NATIVE = (() => {
  try {
    if (window.PYBRIDGE_NATIVE) return window.PYBRIDGE_NATIVE;
    if (location.protocol === "pybridge:") return { platform: "ios" };
    if (location.hostname === "appassets.androidplatform.net") return { platform: "android" };
  } catch { /* 창이 없는 곳 (워커) */ }
  return null;
})();

/** 앱 껍데기에 말 걸기 (아직은 기기 진동, 나중에 파일·AI 열쇠 보관 등). 웹에서는 아무 일도 안 해요 */
export function tellNative(type, data = {}) {
  try {
    const msg = { type, ...data };
    if (window.webkit?.messageHandlers?.pybridge) window.webkit.messageHandlers.pybridge.postMessage(msg);
    else if (window.PyBridgeAndroid) window.PyBridgeAndroid.post(JSON.stringify(msg));
  } catch { /* 껍데기가 없거나 받을 준비가 안 됐어요 */ }
}
