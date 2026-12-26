#!/bin/sh
# 끝내기 전 자동 검사 (12-26 총괄, 꿀팁 조사 TOP1 "CLAUDE.md는 부탁, 훅은 강제").
# game/ 아래에 아직 커밋하지 않은 변경이 있을 때만 타입 검사 + 단위 테스트를 돌린다.
# 실패하면 종료 코드 2로 멈춤을 막고, 고칠 내용을 Claude에게 돌려준다.
# 같은 멈춤에서 두 번째로 불리면(stop_hook_active) 통과시켜 무한 반복을 막는다.
input=$(cat)
case "$input" in *'"stop_hook_active":true'*|*'"stop_hook_active": true'*) exit 0;; esac

dir="${CLAUDE_PROJECT_DIR:-.}"
cd "$dir" 2>/dev/null || exit 0
[ -d game ] || exit 0
changed=$(git status --porcelain -- game/src game/tests 2>/dev/null | head -1)
[ -n "$changed" ] || exit 0
if [ ! -d game/node_modules ]; then
  echo "[자동 검사] game/ 코드가 바뀌었지만 의존성이 설치되지 않아 검사를 건너뜁니다. 'cd game && npm ci' 뒤 npm test를 직접 돌려 결과를 보고에 적으세요." >&2
  exit 0
fi
cd game
out=$(npx tsc --noEmit 2>&1 | tail -15)
if [ -n "$out" ]; then
  printf '[자동 검사 실패] 타입 검사 오류가 있습니다. 고친 뒤 끝내세요.\n%s\n' "$out" >&2
  exit 2
fi
out=$(npx vitest run --reporter=dot 2>&1)
if [ $? -ne 0 ]; then
  printf '[자동 검사 실패] 단위 테스트가 실패했습니다. 고친 뒤 끝내세요.\n%s\n' "$(printf '%s' "$out" | tail -25)" >&2
  exit 2
fi
exit 0
