# 등대지기 - 안개 낀 밤, 하나뿐인 등불로 여러 척의 배를 암초 사이로 데려오기
import math
import random
from browser import document, window, html

# ---------- 0. 화면 요소 ----------
canvas = document.getElementById("sea")
ctx = canvas.getContext("2d")
msg = document.getElementById("msg")
oil_bar = document.getElementById("oilbar")
count_text = document.getElementById("count")
night_text = document.getElementById("night")
card = document.getElementById("card")
card_title = document.getElementById("cardTitle")
card_text = document.getElementById("cardText")
card_btn = document.getElementById("cardBtn")

# ---------- 1. 게임 설정 ----------
MAX_OIL = 50            # 등불을 켤 수 있는 총 시간(초)
LIT_SPEED = 0.9         # 빛을 본 배의 속도 (km/초)
LOST_SPEED = 0.35       # 길 잃은 배의 속도 (km/초)
ROCK_SIZE = 0.6         # 암초에 부딪히는 거리 (km)
HARBOR = 1.0            # 항구 반지름 (km)
NAMES = ["새벽호", "은하호", "작은별호", "바다새호", "등불호", "파도소리호",
         "귀향호", "초승달호", "들꽃호", "해오름호", "물새호", "유성호"]

night = 0
playing = False
touching = False
finger = (0, 8)          # 손가락 위치 (km)
audio = None
last_time = None
fog = 0.89
oil = MAX_OIL
ships, rocks, rings, waiting, saved, lost = [], [], [], [], [], []
spawn_timer = 0
end_timer = 0


# ---------- 2. 새로운 밤 준비 ----------
def start_night(event=None):
    global night, fog, oil, ships, rocks, rings, waiting, spawn_timer
    global saved, lost, playing, end_timer
    unlock_audio()
    night = night + 1
    fog = max(0.84, 0.90 - night * 0.01)        # 밤이 지날수록 안개가 짙어짐
    oil = MAX_OIL
    ships = []
    rings = []
    waiting = random.sample(NAMES, min(len(NAMES), 3 + night))   # 오늘 밤 올 배들
    spawn_timer = 1.0
    saved = []
    lost = []
    end_timer = 0
    rocks = []
    while len(rocks) < 8 + night * 2:           # 암초를 서로 겹치지 않게 배치
        d = random.uniform(2.5, 10)
        a = math.radians(random.uniform(20, 160))
        x, y = d * math.cos(a), d * math.sin(a)
        if all(math.hypot(x - r["x"], y - r["y"]) > 1.4 for r in rocks):
            rocks.append({"x": x, "y": y, "seen": False})
    card.hidden = True
    night_text.textContent = f"{night}번째 밤"
    say(f"오늘 밤 안개 속에 배 {len(waiting)}척. 바다에 손가락을 대면 등불이 켜진다.")
    playing = True


def spawn_ship():
    name = waiting.pop(0)
    a = random.uniform(30, 150)
    d = random.uniform(11, 12.5)
    x, y = d * math.cos(math.radians(a)), d * math.sin(math.radians(a))
    home = math.degrees(math.atan2(-y, -x))     # 항구 쪽 방향
    ships.append({"name": name, "x": x, "y": y,
                  "heading": home + random.uniform(-50, 50),
                  "horn": random.uniform(1, 3), "pitch": random.uniform(85, 140),
                  "lit": False, "seen": False})


# ---------- 3. 빛 계산 ----------
def beam_reach(width):
    brightness = 600 / width                    # 폭이 좁을수록 빛이 모여 밝아짐
    dist = 0
    while brightness > 2:                       # 배가 알아볼 수 있는 최소 밝기
        dist = dist + 0.5
        brightness = brightness * fog           # 안개 속을 지날 때마다 약해짐
    return dist


def beam():
    """지금 등불의 방향, 폭, 도달 거리"""
    fx, fy = finger
    aim = math.degrees(math.atan2(fy, fx))
    far = min(13, max(2.2, math.hypot(fx, fy)))  # 멀리 짚을수록
    width = 130 / far                            # 빛을 더 좁게 모음
    return aim, width, beam_reach(width)


def light_on():
    return playing and touching and oil > 0


def in_beam(x, y):
    if not light_on():
        return False
    aim, width, reach = beam()
    d = math.hypot(x, y)
    angle = math.degrees(math.atan2(y, x))
    return d <= reach and abs(angle - aim) <= width / 2


