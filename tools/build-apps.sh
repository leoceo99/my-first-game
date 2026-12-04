#!/usr/bin/env bash
# 파이브릿지 앱 꾸러미 만들기
#
# docs/ (웹 앱) + 파이썬 엔진(Pyodide)을 모아서
#   - apps/ios/PyBridge.swiftpm/Web        (아이패드·아이폰 앱)
#   - apps/android/app/src/main/assets/web (안드로이드 앱)
# 에 넣어요. 그리고 build/ 에 아이패드로 옮기기 쉬운 PyBridge.swiftpm.zip 을 만들어요.
#
# 사용법: tools/build-apps.sh
# 엔진은 docs/vendor/pyodide 에 있으면 그걸 쓰고, 없으면 npm 에서 받아 와요.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PYODIDE_VERSION="$(sed -n 's/^export const PYODIDE_VERSION = "\(.*\)";/\1/p' "$ROOT/docs/js/engine.js")"
VENDOR="$ROOT/docs/vendor/pyodide"
OUT="$ROOT/build"
STAGE="$OUT/web"

echo "▶ 파이썬 엔진 Pyodide $PYODIDE_VERSION"
if ! grep -qF "\"$PYODIDE_VERSION\"" "$VENDOR/pyodide.mjs" 2>/dev/null; then
  echo "  docs/vendor/pyodide 에 없어서 npm 에서 받아요"
  TMP="$(mktemp -d)"
  (cd "$TMP" && npm pack "pyodide@$PYODIDE_VERSION" --silent >/dev/null && tar xzf pyodide-*.tgz)
  rm -rf "$VENDOR"
  mkdir -p "$(dirname "$VENDOR")"
  mv "$TMP/package" "$VENDOR"
  rm -rf "$TMP"
fi

echo "▶ 웹 파일 모으기 → build/web"
rm -rf "$STAGE"
mkdir -p "$STAGE/vendor/pyodide"
# 웹 앱 (서비스 워커 sw.js 는 앱에서 쓰지 않지만, 웹과 같은 파일을 유지하려고 그대로 둬요)
(cd "$ROOT/docs" && tar cf - --exclude=vendor --exclude='__pycache__' --exclude='*.pyc' .) | (cd "$STAGE" && tar xf -)
# 엔진: 실행에 필요한 파일만 (Node 전용 파일과 타입 정의는 빼요)
(cd "$VENDOR" && for f in *; do
  case "$f" in
    *.d.ts|*.map|README*|package.json|node_modules|ffi.d.ts) ;;
    *) cp -R "$f" "$STAGE/vendor/pyodide/" ;;
  esac
done)
du -sh "$STAGE" | sed 's/^/  크기: /'

echo "▶ 아이패드·아이폰 앱 (Swift Playgrounds)"
IOS="$ROOT/apps/ios/PyBridge.swiftpm"
rm -rf "$IOS/Web"
cp -R "$STAGE" "$IOS/Web"
(cd "$ROOT/apps/ios" && rm -f "$OUT/PyBridge.swiftpm.zip" && zip -qr -X "$OUT/PyBridge.swiftpm.zip" PyBridge.swiftpm -x '*/.gitignore' '*/.DS_Store')
echo "  build/PyBridge.swiftpm.zip ($(du -h "$OUT/PyBridge.swiftpm.zip" | cut -f1))"

echo "▶ 안드로이드 앱"
ANDROID_WEB="$ROOT/apps/android/app/src/main/assets/web"
rm -rf "$ANDROID_WEB"
mkdir -p "$(dirname "$ANDROID_WEB")"
cp -R "$STAGE" "$ANDROID_WEB"
echo "  apps/android/app/src/main/assets/web 준비 완료 (빌드: cd apps/android && gradle assembleDebug)"
echo "✔ 끝"
