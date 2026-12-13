# 게임 엔진 설계 (N1 ✅ → N2 ✅ → N3 (C/C++·거북이 ✅, 변환기 진행 중) → N5 …)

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
| 그리기 | `clear`, `rect`, `circle`, `ellipse`, `line`, `polygon`, `text`(width= 로 줄 바꿈), `image`(frame= 으로 칸 고르기), `darkness`(빛과 어둠) |
| 변환 | `push`/`pop`, `translate`, `rotate`(도 단위), `scale`, `opacity`, `blend`, `with game.camera(x, y, zoom):` |
| 그림 파일 | `load_image(이름, 주소)`, `load_sheet(이름, 주소, 칸너비, 칸높이)`, `pixel_art(이름, 줄들, 색표)`, `image_size(이름)` |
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

## N2: 물체·물리·카메라·타일맵·장면·UI

N1 의 그리기 명령 위에 **게임을 만들 때 매번 다시 짜게 되는 것들**을 얹었어요. 한 게임에 맞춘 기능이 아니라
플랫폼 게임, 위에서 보는 RPG, 슈팅, 퍼즐, 물리 놀이 어디에나 쓰는 것들이에요.
코드는 `docs/py/game_world.py` 에 있고, 엔진을 켤 때 `game.py` 와 **같은 모듈**로 이어서 실행돼요 (그래서 전부 `game.이름`).

### 한눈에

```python
import game

game.world.gravity = 1500                       # 아래로 당기는 힘 (위에서 보는 게임은 0)
level = game.Tilemap([
    "..........C...",
    "P....####.....",
    "##############",
], size=48, tiles={"#": "#6b4f3a"})             # 모양을 준 글자는 그려지고 벽이 돼요

(x, y), = level.find("P")                       # 지도에 적어 둔 자리 찾기
hero = game.Actor(x, y, 32, 40, color="gold", body="dynamic", tag="hero")
for cx, cy in level.find("C"):
    game.Actor(cx, cy, r=10, color="yellow", tag="coin", sensor=True)
game.world.camera.follow(hero)

@game.on_collide("hero", "coin")
def take(h, c):
    c.remove()
    game.sound("coin")

def update(dt):
    hero.vx = (game.key("right") - game.key("left")) * 250
    if game.key_pressed("space") and hero.on_ground:
        hero.vy = -650

def draw():
    game.clear("skyblue")
    game.world.draw()                           # 지도 → 물체 → 파티클 (카메라로)
    game.text("HUD 는 world.draw() 다음에", 10, 10)
```

### 명령 목록

| 묶음 | 명령 |
|---|---|
| 물체 | `Actor(x, y, w, h, image=, color=, r=, shape=, body=, tag=, layer=, bounce=, friction=, drag=, mass=, sensor=, gravity=, life=, oneway=)` |
| 물체 값 | `x y vx vy w h angle spin scale flip alpha visible layer max_speed`, `left right top bottom pos`, `on_ground on_wall on_ceiling`, `age alive tags` |
| 물체 일 | `move`, `move_toward`, `push`, `look_at`, `angle_to`, `distance_to`, `overlaps`, `touching(tag)`, `contains`, `on_screen`, `animate(frames, fps)`, `remove` |
| 고쳐 쓰기 | `class Enemy(game.Actor):` 에서 `update(self, dt)`, `on_hit(self, other)`, `draw(self)` |
| 세계 | `game.world`: `gravity`, `bounds`, `background`, `paused`, `get(tag)`, `first`, `count`, `at(x, y)`, `solid_at(x, y)`, `add`, `remove`, `clear`, `draw`, `on_collide`, `burst` |
| 타일맵 | `Tilemap(줄들, size, tiles={글자: 색/그림}, solid=, oneway=)`: `find`, `get`, `set`, `at`, `cell`, `center`, `is_solid`, `width`, `height` |
| 카메라 | `game.world.camera`: `follow(물체, speed, offset)`, `x y zoom angle`, `bounds`, `shake`, `to_world`, `to_screen`, `view`, `pointer`, `tapped`, `with camera:` |
| 장면 | `class Title(game.Scene)` 의 `start/update/draw/end`, `game.run(Title)`, `game.go(Play)`, `game.restart()`, `game.scene()` |
| 시간 | `after(초, 함수)`, `every(초, 함수)`, `tween(물체, 초, ease, then=, x=…)` (ease: linear in out smooth back bounce elastic) |
| UI | `button(글, x, y, w, h)` → 눌렀으면 True, `bar(x, y, w, h, 값, 최대)`, `panel`, `say(말, name=)`, `talking()`, `joystick()` → (x, y) |
| 효과 | `burst(x, y, 개수, 색, speed, life, size, gravity, spread, angle)` |