# ---------- 4. 한 순간 동안 일어나는 일 ----------
def update(dt):
    global oil, spawn_timer, end_timer
    if light_on():
        oil = max(0, oil - dt)                  # 불을 켜 둔 만큼 기름이 줄어듦
        if oil == 0:
            say("기름이 다 떨어졌다… 이제 배들은 스스로 길을 찾아야 한다.")

    spawn_timer = spawn_timer - dt              # 일정 시간마다 새 배 등장
    if spawn_timer <= 0 and waiting:
        spawn_ship()
        spawn_timer = 7

    for r in rocks:                             # 빛이 닿은 암초는 기억됨
        if in_beam(r["x"], r["y"]):
            r["seen"] = True

    for s in ships[:]:
        s["lit"] = in_beam(s["x"], s["y"])
        if s["lit"]:                            # 빛을 본 배: 암초를 피해 항구로 곧장
            if not s["seen"]:
                say(f"'{s['name']}'가 빛을 봤다!")
            s["seen"] = True
            s["heading"] = math.degrees(math.atan2(-s["y"], -s["x"]))
            speed = LIT_SPEED
        else:                                   # 어둠 속의 배: 이리저리 헤맴
            s["heading"] = s["heading"] + random.uniform(-40, 40) * dt
            d = math.hypot(s["x"], s["y"])
            a = math.degrees(math.atan2(s["y"], s["x"]))
            if d > 13 or a < 12 or a > 168:     # 바다 끝에 닿으면 안쪽으로
                s["heading"] = math.degrees(math.atan2(-s["y"], -s["x"])) + random.uniform(-30, 30)
            speed = LOST_SPEED
        s["x"] = s["x"] + math.cos(math.radians(s["heading"])) * speed * dt
        s["y"] = s["y"] + math.sin(math.radians(s["heading"])) * speed * dt

        s["horn"] = s["horn"] - dt              # 뱃고동
        if s["horn"] <= 0 and not s["lit"]:
            rings.append({"x": s["x"], "y": s["y"], "age": 0, "crash": False})
            horn_sound(s)
            s["horn"] = random.uniform(3.5, 5.5)

        if math.hypot(s["x"], s["y"]) <= HARBOR:          # 항구 도착
            ships.remove(s)
            saved.append(s["name"])
            say(f"'{s['name']}'가 항구에 돌아왔다.")
            chime()
        elif not s["lit"]:                                 # 어둠 속에서 암초에 부딪힘
            for r in rocks:
                if math.hypot(s["x"] - r["x"], s["y"] - r["y"]) < ROCK_SIZE:
                    ships.remove(s)
                    lost.append(s["name"])
                    r["seen"] = True
                    rings.append({"x": s["x"], "y": s["y"], "age": 0, "crash": True})
                    say(f"어둠 속에서 '{s['name']}'가 암초에 부딪혔다…")
                    crash_sound()
                    break

    for ring in rings[:]:
        ring["age"] = ring["age"] + dt
        if ring["age"] > 2.5:
            rings.remove(ring)

    # 밤이 끝나는 조건
    if not waiting and not ships:
        finish()
    elif oil == 0 and not waiting:
        end_timer = end_timer + dt
        if end_timer > 8:                       # 기름 없이 8초가 지나면 남은 배는 잃음
            for s in ships:
                lost.append(s["name"])
            ships.clear()
            finish()
    update_hud()


def finish():
    global playing
    playing = False
    total = len(saved) + len(lost)
    if len(lost) == 0:
        card_title.textContent = "모든 배가 돌아왔다"
    elif len(saved) == 0:
        card_title.textContent = "아무도 돌아오지 못했다"
    else:
        card_title.textContent = f"{total}척 중 {len(saved)}척이 돌아왔다"
    lines = ""
    if saved:
        lines = "돌아온 배: " + ", ".join(saved) + "\n"
    if lost:
        lines = lines + "잃은 배: " + ", ".join(lost)
    card_text.textContent = lines
    card_btn.textContent = "다음 밤"
    window.setTimeout(show_card, 700)


def show_card():
    card.hidden = False


# ---------- 5. 소리 ----------
def unlock_audio():
    global audio
    if audio is None:
        try:
            audio = window.AudioContext.new()
        except Exception:
            try:
                audio = window.webkitAudioContext.new()
            except Exception:
                audio = False
    if audio:
        audio.resume()


