# 등불 - 빛이 닿는 곳만 땅이 되는 미지의 세계. 탐사자를 빛과 그림자와 메아리로 검은 탑까지 안내하며 흔적을 조사하기
import math
import random
from browser import document, window

# ---------- 0. 화면 요소 ----------
canvas = document.getElementById("sea")
ctx = canvas.getContext("2d")
msg = document.getElementById("msg")
stat_text = document.getElementById("stat")
story = document.getElementById("story")
echo_btn = document.getElementById("echo")
sound_btn = document.getElementById("sound")
card = document.getElementById("card")
card_title = document.getElementById("cardTitle")
card_text = document.getElementById("cardText")
card_btn = document.getElementById("cardBtn")
log_btn = document.getElementById("logBtn")
log_box = document.getElementById("log")
log_list = document.getElementById("logList")
log_close = document.getElementById("logClose")

# ---------- 1. 세계 설정 (단위: 땅 높이 = 70) ----------
FLOOR = 70              # 땅의 높이
LIGHT = 20              # 처음 등불이 비추는 반지름
SPEED = 7               # 아이가 걷는 속도 (초당)
ECHO_SPEED = 70         # 메아리가 퍼지는 속도
TOWER_X = 880           # 탑 위치
HOME_X = 872            # 탐사자가 도착하는 곳
TOP = 18                # 화면에 보이는 가장 위 높이
BOTTOM = 90             # 화면에 보이는 가장 아래 높이

# 지형: rock(항상 단단함), ghost(빛이 닿아야 단단함), dark(빛이 닿으면 녹아 사라짐), gap(낭떠러지 - 그림자만 다리가 됨)
# h는 땅의 높이(클수록 높음), h0→h1은 비탈. 돌의 y와 흔적의 y는 그 자리 땅을 기준으로 적고 아래에서 실제 높이로 바꿈
# 돌에 amp가 있으면 좌우로 흔들림
level = [
    # 1장: 언덕을 올라간다
    {"kind": "rock", "a": -60, "b": 24, "h": 0},
    {"kind": "rock", "a": 24, "b": 40, "h0": 0, "h1": 4},
    {"kind": "ghost", "a": 40, "b": 60, "h": 4},
    {"kind": "rock", "a": 60, "b": 80, "h": 4},
    {"kind": "gap", "a": 80, "b": 96, "h": 4, "stone": {"a": 84, "b": 92, "y": 48}},
    {"kind": "rock", "a": 96, "b": 112, "h": 4},
    {"kind": "rock", "a": 112, "b": 120, "h": 12},          # 절벽 오르기
    {"kind": "ghost", "a": 120, "b": 135, "h": 12},
    {"kind": "rock", "a": 135, "b": 140, "h": 12},
    {"kind": "gap", "a": 140, "b": 155, "h": 12, "stone": {"a": 144, "b": 151, "y": 50}},
    {"kind": "rock", "a": 155, "b": 172, "h": 12},
    {"kind": "gap", "a": 172, "b": 192, "h": 12, "stone": {"a": 178, "b": 186, "y": 42}},
    {"kind": "rock", "a": 192, "b": 196, "h": 12},
    {"kind": "ghost", "a": 196, "b": 214, "h": 12},
    {"kind": "rock", "a": 214, "b": 228, "h0": 12, "h1": 4},  # 내리막
    {"kind": "gap", "a": 228, "b": 241, "h": 4, "stone": {"a": 231, "b": 238, "y": 52}},
    {"kind": "rock", "a": 241, "b": 245, "h": 4},
    {"kind": "ghost", "a": 245, "b": 256, "h": 4},
    {"kind": "rock", "a": 256, "b": 260, "h": 4},
    {"kind": "gap", "a": 260, "b": 274, "h": 4, "stone": {"a": 264, "b": 270, "y": 46}},
    # 2장: 깊은 골짜기로 내려간다
    {"kind": "rock", "a": 274, "b": 284, "h": 4},
    {"kind": "rock", "a": 284, "b": 296, "h": -10},         # 절벽 내려가기
    {"kind": "ghost", "a": 296, "b": 322, "h": -10},
    {"kind": "rock", "a": 322, "b": 326, "h": -10},
    {"kind": "gap", "a": 326, "b": 344, "h": -10, "stone": {"a": 331, "b": 339, "y": 44}},
    {"kind": "rock", "a": 344, "b": 356, "h0": -10, "h1": -2},
    {"kind": "rock", "a": 356, "b": 360, "h": -2},
    {"kind": "gap", "a": 360, "b": 378, "h": -2, "stone": {"a": 365, "b": 373, "y": 46, "amp": 5, "spd": 1.2}},
    {"kind": "rock", "a": 378, "b": 384, "h": -2},
    {"kind": "ghost", "a": 384, "b": 400, "h": -2},
    {"kind": "gap", "a": 400, "b": 418, "h": -2, "stone": {"a": 404, "b": 412, "y": 48, "amp": 6, "spd": 1.6}},
    {"kind": "rock", "a": 418, "b": 428, "h": -2},
    # 3장: 빛에 녹는 땅이 섞인다
    {"kind": "rock", "a": 428, "b": 436, "h": 8},           # 절벽 오르기
    {"kind": "dark", "a": 436, "b": 452, "h": 8},
    {"kind": "rock", "a": 452, "b": 464, "h0": 8, "h1": 16},
    {"kind": "rock", "a": 464, "b": 470, "h": 16},
    {"kind": "dark", "a": 470, "b": 486, "h": 16},
    {"kind": "rock", "a": 486, "b": 490, "h": 16},
    {"kind": "gap", "a": 490, "b": 506, "h": 16, "stone": {"a": 494, "b": 502, "y": 46}},
    {"kind": "rock", "a": 506, "b": 516, "h": 16},
    {"kind": "rock", "a": 516, "b": 524, "h0": 16, "h1": 6},
    {"kind": "gap", "a": 524, "b": 538, "h": 6, "stone": {"a": 527, "b": 534, "y": 44}},
    {"kind": "gap", "a": 538, "b": 552, "h": 6, "stone": {"a": 541, "b": 548, "y": 44}},
    {"kind": "rock", "a": 552, "b": 560, "h": 6},
    {"kind": "rock", "a": 560, "b": 570, "h": 0},           # 절벽 내려가기
    {"kind": "ghost", "a": 570, "b": 588, "h": 0},
    {"kind": "rock", "a": 588, "b": 594, "h": 0},
    {"kind": "dark", "a": 594, "b": 608, "h": 0},
    {"kind": "rock", "a": 608, "b": 616, "h": 0},
    {"kind": "rock", "a": 616, "b": 624, "h0": 0, "h1": 6},
    {"kind": "gap", "a": 624, "b": 642, "h": 6, "stone": {"a": 629, "b": 637, "y": 46, "amp": 5, "spd": 1.4}},
    {"kind": "rock", "a": 642, "b": 646, "h": 6},
    {"kind": "dark", "a": 646, "b": 660, "h": 6},
    {"kind": "rock", "a": 660, "b": 672, "h": 6},
    {"kind": "rock", "a": 672, "b": 680, "h": 14},          # 절벽 오르기
    {"kind": "ghost", "a": 680, "b": 700, "h": 14},
    {"kind": "gap", "a": 700, "b": 716, "h": 14, "stone": {"a": 704, "b": 712, "y": 48, "amp": 4, "spd": 1.8}},
    {"kind": "rock", "a": 716, "b": 722, "h": 14},
    {"kind": "dark", "a": 722, "b": 734, "h": 14},
    {"kind": "rock", "a": 734, "b": 738, "h": 14},
    {"kind": "gap", "a": 738, "b": 754, "h": 14, "stone": {"a": 742, "b": 750, "y": 50}},
    # 4장: 탑이 있는 언덕
    {"kind": "rock", "a": 754, "b": 772, "h0": 14, "h1": 24},
    {"kind": "rock", "a": 772, "b": 780, "h": 24},
    {"kind": "ghost", "a": 780, "b": 800, "h": 24},
    {"kind": "gap", "a": 800, "b": 816, "h": 24, "stone": {"a": 804, "b": 812, "y": 44}},
    {"kind": "rock", "a": 816, "b": 820, "h": 24},
    {"kind": "dark", "a": 820, "b": 836, "h": 24},
    {"kind": "rock", "a": 836, "b": 1000, "h": 24},
]

