# 앱 폴더 — 누가 어디를 고치나

| 폴더 | 앱 | 맡은 세션 |
|---|---|---|
| `docs/common/` | 시작 화면 0, 꽃 부품, 저장(0-5), 자산(0-4), 열쇠·통로(0-7) | 시작 화면 세션 |
| `docs/apps/dev/` | B 개발실 (엔진은 지금 `docs/js/game/`·`docs/py/`·`docs/js/c/` — 옮길 때 알림) | 시작 화면 세션 |
| `docs/apps/ops/` | E 운영실 | 시작 화면 세션 |
| `docs/apps/design/` | A 기획실 | 자비스 야간 |
| `docs/apps/art/` | C 아트실 | 자비스 야간 |
| `docs/apps/sound/` | D 사운드실 | 자비스 야간 |

규칙
- 자기 폴더 밖은 고치지 않아요. 공통 부분이 필요하면 맡은 세션에 부탁해요.
- 파일을 더하면 그 앱의 `files.js`에 줄을 더해요(인터넷 없이 열리게 — `docs/sw.js`가 읽어요).
- 브라우저 모듈(`<script type="module">`)로 써요. 빌드 단계는 없어요(`docs/`가 그대로 앱이에요).
- 시험은 `tests/apps/<앱>/`에: JS는 `*.test.mjs`(node --test), 파이썬은 `test_*.py`(unittest).
  잎 하나 = 시험 하나, 시험 이름은 잎 번호로 시작(`test("A1.1.1.1 …")`).
- 돌리기: `tools/test.sh`(전부) · `tools/test.sh design`(한 앱) · 브라우저 e2e는 `node --test tests/e2e.test.mjs`.
