// 처음 시작할 때와 '예제' 목록에 나오는 코드들. lang: "python", "c", "cpp"

export const EXAMPLES = [
  {
    lang: "python",
    name: "첫 만남",
    about: "input()으로 이름과 나이를 묻고 답하기",
    code: `# 불씨에 온 걸 환영해요!
# 오른쪽 위 [실행]을 누르면 이 코드가 실행돼요.

name = input("이름이 뭐예요? ")
age = int(input("몇 살이에요? "))

print(f"반가워요, {name}님!")
print(f"10년 뒤에는 {age + 10}살이 되겠네요.")
`,
  },
  {
    lang: "python",
    name: "숫자 맞히기 게임",
    about: "random과 while 반복문",
    code: `import random

answer = random.randint(1, 50)
tries = 0
print("1부터 50 사이의 숫자를 하나 골랐어요!")

while True:
    guess = int(input("숫자를 맞혀 보세요: "))
    tries += 1
    if guess < answer:
        print("더 큰 숫자예요 ↑")
    elif guess > answer:
        print("더 작은 숫자예요 ↓")
    else:
        print(f"정답! {tries}번 만에 맞혔어요.")
        break
`,
  },
  {
    lang: "python",
    name: "구구단",
    about: "for 문과 range()",
    code: `dan = int(input("몇 단을 볼까요? (2~9) "))

for i in range(1, 10):
    print(f"{dan} x {i} = {dan * i}")
`,
  },
  {
    lang: "python",
    name: "별 피라미드",
    about: "문자열 곱하기로 모양 만들기",
    code: `height = 6

for row in range(1, height + 1):
    spaces = " " * (height - row)
    stars = "*" * (2 * row - 1)
    print(spaces + stars)
`,
  },
  {
    lang: "python",
    name: "성적표",
    about: "딕셔너리와 함수 (변수 탭도 확인해 보세요)",
    code: `scores = {"국어": 92, "수학": 78, "영어": 85, "과학": 96}

def grade(score):
    if score >= 90:
        return "A"
    elif score >= 80:
        return "B"
    return "C"

for subject, score in scores.items():
    bar = "■" * (score // 10)
    print(f"{subject} {score:3}점 {grade(score)} {bar}")

average = sum(scores.values()) / len(scores)
best = max(scores, key=scores.get)
print(f"평균 {average:.1f}점, 가장 잘한 과목은 {best}")
`,
  },
  {
    lang: "python",
    name: "일부러 틀린 코드",
    about: "오류가 나면 어떤 설명이 나오는지 보기",
    code: `# 이 코드에는 실수가 하나 있어요.
# 실행해서 어떤 설명이 나오는지 보고, 직접 고쳐 보세요!

age = input("나이를 입력하세요: ")
next_year = age + 1
print(f"내년에는 {next_year}살이에요.")
`,
  },
  {
    lang: "python",
    name: "그림 한 장 그리기",
    about: "import game 으로 그림판에 도형과 글자 그리기",
    code: `# 그림판에 그림 한 장 그리기 (반복 없이). 숫자와 색을 바꿔서 다시 실행해 보세요.
# 자리는 왼쪽 위가 (0, 0), 오른쪽으로 갈수록 x, 아래로 갈수록 y 가 커져요.
import game

game.screen(800, 500)
game.clear("#0c0e26")                      # 밤하늘

for i in range(70):                        # 별
    game.circle((i * 113) % 800, (i * 37) % 300, 1 + i % 3 * 0.6, (255, 255, 255, 0.5))

game.circle(650, 110, 60, "#ffe9c4")       # 달
game.circle(678, 92, 56, "#0c0e26")        # 달 한쪽을 가려서 초승달

game.polygon([(0, 500), (210, 290), (400, 500)], "#1c1b30")     # 먼 산
game.polygon([(240, 500), (540, 240), (800, 500)], "#2a2747")   # 가까운 산

game.rect(360, 380, 90, 90, "#3a3754")                          # 오두막
game.polygon([(345, 385), (405, 330), (465, 385)], "#4a4570")  # 지붕
game.rect(392, 410, 24, 30, "#ffd685", round=4)                 # 창문 불빛

game.text("밤의 오두막", 400, 24, size=40, color="#ffd685", align="center", bold=True)
`,
  },
  {
    lang: "python",
    name: "거북이: 별과 꽃",
    about: "import turtle 로 거북이가 선을 그으며 그림 그리기",
    code: `# 거북이 그림: 거북이가 움직인 길에 선이 생겨요. 실행하면 그리는 모습이 보여요.
# 가운데가 (0, 0), 오른쪽이 x+, 위쪽이 y+ 예요.
import turtle

t = turtle.Turtle()
t.shape("turtle")
t.speed(8)                     # 1(느림) ~ 10(빠름), 0 이면 바로
turtle.bgcolor("#10142c")

# 꽃: 원 12개를 조금씩 돌려 가며
t.pensize(2)
for i in range(12):
    t.color("#ff8fb1" if i % 2 else "#ffd166")
    t.circle(70)
    t.left(30)

# 노란 별 (채우기)
t.penup()
t.goto(-330, 120)
t.pendown()
t.color("#ffd166", "#ffe08a")
t.begin_fill()
for i in range(5):
    t.forward(120)
    t.right(144)
t.end_fill()

# 글자
t.penup()
t.goto(0, -230)
t.color("white")
t.write("거북이가 그렸어요", align="center", font=("Arial", 24, "bold"))
t.hideturtle()
`,
  },
  {
    lang: "python",
    name: "거북이 게임: 키보드로 그리기",
    about: "onkey 와 onscreenclick 으로 거북이를 움직이며 그림 그리기",
    code: `# 화살표 키로 거북이를 움직여 그림을 그려요. 화면을 누르면 그 자리로 가요.
# 스페이스: 펜 들기/내리기, c: 색 바꾸기, x: 지우기
import turtle

screen = turtle.Screen()
screen.bgcolor("#fdf6e3")
t = turtle.Turtle()
t.shape("turtle")
t.speed(0)
t.pensize(4)
colors = ["#e63946", "#2a9d8f", "#457b9d", "#f4a261", "#6a4c93"]
n = 0

def up():
    t.setheading(90)
    t.forward(20)

def down():
    t.setheading(270)
    t.forward(20)

def left():
    t.setheading(180)
    t.forward(20)

def right():
    t.setheading(0)
    t.forward(20)

def pen():
    if t.isdown():
        t.penup()
    else:
        t.pendown()

def next_color():
    global n
    n += 1
    t.color(colors[n % len(colors)])

def go(x, y):
    t.goto(x, y)

t.color(colors[0])
screen.onkey(up, "Up")
screen.onkey(down, "Down")
screen.onkey(left, "Left")
screen.onkey(right, "Right")
screen.onkey(pen, "space")
screen.onkey(next_color, "c")
screen.onkey(t.clear, "x")
screen.onscreenclick(go)
screen.listen()
turtle.done()
`,
  },
  {
    lang: "python",
    name: "게임: 움직이는 공",
    about: "update·draw 게임 반복, 방향키·화면 버튼·터치",
    code: `# 게임의 첫걸음: 방향키(또는 화면 버튼)로 공을 움직이고, 화면을 톡 누르면 그쪽으로 가요.
# update(dt) 는 1초에 약 60번 불려서 움직임을 계산하고, draw() 는 그 다음에 화면을 그려요.
import game

game.touch_controls(True)   # 아이패드 화면에 ◀▲▼▶ A B 버튼

x, y = 480, 270             # 공의 자리
target = None               # 톡 누른 자리
trail = []                  # 지나온 자리 (꼬리)

def update(dt):
    global x, y, target
    speed = 320                       # 1초에 움직이는 거리
    if game.key("left"):
        x -= speed * dt
        target = None
    if game.key("right"):
        x += speed * dt
        target = None
    if game.key("up"):
        y -= speed * dt
        target = None
    if game.key("down"):
        y += speed * dt
        target = None

    tap = game.tapped()
    if tap:
        target = tap
        game.sound("click")
    if target:
        x = game.lerp(x, target[0], 0.12)   # 목표 쪽으로 조금씩
        y = game.lerp(y, target[1], 0.12)

    x = game.clamp(x, 30, game.WIDTH - 30)  # 화면 밖으로 못 나가게
    y = game.clamp(y, 30, game.HEIGHT - 30)
    trail.append((x, y))
    del trail[:-20]                          # 꼬리는 20개까지만

def draw():
    game.clear("#0c0e26")
    for i, (tx, ty) in enumerate(trail):
        game.circle(tx, ty, 6 + i, (255, 214, 133, i / 60))
    game.circle(x, y, 30, "gold")
    game.text("방향키나 화면 버튼으로 움직이고, 화면을 톡 눌러 보세요", 20, 20, size=22, color="#ece6da")
`,
  },
  {
    lang: "python",
    name: "게임: 별 피하기",
    about: "떨어지는 별 피하기, 점수, 소리, 다시 하기",
    code: `# 별 피하기: ◀ ▶ (화면 버튼, 손가락으로 끌기도 돼요)로 움직여 떨어지는 별을 피해요.
import game
import math
import random

game.screen(540, 760)       # 세로로 긴 그림판
game.touch_controls(True)

# 글자로 그린 우주선 그림 (글자마다 색을 정해요, '.' 은 투명)
game.pixel_art("ship", [
    "...Y...",
    "..YYY..",
    ".YYOYY.",
    "YYYYYYY",
    "Y.R.R.Y",
], {"Y": "#ffd685", "O": "#8cdcff", "R": "#ff7a45"}, pixel=6)

player_x = 270
stars = []                  # 별 하나 = [x, y, 떨어지는 속도, 크기]
score = 0
best = 0
alive = True
next_star = 0               # 다음 별이 나올 때까지 남은 시간

def reset():
    global player_x, score, alive, next_star
    player_x, score, alive, next_star = 270, 0, True, 0
    stars.clear()

def star_points(x, y, r, turn):
    points = []
    for i in range(10):
        a = math.radians(turn + i * 36 - 90)
        rr = r if i % 2 == 0 else r * 0.45
        points.append((x + math.cos(a) * rr, y + math.sin(a) * rr))
    return points

def update(dt):
    global player_x, score, best, alive, next_star
    if not alive:
        if game.key_pressed("space") or game.tapped():
            reset()
        return

    if game.key("left"):
        player_x -= 420 * dt
    if game.key("right"):
        player_x += 420 * dt
    finger = game.pointer()
    if game.pointer_down() and finger:
        player_x = game.lerp(player_x, finger[0], 0.25)
    player_x = game.clamp(player_x, 25, game.WIDTH - 25)

    next_star -= dt
    if next_star <= 0:
        next_star = max(0.15, 0.6 - score / 400)     # 점수가 오를수록 자주
        stars.append([random.uniform(15, game.WIDTH - 15), -20,
                      random.uniform(180, 320) + score * 2, random.uniform(8, 16)])
    for s in stars:
        s[1] += s[2] * dt
        if game.circles_touch(s[0], s[1], s[3], player_x, 690, 16):
            alive = False
            best = max(best, int(score))
            game.sound("boom")
    stars[:] = [s for s in stars if s[1] < game.HEIGHT + 30]

    before = int(score)
    score += dt * 10
    if int(score) // 50 > before // 50:
        game.sound("powerup")          # 50점마다

def draw():
    game.clear("#03020a")
    for i in range(40):                # 흐르는 배경 별
        sy = (i * 53 + game.time() * 25 * (1 + i % 3)) % game.HEIGHT
        game.circle((i * 97) % game.WIDTH, sy, 1 + i % 2, (255, 255, 255, 0.35))
    for x, y, speed, r in stars:
        game.polygon(star_points(x, y, r, y), "#ffd685")
    game.image("ship", player_x, 690)
    game.text(f"점수 {int(score)}", 20, 20, size=28, color="#ffe9c4", bold=True)
    game.text(f"최고 {best}", game.WIDTH - 20, 26, size=20, color="#b9b2d6", align="right")
    if not alive:
        game.rect(50, 300, game.WIDTH - 100, 150, (12, 14, 38, 0.92), round=18)
        game.text("부딪혔어요!", game.WIDTH / 2, 328, size=40, color="#ffd685", align="center", bold=True)
        game.text("스페이스 또는 화면을 톡 → 다시 하기", game.WIDTH / 2, 392, size=22, color="#ece6da", align="center")
`,
  },
  {
    lang: "python",
    name: "게임: 빛과 어둠",
    about: "등불이 비추는 곳만 보여요. 어둠 속 불씨 다섯 개 모으기",
    code: `# 빛과 어둠: 등불이 비추는 곳만 보여요. 방향키·화면 버튼·손가락으로 움직여 불씨 다섯 개를 모아요.
import game
import math
import random

game.touch_controls(True)
random.seed(7)               # 매번 같은 지도

rocks = [(random.uniform(60, 860), random.uniform(60, 440), random.uniform(40, 120), random.uniform(20, 80))
         for _ in range(12)]
embers = [[random.uniform(40, 920), random.uniform(40, 500)] for _ in range(5)]
x, y = 480, 270
found = 0
light = 110                  # 등불이 비추는 반지름
dark = 0.95                  # 어둠의 짙기 (1 = 깜깜)

def update(dt):
    global x, y, found, light, dark
    speed = 220
    if game.key("left"):
        x -= speed * dt
    if game.key("right"):
        x += speed * dt
    if game.key("up"):
        y -= speed * dt
    if game.key("down"):
        y += speed * dt
    finger = game.pointer()
    if game.pointer_down() and finger:
        x = game.lerp(x, finger[0], 0.08)
        y = game.lerp(y, finger[1], 0.08)
    x = game.clamp(x, 12, game.WIDTH - 12)
    y = game.clamp(y, 12, game.HEIGHT - 12)

    for e in embers[:]:
        if game.distance(x, y, e[0], e[1]) < 28:
            embers.remove(e)
            found += 1
            light += 30
            game.sound("coin")
            if found == 5:
                game.sound("powerup")
    if found == 5:
        dark = game.lerp(dark, 0.25, 0.02)   # 다 모으면 세상이 천천히 밝아져요

def draw():
    t = game.time()
    game.clear("#121634")
    for gx in range(0, game.WIDTH, 48):
        game.line(gx, 0, gx, game.HEIGHT, (255, 255, 255, 0.04), 1)
    for rock in rocks:
        game.rect(*rock, "#2a2747", round=10)
    for ex, ey in embers:
        flicker = 1 + 0.25 * math.sin(t * 9 + ex)
        game.circle(ex, ey, 10 * flicker, "#ff9a3c")
        game.circle(ex, ey, 4, "#fff3d6")
    game.circle(x, y, 11, "#ffe9c4")

    lights = [(x, y, light + 6 * math.sin(t * 7))]       # 흔들리는 등불
    lights += [(ex, ey, 36, 0.9) for ex, ey in embers]    # 불씨도 조금 빛나요
    game.darkness(dark, lights)

    game.text(f"불씨 {found} / 5", 20, 18, size=26, color="#ffd685", bold=True)
    if found == 5:
        game.text("모두 모았어요! 세상이 밝아져요", game.WIDTH / 2, 240, size=34, color="#ffe9c4",
                  align="center", bold=True)
`,
  },
  {
    lang: "python",
    name: "게임: 점프 모험",
    about: "장면·타일맵·중력·적·카메라·체력바가 다 들어간 플랫폼 게임",
    code: `# 점프 모험: 장면·타일맵·물리·카메라·적·UI 를 모두 써 보는 플랫폼 게임.
# ◀ ▶ 로 걷고 space(A 버튼)로 점프. 적은 위에서 밟으면 사라져요. 깃발까지 가면 끝!
import game

game.screen(960, 540)
game.touch_controls(True, buttons=["A"])

game.pixel_art("hero", [
    "..RRRR..",
    ".RRRRRR.",
    ".SSWSWS.",
    ".SSSSSS.",
    "..BBBB..",
    ".BBBBBB.",
    ".B.BB.B.",
    ".K....K.",
], {"R": "#e5484d", "S": "#ffd3a8", "W": "#222", "B": "#3e63dd", "K": "#5a3a1a"}, pixel=5)
game.pixel_art("slime", [
    "..GGGG..",
    ".GGGGGG.",
    "GGWGGWGG",
    "GGGGGGGG",
    ".GGGGGG.",
], {"G": "#46a758", "W": "white"}, pixel=5)
game.pixel_art("brick", [
    "OOOOOOOO",
    "OooOOOoO",
    "OOOOOOOO",
    "OOoOOooO",
], {"O": "#8d5a3b", "o": "#6e4429"}, pixel=6)

LEVEL = [
    "............................................................",
    "............................................................",
    "............................................................",
    "..................C.C.....................C.C.C.............",
    "................######..............C.....#####.............",
    "..........C.C...............C.C....---...............C...F..",
    "........#####.............#####..........E.........-----.F..",
    "...C.................E........................######.....F..",
    ".P......M...........####........E.....######...........####.",
    "######.......####...........#######.................#######.",
    "######~~~~~~~####~~~~~~~~~~~#######~~~~~~~~~~~~~~~~~########",
    "######~~~~~~~####~~~~~~~~~~~#######~~~~~~~~~~~~~~~~~########",
]


class Hero(game.Actor):
    def update(self, dt):
        if game.talking():
            self.vx = 0
            return
        move = (game.key("right") or game.key("d")) - (game.key("left") or game.key("a"))
        self.vx = move * 260
        if move:
            self.flip = move < 0
        if game.key_pressed("space") and self.on_ground:
            self.vy = -700
            game.sound("jump")
        if not game.key("space") and self.vy < -200:   # 짧게 누르면 낮게 점프
            self.vy = -200
        self.hurt = max(0, self.hurt - dt)
        self.alpha = 0.4 if self.hurt and int(self.hurt * 12) % 2 else 1


class Slime(game.Actor):
    def update(self, dt):
        if self.on_wall:
            self.dir = -self.on_wall
        ahead = self.x + self.dir * (self.w / 2 + 2)
        if self.on_ground and not game.world.solid_at(ahead, self.bottom + 4):
            self.dir = -self.dir                # 낭떠러지에서 돌아서요
        self.vx = self.dir * 70
        self.flip = self.dir > 0


class Play(game.Scene):
    def start(self):
        w = self.world
        w.gravity = 1500
        w.background = "#7ec8ff"
        self.level = game.Tilemap(LEVEL, size=45, tiles={"#": "brick", "~": "#2a6fdb", "-": "#c8a165"},
                                  solid="#", oneway="-")
        (px, py), = self.level.find("P")
        self.hero = Hero(px, py, 34, 40, image="hero", body="dynamic", tag="hero")
        self.hero.hurt = 0
        self.hp = 3
        self.coins = 0
        for x, y in self.level.find("C"):
            game.Actor(x, y, r=11, color="gold", tag="coin", sensor=True)
        for x, y in self.level.find("E"):
            s = Slime(x, y, 36, 26, image="slime", body="dynamic", tag="enemy")
            s.dir = -1
        mx, my = self.level.find("M")[0]
        self.lift = game.Actor(mx, my, 110, 18, color="#c8a165", body="kinematic", oneway=True)
        self.lift.home = mx
        self.goal = [game.Actor(x, y, 8, 45, color="white", tag="goal", sensor=True) for x, y in self.level.find("F")]
        w.camera.follow(self.hero, speed=0.12, offset=(120, 0))
        w.on_collide("hero", "coin", self.take_coin)
        w.on_collide("hero", "enemy", self.touch_enemy)
        w.on_collide("hero", "goal", lambda h, g: game.go(Clear(self.coins)))
        game.say(["불씨 마을까지 가야 해!", "◀ ▶ 로 걷고, space 나 A 로 점프해요."], name="모험가")

    def take_coin(self, hero, coin):
        coin.remove()
        self.coins += 1
        game.sound("coin")
        game.burst(coin.x, coin.y, 14, ["gold", "white"], speed=160, life=0.4, size=3)

    def touch_enemy(self, hero, enemy):
        if hero.vy > 0 and hero.bottom < enemy.y:      # 위에서 밟았어요
            enemy.remove()
            hero.vy = -450
            game.sound("hit")
            game.burst(enemy.x, enemy.y, 18, "#46a758", speed=200, life=0.5)
        elif not hero.hurt:
            self.hp -= 1
            hero.hurt = 1.2
            hero.vy, hero.vx = -380, (-300 if enemy.x > hero.x else 300)
            game.world.camera.shake(10, 0.3)
            game.sound("boom", 0.6)

    def update(self, dt):
        lift = self.lift
        lift.vx = 90 if lift.x < lift.home + 1 else lift.vx
        if lift.x > lift.home + 220:
            lift.vx = -90
        for e in self.world.get("enemy"):
            if e.top > self.level.height:
                e.remove()
        hero = self.hero
        if hero.top > self.level.height or self.hp <= 0:
            game.go(Over)

    def draw(self):
        game.clear("#7ec8ff")
        game.circle(820, 90, 50, "#fff3b0")
        self.world.draw()
        game.panel(16, 16, 250, 52)
        game.bar(32, 34, 140, 16, self.hp, 3, label=f"♥ {self.hp}")
        game.text(f"★ {self.coins}", 190, 26, 26, "gold", bold=True)


class Title(game.Scene):
    def draw(self):
        game.clear("#1d2b53")
        game.text("점프 모험", 480, 140, 72, "#ffd685", "center", True)
        game.text("동전을 모으고, 적을 밟고, 깃발까지!", 480, 240, 26, "white", "center")
        if game.button("시작하기", 380, 320, 200, 64, key="enter"):
            game.sound("powerup")
            game.go(Play)


class Over(game.Scene):
    def draw(self):
        game.clear("#2b0f17")
        game.text("다시 해 볼까요?", 480, 170, 56, "white", "center", True)
        if game.button("다시 하기", 380, 300, 200, 64, key="enter"):
            game.go(Play)


class Clear(game.Scene):
    def __init__(self, coins=0):
        self.coins = coins

    def start(self):
        game.sound("powerup")
        game.every(0.3, lambda: game.burst(game.WIDTH / 2, 200, 30, ["gold", "#ff7a59", "white"], speed=260))

    def draw(self):
        game.clear("#10301f")
        self.world.draw()
        game.text("도착!", 480, 150, 72, "#ffd685", "center", True)
        game.text(f"모은 동전 {self.coins}개", 480, 250, 30, "white", "center")
        if game.button("처음으로", 380, 330, 200, 64, key="enter"):
            game.go(Title)


game.run(Title)
`,
  },
  {
    lang: "python",
    name: "게임: 숲 속 마을",
    about: "위에서 보는 RPG: 조이스틱으로 걷고, 마을 사람과 대화하고, 버섯 모으기",
    code: `# 숲 속 마을: 위에서 내려다보는 RPG 맛보기. 조이스틱(손가락)이나 방향키로 걷고,
# 마을 사람 옆에서 space 나 [말하기] 를 누르면 대화해요. 버섯 세 개를 찾아다 주세요.
import game

game.screen(960, 540)

MAP = [
    "TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT",
    "T......T.........~~~~~.......T",
    "T.HHH..T....m....~~~~~...m...T",
    "T.HHH..........,,~~~~~.......T",
    "T..D...TTT....,,,,,,,,,,.....T",
    "T,,,,,,,,,,,,,,,,.....,,.....T",
    "T......T.....,,..N....,,.TTT.T",
    "T..A...T.....,,.......,,.....T",
    "TTT....TTTTT.,,.TTTT..,,..m..T",
    "T............,,.......,,.....T",
    "T....P.......,,,,,,,,,,,.....T",
    "TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT",
]
game.pixel_art("tree", [
    "...GG...",
    "..GGGG..",
    ".GGgGGG.",
    "GGGGGgGG",
    ".GgGGGG.",
    "...bb...",
    "...bb...",
], {"G": "#2f7d32", "g": "#4caf50", "b": "#6d4c41"}, pixel=6)

level = game.Tilemap(MAP, size=48, tiles={
    "T": "tree", "~": "#3a86c8", "H": "#a1665e", ",": "#c9b27c", ".": "#7cb860", "D": "#5d4037",
}, solid="T~H")
world = game.world
world.background = "#7cb860"

(px, py), = level.find("P", replace=".")
hero = game.Actor(px, py, 26, 26, color="#ffcf5a", body="dynamic", tag="hero")
hero.face = 1

people = []
for ch, name, color, lines in [
    ("N", "할머니", "#d97cff", ["숲에서 버섯 세 개만 따다 줄래?", "빨간 점이 있는 버섯이야."]),
    ("A", "대장장이", "#ff8a65", ["불씨 마을 사람들은 모두 불을 지켜.", "숲 오른쪽에 버섯이 많대."]),
]:
    (x, y), = level.find(ch, replace=".")
    p = game.Actor(x, y, 30, 30, color=color, body="static", tag="person")
    p.name, p.lines = name, lines
    people.append(p)

for x, y in level.find("m", replace="."):
    game.Actor(x, y, r=10, color="#e5484d", tag="mushroom", sensor=True)

bag = 0
done = False
world.camera.follow(hero, speed=0.15)
world.camera.zoom = 1.25


@game.on_collide("hero", "mushroom")
def pick(h, m):
    global bag
    m.remove()
    bag += 1
    game.sound("coin")
    game.burst(m.x, m.y, 12, ["#e5484d", "white"], speed=120, life=0.4, size=3)


def near_person():
    for p in people:
        if hero.distance_to(p) < 60:
            return p
    return None


def talk(p):
    global done, bag
    if p.name == "할머니" and bag >= 3 and not done:
        done = True
        game.say(["고마워! 오늘 저녁은 버섯 수프야.", "(퀘스트 완료!)"], name=p.name)
        game.sound("powerup")
    elif done and p.name == "할머니":
        game.say("수프가 아주 맛있게 끓고 있어.", name=p.name)
    else:
        game.say(p.lines, name=p.name)


def update(dt):
    if game.talking():
        hero.vx = hero.vy = 0
        return
    jx, jy = game.joystick()
    hero.vx, hero.vy = jx * 200, jy * 200
    p = near_person()
    if p and game.key_pressed("space"):
        talk(p)


def draw():
    game.clear(world.background)
    world.draw()
    with world.camera:                     # 세계 자리로 그리기: 사람 이름표
        for p in people:
            game.text(p.name, p.x, p.top - 22, 16, "white", "center", True)
    game.panel(16, 16, 230, 52)
    game.text(f"버섯 {bag} / 3" + ("  ✔" if done else ""), 32, 28, 24, "#ffd685", bold=True)
    p = near_person()
    if p and not game.talking():
        if game.button("말하기", game.WIDTH - 196, game.HEIGHT - 96, 170, 64, key=None):
            talk(p)
`,
  },
  {
    lang: "python",
    name: "물리 놀이터",
    about: "톡 누르면 상자와 공이 떨어져서 쌓이고 튕겨요",
    code: `# 물리 놀이터: 화면을 톡 누르면 상자나 공이 떨어져요. 무게(mass)와 튕김(bounce)이 다른 물체들이 서로 밀고 쌓여요.
import game
import random

game.screen(960, 540)
world = game.world
world.gravity = 900
world.bounds = True                      # 화면 테두리가 벽
world.background = "#14182b"

game.Actor(480, 520, 960, 40, color="#3b4261", body="static")                 # 바닥
game.Actor(300, 380, 220, 16, color="#5b6aa0", body="static", angle=0)        # 선반
ramp = game.Actor(700, 300, 160, 16, color="#8fa8ff", body="kinematic")       # 왔다 갔다 하는 발판
ramp.vx = 120
kind = "box"
COLORS = ["#ff7a59", "#ffd685", "#7ee0a1", "#7cc7ff", "#d99bff"]


def drop(x, y):
    color = random.choice(COLORS)
    if kind == "box":
        s = random.randint(24, 56)
        game.Actor(x, y, s, s, color=color, body="dynamic", mass=s * s / 900, friction=0.6, tag="thing")
    else:
        r = random.randint(10, 26)
        game.Actor(x, y, r=r, color=color, body="dynamic", bounce=0.75, mass=r * r / 300, tag="thing")
    game.sound("click", 0.4)


for i in range(6):
    drop(200 + i * 90, 100)


def update(dt):
    global kind
    if ramp.right > 900 or ramp.left < 540:
        ramp.vx = -ramp.vx
    t = game.tapped()
    if t and t[1] > 90:                  # 위쪽 버튼 줄은 빼고
        drop(*t)
    if game.key_pressed("space"):
        drop(random.uniform(100, 860), 120)
    for a in world.get("thing"):
        if a.vy > 600 and a.on_ground:
            game.burst(a.x, a.bottom, 6, "white", speed=80, life=0.25, size=2, angle=-90, spread=120)


def draw():
    global kind
    game.clear(world.background)
    world.draw()
    if game.button("상자" if kind == "box" else "공", 20, 16, 120, 56):
        kind = "ball" if kind == "box" else "box"
    if game.button("모두 지우기", 156, 16, 180, 56):
        for a in world.get("thing"):
            a.remove()
    game.text(f"물체 {world.count('thing')}개 · 톡 누르거나 space", 940, 34, 20, "#aab4d4", "right")
`,
  },
  {
    lang: "python",
    name: "AI: 물어보기",
    about: "내 열쇠로 AI 와 대화하기 (서랍 → AI 연결 먼저)",
    code: `# AI 와 이야기하기. 먼저 서랍(☰) → [AI 연결] 에서 회사를 고르고 열쇠(API 키)를 넣어 주세요.
# 열쇠는 이 기기에만 저장되고 코드에는 보이지 않아요. 쓴 만큼 그 회사에 요금이 나가요.
import ai

if not ai.ready():
    print("아직 AI 가 연결되지 않았어요.")
    print("서랍(☰) → [AI 연결] 에서 열쇠를 넣은 뒤 다시 실행해 보세요.")
else:
    teacher = ai.chat(
        "너는 코딩을 막 배우는 친구를 돕는 다정한 선생님이야. 한국어로 세 문장 안으로 대답해.",
        effort="low",          # Claude 에서 빨리 대답하게 (깊이 생각하려면 "high")
    )
    print("궁금한 걸 물어보세요. 빈 칸으로 보내면 끝나요.")
    while True:
        question = input("나: ")
        if not question.strip():
            break
        print("AI:", teacher.ask(question))   # 앞의 대화를 기억해요
    print(f"대화를 {len(teacher.history) // 2}번 했어요.")
`,
  },
  {
    lang: "python",
    name: "게임: AI 마을 사람",
    about: "마을 사람의 대답을 AI 가 그때그때 지어내요 (ai.ask_later)",
    code: `# AI 마을 사람: 루미의 대답을 AI 가 그때그때 지어내요. 먼저 서랍(☰) → [AI 연결] 에서 열쇠를 넣어 주세요.
# 게임은 답을 기다리느라 멈추면 안 돼서 ai.ask_later 로 묻고, job.done 이 되면 보여 줘요.
import ai, game

game.screen(960, 540)
level = game.Tilemap([
    "TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT",
    "T............................T",
    "T..T.......,,,,,,,,,.....T...T",
    "T..........,.......,.........T",
    "T...P......,...N...,.........T",
    "T,,,,,,,,,,,.......,,,,,,,,,,T",
    "T..........,.......,.........T",
    "T..T.......,,,,,,,,,....~~~..T",
    "T.......................~~~..T",
    "T....T.......T...............T",
    "T..................T.........T",
    "TTTTTTTTTTTTTTTTTTTTTTTTTTTTTT",
], size=48, tiles={"T": "#2f7d32", ",": "#c9b27c", ".": "#7cb860", "~": "#3a86c8"}, solid="T~")
world = game.world
world.background = "#7cb860"
(px, py), = level.find("P", replace=".")
(nx, ny), = level.find("N", replace=".")
hero = game.Actor(px, py, 26, 26, color="#ffcf5a", body="dynamic")
lumi = game.Actor(nx, ny, 30, 30, color="#8ab4ff", body="static")
world.camera.follow(hero, speed=0.15)

# AI 에게 역할을 줘요. 대화는 mind.history 에 쌓여서 앞의 이야기를 기억해요.
mind = ai.chat(
    "너는 판타지 마을 '불씨 마을'에 사는 수다쟁이 여행자 '루미'야. "
    "플레이어에게 반말로 친근하게, 한두 문장으로만 대답해. 가끔 마을의 비밀을 살짝 흘려.",
    max_tokens=400, effort="low")
QUESTIONS = ["안녕!", "이 마을엔 뭐가 있어?", "비밀 하나만 알려 줘"]
job = None


def ask(question):
    global job
    if not ai.ready():
        game.say(["(AI 가 아직 연결되지 않았어요)",
                  "서랍(☰) → [AI 연결] 에서 열쇠를 넣고 다시 실행해 보세요."], name="루미")
        return
    job = mind.ask_later(question)


def update(dt):
    global job
    if job and job.done:                   # 답이 왔어요!
        game.say(job.text if job.ok else "(" + job.error + ")", name="루미")
        job = None
    if game.talking():
        hero.vx = hero.vy = 0
        return
    jx, jy = game.joystick()
    hero.vx, hero.vy = jx * 200, jy * 200


def draw():
    game.clear(world.background)
    world.draw()
    with world.camera:
        game.text("루미", lumi.x, lumi.top - 22, 16, "white", "center", True)
        if job:                            # 생각하는 중
            game.text("." * (1 + game.frame() // 15 % 3), lumi.x, lumi.top - 50, 28, "white", "center", True)
    near = hero.distance_to(lumi) < 90
    if near and not game.talking() and not job:
        for i, question in enumerate(QUESTIONS):
            if game.button(question, game.WIDTH - 316, game.HEIGHT - 84 - i * 72, 290, 60, key=None):
                ask(question)
    elif not near:
        game.text("루미에게 가까이 가 보세요", 20, 20, 20, "white", bold=True)
`,
  },
  {
    lang: "c",
    name: "C 첫 만남",
    about: "printf로 출력하고 scanf로 입력받기",
    code: `#include <stdio.h>

int main(void) {
    char name[20];
    int age;

    printf("이름이 뭐예요? ");
    scanf("%s", name);
    printf("몇 살이에요? ");
    scanf("%d", &age);

    printf("반가워요, %s님!\\n", name);
    printf("10년 뒤에는 %d살이 되겠네요.\\n", age + 10);
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 숫자 맞히기 게임",
    about: "rand()와 while 반복문",
    code: `#include <stdio.h>
#include <stdlib.h>
#include <time.h>

int main(void) {
    srand(time(NULL));
    int answer = rand() % 50 + 1;
    int guess = 0;
    int tries = 0;

    printf("1부터 50 사이의 숫자를 하나 골랐어요!\\n");
    while (guess != answer) {
        printf("숫자를 맞혀 보세요: ");
        scanf("%d", &guess);
        tries++;
        if (guess < answer) {
            printf("더 큰 숫자예요 ↑\\n");
        } else if (guess > answer) {
            printf("더 작은 숫자예요 ↓\\n");
        }
    }
    printf("정답! %d번 만에 맞혔어요.\\n", tries);
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 구구단",
    about: "이중 for 문",
    code: `#include <stdio.h>

int main(void) {
    for (int dan = 2; dan <= 9; dan++) {
        printf("[%d단] ", dan);
        for (int i = 1; i <= 9; i++) {
            printf("%2d ", dan * i);
        }
        printf("\\n");
    }
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 배열과 함수",
    about: "배열을 함수에 넘겨 평균과 최고점 구하기",
    code: `#include <stdio.h>

double average(int scores[], int n) {
    int sum = 0;
    for (int i = 0; i < n; i++) {
        sum += scores[i];
    }
    return (double)sum / n;
}

int best(int scores[], int n) {
    int max = scores[0];
    for (int i = 1; i < n; i++) {
        if (scores[i] > max) max = scores[i];
    }
    return max;
}

int main(void) {
    int scores[5] = {92, 78, 85, 96, 64};
    printf("평균: %.1f점\\n", average(scores, 5));
    printf("최고점: %d점\\n", best(scores, 5));
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 포인터 맛보기",
    about: "주소와 포인터로 두 값 바꾸기 (변수 탭도 보세요)",
    code: `#include <stdio.h>

void swap(int *a, int *b) {
    int temp = *a;
    *a = *b;
    *b = temp;
}

int main(void) {
    int x = 10;
    int y = 20;
    int *p = &x;

    printf("바꾸기 전: x = %d, y = %d\\n", x, y);
    swap(&x, &y);
    printf("바꾼 뒤:   x = %d, y = %d\\n", x, y);
    printf("p가 가리키는 값: %d\\n", *p);
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 일부러 틀린 코드",
    about: "C에서 자주 하는 실수 두 가지를 찾아보기",
    code: `#include <stdio.h>

// 이 코드에는 실수가 두 개 있어요.
// 실행해서 안내를 보고 하나씩 고쳐 보세요!

int main(void) {
    int scores[3] = {90, 85, 77};
    int sum;

    for (int i = 0; i <= 3; i++) {
        sum = sum + scores[i];
    }
    printf("합계: %d\\n", sum);
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 구조체로 성적표",
    about: "struct, typedef, qsort로 점수 순서 정하기",
    code: `#include <stdio.h>
#include <stdlib.h>

typedef struct {
    char name[20];
    int korean;
    int math;
} Student;

int total(Student s) {
    return s.korean + s.math;
}

// qsort가 쓸 비교 함수: 합계가 큰 학생이 앞으로
int byTotal(const void *a, const void *b) {
    return total(*(const Student *)b) - total(*(const Student *)a);
}

int main(void) {
    Student list[] = {
        {"민지", 88, 92},
        {"서준", 95, 71},
        {.name = "하윤", .korean = 79, .math = 98},
    };
    int n = sizeof(list) / sizeof(list[0]);

    qsort(list, n, sizeof(Student), byTotal);
    for (int i = 0; i < n; i++) {
        printf("%d등 %s: %d점\\n", i + 1, list[i].name, total(list[i]));
    }
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 연결 리스트",
    about: "malloc과 구조체 포인터로 줄 세우기",
    code: `#include <stdio.h>
#include <stdlib.h>

typedef struct Node {
    int value;
    struct Node *next;
} Node;

// 맨 앞에 새 칸을 붙여요
Node *push(Node *head, int value) {
    Node *n = (Node *)malloc(sizeof(Node));
    n->value = value;
    n->next = head;
    return n;
}

int main(void) {
    Node *head = NULL;
    int x;
    printf("숫자를 넣고, 다 넣었으면 [입력 끝]을 눌러요.\\n");
    while (scanf("%d", &x) == 1) {
        head = push(head, x);
    }

    printf("거꾸로: ");
    for (Node *p = head; p != NULL; p = p->next) {
        printf("%d ", p->value);
    }
    printf("\\n");

    while (head != NULL) {   // 다 쓴 메모리는 돌려줘요
        Node *next = head->next;
        free(head);
        head = next;
    }
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 파일에 저장하기",
    about: "fopen, fprintf, fscanf (변수 탭에서 파일을 볼 수 있어요)",
    code: `#include <stdio.h>

int main(void) {
    // 1. 파일에 쓰기
    FILE *fp = fopen("diary.txt", "a");
    char memo[50];
    printf("오늘의 한 줄: ");
    scanf(" %[^\\n]", memo);
    fprintf(fp, "%s\\n", memo);
    fclose(fp);

    // 2. 파일 읽기
    fp = fopen("diary.txt", "r");
    char line[50];
    int count = 0;
    printf("--- 지금까지 쓴 일기 ---\\n");
    while (fgets(line, sizeof(line), fp) != NULL) {
        count++;
        printf("%d. %s", count, line);
    }
    fclose(fp);
    return 0;
}
`,
  },
  {
    lang: "c",
    name: "C 게임: 움직이는 공",
    about: "#include \"game.h\" 로 파이썬과 같은 게임 명령 쓰기",
    code: `// 게임의 첫걸음 (C): 방향키(또는 화면 버튼)로 공을 움직이고, 화면을 톡 누르면 그쪽으로 가요.
// #include "game.h" 를 넣고 update(dt) 와 draw() 를 만들면, main 이 끝난 뒤 1초에 약 60번 불러요.
// 파이썬 예제 "게임: 움직이는 공" 과 같은 게임이에요. 두 코드를 나란히 비교해 보세요.
#include "game.h"

double x = 480, y = 270;          // 공의 자리
double tx, ty;                    // 톡 누른 자리
int has_target = 0;
double trail_x[20], trail_y[20];  // 지나온 자리 (꼬리)
int trail_n = 0;

void update(double dt) {
    double speed = 320;           // 1초에 움직이는 거리
    if (game_key("left"))  { x -= speed * dt; has_target = 0; }
    if (game_key("right")) { x += speed * dt; has_target = 0; }
    if (game_key("up"))    { y -= speed * dt; has_target = 0; }
    if (game_key("down"))  { y += speed * dt; has_target = 0; }

    if (game_tapped(&tx, &ty)) {  // 톡 누른 자리를 tx, ty 에 넣어 줘요
        has_target = 1;
        game_sound("click");
    }
    if (has_target) {
        x = game_lerp(x, tx, 0.12);   // 목표 쪽으로 조금씩
        y = game_lerp(y, ty, 0.12);
    }
    x = game_clamp(x, 30, game_width() - 30);   // 화면 밖으로 못 나가게
    y = game_clamp(y, 30, game_height() - 30);

    if (trail_n == 20) {          // 꼬리가 꽉 찼으면 한 칸씩 앞으로
        for (int i = 0; i < 19; i++) {
            trail_x[i] = trail_x[i + 1];
            trail_y[i] = trail_y[i + 1];
        }
        trail_n = 19;
    }
    trail_x[trail_n] = x;
    trail_y[trail_n] = y;
    trail_n++;
}

void draw(void) {
    game_clear("#0c0e26");
    for (int i = 0; i < trail_n; i++) {
        game_circle(trail_x[i], trail_y[i], 6 + i, game_rgba(255, 214, 133, i / 60.0));
    }
    game_circle(x, y, 30, "gold");
    game_text("방향키나 화면 버튼으로 움직이고, 화면을 톡 눌러 보세요", 20, 20, 22, "#ece6da");
}

int main(void) {
    game_touch_controls(1);       // 아이패드 화면에 ◀▲▼▶ A B 버튼
    return 0;
}
`,
  },
  {
    lang: "cpp",
    name: "C++ 인사하기",
    about: "cout으로 출력하고 cin으로 입력받기",
    code: `#include <iostream>
using namespace std;

int main() {
    char name[30];
    int age;

    cout << "이름이 뭐예요? ";
    cin >> name;
    cout << "몇 살이에요? ";
    cin >> age;

    cout << "반가워요, " << name << "님!" << endl;
    cout << "10년 뒤에는 " << age + 10 << "살이 되겠네요." << endl;
    return 0;
}
`,
  },
  {
    lang: "cpp",
    name: "C++ 평균 계산기",
    about: "while (cin >> x), fixed, setprecision, setw",
    code: `#include <iostream>
#include <iomanip>
using namespace std;

int main() {
    cout << "점수를 하나씩 입력하고, 다 넣었으면 [입력 끝]을 누르세요." << endl;

    double score, sum = 0;
    int count = 0;
    while (cin >> score) {
        count++;
        sum += score;
        cout << setw(2) << count << "번째: " << score << "점" << endl;
    }

    if (count == 0) {
        cout << "입력한 점수가 없어요." << endl;
        return 0;
    }
    cout << fixed << setprecision(1);
    cout << "평균: " << sum / count << "점 (" << count << "명)" << endl;
    return 0;
}
`,
  },
  {
    lang: "cpp",
    name: "C++ 할 일 목록",
    about: "string, vector, getline, 참조로 넘기기",
    code: `#include <iostream>
#include <string>
#include <vector>
using namespace std;

// 참조(&)로 받으면 복사하지 않고 원래 목록을 그대로 써요
void show(const vector<string> &todos) {
    cout << "--- 할 일 " << todos.size() << "개 ---" << endl;
    for (int i = 0; i < todos.size(); i++) {
        cout << i + 1 << ". " << todos[i] << endl;
    }
}

int main() {
    vector<string> todos;
    string line;

    cout << "할 일을 한 줄에 하나씩 쓰고, 다 쓰면 [입력 끝]을 누르세요." << endl;
    while (getline(cin, line)) {
        if (line.empty()) continue;
        todos.push_back(line);
    }

    show(todos);

    string longest = "";
    for (const string &t : todos) {
        if (t.size() > longest.size()) longest = t;
    }
    if (!todos.empty()) cout << "가장 긴 할 일: " << longest << endl;
    return 0;
}
`,
  },
  {
    lang: "cpp",
    name: "C++ 은행 계좌",
    about: "class, private, 생성자, 멤버 함수, const",
    code: `#include <iostream>
#include <string>
using namespace std;

class Account {
    string owner;   // private: 밖에서 바로 바꿀 수 없어요
    int balance;

public:
    Account(string name, int money = 0) : owner(name), balance(money) {}

    void deposit(int amount) {
        balance += amount;
        cout << amount << "원 넣었어요." << endl;
    }

    bool withdraw(int amount) {
        if (amount > balance) {
            cout << "잔액이 모자라요!" << endl;
            return false;
        }
        balance -= amount;
        cout << amount << "원 뺐어요." << endl;
        return true;
    }

    void print() const {
        cout << owner << "님의 잔액: " << balance << "원" << endl;
    }
};

int main() {
    Account acc("민지", 1000);
    acc.print();

    int money;
    cout << "얼마를 넣을까요? ";
    cin >> money;
    acc.deposit(money);

    cout << "얼마를 뺄까요? ";
    cin >> money;
    acc.withdraw(money);

    acc.print();
    // acc.balance = 999999;  ← 이 줄의 // 를 지우면 private라서 오류가 나요
    return 0;
}
`,
  },
  {
    lang: "cpp",
    name: "C++ 분수 계산기",
    about: "연산자 오버로딩: +, *, ==, cout << 분수",
    code: `#include <iostream>
using namespace std;

int gcd(int a, int b) { return b == 0 ? a : gcd(b, a % b); }

class Fraction {
    int num, den;   // 분자, 분모

public:
    Fraction(int n = 0, int d = 1) : num(n), den(d) {
        int g = gcd(num < 0 ? -num : num, den);
        num /= g;
        den /= g;
    }

    // 분수끼리 + 와 * 를 쓸 수 있게 해요
    Fraction operator+(const Fraction &o) const { return Fraction(num * o.den + o.num * den, den * o.den); }
    Fraction operator*(const Fraction &o) const { return Fraction(num * o.num, den * o.den); }
    bool operator==(const Fraction &o) const { return num == o.num && den == o.den; }

    // cout << 분수 로 출력할 수 있게 해요 (friend라서 private 멤버를 써요)
    friend ostream &operator<<(ostream &os, const Fraction &f) {
        if (f.den == 1) return os << f.num;
        return os << f.num << "/" << f.den;
    }
};

int main() {
    Fraction half(1, 2), third(1, 3);
    cout << half << " + " << third << " = " << half + third << endl;
    cout << half << " x " << third << " = " << half * third << endl;
    cout << "2/4 == 1/2 ? " << (Fraction(2, 4) == half ? "네" : "아니요") << endl;

    int a, b;
    cout << "분자와 분모를 입력하세요: ";
    cin >> a >> b;
    Fraction mine(a, b);
    cout << "약분하면 " << mine << ", 두 배는 " << mine + mine << endl;
    return 0;
}
`,
  },
  {
    lang: "cpp",
    name: "C++ 단어 세기",
    about: "map, vector, sort와 람다, 구조화 바인딩",
    code: `#include <iostream>
#include <string>
#include <vector>
#include <map>
#include <algorithm>
using namespace std;

int main() {
    cout << "문장을 입력하고, 다 쓰면 [입력 끝]을 누르세요." << endl;

    map<string, int> count;   // 단어 → 나온 횟수 (단어 순서로 정렬돼요)
    string word;
    while (cin >> word) {
        count[word]++;
    }

    cout << "--- 가나다순 ---" << endl;
    for (const auto &[w, n] : count) {
        cout << w << ": " << n << endl;
    }

    // 많이 나온 순서로 정렬하기
    vector<pair<string, int>> items(count.begin(), count.end());
    sort(items.begin(), items.end(), [](const pair<string, int> &a, const pair<string, int> &b) {
        return a.second > b.second;
    });

    if (!items.empty()) {
        cout << "가장 많이 나온 단어: " << items[0].first << " (" << items[0].second << "번)" << endl;
    }
    return 0;
}
`,
  },
  {
    lang: "cpp",
    name: "C++ 동물 농장",
    about: "상속, virtual, override, try/catch 예외",
    code: `#include <iostream>
#include <string>
#include <vector>
#include <stdexcept>
using namespace std;

// 부모 클래스: 모든 동물이 가진 것
class Animal {
protected:
    string name;
public:
    Animal(string n) : name(n) {}
    virtual ~Animal() {}
    virtual string sound() const = 0;   // 자식 클래스가 꼭 만들어야 해요
    void speak() const { cout << name << ": " << sound() << endl; }
};

// 자식 클래스들: 소리만 다르게 만들어요
class Dog : public Animal {
public:
    Dog(string n) : Animal(n) {}
    string sound() const override { return "멍멍"; }
};

class Cat : public Animal {
public:
    Cat(string n) : Animal(n) {}
    string sound() const override { return "야옹"; }
};

Animal *makeAnimal(const string &kind, const string &name) {
    if (kind == "개") return new Dog(name);
    if (kind == "고양이") return new Cat(name);
    throw invalid_argument("모르는 동물이에요: " + kind);
}

int main() {
    vector<Animal*> farm;
    cout << "'개 바둑이' 처럼 종류와 이름을 입력하고, 다 쓰면 [입력 끝]을 누르세요." << endl;

    string kind, name;
    while (cin >> kind >> name) {
        try {
            farm.push_back(makeAnimal(kind, name));
        } catch (const exception &e) {
            cout << "앗! " << e.what() << endl;
        }
    }

    cout << "--- 농장의 동물들 ---" << endl;
    for (Animal *a : farm) a->speak();   // 실제 동물의 sound()가 불려요
    for (Animal *a : farm) delete a;
    return 0;
}
`,
  },
  {
    lang: "cpp",
    name: "C++ 게임: 별 피하기",
    about: "game:: 게임 명령, vector, struct 로 만든 게임",
    code: `// 별 피하기 (C++): ◀ ▶ (화면 버튼, 손가락으로 끌기도 돼요)로 움직여 떨어지는 별을 피해요.
// 파이썬 예제 "게임: 별 피하기" 와 같은 게임이에요. 게임 명령은 game::circle 처럼 game:: 을 붙여요.
#include <cmath>
#include <string>
#include <vector>
#include "game.h"
using namespace std;

struct Star {
    double x, y, speed, r;
};

double player_x = 270;
vector<Star> stars;
double score = 0;
int best = 0;
bool alive = true;
double next_star = 0;   // 다음 별이 나올 때까지 남은 시간

// 글자로 그린 우주선 그림 (글자마다 색을 정해요, '.' 은 투명)
const char *ship[] = {
    "...Y...",
    "..YYY..",
    ".YYOYY.",
    "YYYYYYY",
    "Y.R.R.Y",
};

void reset_game() {
    player_x = 270;
    score = 0;
    alive = true;
    next_star = 0;
    stars.clear();
}

void draw_star(double x, double y, double r, double turn) {
    double xy[20];      // 점 10개 = 숫자 20개
    for (int i = 0; i < 10; i++) {
        double a = (turn + i * 36 - 90) * M_PI / 180;
        double rr = i % 2 == 0 ? r : r * 0.45;
        xy[i * 2] = x + cos(a) * rr;
        xy[i * 2 + 1] = y + sin(a) * rr;
    }
    game::polygon(xy, 10, "#ffd685");
}

void update(double dt) {
    if (!alive) {
        if (game::key_pressed("space") || game::tapped(nullptr, nullptr)) reset_game();
        return;
    }
    if (game::key("left")) player_x -= 420 * dt;
    if (game::key("right")) player_x += 420 * dt;
    double fx, fy;
    if (game::pointer_down() && game::pointer(&fx, &fy)) player_x = game::lerp(player_x, fx, 0.25);
    player_x = game::clamp(player_x, 25, game::width() - 25);

    next_star -= dt;
    if (next_star <= 0) {
        next_star = max(0.15, 0.6 - score / 400);   // 점수가 오를수록 자주
        stars.push_back({game::random(15, game::width() - 15), -20,
                         game::random(180, 320) + score * 2, game::random(8, 16)});
    }
    for (Star &s : stars) {
        s.y += s.speed * dt;
        if (game::circles_touch(s.x, s.y, s.r, player_x, 690, 16)) {
            alive = false;
            best = max(best, (int)score);
            game::sound("boom");
        }
    }
    vector<Star> kept;   // 화면 아래로 나간 별은 버려요
    for (const Star &s : stars) {
        if (s.y < game::height() + 30) kept.push_back(s);
    }
    stars = kept;

    int before = (int)score;
    score += dt * 10;
    if ((int)score / 50 > before / 50) game::sound("powerup");   // 50점마다
}

void draw() {
    game::clear("#03020a");
    for (int i = 0; i < 40; i++) {   // 흐르는 배경 별
        double sy = fmod(i * 53 + game::time() * 25 * (1 + i % 3), game::height());
        game::circle((i * 97) % game::width(), sy, 1 + i % 2, game::rgba(255, 255, 255, 0.35));
    }
    for (const Star &s : stars) draw_star(s.x, s.y, s.r, s.y);
    game::image("ship", player_x, 690);
    game::text("점수 " + to_string((int)score), 20, 20, 28, "#ffe9c4", "left", true);
    game::text("최고 " + to_string(best), game::width() - 20, 26, 20, "#b9b2d6", "right");
    if (!alive) {
        game::rect(50, 300, game::width() - 100, 150, game::rgba(12, 14, 38, 0.92), 0, 18);
        game::text("부딪혔어요!", game::width() / 2, 328, 40, "#ffd685", "center", true);
        game::text("스페이스 또는 화면을 톡 → 다시 하기", game::width() / 2, 392, 22, "#ece6da", "center");
    }
}

int main() {
    game::screen(540, 760);   // 세로로 긴 그림판
    game::touch_controls(true);
    game::pixel_art("ship", ship, 5, "Y=#ffd685 O=#8cdcff R=#ff7a45", 6);
}
`,
  },
];
