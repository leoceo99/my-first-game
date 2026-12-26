/* 불씨 서비스 워커.
 *
 * 앱과 파이썬 엔진 파일을 저장해 두어서, 한 번 열고 나면 인터넷 없이도 실행돼요.
 */
"use strict";

const CACHE = "bulssi-v27";
const APP_FILES = [
  "./", "./index.html", "./style.css", "./worker.js", "./py/runner.py", "./py/convert.py", "./py/game.py", "./py/game_world.py", "./py/ai.py", "./py/turtle.py",
  "./js/game/render.js", "./js/game/view.js", "./js/game/loop.js",
  "./js/app.js", "./js/editor.js", "./js/engine.js", "./js/store.js",
  "./js/highlight.js", "./js/native.js", "./js/errors.js", "./js/examples.js", "./js/ai.js", "./js/ai-settings.js",
  "./c-worker.js", "./js/c/index.js", "./js/c/lexer.js", "./js/c/parser.js", "./js/c/compile.js",
  "./js/c/runtime.js", "./js/c/types.js", "./js/c/game.js",
  "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-192.png", "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

// 앱마다 자기 파일 목록을 따로 가져요(겹쳐 고치지 않게). 없으면 건너뛰어요.
for (const list of ["./common/files.js", "./apps/design/files.js", "./apps/dev/files.js",
                    "./apps/art/files.js", "./apps/sound/files.js", "./apps/ops/files.js"]) {
  try { importScripts(list); } catch (err) { /* 아직 없는 앱 */ }
}
const ALL_FILES = APP_FILES.concat(self.BULSSI_FILES || []);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ALL_FILES)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  if (url.origin === self.location.origin) {
    // 엔진 파일(vendor)은 바뀌지 않으니 저장본을 먼저 써요.
    event.respondWith(url.pathname.includes("/vendor/") ? cacheFirst(event.request) : networkFirst(event.request));
  } else if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("/pyodide")) {
    event.respondWith(cacheFirst(event.request)); // 버전이 고정된 엔진 파일
  }
});
