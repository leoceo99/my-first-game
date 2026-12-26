// 이 앱이 쓰는 파일 목록 — 서비스 워커(sw.js)가 읽어서 인터넷 없이도 열리게 저장해요.
// 파일을 더하면 여기에 줄을 더해요(docs/ 기준 경로). 다른 앱 목록은 건드리지 않아요.
self.BULSSI_FILES = (self.BULSSI_FILES || []).concat([
  "./apps/sound/files.js",
  "./apps/sound/rng.js",
  "./apps/sound/params.js",
  "./apps/sound/synth.js",
  "./apps/sound/wav.js",
  "./apps/sound/presets.js",
  "./apps/sound/shake.js",
  "./apps/sound/edit.js",
  "./apps/sound/layers.js",
  "./apps/sound/text.js",
  "./apps/sound/tone.js",
  "./apps/sound/library.js",
]);
