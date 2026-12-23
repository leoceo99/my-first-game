# my-first-game

Action에서 사용할 게임 만들기

## 불씨 — 코드 한 줄에서 게임까지, 노트북 하나로 만드는 앱

이름의 뜻: 코드 한 줄이라는 작은 **불씨**가 큰 게임이 돼요. (예전 이름: 파이브릿지)

설치 없이 **노트북 브라우저(크롬·엣지 권장, 사파리·파이어폭스도)에서 바로** 파이썬, C, C++을 쓰고 실행하는 앱이에요.
아이패드·폰에서도 돌아가요. 파이썬은 기기 안에서 직접 돌아가요 ([Pyodide](https://pyodide.org) 사용).
앞으로의 목표와 기획은 [`design/plan/`](design/plan/README.md)에 있어요 — 오버워치 수준으로 어떤 장르의 게임이든 혼자 만들 수 있게.
나중에는 이름처럼 **파이썬 → C++ 변환**까지 이어 주는 다리가 될 예정이에요.

| 가로 화면 | 친절한 오류 안내 |
|---|---|
| ![가로 화면](screenshots/landscape.png) | ![오류 안내](screenshots/error.png) |

### C 실행기 (직접 만든 것)

C는 외부 컴파일러 없이, 이 저장소에서 직접 만든 C 실행기(`docs/js/c/`)로 돌아가요.
코드를 토큰 → 구문 트리(AST) → 검사 → 실행 순서로 처리하고, 이 구문 트리는 나중에
**언어 사이 변환**(C ↔ 파이썬 등)의 바탕이 돼요.

C11 표준 문법과 표준 라이브러리를 하나하나 확인했어요. 자세한 지원 표는 [`design/support.md`](design/support.md)에 있어요.

- 타입: `int` `double` `char` `long` 등 기본 타입, `stdint.h`(`int32_t` `uint8_t` …), 배열(다차원, 가변 길이 `int a[n][m]`), 포인터와 이중 포인터,
  **구조체(`struct`)**, **공용체(`union`)**, **비트 필드**, **`typedef`**, **`enum`**, **함수 포인터**,
  `int (*p)[3]` 같은 복잡한 선언, **`const`**(바꾸려 하면 알려 줘요)
- 문장: 함수와 재귀, `if` `for` `while` `do` `switch`, **`goto`와 이름표**, `static` 지역 변수, 전역 변수,
  지정 초기화(`{.x = 1}`, `{[2] = 5}`), **복합 리터럴**(`(int[]){1, 2, 3}`), **가변 인자 함수**(`...`, `<stdarg.h>`),
  `extern`, `_Static_assert` `_Generic` `_Alignof`, `setjmp`/`longjmp`
- 전처리기: `#include` `#define`(매크로 함수, `#`, `##`, `__VA_ARGS__`) `#if` `#ifdef` `#ifndef` `#elif` `#else` `#endif`,
  `__LINE__` `__FILE__` `__func__`
- 입출력: `printf`(실수 반올림까지 진짜 C와 똑같이) `scanf` `sscanf` `getchar` `fgets` `puts` `perror`,
  **파일**(`fopen` `fprintf` `fscanf` `fread` `fwrite` `fseek` `ftell` …, 파이썬과 함께 쓰는 앱 안의 가상 파일), **입력 끝(EOF)** 버튼
- 라이브러리: `string.h`(`strtok` `memmove` `strdup` …) `math.h` `ctype.h`
  `stdlib.h`(`malloc` `realloc` `free` `strtol` `qsort` `bsearch` `rand` `atexit` …) `time.h`(`struct tm` `strftime`)
  `stdarg.h` `assert.h` `errno.h` `limits.h` `float.h` `inttypes.h` `stddef.h`(`offsetof`)
- 다른 점: 값을 바이트로 쪼개 두지 않아서, `int`를 `char *`로 바꿔 한 바이트씩 읽는 코드는 안내 메시지를 보여줘요
  (같은 메모리를 다른 타입으로 보려면 `union`을 쓰면 돼요)
- 진짜 C는 그냥 넘어가지만 배우는 사람에게 중요한 실수를 한국어로 잡아 줘요:
  값을 넣지 않은 변수 사용, 배열 범위 벗어남, `scanf`의 `&` 빠뜨림, `%d`/`%f` 형식 불일치,
  `if (x = 5)`, 문자열을 `==`로 비교, 0으로 나누기, 끝없는 재귀, NULL 포인터,
  구조체 포인터에 `.`을 씀(`->`가 맞음), 없는 멤버, `free` 뒤 사용, 닫은 파일 사용

![C 오류 안내](screenshots/c-error.png)

### C++

C 실행기 위에 C++을 6단계로 쌓았어요. **새 C++ 코드** 버튼이나 `.cpp` 파일로 시작해요.
지금 되는 것:
- 입출력: `cout` `cin` `getline`, `<iomanip>`(`setw` `setprecision` `fixed`), `while (cin >> x)`
- 언어: 참조(`int &r`), 오버로딩, 기본 인자, `new`/`delete`, `auto`, `constexpr`, `static_cast`, 범위 기반 `for`, 이름공간
- 라이브러리: **`std::string`**(`+`, `substr`, `find` …), **`std::vector`**(`push_back`, `vector<vector<int>>` …), `to_string`, `stoi`
- **클래스**: 멤버 함수, 생성자(초기화 목록), 소멸자, `public`/`private`, `const` 멤버 함수, `static` 멤버
- **연산자 오버로딩**: `a + b`, `a == b`, `cout << 객체`, `friend`, 복사 생성자
- **템플릿과 STL**: 함수·클래스 템플릿, 람다, `sort`·`find`·`accumulate`, `pair`, `map`, `set`, `stack`, `queue`, `priority_queue`
- **상속과 예외**: `class Dog : public Animal`, `virtual`/`override`, 추상 클래스, `try`/`catch`/`throw`, `runtime_error`

만든 순서와 자세한 내용은 [`design/cpp-plan.md`](design/cpp-plan.md)에 있어요.

### 파이썬 → C++ 바꾸기

파이썬 코드를 연 채로 위쪽의 **C++로** 버튼을 누르면 C++ 코드로 바꿔서 새 파일로 열어요.
`//`와 `%`(음수), 실수 출력, `round` 같은 다른 점은 작은 도우미 함수로 맞춰서 **실행 결과가 파이썬과 같아요**.
**클래스**도 바꿔요: `__init__`은 생성자, `__str__`은 `str()`, `__eq__`·`__add__`는 연산자, 상속은 `virtual`/`override`가 돼요.
무엇을 바꿀 수 있는지는 [`design/convert.md`](design/convert.md)에 있어요.

### 게임 만들기 (2D 엔진)

파이썬에서 `import game` 하고 `update`와 `draw`를 만들면 **게임 탭**이 열리고 1초에 60번 화면을 그려요.

```python
import game
x = 100

def update(dt):
    global x
    if game.key("right"): x += 200 * dt
    if game.key("left"):  x -= 200 * dt

def draw():
    game.clear("#101820")
    game.circle(x, 270, 30, "orange")
```

- 그리기(도형·글자·그림·픽셀 아트), 카메라, 어둠과 빛, 키보드·터치·화면 버튼·게임패드, 효과음까지 들어 있어요.
- **물체와 2D 물리**(중력·충돌·튕김·발판), **타일맵**, 따라가는 **카메라**, **장면**(시작 화면 → 게임 → 끝),
  **UI**(버튼·체력바·대화 상자·터치 조이스틱), 타이머·트윈·파티클도 있어요.
- 서랍 → **예제**에서 "게임: 점프 모험", "게임: 숲 속 마을", "물리 놀이터"를 바로 돌려 볼 수 있어요.
- 모든 명령은 [`design/game-engine.md`](design/game-engine.md)에 있어요.
- **C/C++ 도 같은 명령**: `#include "game.h"` 하고 `update(double dt)`·`draw()` 를 만들면 같은 게임 탭에서 돌아가요
  (C 는 `game_circle(...)`, C++ 은 `game::circle(...)`). 예제 "C 게임: 움직이는 공", "C++ 게임: 별 피하기".
- **거북이 그림**: `import turtle` — 교과서의 거북이 코드가 그대로 돌아가고 그리는 모습이 보여요. 예제 "거북이: 별과 꽃".

### AI 연결

서랍(☰) → **AI 연결**에서 Claude·OpenAI·Gemini(또는 OpenAI 호환 주소)를 고르고 내 열쇠(API 키)를 넣으면,
파이썬에서 `import ai` 로 AI 에게 물을 수 있어요. 열쇠는 이 기기에만 저장돼요.

> ⚠ **알려진 위험:** 지금은 파이썬 코드가 열쇠를 읽을 수 있어요(코드와 AI 연결이 같은 일꾼에서 돌기 때문이에요).
> 남이 준 코드를 붙여 넣거나 가져와서 돌리지 마세요. 고치는 계획은 `design/plan/branches/0-start/0-7.3.md`에 있어요.

```python
import ai
npc = ai.chat("너는 숲 속 마을의 친절한 할머니야. 두 문장 안으로 대답해.")
print(npc.ask("안녕하세요!"))
```

- 게임 안에서는 `job = ai.ask_later(...)` 로 묻고 `job.done` 이 되면 `job.text` 를 써요 (화면이 멈추지 않아요).
- 예제 "AI: 물어보기", "게임: AI 마을 사람". 자세한 내용은 [`design/ai.md`](design/ai.md).

### 이 앱만의 특징

- **기호 키 바**: 아이패드 화면 키보드에서 찾기 힘든 `( ) [ ] : " = #` 같은 기호와
  `print()`, `for`, `def` 같은 단어를 한 번에 입력해요. 들여쓰기 ⇥ / 내어쓰기 ⇤ 버튼도 있어요.
- **대화형 실행 창**: `input()`의 질문은 말풍선으로, 내 답은 오른쪽 말풍선으로 보여요.
- **한국어 오류 설명**: 오류가 나면 무엇이 잘못됐고 어떻게 고치는지 쉬운 말로 알려 주고,
  틀린 줄을 빨갛게 표시해요. (예: `input()`으로 받은 값에 숫자를 더하면 `int()`를 쓰라고 알려 줘요)
- **변수 탭**: 실행이 끝나면 만들어진 변수의 이름, 종류, 값을 카드로 보여줘요.
- **아이패드에 맞춘 편집기**: 한글 입력이 자연스럽고, 아이패드가 따옴표를 “둥근 따옴표”로
  바꿔도 파이썬용 따옴표로 자동으로 되돌려요. `:` 다음 줄은 자동으로 들여 써요.
- **멈춤 버튼**: 무한 반복에 빠져도 앱은 멈추지 않고, 버튼 하나로 실행을 끝낼 수 있어요.
- **내 코드**: 코드는 이 기기에 자동 저장돼요. 파이썬·C·C++ 예제로 바로 시작할 수 있어요.
- **세로/가로 화면**, 다크 모드, 글자 크기 조절, 하드웨어 키보드 단축키(`⌘ Enter` 실행, `⌘ /` 주석)

### 앱으로 설치하기 (아이패드·아이폰·안드로이드)

`apps/` 폴더에 진짜 앱 프로젝트가 있어요. 앱에는 파이썬 엔진이 들어 있어서 인터넷 없이도 실행돼요.
코드를 올리면 GitHub 이 안드로이드 APK 와 아이패드용 꾸러미를 자동으로 만들어요.
아이패드는 Swift Playgrounds 로 열어서 설치하고 앱스토어에 올려요 (Mac 이 없어도 돼요).
자세한 방법은 [`apps/README.md`](apps/README.md)에 있어요.

### 웹으로 열기 (GitHub Pages)

1. GitHub에서 이 저장소의 **Settings → Pages**로 가요.
2. **Source**를 `Deploy from a branch`, 브랜치는 이 앱이 있는 브랜치, 폴더는 **`/docs`** 로 고르고 저장해요.
3. 1~2분 뒤 `https://<GitHub 아이디>.github.io/my-first-game/` 주소가 생겨요.
4. **노트북**: 크롬이나 엣지에서 그 주소를 열어요. 주소창 오른쪽의 **설치** 아이콘을 누르면 앱처럼 따로 창으로 열 수 있어요.
   **아이패드**: Safari에서 그 주소를 열고 **공유 버튼 → 홈 화면에 추가**.
   한 번 열고 나면 인터넷이 없어도 실행돼요.

### 구조

| 파일 | 역할 |
|---|---|
| `docs/index.html`, `docs/style.css` | 화면 |
| `docs/js/app.js` | 화면을 움직이는 메인 코드 (실행 창, 서랍, 키 바, 대화상자) |
| `docs/js/editor.js` | 코드 편집기 (아이패드 기본 입력창 + 색칠 겹치기) |
| `docs/js/highlight.js` | 문법 색칠 |
| `docs/js/errors.js` | 오류를 한국어 설명으로 바꾸기 |
| `docs/js/engine.js` | 파이썬 엔진 켜기/실행/입력/멈춤 |
| `docs/worker.js` | 화면과 따로 파이썬을 돌리는 Web Worker |
| `docs/py/runner.py` | 엔진 안에서 사용자 코드를 실행하는 파이썬 코드 |
| `docs/py/game.py` | 파이썬 `import game` 게임 명령 (그리기·입력·소리) |
| `docs/py/game_world.py` | 같은 `game` 모듈의 2단계: 물체·물리·타일맵·카메라·장면·UI |
| `docs/py/turtle.py` | 파이썬 `import turtle` (게임 엔진과 도화지 위에서 거북이 그림) |
| `docs/py/ai.py` | 파이썬 `import ai` (묻기·대화·게임용 나중에 받기) |
| `docs/js/ai.js` | AI 회사별 요청 만들기·답 읽기 (열쇠는 여기서만 붙여요) |
| `docs/js/ai-settings.js` | 서랍의 AI 연결 설정 창 |
| `docs/js/game/render.js` | 게임 명령을 그림판(OffscreenCanvas)에 그리기 |
| `docs/js/game/view.js` | 게임 탭: 입력, 소리, 화면 버튼, 크게 보기 |
| `docs/js/game/loop.js` | 게임 반복 (파이썬·C 워커가 같이 써요) |
| `docs/js/c/game.js` | C/C++ `#include "game.h"` 게임 명령 |
| `docs/js/c/` | 직접 만든 C 실행기 (lexer, parser, compile, runtime) |
| `docs/c-worker.js` | 화면과 따로 C를 돌리는 Web Worker |
| `docs/js/native.js` | 앱 껍데기 안에서 도는지 알아채고, 기기 기능(복사·파일 공유 등)을 부탁해요 |
| `docs/sw.js` | 한 번 열면 인터넷 없이도 쓸 수 있게 파일을 저장하는 서비스 워커 |

`input()`은 "다시 실행" 방식으로 처리해요. 답이 필요하면 실행을 멈추고 질문을 보여 주고,
답을 받으면 지금까지의 답을 모두 넣어 처음부터 다시 실행하되 이미 본 출력은 다시 보여주지 않아요.
`random`도 같은 씨앗으로 시작해서 결과가 바뀌지 않아요. 브라우저 기능에 기대지 않아서
아이패드, Claude 앱 미리보기 어디서나 같은 방식으로 동작해요.

### 테스트

```bash
python3 -m unittest discover -s tests       # 파이썬 실행기 (runner.py), 게임 엔진 (game.py), 거북이 (turtle.py), AI 연결 (ai.py), 파이썬 → C++ 변환기 (결과 비교)
node --test tests/highlight.test.mjs        # 문법 색칠, 오류 설명
node --test tests/c.test.mjs                # C 실행기 (표준 전수 검토 포함)
node --test tests/cpp.test.mjs              # C++ 모드 (앞으로 만들 단계는 todo)
node --test tests/ai.test.mjs               # AI 연결: 회사별 요청·답 (진짜로 보내지는 않아요)
node --test tests/cgame.test.mjs            # C/C++ game.h

# 실제 브라우저 테스트 (Playwright + Chromium 필요)
mkdir -p docs/vendor/pyodide && cd /tmp && npm pack pyodide@314.0.7 && tar xzf pyodide-314.0.7.tgz \
  && cp package/pyodide* package/python_stdlib.zip "$OLDPWD/docs/vendor/pyodide/" && cd -
node --test --test-concurrency=1 tests/e2e.test.mjs
```

`docs/vendor/`는 테스트용 엔진 사본이라 저장소에 올리지 않아요. 실제 앱은 jsDelivr CDN에서 엔진을 받아요.
