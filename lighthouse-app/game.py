# 등불 - 어둠 속을 걷는 아이를 빛과 그림자와 메아리로 집까지 데려다주기
import math
import random
from browser import document, window

# ---------- 0. 화면 요소 ----------
canvas = document.getElementById("sea")
ctx = canvas.getContext("2d")
msg = document.getElementById("msg")
fall_text = document.getElementById("falls")
echo_btn = document.getElementById("echo")
card = document.getElementById("card")
card_title = document.getElementById("cardTitle")
card_text = document.getElementById("cardText")
card_btn = document.getElementById("cardBtn")

# ---------- 1. 세계 설정 (단위: 화면 높이 = 100) ----------
FLOOR = 70              # 땅의 높이
LIGHT = 22              # 등불이 비추는 반지름
SPEED = 7               # 아이가 걷는 속도 (초당)
ECHO_SPEED = 70         # 메아리가 퍼지는 속도
HOME_X = 378            # 집의 위치
TOP = 18                # 화면에 보이는 가장 위 높이
BOTTOM = 90             # 화면에 보이는 가장 아래 높이

# 지형: rock(항상 단단함), ghost(빛이 닿아야 단단함), gap(낭떠러지 - 그림자만 다리가 됨)
level = [
    {"kind": "rock", "a": -60, "b": 40},
    {"kind": "ghost", "a": 40, "b": 60},
    {"kind": "rock", "a": 60, "b": 80},
    {"kind": "gap", "a": 80, "b": 96, "stone": {"a": 84, "b": 92, "y": 48}},
    {"kind": "rock", "a": 96, "b": 120},
    {"kind": "ghost", "a": 120, "b": 135},
    {"kind": "rock", "a": 135, "b": 140},
    {"kind": "gap", "a": 140, "b": 155, "stone": {"a": 144, "b": 151, "y": 50}},
    {"kind": "rock", "a": 155, "b": 172},
    {"kind": "gap", "a": 172, "b": 192, "stone": {"a": 178, "b": 186, "y": 42}},
    {"kind": "rock", "a": 192, "b": 196},
    {"kind": "ghost", "a": 196, "b": 214},
    {"kind": "rock", "a": 214, "b": 228},
    {"kind": "gap", "a": 228, "b": 241, "stone": {"a": 231, "b": 238, "y": 52}},
    {"kind": "rock", "a": 241, "b": 245},
    {"kind": "ghost", "a": 245, "b": 256},
    {"kind": "rock", "a": 256, "b": 260},
    {"kind": "gap", "a": 260, "b": 274, "stone": {"a": 264, "b": 270, "y": 46}},
    {"kind": "rock", "a": 274, "b": 296},
    {"kind": "ghost", "a": 296, "b": 322},
    {"kind": "rock", "a": 322, "b": 326},
    {"kind": "gap", "a": 326, "b": 344, "stone": {"a": 331, "b": 339, "y": 44}},
    {"kind": "rock", "a": 344, "b": 440},
]

# 아이가 특정 위치에 오면 한 번씩 나오는 말
hints = [
    (5, "아이가 걷기 시작했다. 사방이 어둠이다."),
    (25, "앞의 땅이 희미하다. 등불로 비춰야 단단해진다."),
    (68, "떠 있는 돌. 등불을 돌 위에 두면 그림자가 다리가 된다."),
    (100, "등불을 돌에 가까이 낮출수록 그림자가 길어진다."),
    (115, "빛 다음엔 그림자. 아이가 작은 바위에 올라서면 등불을 옮겨라."),
    (160, "앞이 보이지 않으면 메아리를 울려 보자."),
    (300, "저 멀리 불빛… 집이다."),
]

playing = False
dragging = False
lantern = [0, 40]        # 등불 위치 (세계 기준 - 화면이 움직여도 제자리에 있음)
child = {}
echoes = []
shown = []
falls = 0
start_time = 0
echo_cool = 0
last_time = None