# 빛을 비춰야만 보이는 흔적: 관찰(text)과 탐사자의 추측(guess). 흔적이 쌓일수록 추측이 바뀜
memories = [
    # 1장 · 착륙
    {"x": 27, "y": 56, "icon": "steps", "title": "발자국",
     "text": "발자국이 있다. 우리와 같은 크기, 같은 보폭. 탑 쪽으로 나 있다.",
     "guess": "이 세계에 온 건 우리가 처음이 아니다."},
    {"x": 108, "y": 55, "icon": "tower", "title": "벽화",
     "text": "바위에 그림이 새겨져 있다. 검은 탑, 걷는 사람 하나, 그 위에 떠 있는 작은 빛 하나.",
     "guess": "먼저 온 누군가가 탑으로 가는 길을 그려 두었다. 지도일까?"},
    {"x": 205, "y": 58, "icon": "shadow", "title": "단단한 그림자",
     "text": "이 세계에서는 그림자가 땅처럼 단단하다. 떠 있는 돌들은 일부러 띄워 둔 것처럼 줄지어 있다.",
     "guess": "누군가 빛과 그림자로 길을 설계했다. 우리 같은 탐사자를 위해."},
    # 2장 · 흔적
    {"x": 290, "y": 47, "icon": "tally", "title": "412개의 표시",
     "text": "바위에 긁힌 표시가 빼곡하다. 세어 보니 412개.",
     "guess": "412명이 이 길을 걸었다. 아니면… 누군가 412번 걸었다."},
    {"x": 352, "y": 56, "icon": "ship", "title": "부서진 탐사선",
     "text": "부서진 탐사선이 반쯤 묻혀 있다. 우리 배와 같은 모델이다. 선체 번호는 긁혀서 읽을 수 없다.",
     "guess": "같은 기지에서 먼저 떠난 탐사대가 있었다. 아무도 말해 주지 않았다."},
    {"x": 432, "y": 55, "icon": "voice", "title": "녹음기",
     "text": "낡은 녹음기에서 목소리가 흘러나온다. “검은 땅은 빛을 싫어해. 지나갈 땐 비추지 마.” …내 목소리다.",
     "guess": "누군가 내 목소리를 흉내 냈다. 아니면 내가 녹음해 놓고 잊었다."},
    # 3장 · 빛
    {"x": 556, "y": 55, "icon": "empty", "title": "빈 등불들",
     "text": "작은 등불 껍데기가 수없이 쌓여 있다. 그을음이 없다. 타서 꺼진 게 아니라 빛만 빠져나간 것처럼.",
     "guess": "빛들은 꺼진 게 아니다. 어딘가로 옮겨 갔다."},
    {"x": 665, "y": 56, "icon": "tag", "title": "이름표",
     "text": "탐사복 이름표가 떨어져 있다. 이름은 닳아 없어지고 번호만 남았다. 412.",
     "guess": "412번째 탐사자. 그는 탑에 닿았을까? 닿았다면, 지금 어디에 있을까?"},
    {"x": 776, "y": 52, "icon": "lantern", "title": "길을 아는 빛",
     "text": "되짚어 보니 이상하다. 등불은 처음부터 길을 알았다. 내가 디딜 곳을 먼저 비추고, 기억할 것을 먼저 찾았다.",
     "guess": "이 빛은 이 길을 걸어 본 적이 있다."},
    # 4장 · 탑
    {"x": 850, "y": 54, "icon": "writing", "title": "탑 아래의 글씨",
     "text": "“413번째에게. 무서워하지 마. 작은 빛이 너를 여기까지 데려올 거야. 이번엔 네가 빛이 될 차례야.” — 412",
     "guess": "……"},
]

# 반딧불: 모을수록 등불이 커짐
firefly_x = [12, 18, 30, 66, 74, 100, 106, 114, 158, 164, 168, 218, 222,
             278, 284, 290, 348, 356, 380, 422, 426, 432,
             458, 464, 512, 518, 556, 564, 614, 618, 664, 672, 760, 770, 840, 846]
fireflies = [{"x": x, "y": 60 + random.uniform(0, 4), "phase": random.uniform(0, 6)} for x in firefly_x]


def height_at(x):
    """x 위치 땅의 높이 h (비탈이면 사이 값)"""
    seg = segment_at(x)
    if "h0" in seg:
        t = (x - seg["a"]) / (seg["b"] - seg["a"])
        return seg["h0"] + (seg["h1"] - seg["h0"]) * t
    return seg["h"]


def floor_y(x):
    """x 위치 땅 표면의 화면 높이 (위로 갈수록 작은 값)"""
    return FLOOR - height_at(x)


def segment_at(x):
    for seg in level:
        if seg["a"] <= x < seg["b"]:
            return seg
    return level[-1]


# 땅 높이에 맞춰 돌, 흔적, 반딧불 높이를 옮김
for seg in level:
    if seg["kind"] == "gap":
        seg["stone"]["y"] = seg["stone"]["y"] - seg["h"]
        seg["stone"]["base"] = FLOOR - seg["h"]          # 그림자가 떨어지는 바닥
for m in memories:
    m["y"] = m["y"] - height_at(m["x"])
for f in fireflies:
    f["y"] = f["y"] - height_at(f["x"])