def tone(freq, length, volume, kind="sine", pan=0, low=2000):
    if not audio:
        return
    t = audio.currentTime
    osc = audio.createOscillator()
    gain = audio.createGain()
    filt = audio.createBiquadFilter()
    osc.type = kind
    osc.frequency.value = freq
    filt.type = "lowpass"
    filt.frequency.value = low
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.15)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    osc.connect(filt)
    filt.connect(gain)
    try:
        p = audio.createStereoPanner()
        p.pan.value = pan
        gain.connect(p)
        p.connect(audio.destination)
    except Exception:
        gain.connect(audio.destination)
    osc.start(t)
    osc.stop(t + length + 0.05)


def horn_sound(s):                              # 먼 배일수록 작게, 왼쪽 배는 왼쪽 귀에서
    d = math.hypot(s["x"], s["y"])
    pan = max(-1, min(1, s["x"] / 10))
    tone(s["pitch"], 1.6, max(0.03, 0.22 * (1 - d / 16)), "sawtooth", pan, 500)


def chime():
    tone(660, 1.2, 0.12)
    tone(990, 1.6, 0.08)


def crash_sound():
    tone(55, 0.9, 0.3, "triangle", 0, 300)


# ---------- 6. 화면 그리기 ----------
background = html.CANVAS()
mist = [[random.uniform(0, 1), random.uniform(0, 0.9), random.uniform(0.18, 0.4),
         random.uniform(-0.012, 0.012)] for _ in range(7)]


def layout():
    w = canvas.clientWidth
    h = canvas.clientHeight
    cx = w / 2                                  # 등대 불빛 위치
    cy = h - 40
    sx = (w / 2 - 12) / 11.5                    # 가로 1km가 몇 픽셀인지
    sy = (cy - 20) / 13                         # 세로 1km가 몇 픽셀인지
    return w, h, cx, cy, sx, sy


def paint_background():                         # 하늘과 별은 한 번만 그려 두고 재사용
    w, h, cx, cy, sx, sy = layout()
    dpr = window.devicePixelRatio or 1
    background.attrs["width"] = int(w * dpr)
    background.attrs["height"] = int(h * dpr)
    b = background.getContext("2d")
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    g = b.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, "#02040d")
    g.addColorStop(0.7, "#0a1633")
    g.addColorStop(1, "#1b2c55")
    b.fillStyle = g
    b.fillRect(0, 0, w, h)
    for _ in range(110):
        b.fillStyle = f"rgba(255,255,255,{random.uniform(0.15, 0.6)})"
        b.fillRect(random.uniform(0, w), random.uniform(0, h * 0.7), 1.5, 1.5)


def glow_dot(x, y, r, color, alpha):            # 가운데가 밝고 바깥이 흐린 빛 번짐
    g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, f"rgba({color},{alpha})")
    g.addColorStop(1, f"rgba({color},0)")
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)