# ---------- 2. 시작과 다시 시작 ----------
def start(event=None):
    global playing, falls, echoes, shown, start_time, echo_cool
    child.clear()
    child.update({"x": 0, "y": FLOOR, "vy": 0, "state": "wait", "timer": 1.5,
                  "checkpoint": 0, "step": 0, "grace": 0.25})
    echoes = []
    shown = []
    falls = 0
    echo_cool = 0
    start_time = window.performance.now()
    lantern[0] = 12
    lantern[1] = 40
    card.hidden = True
    playing = True
    fall_text.textContent = "넘어진 횟수 0"


# ---------- 3. 빛과 그림자 계산 ----------
def lantern_world():
    """등불의 세계 좌표"""
    return lantern[0], lantern[1]


def lit(x, y):
    lx, ly = lantern_world()
    return math.hypot(x - lx, y - ly) <= LIGHT


def shadow_of(stone):
    """돌의 그림자가 땅에 떨어지는 구간 (닮은 삼각형)"""
    lx, ly = lantern_world()
    if ly >= stone["y"] - 1:              # 등불이 돌보다 아래면 그림자가 위로 감
        return None
    k = (FLOOR - ly) / (stone["y"] - ly)  # 등불이 돌에 가까울수록 k가 커짐 = 그림자가 길어짐
    a = lx + (stone["a"] - lx) * k
    b = lx + (stone["b"] - lx) * k
    return (a, b)


def ground_at(x):
    """x 위치에 디딜 땅이 있는가"""
    for seg in level:
        if seg["a"] <= x < seg["b"]:
            if seg["kind"] == "rock":
                return True
            for other in level:           # 그림자는 어디에 떨어지든 단단한 다리가 됨
                if other["kind"] == "gap":
                    sh = shadow_of(other["stone"])
                    if sh and sh[0] <= x <= sh[1]:
                        return True
            if seg["kind"] == "ghost":    # 희미한 땅은 빛이 닿아야 단단함
                return lit(x, FLOOR)
            return False
    return True


def segment_at(x):
    for seg in level:
        if seg["a"] <= x < seg["b"]:
            return seg
    return level[-1]


# ---------- 4. 아이의 움직임 ----------
def update(dt):
    global falls, echo_cool, playing
    echo_cool = max(0, echo_cool - dt)
    for e in echoes[:]:
        e["t"] = e["t"] + dt
        if e["t"] > 5:
            echoes.remove(e)

    lantern[0] = max(lantern[0], camera_x() + 3)   # 화면 왼쪽 밖으로 밀려나면 끌고 감

    state = child["state"]
    if state == "wait":                   # 출발 전 잠깐 멈춤
        child["timer"] = child["timer"] - dt
        if child["timer"] <= 0:
            child["state"] = "walk"
    elif state == "walk":
        child["x"] = child["x"] + SPEED * dt
        child["step"] = child["step"] + dt
        seg = segment_at(child["x"])
        if seg["kind"] == "rock":         # 단단한 바위 위에서는 체크포인트 저장
            child["checkpoint"] = max(child["checkpoint"], seg["a"] + 3 if seg["a"] > 0 else 0)
        if ground_at(child["x"]):
            child["grace"] = 0.35         # 발밑이 잠깐 사라져도 0.35초는 버팀
        else:
            child["grace"] = child["grace"] - dt
            if child["grace"] <= 0:       # 발밑이 없으면 떨어짐
                child["state"] = "fall"
                child["vy"] = 0
                say("아이가 어둠 속으로 떨어졌다…")
        if child["x"] >= HOME_X:
            child["state"] = "home"
            finish()
    elif state == "fall":
        child["vy"] = child["vy"] + 120 * dt
        child["y"] = child["y"] + child["vy"] * dt
        if child["y"] > 115:              # 다시 마지막 바위에서 시작
            falls = falls + 1
            fall_text.textContent = f"넘어진 횟수 {falls}"
            child.update({"x": child["checkpoint"], "y": FLOOR, "state": "wait", "timer": 1.8, "grace": 0.25})
            say("다시 일어나 걷는다. 이번엔 놓치지 말자.")

    for x, text in hints:                 # 위치에 맞는 안내
        if child["x"] >= x and x not in shown:
            shown.append(x)
            say(text)