# 아이가 특정 위치에 오면 한 번씩 나오는 말
hints = [
    (2, "1장 · 착륙. 지도에 없는 세계, 기록 0장."),
    (12, "어둠 속에 무언가 희미하게 빛난다. 등불을 대어 조사해 보자."),
    (24, "오르막. 탐사자의 걸음이 느려진다."),
    (32, "앞의 땅이 희미하다. 빛이 닿아야 단단해진다."),
    (68, "떠 있는 돌. 등불을 돌 위에 두면 그림자가 다리가 된다."),
    (100, "등불을 돌에 가까이 낮출수록 그림자가 길어진다. 탐사자는 빛에 비친 낭떠러지 앞에서는 멈춰 선다."),
    (108, "절벽이다. 탐사자가 기어오른다."),
    (126, "빛 다음엔 그림자. 탐사자가 작은 바위에 올라서면 등불을 옮기자."),
    (160, "반딧불을 모을수록 등불이 커진다. 앞이 안 보이면 메아리를 울려 보자."),
    (262, "2장 · 흔적. 누군가 이 길을 먼저 걸었다."),
    (280, "깊은 골짜기로 내려간다. 어두운 곳에서 탐사자는 조심조심 걷는다."),
    (350, "저 돌은 흔들리고 있다. 그림자도 함께 흔들린다."),
    (420, "3장 · 빛. 앞에 검게 반짝이는 땅이 있다."),
    (432, "검은 땅은 빛이 닿으면 녹는다. 탐사자가 지나는 동안 등불을 높이 올려 두자."),
    (520, "돌이 두 개. 그림자 두 개가 이어져야 건널 수 있다."),
    (585, "빛이 필요한 땅 다음에 빛을 싫어하는 땅. 등불을 제때 치워야 한다."),
    (720, "검은 땅 바로 뒤에 낭떠러지. 서두르지 말고, 너무 늦지도 말고."),
    (818, "4장 · 탑. 저 멀리 꺼진 탑이 보인다. 벽화 속의 그 탑이다."),
]

playing = False
ending = 0               # 0: 아직, 0보다 크면 등대 도착 후 흐른 시간
dragging = False
lantern = [12, 40]       # 등불 위치 (세계 기준)
seed = [TOWER_X, 0]      # 결말에서 탑에서 내려가는 작은 빛
child = {}
echoes = []
shown = []
falls = 0
clock = 0
echo_cool = 0
last_time = None
story_timer = 0
log_open = False


# ---------- 2. 시작 ----------
def start(event=None):
    global playing, falls, echoes, shown, echo_cool, ending, clock
    reset_child(0)
    echoes = []
    shown = []
    falls = 0
    echo_cool = 0
    ending = 0
    clock = 0
    seed[0] = TOWER_X
    seed[1] = TOWER_TOP
    for m in memories:
        m["got"] = False
        m["prog"] = 0
    for f in fireflies:
        f["got"] = False
    lantern[0] = 12
    lantern[1] = 40
    card.hidden = True
    playing = True
    start_music()
    update_stat()


def reset_child(x):
    child.clear()
    child.update({"x": x, "y": floor_y(x), "vy": 0, "state": "wait", "timer": 1.5,
                  "checkpoint": x, "step": 0, "grace": 0.35, "speed": 0, "face": 1,
                  "pause": 0, "target": 0})


# ---------- 3. 빛과 그림자 계산 ----------
def light_radius():
    got = len([f for f in fireflies if f.get("got")])
    return LIGHT + got * 0.3                 # 반딧불 하나마다 등불이 조금씩 커짐


def lit(x, y):
    return math.hypot(x - lantern[0], y - lantern[1]) <= light_radius()


def stone_now(st):
    """흔들리는 돌은 시간에 따라 위치가 바뀜"""
    shift = st.get("amp", 0) * math.sin(clock * st.get("spd", 0))
    return st["a"] + shift, st["b"] + shift


def shadow_of(st):
    """돌의 그림자가 땅에 떨어지는 구간 (닮은 삼각형)"""
    lx, ly = lantern
    if ly >= st["y"] - 1:                    # 등불이 돌보다 아래면 그림자가 땅에 안 생김
        return None
    a, b = stone_now(st)
    k = (st["base"] - ly) / (st["y"] - ly)   # 등불이 돌에 가까울수록 k가 커짐 = 그림자가 길어짐
    return (lx + (a - lx) * k, lx + (b - lx) * k)


def ground_at(x):
    """x 위치에 디딜 땅이 있는가"""
    seg = segment_at(x)
    if seg["kind"] == "rock":
        return True
    for other in level:                      # 그림자는 같은 높이의 바닥에 떨어지면 단단한 다리
        if other["kind"] == "gap" and abs(other["stone"]["base"] - floor_y(x)) < 1:
            sh = shadow_of(other["stone"])
            if sh and sh[0] <= x <= sh[1]:
                return True
    if seg["kind"] == "dark":                # 검은 땅은 빛이 닿으면 녹아 없어짐
        return not lit(x, floor_y(x))
    if seg["kind"] == "ghost":               # 희미한 땅은 빛이 닿아야 단단함
        return lit(x, floor_y(x))
    return False


def sees_cliff(x):
    """앞이 빛에 비쳐서 낭떠러지가 보이면 탐사자는 멈춰 선다"""
    return not ground_at(x) and lit(x, floor_y(x))


