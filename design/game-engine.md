# 게임 엔진 설계 (N1 → N2 → N5 …)

## 무엇을 위한 엔진인가

사용자가 만들고 있거나 만들 게임을 모두 이 앱 하나로 만들 수 있게 하는 게 목표예요. 한 게임에 맞추지 않아요.

| 지금 있는 게임 | 종류 | 엔진에 필요한 것 |
|---|---|---|
| 「등불」 | 2D 탐험·퍼즐, **파이썬**(Brython)으로 만듦 | 2D 그리기, 빛과 어둠, 글 카드, 소리, 터치 |
| 중세 다크 판타지 RPG | 3D 액션 RPG, 오픈월드, 사실적 그래픽 (지금은 Three.js + TypeScript) | 3D(N5), 물리(N2·N5), 입력(키보드·마우스·터치·게임패드), AI 대화(A1), 저장 |
| 「강철의 대지」(보관) | 실시간 전술 전쟁 (아이패드) | 많은 유닛을 빠르게(N6), 카메라, 터치 조작, UI |

그래서 순서는 **2D 바탕(N1) → UI·물리·카메라·타일맵(N2) → AI 연결(A1) → C/C++ 에서도 같은 명령(N3) → 3D(N5) → 속도(N6) → 도구(N7)** 예요.

## N1: 2D 엔진 바탕

### 쓰는 법 (파이썬)

```python
import game

game.screen(960, 540)          # 그림판 크기 (안 쓰면 960×540)
x = 480

def update(dt):                # 1초에 약 60번. dt = 지난 프레임부터 흐른 시간(초)
    global x
    if game.key("right"):
        x += 300 * dt

def draw():                    # update 다음에 그리기
    game.clear("#0c0e26")
    game.circle(x, 270, 30, "gold")
    game.text(f"x = {x:.0f}", 20, 20)
```

- `update`, `draw` 를 만들면 게임이 저절로 시작해요. `game.run()` 을 맨 끝에 써도 돼요.
- `update`/`draw` 없이 그리기 명령만 쓰면 그림 한 장으로 보여 줘요 (그림 그리기 연습).
- 멈춤 버튼은 게임 반복만 끝내요. 엔진을 다시 켜지 않아서 바로 다시 실행할 수 있어요.

### 명령 목록

| 묶음 | 명령 |
|---|---|
| 그림판 | `screen(w, h)`, `WIDTH`, `HEIGHT`, `run()`, `quit()` |
| 그리기 | `clear`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `text`, `image`, `darkness`(빛과 어둠) |
| 변환 | `push`/`pop`, `translate`, `rotate`(도 단위), `scale`, `opacity`, `blend`, `with game.camera(x, y, zoom):` |
| 그림 파일 | `load_image(이름, 주소)`, `pixel_art(이름, 줄들, 색표)`, `image_size(이름)` |
| 입력 | `key`, `key_pressed`, `key_released`, `keys`, `pointer`, `pointer_down`, `tapped`, `touches`, `touch_controls` |
| 소리 | `sound("coin"\|"jump"\|"hit"\|"boom"\|"laser"\|"powerup"\|"click"\|주소)`, `tone(주파수, 초, 파형)` |
| 시간·도우미 | `time()`, `frame()`, `fps()`, `overlaps(사각형, 사각형)`, `circles_touch`, `distance`, `clamp`, `lerp` |

- 색은 `"gold"`, `"#ffd685"` 같은 CSS 색 이름이나 `(255, 214, 133)`, `(255, 214, 133, 0.5)` 를 받아요.
- 자리는 왼쪽 위가 (0, 0), 오른쪽이 +x, 아래가 +y 예요. 각도는 **도(°)** 예요.
- 키 이름: `left right up down space enter escape shift ctrl tab backspace a~z 0~9`, 게임패드 `pad_a pad_b pad_x pad_y` (게임패드 십자키·왼쪽 막대는 `left/right/up/down` 으로도 들어와요). 키 이름은 글자판 배치(한글 입력 등)와 상관없이 같은 자리면 같아요.

### 구조

```
화면(메인 스레드)                              파이썬 워커 (Web Worker)
┌──────────────────────────┐   OffscreenCanvas   ┌───────────────────────────────┐
│ 게임 탭: <canvas>         │ ──────────────────▶ │ js/game/render.js  (그리기)     │
│ js/game/view.js           │                     │      ▲ 명령 목록(JSON)          │
│  - 터치·마우스·키보드·게임패드│ ── 입력 이벤트 ───▶ │ 게임 반복 (worker.js)            │
│  - 화면 버튼(◀▲▼▶ A B)     │                     │  매 프레임: runner.game_step()   │
│  - 소리 (WebAudio)        │ ◀── 소리 요청 ───── │   → update(dt), draw()          │
│  - 전체 화면, FPS          │                     │ py/game.py (파이썬 명령)         │
└──────────────────────────┘                     └───────────────────────────────┘
```

- **그리기는 워커 안에서** 해요 (OffscreenCanvas). 화면 스레드가 막히지 않아요.
- 파이썬은 매 프레임 그리기 명령을 **목록 하나(JSON)** 로 넘겨요. 명령 하나마다 파이썬 ↔ JS 를 오가지 않아서 빨라요.
  나중에 C/C++(N3)도 같은 명령 목록을 만들면 같은 그리기 코드를 그대로 써요.
- 소리(WebAudio)는 워커에서 쓸 수 없어서 화면 쪽이 맡아요. 아이패드는 사용자가 누른 순간에만 소리를 켤 수 있어서,
  [실행]을 누를 때 소리를 깨워 둬요.
- 게임 중 `print()` 는 [실행 결과] 탭에 그대로 나와요. 오류가 나면 게임이 멈추고 몇 번째 줄인지 한국어로 알려 줘요.

### 앞으로 (N2 이후) 이 바탕 위에 얹을 것

- N2: 장면·물체(Sprite/Actor), 카메라 따라가기, 타일맵, UI(버튼·체력바·대화 상자), 2D 물리(중력·충돌·튕김, 고정 시간 간격)
- N3: C/C++ `#include <game.h>` 같은 이름의 명령 → 같은 명령 목록
- N5: 3D — 같은 워커에서 WebGL/WebGPU, glTF 모델, 3D 물리
- N6: 무거운 계산을 WebAssembly 로
