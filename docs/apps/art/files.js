// 이 앱이 쓰는 파일 목록 — 서비스 워커(sw.js)가 읽어서 인터넷 없이도 열리게 저장해요.
// 파일을 더하면 여기에 줄을 더해요(docs/ 기준 경로). 다른 앱 목록은 건드리지 않아요.
self.BULSSI_FILES = (self.BULSSI_FILES || []).concat([
  "./apps/art/files.js",
  "./apps/art/history.js",
  "./apps/art/palette.js",
  "./apps/art/pixel.js",
  "./apps/art/png.js",
  "./apps/art/frames.js",
  "./apps/art/tiles.js",
  "./apps/art/skeleton.js",
  "./apps/art/pose.js",
  "./apps/art/portrait.js",
  "./apps/art/card.js",
  "./apps/art/sheet.js",
]);