def draw(dt):
    w, h, cx, cy, sx, sy = layout()
    ctx.drawImage(background, 0, 0, w, h)

    # 흘러가는 안개
    for m in mist:
        m[0] = (m[0] + m[3] * dt + 0.2) % 1.4 - 0.2
        glow_dot(m[0] * w, m[1] * cy, m[2] * w, "150,172,215", (1 - fog) * 1.4)

    # 항구
    ctx.setLineDash([4, 5])
    ctx.strokeStyle = "rgba(160,180,220,0.5)"
    ctx.beginPath()
    ctx.ellipse(cx, cy, HARBOR * sx, HARBOR * sy, 0, math.pi, 0)
    ctx.stroke()
    ctx.setLineDash([])

    # 빛줄기
    if light_on():
        aim, width, reach = beam()
        ctx.save()
        ctx.translate(cx, cy)
        ctx.scale(sx, sy)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.arc(0, 0, reach, math.radians(-(aim + width / 2)), math.radians(-(aim - width / 2)))
        ctx.closePath()
        bg = ctx.createRadialGradient(0, 0, 0, 0, 0, reach)
        bg.addColorStop(0, "rgba(255,240,190,0.62)")
        bg.addColorStop(0.55, "rgba(255,214,130,0.26)")
        bg.addColorStop(1, "rgba(255,200,110,0)")
        ctx.fillStyle = bg
        ctx.fill()
        ctx.restore()

    # 암초 (한 번 빛에 드러난 것만)
    for r in rocks:
        if r["seen"]:
            px, py = cx + r["x"] * sx, cy - r["y"] * sy
            bright = in_beam(r["x"], r["y"])
            if bright:
                glow_dot(px, py, 18, "220,235,255", 0.35)
            ctx.fillStyle = "#4a5266" if bright else "rgba(70,80,105,0.6)"
            ctx.beginPath()
            ctx.moveTo(px - 10, py + 4)
            ctx.lineTo(px - 4, py - 7)
            ctx.lineTo(px + 2, py - 3)
            ctx.lineTo(px + 6, py - 9)
            ctx.lineTo(px + 11, py + 4)
            ctx.closePath()
            ctx.fill()

    # 뱃고동 물결 고리 (부딪힌 자리는 붉게)
    ctx.lineWidth = 1.5
    for ring in rings:
        fade = max(0, 0.4 * (1 - ring["age"] / 2.5))
        color = "255,120,100" if ring["crash"] else "190,205,240"
        ctx.strokeStyle = f"rgba({color},{fade})"
        size = 0.4 + ring["age"] * 1.2
        ctx.beginPath()
        ctx.ellipse(cx + ring["x"] * sx, cy - ring["y"] * sy, size * sx, size * sy, 0, 0, math.pi * 2)
        ctx.stroke()
    ctx.lineWidth = 1

    # 배 (빛이 닿은 배만 보임)
    ctx.font = "12px 'Gowun Batang', serif"
    ctx.textAlign = "center"
    for s in ships:
        if s["lit"]:
            px, py = cx + s["x"] * sx, cy - s["y"] * sy
            glow_dot(px, py, 30, "255,230,170", 0.6)
            ctx.fillStyle = "#f4f1ea"
            ctx.beginPath()
            ctx.moveTo(px - 11, py)
            ctx.lineTo(px + 11, py)
            ctx.lineTo(px + 7, py + 6)
            ctx.lineTo(px - 7, py + 6)
            ctx.closePath()
            ctx.fill()
            ctx.beginPath()
            ctx.moveTo(px - 1, py - 2)
            ctx.lineTo(px - 1, py - 18)
            ctx.lineTo(px + 8, py - 3)
            ctx.closePath()
            ctx.fill()
            ctx.fillStyle = "rgba(255,240,210,0.9)"
            ctx.fillText(s["name"], px, py - 24)

    # 해안과 등대
    on = light_on()
    ctx.fillStyle = "#03050a"
    ctx.fillRect(0, cy + 16, w, h)
    ctx.fillStyle = "#e9e6df"
    ctx.beginPath()
    ctx.moveTo(cx - 5, cy + 4)
    ctx.lineTo(cx + 5, cy + 4)
    ctx.lineTo(cx + 9, cy + 30)
    ctx.lineTo(cx - 9, cy + 30)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = "#b8473d"
    ctx.fillRect(cx - 7, cy + 14, 14, 5)
    glow_dot(cx, cy, 42 if on else 22, "255,228,160", 0.75 if on else 0.3)
    ctx.fillStyle = "#fff6d8" if on else "#a89f86"
    ctx.beginPath()
    ctx.arc(cx, cy, 4.5, 0, math.pi * 2)
    ctx.fill()


# ---------- 7. 터치 ----------
def to_km(event):
    rect = canvas.getBoundingClientRect()
    w, h, cx, cy, sx, sy = layout()
    x = (event.clientX - rect.left - cx) / sx
    y = (cy - (event.clientY - rect.top)) / sy
    return (x, max(0.3, y))                     # 수평선 아래는 수평선으로


def on_down(event):
    global touching, finger
    event.preventDefault()
    unlock_audio()
    touching = True
    finger = to_km(event)


def on_move(event):
    global finger
    if touching:
        finger = to_km(event)


def on_up(event):
    global touching
    touching = False


# ---------- 8. 매 순간 반복 ----------
def loop(now):
    global last_time
    if last_time is None:
        last_time = now
    dt = min(0.05, (now - last_time) / 1000)    # 지난 화면 이후 흐른 시간(초)
    last_time = now
    if playing:
        update(dt)
    draw(dt)
    window.requestAnimationFrame(loop)


def update_hud():
    oil_bar.style.width = f"{oil / MAX_OIL * 100}%"
    count_text.textContent = f"돌아온 배 {len(saved)} · 잃은 배 {len(lost)} · 남은 배 {len(ships) + len(waiting)}"


def say(text):
    msg.textContent = text


def resize(event=None):
    dpr = window.devicePixelRatio or 1
    canvas.attrs["width"] = int(canvas.clientWidth * dpr)
    canvas.attrs["height"] = int(canvas.clientHeight * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    paint_background()


canvas.bind("pointerdown", on_down)
canvas.bind("pointermove", on_move)
canvas.bind("pointerup", on_up)
canvas.bind("pointercancel", on_up)
canvas.bind("pointerleave", on_up)
card_btn.bind("click", start_night)
window.bind("resize", resize)

resize()
update_hud()
window.requestAnimationFrame(loop)
document.body.classList.add("ready")