### 물리 (게임용)

- `body`: `None`(물리 없음, 속도로만 움직여요 — 총알·장식), `"dynamic"`(중력을 받고 부딪혀요 — 주인공·상자·공),
  `"static"`(벽·바닥), `"kinematic"`(속도로 움직이고 다른 것을 밀고 태워요 — 움직이는 발판).
- 모양은 사각형과 원. 회전하는 강체 물리는 아직 없어요 (각도는 보기만). 3D 단계(N5)에서 진짜 물리 엔진을 붙일 때 같이 해요.
- 한 프레임을 1/60초 이하 걸음으로 나눠 계산해요. 빠른 물체는 더 잘게 나눠서 얇은 벽을 뚫지 않아요.
- 사각형은 x 와 y 를 따로 움직이며 막아요 (플랫폼 게임에서 벽에 걸리지 않게). 원은 가장 가까운 점으로 밀어내요.
- `dynamic` 끼리는 무게(mass)에 따라 밀고, `bounce` 로 튕겨요. 바닥에 받쳐진 물체는 위에 올라탄 물체에게 꿈쩍 안 하는 것으로
  계산해서(아래부터 풀기) 상자를 쌓아도 거의 파고들지 않아요.
- `sensor=True` 는 부딪히지 않고 닿기만 알려요 (동전, 함정, 문).
- 닿기 시작할 때 한 번: `on_hit(self, other)`, `world.on_collide("hero", "coin")`. 지금 닿아 있는 것: `touching()`.
- 이름표(tag)는 띄어쓰기로 여러 개: `tag="enemy flying"`.

### 자동으로 해 주는 것

- 장면 없이 `update`/`draw` 함수만 만들어도 돼요 (N1 그대로). `draw` 가 없으면 배경을 칠하고 세계를 저절로 그려요.
- `update`·`draw` 가 하나도 없어도 움직이는 물체(dynamic, 속도, 애니메이션, 타이머)가 있으면 게임이 시작돼요.
  움직이는 것이 없으면 그림 한 장으로 보여 줘요.
- `draw` 를 만들었는데 `world.draw()` 를 빠뜨리면 실행 결과 탭에 한 번 알려 줘요.
- 대화 상자(`say`)를 넘긴 space·터치는 게임에 전해지지 않아요 (대화를 넘기다 점프하지 않게).
- 조이스틱·대화 상자는 항상 맨 위(화면 자리)에 그려요. `update` 에서 불러도 돼요.

### 명령 목록(JSON)에 더한 것

| 명령 | 뜻 |
|---|---|
| `["text", 글, x, y, 크기, 색, 정렬, 굵게, 너비, 보일글자수]` | 너비 > 0 이면 줄 바꿈, 보일글자수 ≥ 0 이면 그만큼만 (한 자씩 나오기) |
| `["dots", 색, [x, y, 반지름, 불투명도, …]]` | 파티클 한꺼번에 |
| `["tiles", 지도번호, x, y]` | 타일맵 그리기 |
| 부탁 `["tilemap", 번호, 줄들, 칸크기, {글자: [색, 그림]}]`, `["tile", 번호, col, row, 글자]` | 지도 등록·칸 바꾸기 |

타일맵은 그리는 쪽(render.js)이 16×16 칸씩 조각으로 미리 그려 두고, 카메라에 보이는 조각만 그려요.
그래서 큰 지도도 프레임마다 칸 하나하나를 보내지 않아요. 칸을 바꾸면 그 조각만 다시 그려요.

### 속도 (CPython, 노트북 기준)

- 물체 150개(사각형·원 섞어서) + 타일맵 + 중력: 1프레임에 약 2 ms. 아이패드의 Pyodide 는 몇 배 느리지만 60 FPS 안에 들어와요.
- 브라우저(Chromium)에서 예제 세 개 모두 60 FPS.

## 앞으로 이 바탕 위에 얹을 것

- A1: `ai.ask("…")` — 사용자가 넣은 AI 열쇠로 NPC 대화 만들기 (`say` 와 이어 쓰기)
- N3 남은 것: 변환기가 `import game`·`import turtle` 코드를 `game.h`·`turtle.h` C++ 로 바꾸기 (같은 그림이 나오게)
- N5: 3D — 같은 워커에서 WebGL/WebGPU, glTF 모델, 3D 물리 (회전하는 강체도 이때)
- N6: 무거운 계산(물리·많은 물체)을 WebAssembly 로
- 나중에 더할 2D 것들: 저장하기(`game.save/load`), 대화 고르기(선택지), 경사로, 길 찾기(A*), 소리 음악(배경 음악 반복)

