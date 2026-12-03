# 등대지기 - 손가락으로 빛을 비춰 안개 속에서 길 잃은 배를 항구까지 데려오기
import math
import random
from js import document, window
from pyodide.ffi import create_proxy

# ---------- 화면 요소 가져오기 ----------
canvas = document.getElementById("sea")
ctx = canvas.getContext("2d")
msg = document.getElementById("msg")
lens = document.getElementById("lens")
lens_text = document.getElementById("lensText")
oil_text = document.getElementById("oil")
fire_btn = document.getElementById("fire")
end_box = document.getElementById("end")
end_title = document.getElementById("endTitle")
end_text = document.getElementById("endText")
again_btn = document.getElementById("again")

MAX_OIL = 12                                   # 등대 기름 = 점등 가능 횟수
stars = [(random.random(), random.random(), random.random()) for _ in range(90)]
mist = [(random.random(), random.random(), random.uniform(0.15, 0.35)) for _ in range(14)]


# ---------- 1. 새로운 밤 준비 ----------
def new_night():
    global ship_angle, ship_dist, fog, oil, found, trail, aim, lit, beam_on, glow
    ship_angle = random.randint(25, 155)       # 배의 방향(도) - 플레이어는 모름
    ship_dist = random.uniform(7, 12)          # 배까지 거리(km) - 플레이어는 모름
    fog = random.uniform(0.86, 0.90)           # 0.5km마다 남는 빛의 비율
    oil = MAX_OIL
    found = False                              # 배를 한 번이라도 비췄는가
    trail = []                                 # 빛에 비친 배의 위치 기록
    aim = 90                                   # 빛의 방향 (0=오른쪽, 90=정면, 180=왼쪽)
    lit = False                                # 이번 빛에 배가 비쳤는가
    beam_on = False                            # True: 점등 중 / False: 조준 미리보기
    glow = 0                                   # 점등 애니메이션 진행도 (0~1)
    end_box.hidden = True
    say("바다를 손가락으로 끌어 방향을 정하고, 렌즈를 조절한 뒤 점등하세요.")
    update_panel()
    draw()


# ---------- 2. 빛이 얼마나 멀리 가는지 계산 ----------
def beam_reach(width):
    brightness = 600 / width                   # 폭이 좁을수록 빛이 모여 밝아짐
    dist = 0
    while brightness > 2:                      # 배가 알아볼 수 있는 최소 밝기
        dist = dist + 0.5
        brightness = brightness * fog          # 안개 속을 지날 때마다 약해짐
    return dist


def lens_width():
    return 70 - int(lens.value)                # 슬라이더 오른쪽일수록 빛을 모음(폭이 좁아짐)


# ---------- 3. 점등: 이번 턴의 판정 ----------
def fire(event=None):
    global oil, ship_angle, ship_dist, found, lit, beam_on, glow
    if oil <= 0 or ship_dist <= 1:
        return
    width = lens_width()
    reach = beam_reach(width)
    oil = oil - 1
    diff = abs(ship_angle - aim)
    lit = diff <= width / 2 and ship_dist <= reach

    if lit:                                    # 빛이 배에 닿음 → 등대 쪽으로 다가옴
        found = True
        ship_dist = ship_dist - 1.5
        trail.append(ship_position())
        say(f"배가 빛을 봤다! 항구까지 {max(ship_dist, 0):.1f}km")
    elif diff <= width / 2:                    # 방향은 맞았지만 거리가 모자람
        say("방향은 맞는 것 같다… 하지만 빛이 거기까지 닿지 않는다.")
    else:                                      # 빗나감
        if found:                              # 한 번 찾은 배는 빛을 잃으면 표류
            ship_angle = min(160, max(20, ship_angle + random.randint(-12, 12)))
            ship_dist = ship_dist + 0.5
        if diff < 35:
            side = "왼쪽" if ship_angle > aim else "오른쪽"
            say(f"어둠 속, {side}에서 희미한 뱃고동 소리가 들린다.")
        else:
            say("아무것도 보이지 않는다.")

    beam_on = True
    glow = 0
    update_panel()
    window.requestAnimationFrame(step_proxy)

    if ship_dist <= 1:
        finish(True)
    elif oil == 0:
        finish(False)


def finish(success):
    if success:
        end_title.textContent = "배가 돌아왔다"
        end_text.textContent = f"남은 기름 {oil}칸. 안개 속에서 빛 하나가 누군가를 집으로 데려왔다."
    else:
        end_title.textContent = "기름이 다 떨어졌다"
        end_text.textContent = f"배는 {ship_angle}° 방향, {ship_dist:.1f}km 밖에 있었다."
    window.setTimeout(create_proxy(lambda: setattr(end_box, "hidden", False)), 900)


def ship_position():
    rad = math.radians(ship_angle)
    d = max(ship_dist, 0.6)
    return (d * math.cos(rad), d * math.sin(rad))


# ---------- 4. 화면 그리기 ----------
def layout():
    w = canvas.clientWidth
    h = canvas.clientHeight
    cx = w / 2                                 # 등대 불빛 위치
    cy = h - 40
    sx = (w / 2 - 12) / 11.5                   # 가로 1km가 몇 픽셀인지
    sy = (cy - 20) / 13                        # 세로 1km가 몇 픽셀인지 (먼 바다가 위로 펼쳐짐)
    return w, h, cx, cy, sx, sy


def wedge(cx, cy, sx, sy, r, a1, a2):          # 부채꼴 경로 만들기 (km 단위 → 화면)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(sx, sy)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, r, a1, a2)
    ctx.closePath()


def glow_dot(x, y, r, color, alpha):           # 가운데가 밝고 바깥이 흐린 빛 번짐
    g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, f"rgba({color},{alpha})")
    g.addColorStop(1, f"rgba({color},0)")
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)