def finish():
    global playing
    playing = False
    sec = (window.performance.now() - start_time) / 1000
    card_title.textContent = "아이가 집에 도착했다"
    if falls == 0:
        card_text.textContent = f"한 번도 넘어지지 않았다. ({sec:.0f}초)\n문이 열리고, 따뜻한 빛이 쏟아져 나왔다."
    else:
        card_text.textContent = f"{falls}번 넘어졌지만 끝까지 걸었다. ({sec:.0f}초)\n문이 열리고, 따뜻한 빛이 쏟아져 나왔다."
    card_btn.textContent = "다시 걷기"
    window.setTimeout(show_card, 900)


def show_card():
    card.hidden = False


def echo(event=None):
    global echo_cool
    if not playing or echo_cool > 0:
        return
    echoes.append({"x": child["x"], "y": FLOOR - 5, "t": 0})
    echo_cool = 1.5
    ping()


# ---------- 5. 소리 ----------
audio = None


def ping():
    global audio
    if audio is None:
        try:
            audio = window.AudioContext.new()
        except Exception:
            try:
                audio = window.webkitAudioContext.new()
            except Exception:
                audio = False
    if not audio:
        return
    audio.resume()
    t = audio.currentTime
    for i in range(3):                    # 점점 작아지며 세 번 울리는 메아리
        osc = audio.createOscillator()
        gain = audio.createGain()
        osc.frequency.value = 880
        start_t = t + i * 0.35
        gain.gain.setValueAtTime(0.0001, start_t)
        gain.gain.exponentialRampToValueAtTime(0.15 / (i + 1), start_t + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, start_t + 0.6)
        osc.connect(gain)
        gain.connect(audio.destination)
        osc.start(start_t)
        osc.stop(start_t + 0.65)


# ---------- 6. 화면 그리기 ----------
def scale():
    return canvas.clientHeight / (BOTTOM - TOP)


def view_width():
    return canvas.clientWidth / scale()


def camera_x():
    if not child:
        return -20
    return child["x"] - view_width() * 0.3


def visible(x, y):
    """그 지점이 얼마나 보이는지 (0~1): 등불, 아이의 작은 빛, 메아리"""
    lx, ly = lantern_world()
    v = max(0, 1 - math.hypot(x - lx, y - ly) / (LIGHT * 1.15))
    v = max(v, 0.55 * (1 - math.hypot(x - child["x"], y - child["y"]) / 9))
    for e in echoes:
        passed = (e["t"] * ECHO_SPEED - math.hypot(x - e["x"], y - e["y"])) / ECHO_SPEED
        if 0 <= passed < 1.8:
            v = max(v, 0.85 * (1 - passed / 1.8))
    return v


def glow(x, y, r, color, alpha):
    g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, f"rgba({color},{alpha})")
    g.addColorStop(1, f"rgba({color},0)")
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)


