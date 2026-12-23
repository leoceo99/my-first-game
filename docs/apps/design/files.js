// 이 앱이 쓰는 파일 목록 — 서비스 워커(sw.js)가 읽어서 인터넷 없이도 열리게 저장해요.
// 파일을 더하면 여기에 줄을 더해요(docs/ 기준 경로). 다른 앱 목록은 건드리지 않아요.
self.BULSSI_FILES = (self.BULSSI_FILES || []).concat([
  "./apps/design/files.js",
  "./apps/design/doc-model.js",
  "./apps/design/message.js",
  "./apps/design/strings.js",
  "./apps/design/strings-collect.js",
  "./apps/design/check.js",
  "./apps/design/strings-preview.js",
  "./apps/design/strings-exchange.js",
  "./apps/design/strings-fonts.js",
  "./apps/design/curve.js",
  "./apps/design/tables.js",
  "./apps/design/formula.js",
  "./apps/design/rules.js",
  "./apps/design/table-edit.js",
  "./apps/design/table-view.js",
  "./apps/design/table-game.js",
  "./apps/design/table-io.js",
  "./apps/design/xlsx.js",
  "./apps/design/table-templates.js",
]);