def draw():
    w, h, cx, cy, sx, sy = layout()

    # 밤하늘과 바다
    g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, "#02040d")
    g.addColorStop(0.7, "#0a1633")
    g.addColorStop(1, "#1b2c55")
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)

    # 별 (안개가 짙을수록 덜 보임)
    for x, y, b in stars:
        ctx.fillStyle = f"rgba(255,255,255,{(0.2 + 0.6 * b) * (fog - 0.8) * 5})"
        ctx.fillRect(x * w, y * h * 0.7, 1.6, 1.6)

    # 안개
    for x, y, r in mist:
        glow_dot(x * w, y * cy, r * w, "150,172,215", (1 - fog) * 1.3)

    # 항구 (등대에서 1km)
    ctx.setLineDash([4, 5])
    ctx.strokeStyle = "rgba(160,180,220,0.45)"
    ctx.beginPath()
    ctx.ellipse(cx, cy, sx, sy, 0, math.pi, 0)
    ctx.stroke()
    ctx.setLineDash([])

    # 빛줄기
    width = lens_width()
    reach = beam_reach(width)
    a1 = math.radians(-(aim + width / 2))
    a2 = math.radians(-(aim - width / 2))
    if beam_on:
        strength = 0.6 * glow
        wedge(cx, cy, sx, sy, reach, a1, a2)
        bg = ctx.createRadialGradient(0, 0, 0, 0, 0, reach)
        bg.addColorStop(0, f"rgba(255,240,190,{strength})")
        bg.addColorStop(0.55, f"rgba(255,214,130,{strength * 0.45})")
        bg.addColorStop(1, "rgba(255,200,110,0)")
        ctx.fillStyle = bg
        ctx.fill()
        ctx.restore()
    else:                                      # 조준 중: 빛이 닿을 범위만 점선으로
        ctx.fillStyle = "rgba(255,220,150,0.06)"
        wedge(cx, cy, sx, sy, reach, a1, a2)
        ctx.fill()
        ctx.restore()
        ctx.setLineDash([3, 6])
        ctx.strokeStyle = "rgba(255,220,150,0.45)"
        ctx.stroke()
        ctx.setLineDash([])

    # 배가 지나온 길
    for i in range(len(trail) - 1):
        x, y = trail[i]
        ctx.fillStyle = "rgba(255,255,255,0.35)"
        ctx.beginPath()
        ctx.arc(cx + x * sx, cy - y * sy, 2, 0, math.pi * 2)
        ctx.fill()

    # 빛에 비친 배
    if beam_on and lit and trail:
        x, y = trail[-1]
        px = cx + x * sx
        py = cy - y * sy
        glow_dot(px, py, 30, "255,230,170", 0.55 * glow)
        ctx.fillStyle = "#f4f1ea"
        ctx.beginPath()                        # 선체
        ctx.moveTo(px - 11, py)
        ctx.lineTo(px + 11, py)
        ctx.lineTo(px + 7, py + 6)
        ctx.lineTo(px - 7, py + 6)
        ctx.closePath()
        ctx.fill()
        ctx.beginPath()                        # 돛
        ctx.moveTo(px - 1, py - 2)
        ctx.lineTo(px - 1, py - 18)
        ctx.lineTo(px + 8, py - 3)
        ctx.closePath()
        ctx.fill()

    # 해안과 등대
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
    glow_dot(cx, cy, 34, "255,228,160", 0.35 + 0.4 * (glow if beam_on else 0))
    ctx.fillStyle = "#fff6d8"
    ctx.beginPath()
    ctx.arc(cx, cy, 4.5, 0, math.pi * 2)
    ctx.fill()


def step(t):                                   # 점등 애니메이션 (빛이 서서히 밝아짐)
    global glow
    glow = min(1, glow + 0.05)
    draw()
    if glow < 1:
        window.requestAnimationFrame(step_proxy)


# ---------- 5. 터치 조작 ----------
def on_touch(event):
    global aim, beam_on
    if event.type == "pointermove" and event.buttons == 0:
        return                                 # 손가락을 떼고 있을 때는 무시
    if oil <= 0 or ship_dist <= 1:
        return
    rect = canvas.getBoundingClientRect()
    x = event.clientX - rect.left
    y = event.clientY - rect.top
    w, h, cx, cy, sx, sy = layout()
    angle = math.degrees(math.atan2((cy - y) / sy, (x - cx) / sx))
    if angle < 0:                              # 수평선 아래를 누르면 가장자리로
        angle = 0 if x > cx else 180
    aim = round(angle)
    beam_on = False
    draw()


def on_lens(event):
    global beam_on
    beam_on = False
    update_panel()
    draw()


def update_panel():
    width = lens_width()
    lens_text.textContent = f"빛 폭 {width}° · 닿는 거리 {beam_reach(width):.1f}km"
    oil_text.textContent = "●" * oil + "○" * (MAX_OIL - oil)


def say(text):
    msg.textContent = text


def resize(event=None):
    dpr = window.devicePixelRatio or 1
    canvas.width = int(canvas.clientWidth * dpr)
    canvas.height = int(canvas.clientHeight * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    draw()


step_proxy = create_proxy(step)
canvas.addEventListener("pointerdown", create_proxy(on_touch))
canvas.addEventListener("pointermove", create_proxy(on_touch))
lens.addEventListener("input", create_proxy(on_lens))
fire_btn.addEventListener("click", create_proxy(fire))
again_btn.addEventListener("click", create_proxy(lambda e: new_night()))
window.addEventListener("resize", create_proxy(resize))

new_night()
resize()
document.body.classList.add("ready")