## N3: C/C++ 의 game.h, 도화지, 거북이

### C/C++ `#include "game.h"` (`docs/js/c/game.js`)

파이썬 `game` 과 **같은 명령 목록**을 만들어서 같은 그림판·같은 게임 반복(`docs/js/game/loop.js`, 두 워커가 같이 써요)으로 돌아가요.

```c
#include "game.h"
double x = 100;
void update(double dt) { if (game_key("right")) x += 200 * dt; }   // update() 도 돼요
void draw(void) { game_clear("black"); game_circle(x, 100, 20, "gold"); }
int main(void) { game_screen(800, 450); return 0; }   // main 이 끝난 뒤 update/draw 를 1초에 60번
```

- 이름: C 는 `game_circle(...)`, C++ 은 `game::circle(...)` 이나 `using namespace game;` 뒤 `circle(...)` 도 돼요.
- 뒤쪽 값은 빼도 돼요(파이썬의 기본값과 같아요). 색·이름 같은 글자 자리에는 `"red"`, `char*`, `std::string` 이 모두 들어가요.
  `game_rgb(r,g,b)`/`game_rgba(...)` 는 색 글자를 돌려줘요.
- 파이썬의 키워드 값 대신 차례대로: `game_rect(x, y, w, h, 색, 선굵기, 둥글기)`, `game_text(글, x, y, 크기, 색, 정렬, 굵게, 너비)`.
- 자리를 돌려받는 것은 포인터로: `game_pointer(&x, &y)`, `game_tapped(&x, &y)`, `game_touch(i, &x, &y)`.
- 다각형은 `double xy[] = {x0, y0, x1, y1, …}; game_polygon(xy, 점개수, 색)`. 픽셀 아트는 `const char *rows[]` 와 `"O=orange G=#2f7d32"` 팔레트.
- `update`/`draw` 없이 그리기만 하면 그림 한 장. 게임 중 `scanf`/`cin` 은 친절한 오류, `exit()` 는 게임을 끝내요.
- 속도(노드, 노트북): 움직이는 공 0.06 ms/프레임, 별 피하기 0.26 ms/프레임.

### 도화지 (`game.paper` / `game_paper_begin`)

```python
with game.paper("bg", clear=True):     # 이 안에서 그린 것은 'bg' 그림으로 남아요
    for i in range(500): game.circle(...)
game.image("bg", 0, 0, center=False)   # 매 프레임엔 그림 한 장만
```

부탁 `["paper", 이름, w, h, 지우기, 명령들]` → 그리는 쪽이 OffscreenCanvas 를 만들어 그 위에 그려 두고 보통 그림처럼 써요.
쌓이는 그림(거북이, 그림판 놀이, 별이 많은 배경)을 프레임마다 다시 보내지 않아서 빨라요.

### 거북이 (`import turtle`, `docs/py/turtle.py`)

파이썬 `turtle` 과 같은 이름(`Turtle`, `forward`, `circle`, `begin_fill`, `write`, `stamp`, `Screen`, `onkey`, `onscreenclick`, `ontimer`, `tracer` …).

- 코드는 먼저 끝까지 돌고, 거북이 움직임은 **기록**돼요. 게임 반복이 그 기록을 빠르기(`speed`)에 맞춰 보여 줘요
  (빠르기 s → 약 110·s px/초, 240·s 도/초, `speed(0)`·`tracer(0)` 은 바로).
- 다 그린 선은 도화지 "거북이 도화지"에 구워요. 채우기 중인 선은 채우기가 끝날 때 면 → 선 차례로 구워서 면이 선을 덮지 않아요.
- `circle` 은 CPython 과 같은 조각 수·같은 알고리즘이라 끝 자리·방향이 같아요. 거북이 모양 6가지도 CPython 점 목록 그대로.
- 기다릴 이벤트(키·누르기·타이머)가 없고 다 그렸으면 게임이 저절로 끝나고 그림은 남아요. `done()`/`mainloop()` 은 있어도 없어도 돼요.
- `import game` 과 같이 쓰면 거북이 그림 위에 `draw()` 로 점수 같은 것을 더 그릴 수 있어요.