# ---------- 4. 매 순간 일어나는 일 ----------
def update(dt):
    global falls, echo_cool, clock, story_timer
    clock = clock + dt
    echo_cool = max(0, echo_cool - dt)
    lantern[0] = max(lantern[0], camera_x() + 3)     # 화면 왼쪽 밖으로 밀려나면 끌고 감
    lantern[1] = min(max(lantern[1], cam_top + 2), cam_top + 70)   # 위아래로도 화면 안에
    for e in echoes[:]:
        e["t"] = e["t"] + dt
        if e["t"] > 5:
            echoes.remove(e)

    # 기억: 빛을 0.7초 비추면 떠오름
    for m in memories:
        if not m["got"]:
            if lit(m["x"], m["y"]):
                m["prog"] = m["prog"] + dt
                if m["prog"] >= 0.7:
                    m["got"] = True
                    show_story(m)
                    memory_sound()
                    update_stat()
            else:
                m["prog"] = max(0, m["prog"] - dt)

    # 반딧불: 아이가 지나가면 모임
    for f in fireflies:
        if not f["got"] and abs(f["x"] - child["x"]) < 2.5 and child["state"] in ("walk", "climb"):
            f["got"] = True
            firefly_sound()

    state = child["state"]
    if state == "wait":                      # 출발 전 잠깐 멈춤
        child["timer"] = child["timer"] - dt
        if child["timer"] <= 0:
            child["state"] = "walk"
    elif state == "walk":
        x = child["x"]
        seg = segment_at(x)
        # 걷는 속도는 상황에 따라 바뀜: 오르막은 느리게, 내리막은 빠르게, 앞이 어두우면 조심조심
        if "h0" in seg and seg["h1"] > seg["h0"]:
            want = 4.5
        elif "h0" in seg:
            want = 10.5
        elif visible(x + 8, floor_y(x + 8)) < 0.25:
            want = 4.5
        else:
            want = SPEED
        if seg["kind"] == "rock" and sees_cliff(x + 1.5):   # 바위 위에서 빛에 비친 낭떠러지를 보면 멈춰 섬
            want = 0
            child["pause"] = child["pause"] + dt
            child["face"] = -1 if 1.2 < child["pause"] % 4 < 2.4 else 1   # 가끔 뒤돌아 등불을 봄
        else:
            child["pause"] = 0
            child["face"] = 1
        child["speed"] = child["speed"] + (want - child["speed"]) * min(1, dt * 4)
        nx = x + child["speed"] * dt
        ny = floor_y(nx)
        if ground_at(nx) and abs(ny - child["y"]) > 1.5 and segment_at(nx)["kind"] == "rock":
            child["state"] = "climb"         # 절벽: 기어오르거나 내려감
            child["target"] = ny
        else:
            child["x"] = nx
            child["step"] = child["step"] + dt * child["speed"] / SPEED
            if ground_at(nx):
                child["y"] = ny
        seg = segment_at(child["x"])
        if seg["kind"] == "rock" and seg["a"] > 0:   # 바위 위에서는 체크포인트 저장
            child["checkpoint"] = max(child["checkpoint"], seg["a"] + 3)
        if ground_at(child["x"]):
            child["grace"] = 0.35            # 발밑이 잠깐 사라져도 0.35초는 버팀
        else:
            child["grace"] = child["grace"] - dt
            if child["grace"] <= 0:          # 발밑이 없으면 떨어짐
                child["state"] = "fall"
                child["vy"] = 0
                say("탐사자가 어둠 속으로 떨어졌다…")
                fall_sound()
        if child["x"] >= HOME_X:
            child["state"] = "arrive"
            arrive()
    elif state == "climb":
        up = child["target"] < child["y"]
        move = (5 if up else 9) * dt         # 오를 땐 천천히, 내려갈 땐 빠르게
        child["step"] = child["step"] + dt
        if abs(child["target"] - child["y"]) <= move:
            child["y"] = child["target"]
            child["x"] = child["x"] + 0.6
            child["state"] = "walk"
            child["speed"] = 2
        else:
            child["y"] = child["y"] + (-move if up else move)
    elif state == "fall":
        child["vy"] = child["vy"] + 120 * dt
        child["y"] = child["y"] + child["vy"] * dt
        if child["y"] > floor_y(child["x"]) + 35:    # 마지막 바위에서 다시 시작
            falls = falls + 1
            reset_child(child["checkpoint"])
            child["timer"] = 1.8
            update_stat()
            say("탐사자는 다시 일어나 걷는다. 이번엔 놓치지 말자.")

    for x, text in hints:
        if child["x"] >= x and x not in shown:
            shown.append(x)
            say(text)

    if story_timer > 0:
        story_timer = story_timer - dt
        if story_timer <= 0:
            story.classList.remove("show")


def arrive():
    global ending
    ending = 0.001
    say("탐사자가 탑의 문을 열고 계단을 오른다.")


TOWER_BASE = floor_y(TOWER_X)
TOWER_TOP = TOWER_BASE - 27.5             # 탑 꼭대기 불빛 높이


def update_ending(dt):
    global ending, playing
    before = ending
    ending = ending + dt
    # 등불이 천천히 등대 꼭대기로 날아감
    lantern[0] = lantern[0] + (TOWER_X - lantern[0]) * min(1, dt * 1.2)
    lantern[1] = lantern[1] + (TOWER_TOP - lantern[1]) * min(1, dt * 1.2)
    if before <= 2.5 < ending:
        say("탑에 불이 켜졌다.")
        tower_sound()
    if ending > 4:                           # 탑의 빛 한 조각이 처음 자리로 내려감 (다음 탐사자의 등불)
        seed[0] = seed[0] - 22 * dt
        seed[1] = min(floor_y(seed[0]) - 6, seed[1] + 6 * dt)
    if ending > 8 and playing:
        playing = False
        finish()


def finish():
    got = len([m for m in memories if m["got"]])
    flies = len([f for f in fireflies if f["got"]])
    record = f"흔적 {got}/{len(memories)} · 반딧불 {flies}/{len(fireflies)} · 넘어진 횟수 {falls}"
    if got == len(memories):
        card_title.textContent = "이번엔 네가 빛이 될 차례"
        card_text.textContent = ("탑에 닿은 빛은 하늘로 가지 않았다.\n"
                                 "어둠을 따라 처음 그 자리로 내려가, 작은 등불 하나가 되었다.\n\n"
                                 "412번째 탐사자도 이 길을 걸었고, 탑에 닿아 빛이 되었다.\n"
                                 "그 빛이 바로 너다. 너는 413번째를 여기까지 데려왔다.\n\n"
                                 "이제 413번째가 빛이 되어 414번째를 기다린다.\n"
                                 "이 세계의 길은 그렇게 이어져 왔다.\n\n" + record)
    else:
        card_title.textContent = "탑에 불이 켜졌다"
        card_text.textContent = ("탑의 빛 한 조각이 어둠 속으로 내려갔다. 어디로, 왜?\n"
                                 "412번째 탐사자는 어디에 있을까. 이 등불은 무엇일까.\n\n" + record +
                                 "\n흔적 10개를 모두 조사하면 이 세계의 정체를 알 수 있다.")
    card_btn.textContent = "다시 탐사하기"
    card.hidden = False


def open_log(event=None):
    """탐사 기록: 찾은 흔적은 관찰과 추측을, 못 찾은 흔적은 ???로 보여 줌"""
    global log_open
    rows = []
    for i, m in enumerate(memories):
        if m["got"]:
            rows.append(f'<li><b>{i + 1}. {m["title"]}</b>{m["text"]}<em>추측: {m["guess"]}</em></li>')
        else:
            rows.append(f'<li class="unknown"><b>{i + 1}. ???</b>아직 조사하지 못한 흔적</li>')
    log_list.innerHTML = "".join(rows)
    log_box.hidden = False
    log_open = True


def close_log(event=None):
    global log_open, last_time
    log_box.hidden = True
    log_open = False
    last_time = None


def echo(event=None):
    global echo_cool
    if not playing or ending or echo_cool > 0:
        return
    echoes.append({"x": child["x"], "y": child["y"] - 5, "t": 0})
    echo_cool = 1.5
    echo_sound()


def show_story(m):
    global story_timer
    n = memories.index(m) + 1
    story.innerHTML = (f'<small>흔적 {n} · {m["title"]}</small>{m["text"]}'
                       f'<em>추측: {m["guess"]}</em>')
    story.classList.add("show")
    story_timer = 7


# ---------- 5. 소리 ----------
audio = None
master = None
muted = False
music_on = False


def get_audio():
    global audio, master
    if audio is None:
        try:
            audio = window.AudioContext.new()
        except Exception:
            try:
                audio = window.webkitAudioContext.new()
            except Exception:
                audio = False
        if audio:
            master = audio.createGain()
            master.gain.value = 1
            master.connect(audio.destination)
    if audio:
        audio.resume()
    return audio


