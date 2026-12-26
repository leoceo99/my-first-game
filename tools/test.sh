#!/usr/bin/env bash
# 불씨 시험 모두 돌리기(브라우저 e2e 빼고).
#   tools/test.sh            — 전부
#   tools/test.sh design     — 한 앱만(tests/apps/design/)
# 잎 하나 = 시험 하나. 시험 이름은 잎 번호로 시작해요: test("A1.1.1.1 …", …)
set -euo pipefail
cd "$(dirname "$0")/.."
if [ $# -gt 0 ]; then
  files=$(find "tests/apps/$1" -name '*.test.mjs' | sort)
  [ -n "$files" ] && node --test $files
  if compgen -G "tests/apps/$1/test_*.py" >/dev/null; then python3 -m unittest discover -s "tests/apps/$1" -p 'test_*.py' -q; fi
  exit 0
fi
node --test $(find tests -name '*.test.mjs' ! -name 'e2e*' | sort)
python3 -m unittest discover -s tests -p 'test_*.py' -q
# 앱 폴더의 파이썬 시험 (꾸러미가 아니라 위 discover 가 들어가지 않아요)
for d in tests/apps/*/; do
  if compgen -G "${d}test_*.py" >/dev/null; then python3 -m unittest discover -s "$d" -p 'test_*.py' -q; fi
done