def draw():
    w = canvas.clientWidth
    h = canvas.clientHeight
    s = scale()
    cam = camera_x()
    lx, ly = lantern_world()

    def X(wx):
        return (wx - cam) * s

    # 밤
    g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, "#04030c")
    g.addColorStop(0.7, "#0b0d22")
    g.addColorStop(1, "#000000")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.translate(0, -TOP * s)            # 위쪽 빈 하늘은 잘라내고 세상을 크게 보여줌

    # 등불 빛
    ctx.globalCompositeOperation = "lighter"
    glow(X(lx), ly * s, LIGHT * 1.2 * s, "255,196,110", 0.28)
    glow(X(lx), ly * s, LIGHT * 0.5 * s, "255,226,160", 0.25)
    ctx.globalCompositeOperation = "source-over"

    # 먼 곳의 집 (희망처럼 항상 희미하게 보임)
    hx = X(HOME_X + 6)
    if -60 < hx < w + 60:
        ctx.fillStyle = "#07070d"
        ctx.fillRect(hx - 6 * s, (FLOOR - 9) * s, 12 * s, 9 * s)
        ctx.beginPath()
        ctx.moveTo(hx - 8 * s, (FLOOR - 9) * s)
        ctx.lineTo(hx, (FLOOR - 15) * s)
        ctx.lineTo(hx + 8 * s, (FLOOR - 9) * s)
        ctx.fill()
        glow(hx, (FLOOR - 5) * s, 14 * s, "255,190,100", 0.45)
        ctx.fillStyle = "#ffc76e"
        ctx.fillRect(hx - 1.5 * s, (FLOOR - 6.5) * s, 3 * s, 3 * s)

    # 땅: 4칸씩 잘라서 보이는 만큼만 그림
    left = int(cam // 4) * 4
    x = left
    while x < cam + view_width() + 4:
        seg = segment_at(x + 2)
        v = visible(x + 2, FLOOR)
        if seg["kind"] == "rock" and v > 0.02:
            ctx.fillStyle = f"rgba(58,54,72,{v})"
            ctx.fillRect(X(x), FLOOR * s, 4 * s + 1, 30 * s)
            ctx.fillStyle = f"rgba(170,160,190,{v})"
            ctx.fillRect(X(x), FLOOR * s, 4 * s + 1, 0.6 * s)
        elif seg["kind"] == "ghost":
            if lit(x + 2, FLOOR):         # 빛이 닿아 단단해진 땅
                ctx.fillStyle = "rgba(190,240,255,0.9)"
                ctx.fillRect(X(x), FLOOR * s, 4 * s + 1, 1.2 * s)
                glow(X(x + 2), FLOOR * s, 4 * s, "150,220,255", 0.25)
            else:                         # 아직 희미한 땅 (점선으로 항상 살짝 보임)
                ctx.fillStyle = f"rgba(150,210,255,{max(0.3, 0.7 * v)})"
                ctx.fillRect(X(x) + 0.8 * s, FLOOR * s, 2.4 * s, 0.5 * s)
        x = x + 4

    # 떠 있는 돌과 그림자 다리
    for seg in level:
        if seg["kind"] != "gap":
            continue
        st = seg["stone"]
        if X(st["b"]) < -200 or X(st["a"]) > w + 200:
            continue
        sh = shadow_of(st)
        if sh:
            # 빛줄기: 등불에서 돌 끝을 지나 땅까지
            ctx.strokeStyle = "rgba(255,210,140,0.12)"
            ctx.beginPath()
            ctx.moveTo(X(lx), ly * s)
            ctx.lineTo(X(sh[0]), FLOOR * s)
            ctx.moveTo(X(lx), ly * s)
            ctx.lineTo(X(sh[1]), FLOOR * s)
            ctx.stroke()
            # 그림자 다리
            ctx.fillStyle = "rgba(10,6,20,0.95)"
            ctx.fillRect(X(sh[0]), FLOOR * s, (sh[1] - sh[0]) * s, 1.6 * s)
            ctx.fillStyle = "rgba(170,130,255,0.18)"
            ctx.fillRect(X(sh[0]), FLOOR * s - 1.5 * s, (sh[1] - sh[0]) * s, 1.5 * s)
            ctx.fillStyle = "rgba(180,140,255,0.9)"
            ctx.fillRect(X(sh[0]), FLOOR * s - 1.5, (sh[1] - sh[0]) * s, 2)
        v = max(0.3, visible((st["a"] + st["b"]) / 2, st["y"]))
        ctx.fillStyle = f"rgba(120,112,140,{v})"
        ctx.fillRect(X(st["a"]), st["y"] * s, (st["b"] - st["a"]) * s, 2.2 * s)
        ctx.fillStyle = f"rgba(220,210,240,{v})"
        ctx.fillRect(X(st["a"]), st["y"] * s, (st["b"] - st["a"]) * s, 0.4 * s)

    # 메아리 고리
    for e in echoes:
        r = e["t"] * ECHO_SPEED
        a = max(0, 0.5 * (1 - e["t"] / 2.2))
        if a > 0:
            ctx.strokeStyle = f"rgba(140,220,255,{a})"
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.arc(X(e["x"]), e["y"] * s, r * s, 0, math.pi * 2)
            ctx.stroke()
            ctx.lineWidth = 1

    # 아이
    if child:
        cxp = X(child["x"])
        cyp = child["y"] * s
        glow(cxp, cyp - 3 * s, 7 * s, "255,240,220", 0.3)
        swing = math.sin(child["step"] * 9) * 1.2 if child["state"] == "walk" else 0
        ctx.strokeStyle = "#f3ece0"
        ctx.lineWidth = max(1.5, 0.5 * s)
        ctx.beginPath()
        ctx.moveTo(cxp, cyp - 2.5 * s)            # 다리
        ctx.lineTo(cxp - swing * s, cyp)
        ctx.moveTo(cxp, cyp - 2.5 * s)
        ctx.lineTo(cxp + swing * s, cyp)
        ctx.moveTo(cxp, cyp - 2.5 * s)            # 몸
        ctx.lineTo(cxp, cyp - 5.5 * s)
        ctx.stroke()
        ctx.lineWidth = 1
        ctx.fillStyle = "#f3ece0"
        ctx.beginPath()
        ctx.arc(cxp, cyp - 6.8 * s, 1.3 * s, 0, math.pi * 2)
        ctx.fill()
        ctx.fillStyle = "#d9534a"                 # 빨간 목도리
        ctx.fillRect(cxp - 1 * s, cyp - 5.6 * s, 2.6 * s, 0.7 * s)

    # 등불
    lxp = X(lx)
    lyp = ly * s
    ctx.strokeStyle = "rgba(255,220,160,0.5)"
    ctx.beginPath()
    ctx.moveTo(lxp, lyp - 3 * s)
    ctx.lineTo(lxp, lyp - 5 * s)
    ctx.stroke()
    ctx.fillStyle = "#3a2a18"
    ctx.fillRect(lxp - 1.6 * s, lyp - 3 * s, 3.2 * s, 0.6 * s)
    glow(lxp, lyp, 5 * s, "255,220,150", 0.9)
    ctx.fillStyle = "#fff3d0"
    ctx.beginPath()
    ctx.arc(lxp, lyp, 1 * s, 0, math.pi * 2)
    ctx.fill()
    ctx.restore()


# ---------- 7. 터치 ----------
def move_lantern(event):
    rect = canvas.getBoundingClientRect()
    s = scale()
    lantern[0] = camera_x() + (event.clientX - rect.left) / s
    lantern[1] = min(FLOOR - 2, max(TOP + 2, TOP + (event.clientY - rect.top) / s))


def on_down(event):
    global dragging
    event.preventDefault()
    dragging = True
    move_lantern(event)


def on_move(event):
    if dragging:
        move_lantern(event)


def on_up(event):
    global dragging
    dragging = False                      # 손을 떼도 등불은 그 자리에 머묾


# ---------- 8. 매 순간 반복 ----------
def loop(now):
    global last_time
    if last_time is None:
        last_time = now
    dt = min(0.05, (now - last_time) / 1000)
    last_time = now
    if playing:
        update(dt)
    draw()
    window.requestAnimationFrame(loop)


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
card_btn.bind("click", start)
window.bind("resize", resize)

resize()
child.update({"x": 0, "y": FLOOR, "vy": 0, "state": "wait", "timer": 0, "checkpoint": 0, "step": 0, "grace": 0.25})
window.requestAnimationFrame(loop)
document.body.classList.add("ready")