def tone(freq, length, volume, delay=0, kind="sine", attack=0.02):
    if not audio or muted:
        return
    t = audio.currentTime + delay
    osc = audio.createOscillator()
    gain = audio.createGain()
    osc.type = kind
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(volume, t + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    osc.connect(gain)
    gain.connect(master)
    osc.start(t)
    osc.stop(t + length + 0.05)


def start_music():
    global music_on
    if not get_audio() or music_on:
        return
    music_on = True
    drone = audio.createOscillator()            # 낮게 깔리는 소리
    drone2 = audio.createOscillator()
    g = audio.createGain()
    f = audio.createBiquadFilter()
    drone.frequency.value = 73.4
    drone2.frequency.value = 110
    drone.type = "triangle"
    f.type = "lowpass"
    f.frequency.value = 400
    g.gain.value = 0.035
    drone.connect(f)
    drone2.connect(f)
    f.connect(g)
    g.connect(master)
    drone.start()
    drone2.start()
    play_note()


def play_note():                                 # 가끔씩 울리는 조용한 음 (5음계)
    notes = [293.7, 329.6, 392.0, 440.0, 493.9, 587.3, 659.3]
    tone(random.choice(notes), 4.5, 0.035, 0, "sine", 1.2)
    window.setTimeout(play_note, random.randint(1800, 3800))


def echo_sound():
    for i in range(3):
        tone(880, 0.6, 0.12 / (i + 1), i * 0.35)


def firefly_sound():
    tone(random.choice([1174.7, 1318.5, 1568.0]), 0.5, 0.05)


def memory_sound():
    for i, f in enumerate([392.0, 493.9, 587.3, 784.0]):
        tone(f, 2.5, 0.06, i * 0.12)


def fall_sound():
    tone(220, 1.2, 0.08, 0, "triangle")
    tone(164.8, 1.4, 0.06, 0.2, "triangle")


def tower_sound():
    for i, f in enumerate([293.7, 440.0, 587.3, 740.0, 880.0]):
        tone(f, 4, 0.06, i * 0.25, "sine", 0.3)


def toggle_sound(event=None):
    global muted
    muted = not muted
    get_audio()
    if master:
        master.gain.value = 0 if muted else 1
    sound_btn.textContent = "소리 끔" if muted else "소리 켬"


# ---------- 6. 화면 그리기 ----------
stars = [(random.random(), random.uniform(0, 0.45), random.uniform(0.2, 0.8)) for _ in range(70)]
motes = [[random.random(), random.random(), random.uniform(0.004, 0.012), random.uniform(0.6, 1.6)] for _ in range(40)]
ridge = [(x, 52 - 5 * math.sin(x * 0.021) - 4 * math.sin(x * 0.057 + 1) - 2 * math.sin(x * 0.13))
         for x in range(-300, 900, 8)]


def scale():
    return canvas.clientHeight / (BOTTOM - TOP)


def view_width():
    return canvas.clientWidth / scale()


cam_top = TOP          # 화면 맨 위의 높이 (탐사자를 따라 위아래로 움직임)


def follow_camera(dt):
    global cam_top
    if ending:
        want = TOWER_BASE - (FLOOR - TOP)
    else:
        want = child["y"] - (FLOOR - TOP) if child else TOP
    cam_top = cam_top + (want - cam_top) * min(1, dt * 2.5)


def camera_x():
    if not child:
        return -20
    return min(child["x"], HOME_X) - view_width() * 0.3


def visible(x, y):
    """그 지점이 얼마나 보이는지 (0~1): 등불, 탐사자의 작은 빛, 메아리"""
    v = max(0, 1 - math.hypot(x - lantern[0], y - lantern[1]) / (light_radius() * 1.15))
    v = max(v, 0.55 * (1 - math.hypot(x - child["x"], y - child["y"]) / 9))
    for e in echoes:
        passed = (e["t"] * ECHO_SPEED - math.hypot(x - e["x"], y - e["y"])) / ECHO_SPEED
        if 0 <= passed < 1.8:
            v = max(v, 0.85 * (1 - passed / 1.8))
    return v


def glow(x, y, r, color, alpha):
    if r <= 0:
        return
    g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, f"rgba({color},{alpha})")
    g.addColorStop(1, f"rgba({color},0)")
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)


def draw_icon(kind, x, y, r, alpha):
    """흔적 그림: 단순한 선으로 그린 작은 그림"""
    ctx.strokeStyle = f"rgba(255,226,170,{alpha})"
    ctx.fillStyle = f"rgba(255,226,170,{alpha})"
    ctx.lineWidth = max(1.2, r * 0.12)
    ctx.beginPath()
    if kind == "steps":                      # 발자국 두 개
        for dx, dy in ((-0.35, 0.35), (0.35, -0.35)):
            ctx.beginPath()
            ctx.ellipse(x + dx * r, y + dy * r, r * 0.2, r * 0.36, 0, 0, math.pi * 2)
            ctx.fill()
    elif kind == "ship":                     # 비스듬히 묻힌 탐사선
        ctx.moveTo(x - r * 0.8, y + r * 0.5)
        ctx.lineTo(x + r * 0.2, y - r * 0.6)
        ctx.lineTo(x + r * 0.8, y - r * 0.1)
        ctx.lineTo(x - r * 0.1, y + r * 0.6)
        ctx.closePath()
        ctx.moveTo(x - r * 0.9, y + r * 0.7)
        ctx.lineTo(x + r * 0.9, y + r * 0.7)
        ctx.stroke()
    elif kind == "voice":                    # 녹음기와 소리 물결
        ctx.rect(x - r * 0.7, y - r * 0.3, r * 0.8, r * 0.7)
        ctx.moveTo(x + r * 0.35, y - r * 0.35)
        ctx.quadraticCurveTo(x + r * 0.6, y + r * 0.05, x + r * 0.35, y + r * 0.45)
        ctx.moveTo(x + r * 0.6, y - r * 0.6)
        ctx.quadraticCurveTo(x + r * 1.0, y + r * 0.05, x + r * 0.6, y + r * 0.7)
        ctx.stroke()
    elif kind == "tag":                      # 이름표
        ctx.rect(x - r * 0.7, y - r * 0.4, r * 1.4, r * 0.8)
        ctx.moveTo(x - r * 0.4, y + r * 0.1)
        ctx.lineTo(x + r * 0.4, y + r * 0.1)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x - r * 0.45, y - r * 0.15, r * 0.08, 0, math.pi * 2)
        ctx.fill()
    elif kind == "tally":                    # 긁힌 표시
        for i in range(4):
            ctx.moveTo(x - r * 0.6 + i * r * 0.3, y - r * 0.6)
            ctx.lineTo(x - r * 0.6 + i * r * 0.3, y + r * 0.6)
        ctx.moveTo(x - r * 0.8, y + r * 0.4)
        ctx.lineTo(x + r * 0.5, y - r * 0.4)
        ctx.stroke()
    elif kind == "empty":                    # 빈 등불 (안에 빛이 없음)
        ctx.moveTo(x, y - r * 0.9)
        ctx.lineTo(x, y - r * 0.5)
        ctx.rect(x - r * 0.35, y - r * 0.5, r * 0.7, r * 0.9)
        ctx.moveTo(x - r * 0.7, y + r * 0.6)
        ctx.lineTo(x + r * 0.7, y + r * 0.6)
        ctx.stroke()
    elif kind == "writing":                  # 새긴 글씨 몇 줄
        for i in range(3):
            yy = y - r * 0.45 + i * r * 0.45
            ctx.moveTo(x - r * 0.7, yy)
            ctx.lineTo(x + r * (0.7 - i * 0.3), yy)
        ctx.stroke()
    elif kind == "lantern":                  # 손잡이 달린 등불
        ctx.moveTo(x, y - r * 0.9)
        ctx.lineTo(x, y - r * 0.5)
        ctx.rect(x - r * 0.35, y - r * 0.5, r * 0.7, r * 0.9)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x, y - r * 0.05, r * 0.18, 0, math.pi * 2)
        ctx.fill()
    elif kind == "tower":                    # 등대
        ctx.moveTo(x - r * 0.4, y + r * 0.8)
        ctx.lineTo(x - r * 0.2, y - r * 0.5)
        ctx.lineTo(x + r * 0.2, y - r * 0.5)
        ctx.lineTo(x + r * 0.4, y + r * 0.8)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(x, y - r * 0.7, r * 0.18, 0, math.pi * 2)
        ctx.fill()
    elif kind == "shadow":                   # 빛과 돌과 그림자
        ctx.arc(x - r * 0.5, y - r * 0.6, r * 0.18, 0, math.pi * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.moveTo(x - r * 0.1, y - r * 0.15)
        ctx.lineTo(x + r * 0.3, y - r * 0.15)
        ctx.moveTo(x - r * 0.1, y + r * 0.7)
        ctx.lineTo(x + r * 0.8, y + r * 0.7)
        ctx.stroke()
    elif kind == "storm":                    # 파도와 번개
        for i in range(2):
            yy = y + r * (0.3 + i * 0.35)
            ctx.moveTo(x - r * 0.8, yy)
            ctx.quadraticCurveTo(x - r * 0.4, yy - r * 0.3, x, yy)
            ctx.quadraticCurveTo(x + r * 0.4, yy + r * 0.3, x + r * 0.8, yy)
        ctx.moveTo(x + r * 0.1, y - r * 0.9)
        ctx.lineTo(x - r * 0.15, y - r * 0.35)
        ctx.lineTo(x + r * 0.15, y - r * 0.35)
        ctx.lineTo(x - r * 0.1, y + r * 0.1)
        ctx.stroke()
    elif kind == "boat":                     # 배
        ctx.moveTo(x - r * 0.7, y + r * 0.2)
        ctx.lineTo(x + r * 0.7, y + r * 0.2)
        ctx.lineTo(x + r * 0.45, y + r * 0.55)
        ctx.lineTo(x - r * 0.45, y + r * 0.55)
        ctx.closePath()
        ctx.moveTo(x, y + r * 0.1)
        ctx.lineTo(x, y - r * 0.8)
        ctx.lineTo(x + r * 0.5, y + r * 0.05)
        ctx.stroke()
    else:                                    # 별
        for i in range(5):
            a = -math.pi / 2 + i * math.pi * 4 / 5
            px, py = x + math.cos(a) * r * 0.75, y + math.sin(a) * r * 0.75
            if i == 0:
                ctx.moveTo(px, py)
            else:
                ctx.lineTo(px, py)
        ctx.closePath()
        ctx.stroke()
    ctx.lineWidth = 1


def draw(dt):
    w = canvas.clientWidth
    h = canvas.clientHeight
    s = scale()
    follow_camera(dt)
    cam = camera_x()
    lx, ly = lantern

    def X(wx):
        return (wx - cam) * s

    def Y(wy):
        return (wy - cam_top) * s

    # 밤하늘
    g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, "#03020a")
    g.addColorStop(0.62, "#0c0e26")
    g.addColorStop(0.72, "#121634")
    g.addColorStop(1, "#000000")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    for sx, sy, b in stars:
        ctx.fillStyle = f"rgba(255,255,255,{b * (0.7 + 0.3 * math.sin(clock * 2 + sx * 40))})"
        ctx.fillRect(sx * w, sy * h, 1.4, 1.4)

    # 먼 산 (천천히 따라옴)
    ctx.fillStyle = "#0a0b1d"
    ctx.beginPath()
    ctx.moveTo(0, h)
    for rx, ry in ridge:
        px = (rx - cam * 0.35) * s
        if -60 < px < w + 60:
            ctx.lineTo(px, Y(ry + (cam_top - TOP) * 0.65))
    ctx.lineTo(w, h)
    ctx.closePath()
    ctx.fill()

    # 등불 빛
    R = light_radius()
    fade = max(0, 1 - max(0, ending - 3) / 2) if ending else 1
    ctx.globalCompositeOperation = "lighter"
    glow(X(lx), Y(ly), R * 1.25 * s, "255,190,105", 0.3 * fade)
    glow(X(lx), Y(ly), R * 0.5 * s, "255,226,160", 0.25 * fade)
    ctx.globalCompositeOperation = "source-over"

    # 꺼진 등대 (끝에서 불이 켜짐)
    tx = X(TOWER_X)
    on = ending > 2.5
    if -300 < tx < w + 300:
        ctx.fillStyle = "#1c1b30" if on else "#0b0c1a"
        ctx.beginPath()
        ctx.moveTo(tx - 4 * s, Y(TOWER_BASE))
        ctx.lineTo(tx - 2.4 * s, Y(TOWER_BASE - 26))
        ctx.lineTo(tx + 2.4 * s, Y(TOWER_BASE - 26))
        ctx.lineTo(tx + 4 * s, Y(TOWER_BASE))
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = "rgba(150,150,190,0.35)"
        ctx.stroke()
        ctx.fillRect(tx - 3.2 * s, Y(TOWER_BASE - 29), 6.4 * s, 3 * s)
        ctx.fillStyle = "#b8473d" if on else "#2a1418"
        ctx.fillRect(tx - 3.3 * s, Y(TOWER_BASE - 14), 6.6 * s, 2 * s)
    if on:                                   # 회전하는 등대 불빛
        power = min(1, (ending - 2.5) / 1.5)
        ang = (ending - 2.5) * 0.9
        ctx.globalCompositeOperation = "lighter"
        for side in (0, math.pi):
            a = ang + side
            ctx.fillStyle = f"rgba(255,225,150,{0.3 * power})"
            ctx.beginPath()
            ctx.moveTo(tx, Y(TOWER_TOP))
            ctx.lineTo(tx + math.cos(a - 0.12) * w * 1.5, Y(TOWER_TOP) + math.sin(a - 0.12) * w * 0.35)
            ctx.lineTo(tx + math.cos(a + 0.12) * w * 1.5, Y(TOWER_TOP) + math.sin(a + 0.12) * w * 0.35)
            ctx.closePath()
            ctx.fill()
        glow(tx, Y(TOWER_TOP), 40 * s * power + 1, "255,225,150", 0.75)
        ctx.globalCompositeOperation = "source-over"

    # 땅: 4칸씩 잘라서 보이는 만큼만 그림 (비탈은 기울어진 사각형)
    x = int(cam // 4) * 4
    while x < cam + view_width() + 4:
        seg = segment_at(x + 2)
        fy = floor_y(x + 2)
        v = 1 if on else visible(x + 2, fy)
        if seg["kind"] == "rock" and v > 0.02:
            y0, y1 = floor_y(x), floor_y(x + 3.99)
            ctx.fillStyle = f"rgba(52,48,66,{v})"
            ctx.beginPath()
            ctx.moveTo(X(x), Y(y0))
            ctx.lineTo(X(x + 4) + 1, Y(y1))
            ctx.lineTo(X(x + 4) + 1, h + 10)
            ctx.lineTo(X(x), h + 10)
            ctx.closePath()
            ctx.fill()
            ctx.strokeStyle = f"rgba(176,166,196,{v})"
            ctx.lineWidth = max(1, 0.6 * s)
            ctx.beginPath()
            ctx.moveTo(X(x), Y(y0))
            ctx.lineTo(X(x + 4) + 1, Y(y1))
            ctx.stroke()
            ctx.lineWidth = 1
        elif seg["kind"] == "ghost":
            if lit(x + 2, fy):               # 빛이 닿아 단단해진 땅
                ctx.fillStyle = "rgba(190,240,255,0.9)"
                ctx.fillRect(X(x), Y(fy), 4 * s + 1, 1.2 * s)
                glow(X(x + 2), Y(fy), 4 * s, "150,220,255", 0.25)
            else:                            # 아직 희미한 땅 (점선)
                ctx.fillStyle = f"rgba(150,210,255,{max(0.3, 0.7 * v)})"
                ctx.fillRect(X(x) + 0.8 * s, Y(fy), 2.4 * s, 0.5 * s)
        elif seg["kind"] == "dark":
            if lit(x + 2, fy):               # 빛에 녹아 버린 땅: 붉은 점만 남음
                ctx.fillStyle = "rgba(255,110,120,0.55)"
                ctx.fillRect(X(x) + 1.4 * s, Y(fy), 1.2 * s, 0.4 * s)
            else:                            # 검게 반짝이는 땅
                ctx.fillStyle = "rgba(24,12,40,0.95)"
                ctx.fillRect(X(x), Y(fy), 4 * s + 1, 3 * s)
                tw = 0.35 + 0.3 * math.sin(clock * 2 + x * 0.7)
                ctx.fillStyle = f"rgba(190,130,255,{tw})"
                ctx.fillRect(X(x), Y(fy), 4 * s + 1, 0.5 * s)
        x = x + 4

    # 떠 있는 돌과 그림자 다리
    for seg in level:
        if seg["kind"] != "gap":
            continue
        st = seg["stone"]
        a, b = stone_now(st)
        if X(b) < -300 or X(a) > w + 300:
            continue
        sh = shadow_of(st) if not ending else None
        if sh:
            ctx.strokeStyle = "rgba(255,210,140,0.13)"   # 등불에서 돌 끝을 지나는 빛줄기
            ctx.beginPath()
            ctx.moveTo(X(lx), Y(ly))
            ctx.lineTo(X(sh[0]), Y(st["base"]))
            ctx.moveTo(X(lx), Y(ly))
            ctx.lineTo(X(sh[1]), Y(st["base"]))
            ctx.stroke()
            ctx.fillStyle = "rgba(10,6,20,0.95)"          # 그림자 다리
            ctx.fillRect(X(sh[0]), Y(st["base"]), (sh[1] - sh[0]) * s, 1.6 * s)
            ctx.fillStyle = "rgba(170,130,255,0.18)"
            ctx.fillRect(X(sh[0]), Y(st["base"]) - 1.5 * s, (sh[1] - sh[0]) * s, 1.5 * s)
            ctx.fillStyle = "rgba(180,140,255,0.9)"
            ctx.fillRect(X(sh[0]), Y(st["base"]) - 1.5, (sh[1] - sh[0]) * s, 2)
        v = max(0.3, visible((a + b) / 2, st["y"]))
        ctx.fillStyle = f"rgba(120,112,140,{v})"
        ctx.fillRect(X(a), Y(st["y"]), (b - a) * s, 2.2 * s)
        ctx.fillStyle = f"rgba(220,210,240,{v})"
        ctx.fillRect(X(a), Y(st["y"]), (b - a) * s, 0.4 * s)

    # 기억
    for m in memories:
        mx, my = X(m["x"]), Y(m["y"])
        if mx < -50 or mx > w + 50:
            continue
        if m["got"]:
            glow(mx, my, 6 * s, "255,210,140", 0.25)
            draw_icon(m["icon"], mx, my, 2.6 * s, 0.75)
        else:
            v = visible(m["x"], m["y"])
            if v > 0.03:
                ctx.strokeStyle = f"rgba(255,220,160,{0.5 * v})"
                ctx.beginPath()
                ctx.arc(mx, my, 3.4 * s, 0, math.pi * 2)
                ctx.stroke()
                draw_icon(m["icon"], mx, my, 2.6 * s, 0.35 * v)
            if m["prog"] > 0:                # 기억이 떠오르는 중
                ctx.strokeStyle = "rgba(255,226,170,0.95)"
                ctx.lineWidth = 2
                ctx.beginPath()
                ctx.arc(mx, my, 3.4 * s, -math.pi / 2, -math.pi / 2 + math.pi * 2 * m["prog"] / 0.7)
                ctx.stroke()
                ctx.lineWidth = 1

    # 반딧불
    ctx.globalCompositeOperation = "lighter"
    for f in fireflies:
        if f["got"]:
            continue
        fx = X(f["x"] + math.sin(clock * 0.9 + f["phase"]) * 0.8)
        if fx < -20 or fx > w + 20:
            continue
        fy = Y(f["y"] + math.sin(clock * 1.7 + f["phase"]) * 0.8)
        blink = 0.45 + 0.4 * math.sin(clock * 3 + f["phase"])
        glow(fx, fy, 2.6 * s, "200,255,140", 0.5 * blink)
        ctx.fillStyle = f"rgba(235,255,190,{0.5 + blink * 0.5})"
        ctx.fillRect(fx - 1, fy - 1, 2, 2)
    ctx.globalCompositeOperation = "source-over"

    # 메아리 고리
    for e in echoes:
        a = max(0, 0.5 * (1 - e["t"] / 2.2))
        if a > 0:
            ctx.strokeStyle = f"rgba(140,220,255,{a})"
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.arc(X(e["x"]), Y(e["y"]), e["t"] * ECHO_SPEED * s, 0, math.pi * 2)
            ctx.stroke()
            ctx.lineWidth = 1

    # 탐사자 (탑에 들어가면 안 보임)
    if child and not ending > 1.2:
        cxp = X(child["x"])
        cyp = Y(child["y"])
        glow(cxp, cyp - 3 * s, 7 * s, "255,240,220", 0.3)
        moving = child["state"] == "climb" or (child["state"] == "walk" and child["speed"] > 0.5)
        swing = math.sin(child["step"] * 9) * 1.2 if moving else 0
        face = child["face"]
        ctx.strokeStyle = "#f3ece0"
        ctx.lineWidth = max(1.5, 0.5 * s)
        ctx.beginPath()
        ctx.moveTo(cxp, cyp - 2.5 * s)
        ctx.lineTo(cxp - swing * s, cyp)
        ctx.moveTo(cxp, cyp - 2.5 * s)
        ctx.lineTo(cxp + swing * s, cyp)
        ctx.moveTo(cxp, cyp - 2.5 * s)
        ctx.lineTo(cxp, cyp - 5.5 * s)
        if child["state"] == "climb":        # 기어오를 때는 두 팔을 위로
            reach = math.sin(child["step"] * 10) * 0.8
            ctx.moveTo(cxp, cyp - 5 * s)
            ctx.lineTo(cxp + 1.4 * s, cyp - (7.5 + reach) * s)
            ctx.moveTo(cxp, cyp - 5 * s)
            ctx.lineTo(cxp + 1.4 * s, cyp - (7.5 - reach) * s)
        ctx.stroke()
        ctx.lineWidth = 1
        ctx.fillStyle = "#f3ece0"
        ctx.beginPath()
        ctx.arc(cxp, cyp - 6.8 * s, 1.3 * s, 0, math.pi * 2)
        ctx.fill()
        ctx.fillStyle = "#d9534a"            # 바람에 날리는 빨간 목도리
        ctx.fillRect(cxp - 1.3 * s, cyp - 5.6 * s, 2.6 * s, 0.7 * s)
        flap = math.sin(clock * 6) * 0.5
        tail = -2.4 if face > 0 else 0.8     # 뒤돌면 목도리가 반대로 날림
        ctx.fillRect(cxp + tail * s, cyp - (5.4 + flap) * s, 1.6 * s, 0.5 * s)
        ctx.fillStyle = "#1d1830"            # 바라보는 쪽 눈
        ctx.fillRect(cxp + 0.5 * face * s - 0.2 * s, cyp - 7 * s, 0.4 * s, 0.4 * s)

    # 등불에 비치는 먼지
    lxs, lys = X(lx), Y(ly)
    for m in motes:
        m[1] = m[1] + m[2] * dt
        m[0] = m[0] + math.sin(clock * 0.5 + m[3] * 3) * 0.002 * dt * 60
        if m[1] > 1:
            m[1] = 0
            m[0] = random.random()
        px, py = (m[0] % 1) * w, m[1] * h
        d = math.hypot(px - lxs, py - lys) / (R * s)
        if d < 1:
            ctx.fillStyle = f"rgba(255,235,190,{0.6 * (1 - d) * fade})"
            ctx.fillRect(px, py, m[3], m[3])

    # 결말: 탑에서 내려가는 작은 빛
    if ending > 4:
        sa = min(1, (ending - 4) / 1.5)
        glow(X(seed[0]), Y(seed[1]), 6 * s, "255,220,150", 0.8 * sa)
        ctx.fillStyle = f"rgba(255,243,208,{sa})"
        ctx.beginPath()
        ctx.arc(X(seed[0]), Y(seed[1]), 0.8 * s, 0, math.pi * 2)
        ctx.fill()

    # 등불 (살짝 일렁임)
    flick = 0.9 + 0.1 * math.sin(clock * 13) * math.sin(clock * 7)
    ctx.strokeStyle = f"rgba(255,220,160,{0.5 * fade})"
    ctx.beginPath()
    ctx.moveTo(lxs, lys - 3 * s)
    ctx.lineTo(lxs, lys - 5 * s)
    ctx.stroke()
    ctx.fillStyle = f"rgba(58,42,24,{fade})"
    ctx.fillRect(lxs - 1.6 * s, lys - 3 * s, 3.2 * s, 0.6 * s)
    glow(lxs, lys, 5 * s * flick, "255,220,150", 0.9 * fade)
    ctx.fillStyle = f"rgba(255,243,208,{fade})"
    ctx.beginPath()
    ctx.arc(lxs, lys, 1 * s, 0, math.pi * 2)
    ctx.fill()


# ---------- 7. 터치 ----------
def move_lantern(event):
    if ending:
        return
    rect = canvas.getBoundingClientRect()
    s = scale()
    lantern[0] = camera_x() + (event.clientX - rect.left) / s
    wy = cam_top + (event.clientY - rect.top) / s
    lantern[1] = min(floor_y(lantern[0]) - 2, max(cam_top + 2, wy))


def on_down(event):
    global dragging
    event.preventDefault()
    dragging = True
    get_audio()
    move_lantern(event)


def on_move(event):
    if dragging:
        move_lantern(event)


def on_up(event):
    global dragging
    dragging = False                         # 손을 떼도 등불은 그 자리에 머묾


# ---------- 8. 매 순간 반복 ----------
def loop(now):
    global last_time, clock
    if last_time is None:
        last_time = now
    dt = min(0.05, (now - last_time) / 1000)
    last_time = now
    if log_open:
        pass                                 # 기록을 읽는 동안은 멈춤
    elif playing and not ending:
        update(dt)
    else:
        clock = clock + dt
        if ending:
            update_ending(dt)
    draw(dt)
    window.requestAnimationFrame(loop)


def update_stat():
    got = len([m for m in memories if m.get("got")])
    stat_text.textContent = f"흔적 {got}/{len(memories)} · 넘어짐 {falls}"


def say(text):
    msg.textContent = text


def resize(event=None):
    dpr = window.devicePixelRatio or 1
    canvas.attrs["width"] = int(canvas.clientWidth * dpr)
    canvas.attrs["height"] = int(canvas.clientHeight * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)


canvas.bind("pointerdown", on_down)
canvas.bind("pointermove", on_move)
canvas.bind("pointerup", on_up)
canvas.bind("pointercancel", on_up)
echo_btn.bind("click", echo)
sound_btn.bind("click", toggle_sound)
card_btn.bind("click", start)
log_btn.bind("click", open_log)
log_close.bind("click", close_log)
window.bind("resize", resize)

resize()
reset_child(0)
child["timer"] = 0
for m in memories:
    m["got"] = False
    m["prog"] = 0
for f in fireflies:
    f["got"] = False
update_stat()
window.requestAnimationFrame(loop)
document.body.classList.add("ready")
