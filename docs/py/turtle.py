"""불씨 거북이 그림 (import turtle).

파이썬의 turtle 과 같은 이름으로 써요. 그림은 게임 탭에 한 줄씩 그려지는 모습으로 보여요.

    import turtle
    t = turtle.Turtle()
    t.color("orange")
    for i in range(5):
        t.forward(150)
        t.right(144)

거북이 세상의 가운데가 (0, 0) 이고, 오른쪽이 x+, 위쪽이 y+ 예요. 처음 방향은 오른쪽(0도)이고 left 는 왼쪽으로 돌아요.
코드는 끝까지 먼저 실행되고, 그 다음에 거북이가 움직이는 모습을 보여 줘요 (speed 로 빠르기, tracer(0) 이면 바로).
onkey / onscreenclick / ontimer 로 키·터치·시간에 반응하는 거북이 게임도 만들 수 있어요.
내부는 게임 엔진(import game)의 명령과 도화지(game.paper)를 써요.
"""
import math as _math

import game as _game

__all__ = [
    "Turtle", "Pen", "RawTurtle", "Screen", "Terminator", "TurtleGraphicsError",
    "forward", "fd", "backward", "bk", "back", "right", "rt", "left", "lt", "goto", "setpos", "setposition", "teleport",
    "setx", "sety", "setheading", "seth", "home", "circle", "dot", "stamp", "clearstamp", "clearstamps", "speed",
    "position", "pos", "xcor", "ycor", "heading", "towards", "distance",
    "penup", "pu", "up", "pendown", "pd", "down", "isdown", "pensize", "width", "pen",
    "color", "pencolor", "fillcolor", "filling", "begin_fill", "end_fill",
    "reset", "clear", "write", "showturtle", "st", "hideturtle", "ht", "isvisible", "shape", "shapesize", "turtlesize",
    "degrees", "radians",
    "bgcolor", "bgpic", "tracer", "update", "delay", "setup", "title", "colormode", "screensize",
    "window_width", "window_height", "clearscreen", "resetscreen", "turtles", "register_shape", "addshape", "getshapes",
    "onkey", "onkeypress", "onkeyrelease", "onscreenclick", "onclick", "ontimer", "listen", "mainloop", "done",
    "exitonclick", "bye", "textinput", "numinput", "getscreen", "getturtle", "getpen",
]

_SHAPES = {
    "classic": ((0, 0), (-5, -9), (0, -7), (5, -9)),
    "arrow": ((-10, 0), (10, 0), (0, 10)),
    "turtle": ((0, 16), (-2, 14), (-1, 10), (-4, 7), (-7, 9), (-9, 8), (-6, 5), (-7, 1), (-5, -3), (-8, -6),
               (-6, -8), (-4, -5), (0, -7), (4, -5), (6, -8), (8, -6), (5, -3), (7, 1), (6, 5), (9, 8), (7, 9),
               (4, 7), (1, 10), (2, 14)),
    "square": ((10, -10), (10, 10), (-10, 10), (-10, -10)),
    "triangle": ((10, -5.77), (0, 11.55), (-10, -5.77)),
    "circle": tuple((10 * _math.cos(_math.radians(a)), 10 * _math.sin(_math.radians(a))) for a in range(0, 360, 20)),
    "blank": (),
}
_SPEEDS = {"fastest": 0, "fast": 10, "normal": 6, "slow": 3, "slowest": 1}
_KEYS = {"Left": "left", "Right": "right", "Up": "up", "Down": "down", "space": "space", "Return": "enter",
         "Escape": "escape", "BackSpace": "backspace", "Tab": "tab"}
_PAPER = "거북이 도화지"


class TurtleGraphicsError(Exception):
    """거북이 명령을 잘못 썼을 때."""


class Terminator(Exception):
    pass


# =====================================================================
# 화면 (한 번 실행에 하나)
# =====================================================================

class _Screen:
    def __init__(self):
        self.bg = "white"
        self.colormode = 1.0
        self.tracer_n = 1
        self.turtles = []
        self.queue = []          # 아직 보여 주지 않은 움직임 (차례대로 보여 줘요)
        self.qpos = 0
        self.baked = []          # 도화지에 그린 것 [(거북이 번호, 명령)]
        self.to_bake = []
        self.live = []           # 채우기가 끝나기 전이라 아직 도화지에 못 그린 것 (채운 면이 선 아래로 가게)
        self.open_fills = 0
        self.rebuild = False
        self.paper_made = False
        self.keys = {}           # 키 → 함수 (누를 때)
        self.keys_up = {}
        self.clicks = []         # 함수(x, y)
        self.timers = []         # [시각, 함수]
        self.exit_on_click = False
        self.cur = None          # 지금 보여 주는 움직임과 진행 [움직임, 지난 시간]
        self.started = False
        self.next_id = 1

    # ---------- 기록 ----------
    def add(self, action):
        self.queue.append(action)

    # ---------- 보여 주기 (게임 프레임마다) ----------
    def play(self, dt):
        """dt 초 동안 움직임을 보여 줘요. 빠르기 0 이나 tracer(0) 은 바로 끝나요."""
        budget = dt
        q = self.queue
        while self.qpos < len(q):
            a = q[self.qpos]
            need = self._duration(a)
            done = self.cur[1] if self.cur is not None and self.cur[0] is a else 0.0
            if need - done > budget:
                self.cur = [a, done + budget]
                return
            budget -= need - done
            self.cur = None
            self.qpos += 1
            self._finish(a)
        if self.qpos:
            del q[:self.qpos]
            self.qpos = 0

    def _duration(self, a):
        kind = a[0]
        if kind not in ("move", "turn") or self.tracer_n == 0:
            return 0.0
        t = a[1]
        if t._speed == 0:
            return 0.0
        boost = max(1, self.tracer_n)
        if kind == "move":
            dist = _math.hypot(a[4] - a[2], a[5] - a[3])
            return dist / (t._speed * 110.0 * boost)
        return abs(a[3] - a[2]) / (t._speed * 240.0 * boost)

    def _finish(self, a):
        kind = a[0]
        if kind == "move":
            t = a[1]
            t._dx, t._dy = a[4], a[5]
            if a[6]:
                self._item(t, ["line", *self._sc(a[2], a[3]), *self._sc(a[4], a[5]), a[7], a[8]])
        elif kind == "turn":
            a[1]._dh = a[3]
        elif kind == "item":
            self._item(a[1], a[2])
        elif kind == "look":
            a[1]._look.update(a[2])
        elif kind == "fillstart":
            self.open_fills += 1
            slot = [a[1]._id, None]
            a[1]._fill_slot = slot
            self.live.append(slot)
        elif kind == "fillend":
            t = a[1]
            slot = getattr(t, "_fill_slot", None)
            if slot is not None:
                pts = [c for x, y in a[2] for c in self._sc(x, y)]
                if len(pts) >= 6:
                    slot[1] = ["poly", pts, a[3], 0]
                t._fill_slot = None
                self.open_fills = max(0, self.open_fills - 1)
                if self.open_fills == 0:
                    self.to_bake.extend((o, c) for o, c in self.live if c is not None)
                    self.live = []
        elif kind == "bg":
            self.bg = a[1]
        elif kind == "clear":
            owner = a[1]
            keep = (lambda o: False) if owner is None else (lambda o: o != owner)
            self.baked = [it for it in self.baked if keep(it[0])]
            self.to_bake = [it for it in self.to_bake if keep(it[0])]
            self.live = [it for it in self.live if keep(it[0]) or it[1] is None]
            self.rebuild = True
        elif kind == "call":
            a[1](*a[2])

    def _item(self, t, cmd):
        if self.open_fills:
            self.live.append([t._id, cmd])
        else:
            self.to_bake.append((t._id, cmd))

    def _sc(self, x, y):
        """거북이 자리 → 그림판 자리"""
        return [_game.WIDTH / 2 + x, _game.HEIGHT / 2 - y]

    def draw(self):
        if self.rebuild or not self.paper_made:
            self.baked.extend(self.to_bake)
            with _game.paper(_PAPER, clear=True):
                for _, c in self.baked:
                    _game._s.cmds.append(c)
            self.to_bake = []
            self.rebuild = False
            self.paper_made = True
        elif self.to_bake:
            with _game.paper(_PAPER):
                for _, c in self.to_bake:
                    _game._s.cmds.append(c)
            self.baked.extend(self.to_bake)
            self.to_bake = []
        _game.clear(self.bg)
        _game.image(_PAPER, 0, 0, _game.WIDTH, _game.HEIGHT, center=False)
        cmds = _game._s.cmds
        for slot in self.live:
            if slot[1] is not None:
                cmds.append(slot[1])
        cur = self.cur
        if cur is not None:     # 지금 움직이는 중인 선
            a, done = cur
            k = min(1.0, done / max(self._duration(a), 1e-9))
            if a[0] == "move":
                t = a[1]
                t._dx = a[2] + (a[4] - a[2]) * k
                t._dy = a[3] + (a[5] - a[3]) * k
                if a[6]:
                    cmds.append(["line", *self._sc(a[2], a[3]), *self._sc(t._dx, t._dy), a[7], a[8]])
            elif a[0] == "turn":
                a[1]._dh = a[2] + (a[3] - a[2]) * k
        for t in self.turtles:
            t._draw_shape()

    @property
    def busy(self):
        return self.qpos < len(self.queue)

    @property
    def waiting_for_events(self):
        return bool(self.keys or self.keys_up or self.clicks or self.timers or self.exit_on_click)

    def frame(self, dt, may_quit=True):
        """게임 프레임마다 (game_world 의 _step 이 불러요). may_quit: 거북이만 쓰는 프로그램이면 다 그린 뒤 끝내요"""
        s = _game._s
        for k in s.pressed:
            fn = self.keys.get(k)
            if fn is not None:
                fn()
        for k in s.released:
            fn = self.keys_up.get(k)
            if fn is not None:
                fn()
        for x, y in s.taps:
            tx, ty = x - _game.WIDTH / 2, _game.HEIGHT / 2 - y
            if self.exit_on_click:
                _game.quit()
            for fn in list(self.clicks):
                fn(tx, ty)
        if self.timers:
            now = s.time
            due = [tm for tm in self.timers if tm[0] <= now]
            if due:
                self.timers = [tm for tm in self.timers if tm[0] > now]
                for _, fn in sorted(due, key=lambda tm: tm[0]):
                    fn()
        self.play(dt)
        self.draw()
        if may_quit and not self.busy and not self.waiting_for_events and not self.to_bake:
            _game.quit()   # 다 그렸고 기다릴 것도 없으면 끝 (그림은 그대로 남아요)


def _screen():
    st = _game._s
    scr = getattr(st, "turtle", None)
    if scr is None:
        scr = _Screen()
        st.turtle = scr
    return scr


def _color_text(args, what):
    """'red', '#ff0000', (1, 0, 0) / (255, 0, 0) → CSS 색"""
    scr = _screen()
    if len(args) == 1:
        c = args[0]
    elif len(args) == 3:
        c = tuple(args)
    else:
        raise TurtleGraphicsError(f"{what} 색은 'red' 나 (r, g, b) 로 써요")
    if isinstance(c, str):
        return c
    if isinstance(c, (tuple, list)) and len(c) == 3:
        m = scr.colormode
        vals = []
        for v in c:
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= m:
                raise TurtleGraphicsError(f"색 숫자는 0 ~ {m:g} 사이예요 (colormode 가 {m:g}). 받은 값: {c!r}")
            vals.append(round(v * 255 / m))
        return "rgb({},{},{})".format(*vals)
    raise TurtleGraphicsError(f"{what} 색은 'red', '#ff0000', (1, 0, 0) 처럼 써요. 받은 값: {c!r}")


def _number(v, what):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise TypeError(f"{what}에는 숫자를 넣어요. 받은 값: {v!r}")
    return float(v)


# =====================================================================
# 거북이
# =====================================================================

class Turtle:
    """거북이 한 마리. t = turtle.Turtle()"""

    def __init__(self, shape="classic", visible=True):
        scr = _screen()
        self._scr = scr
        self._id = scr.next_id
        scr.next_id += 1
        scr.turtles.append(self)
        self._x = self._y = 0.0
        self._h = 0.0            # 방향 (도, 0 = 오른쪽, 왼쪽으로 돌면 커져요)
        self._down = True
        self._pencolor = "black"
        self._fillcolor = "black"
        self._width = 1.0
        self._speed = 3
        self._fill = None        # 채우는 중이면 점 목록
        self._degrees = 360.0
        self._stamps = {}
        # 화면에 보이는 모습 (움직임을 보여 주면서 바뀌어요)
        self._dx = self._dy = 0.0
        self._dh = 0.0
        self._look = {"visible": bool(visible), "shape": shape, "pen": "black", "fill": "black", "size": 1.0, "width": 1.0}
        self._fill_slot = None

    # ---------- 움직이기 ----------
    def _go_to(self, x, y):
        x0, y0 = self._x, self._y
        self._x, self._y = x, y
        self._scr.add(("move", self, x0, y0, x, y, self._down, self._pencolor, self._width))
        if self._fill is not None:
            self._fill.append((x, y))

    def _turn_to(self, h):
        h0 = self._h
        self._h = h
        if h != h0:
            self._scr.add(("turn", self, h0, h))

    def _angle(self, a):
        return _number(a, "각도") * 360.0 / self._degrees

    def forward(self, distance):
        """앞으로 distance 만큼 가요 (펜이 내려가 있으면 선을 그려요)."""
        d = _number(distance, "거리")
        r = _math.radians(self._h)
        self._go_to(self._x + d * _math.cos(r), self._y + d * _math.sin(r))

    fd = forward

    def backward(self, distance):
        self.forward(-_number(distance, "거리"))

    bk = back = backward

    def right(self, angle):
        """오른쪽으로 angle 도 돌아요."""
        self._turn_to(self._h - self._angle(angle))

    rt = right

    def left(self, angle):
        """왼쪽으로 angle 도 돌아요."""
        self._turn_to(self._h + self._angle(angle))

    lt = left

    def goto(self, x, y=None):
        """(x, y) 로 가요. goto((x, y)) 도 돼요."""
        if y is None:
            x, y = x
        self._go_to(_number(x, "x"), _number(y, "y"))

    setpos = setposition = goto

    def teleport(self, x=None, y=None, **_ignored):
        """선을 긋지 않고 바로 옮겨요."""
        down = self._down
        self._down = False
        self._go_to(self._x if x is None else _number(x, "x"), self._y if y is None else _number(y, "y"))
        self._down = down

    def setx(self, x):
        self._go_to(_number(x, "x"), self._y)

    def sety(self, y):
        self._go_to(self._x, _number(y, "y"))

    def setheading(self, to_angle):
        """방향을 정해요 (0 = 오른쪽, 90 = 위, 180 = 왼쪽, 270 = 아래)."""
        self._turn_to(self._angle(to_angle))

    seth = setheading

    def home(self):
        self._go_to(0.0, 0.0)
        self._turn_to(0.0)

    def circle(self, radius, extent=None, steps=None):
        """반지름 radius 인 원을 그려요 (가운데는 거북이 왼쪽). extent 를 주면 그 각도만큼만 (호)."""
        radius = _number(radius, "반지름")
        extent = 360.0 if extent is None else _number(extent, "각도")
        if steps is None:
            frac = abs(extent) / 360.0
            steps = 1 + int(min(11 + abs(radius) / 6.0, 59.0) * frac)
        steps = max(1, int(steps))
        w = extent / steps
        w2 = 0.5 * w
        length = 2.0 * radius * _math.sin(_math.radians(w2))
        if radius < 0:
            length, w, w2 = -length, -w, -w2
        self._turn_to(self._h + w2)
        for _ in range(steps):
            r = _math.radians(self._h)
            self._go_to(self._x + length * _math.cos(r), self._y + length * _math.sin(r))
            self._turn_to(self._h + w)
        self._turn_to(self._h - w2)

    def dot(self, size=None, *color):
        """지금 자리에 점(동그라미)을 찍어요. size 는 지름."""
        if size is not None and not isinstance(size, (int, float)):
            color = (size,) + color
            size = None
        d = max(self._width + 4, self._width * 2) if size is None else _number(size, "크기")
        c = _color_text(color, "점") if color else self._pencolor
        self._scr.add(("item", self, ["circle", *self._scr._sc(self._x, self._y), d / 2, c, 0]))

    def stamp(self):
        """지금 모습을 그 자리에 도장처럼 찍어요. 번호를 돌려줘요."""
        cmd = self._shape_cmd(self._x, self._y, self._h, self._look_now())
        sid = len(self._stamps) + 1
        if cmd is not None:
            self._scr.add(("item", self, cmd))
        self._stamps[sid] = cmd
        return sid

    def clearstamp(self, stampid):
        cmd = self._stamps.pop(stampid, None)
        if cmd is not None:
            scr = self._scr
            scr.add(("call", _remove_item, (scr, cmd)))

    def clearstamps(self, n=None):
        ids = sorted(self._stamps)
        if n is not None:
            ids = ids[:n] if n >= 0 else ids[n:]
        for sid in ids:
            self.clearstamp(sid)

    def speed(self, speed=None):
        """빠르기: 1(느림) ~ 10(빠름), 0 은 바로 (움직임을 보여 주지 않아요). 'fast', 'slow' 같은 말도 돼요."""
        if speed is None:
            return self._speed
        if isinstance(speed, str):
            if speed not in _SPEEDS:
                raise TurtleGraphicsError(f"빠르기는 {', '.join(_SPEEDS)} 중 하나나 0 ~ 10 이에요")
            speed = _SPEEDS[speed]
        speed = _number(speed, "빠르기")
        self._speed = int(round(speed)) if 0.5 <= speed <= 10.5 else 0
        return None

    # ---------- 알아보기 ----------
    def position(self):
        return _Vec(self._x, self._y)

    pos = position

    def xcor(self):
        return self._x

    def ycor(self):
        return self._y

    def heading(self):
        return (self._h % 360.0) * self._degrees / 360.0

    def towards(self, x, y=None):
        if y is None:
            x, y = (x._x, x._y) if isinstance(x, Turtle) else x
        a = _math.degrees(_math.atan2(y - self._y, x - self._x)) % 360.0
        return a * self._degrees / 360.0

    def distance(self, x, y=None):
        if y is None:
            x, y = (x._x, x._y) if isinstance(x, Turtle) else x
        return _math.hypot(x - self._x, y - self._y)

    def degrees(self, fullcircle=360.0):
        self._degrees = float(fullcircle)

    def radians(self):
        self._degrees = 2 * _math.pi

    # ---------- 펜 ----------
    def penup(self):
        """펜을 들어요 (움직여도 선을 긋지 않아요)."""
        self._down = False

    pu = up = penup

    def pendown(self):
        """펜을 내려요 (움직이면 선을 그어요)."""
        self._down = True

    pd = down = pendown

    def isdown(self):
        return self._down

    def pensize(self, width=None):
        """선 굵기."""
        if width is None:
            return self._width
        self._width = max(0.0, _number(width, "굵기"))
        self._look_change(width=self._width)
        return None

    width = pensize

    def pen(self, pen=None, **kw):
        kw.update(pen or {})
        if "pencolor" in kw:
            self.pencolor(kw["pencolor"])
        if "fillcolor" in kw:
            self.fillcolor(kw["fillcolor"])
        if "pensize" in kw:
            self.pensize(kw["pensize"])
        if "pendown" in kw:
            self._down = bool(kw["pendown"])
        if "speed" in kw:
            self.speed(kw["speed"])
        if "shown" in kw:
            (self.showturtle if kw["shown"] else self.hideturtle)()
        return {"shown": self._look["visible"], "pendown": self._down, "pencolor": self._pencolor,
                "fillcolor": self._fillcolor, "pensize": self._width, "speed": self._speed}

    def pencolor(self, *args):
        """선 색. pencolor('red'), pencolor('#ff8800'), pencolor(1, 0.5, 0)"""
        if not args:
            return self._pencolor
        self._pencolor = _color_text(args, "선")
        self._look_change(pen=self._pencolor)
        return None

    def fillcolor(self, *args):
        """채우는 색."""
        if not args:
            return self._fillcolor
        self._fillcolor = _color_text(args, "채우기")
        self._look_change(fill=self._fillcolor)
        return None

    def color(self, *args):
        """color('red') 는 선과 채우기를 같이, color('red', 'yellow') 는 선 색과 채우기 색."""
        if not args:
            return self._pencolor, self._fillcolor
        if len(args) == 2 and not all(isinstance(a, (int, float)) for a in args):
            self.pencolor(args[0])
            self.fillcolor(args[1])
        else:
            c = _color_text(args, "")
            self._pencolor = self._fillcolor = c
            self._look_change(pen=c, fill=c)
        return None

    def filling(self):
        return self._fill is not None

    def begin_fill(self):
        """채우기 시작. 움직인 길로 둘러싼 곳을 end_fill() 에서 채워요."""
        if self._fill is not None:
            self.end_fill()
        self._fill = [(self._x, self._y)]
        self._scr.add(("fillstart", self))

    def end_fill(self):
        """begin_fill() 부터 지나온 길 안을 fillcolor 로 채워요."""
        if self._fill is None:
            return
        pts, self._fill = self._fill, None
        self._scr.add(("fillend", self, pts, self._fillcolor))

    # ---------- 지우기 ----------
    def clear(self):
        """이 거북이가 그린 것을 지워요 (거북이는 그대로)."""
        self._scr.add(("clear", self._id))

    def reset(self):
        """그린 것을 지우고 처음 자리·모양으로."""
        self.clear()
        self._down = False
        self.home()
        self._down = True
        self._pencolor = self._fillcolor = "black"
        self._width = 1.0
        self._look_change(pen="black", fill="black", width=1.0)

    # ---------- 글자 ----------
    def write(self, arg, move=False, align="left", font=("Arial", 8, "normal")):
        """지금 자리에 글자를 써요. font=("Arial", 크기, "normal" 또는 "bold")"""
        if align not in ("left", "center", "right"):
            raise TurtleGraphicsError("align 은 'left', 'center', 'right' 중 하나예요")
        size = 8.0
        bold = False
        if isinstance(font, (tuple, list)) and len(font) >= 2:
            size = _number(font[1], "글자 크기")
            bold = len(font) >= 3 and "bold" in str(font[2])
        px = size * 4 / 3
        sx, sy = self._scr._sc(self._x, self._y)
        text = str(arg)
        self._scr.add(("item", self, ["text", text, sx, sy - px * 1.15, px, self._pencolor, align, bold, 0.0, -1]))
        if move and align == "left":
            self.teleport(self._x + len(text) * px * 0.6, self._y)

    # ---------- 모습 ----------
    def _look_change(self, **kw):
        self._scr.add(("look", self, kw))

    def _look_now(self):
        return {"visible": True, "shape": self._look["shape"], "pen": self._pencolor, "fill": self._fillcolor,
                "size": self._look["size"], "width": self._width}

    def showturtle(self):
        self._look_change(visible=True)

    st = showturtle

    def hideturtle(self):
        """거북이를 숨겨요 (그림만 보여요)."""
        self._look_change(visible=False)

    ht = hideturtle

    def isvisible(self):
        vis = self._look["visible"]
        for a in self._scr.queue:
            if a[0] == "look" and a[1] is self and "visible" in a[2]:
                vis = a[2]["visible"]
        return vis

    def shape(self, name=None):
        """모양: classic, arrow, turtle, circle, square, triangle"""
        if name is None:
            return self._look["shape"]
        if name not in _SHAPES:
            raise TurtleGraphicsError(f"모양은 {', '.join(_SHAPES)} 중 하나예요")
        self._look["shape"] = name  # 기록과 같이 바로 바꿔요 (stamp 가 쓰게)
        self._look_change(shape=name)
        return None

    def shapesize(self, stretch_wid=None, stretch_len=None, outline=None):
        if stretch_wid is None and stretch_len is None:
            return (self._look["size"],) * 2 + (1,)
        k = _number(stretch_wid if stretch_wid is not None else stretch_len, "크기")
        self._look["size"] = k
        self._look_change(size=k)
        return None

    turtlesize = shapesize

    def _shape_cmd(self, x, y, h, look):
        pts = _SHAPES.get(look["shape"]) or ()
        if not pts:
            return None
        k = look["size"]
        a = _math.radians(h - 90)
        ca, sa = _math.cos(a), _math.sin(a)
        flat = []
        for px, py in pts:
            rx = (px * ca - py * sa) * k + x
            ry = (px * sa + py * ca) * k + y
            flat.extend(self._scr._sc(rx, ry))
        return ["poly", flat, look["fill"], 0]

    def _draw_shape(self):
        look = self._look
        if not look["visible"]:
            return
        cmd = self._shape_cmd(self._dx, self._dy, self._dh, look)
        if cmd is None:
            return
        _game._s.cmds.append(cmd)
        if look["pen"] != look["fill"]:
            _game._s.cmds.append(["poly", cmd[1], look["pen"], max(1.0, min(3.0, look["width"]))])

    # ---------- 그 밖에 ----------
    def getscreen(self):
        return Screen()

    def getturtle(self):
        return self

    getpen = getturtle

    def onclick(self, fun, btn=1, add=None):
        Screen().onscreenclick(fun, btn, add)

    def clone(self):
        t = Turtle(self._look["shape"], self._look["visible"])
        t.teleport(self._x, self._y)
        t.setheading(self._h)
        t.pencolor(self._pencolor)
        t.fillcolor(self._fillcolor)
        t.pensize(self._width)
        t._speed = self._speed
        t._down = self._down
        return t

    def __repr__(self):
        return f"<거북이 {self._id}번 ({self._x:.1f}, {self._y:.1f}) 방향 {self.heading():.1f}>"


Pen = RawTurtle = Turtle


def _remove_item(scr, cmd):
    scr.baked = [it for it in scr.baked if it[1] is not cmd]
    scr.to_bake = [it for it in scr.to_bake if it[1] is not cmd]
    scr.rebuild = True


class _Vec(tuple):
    """거북이 자리 (x, y). 더하기·빼기가 돼요."""

    def __new__(cls, x, y):
        return tuple.__new__(cls, (x, y))

    def __add__(self, other):
        return _Vec(self[0] + other[0], self[1] + other[1])

    def __sub__(self, other):
        return _Vec(self[0] - other[0], self[1] - other[1])

    def __abs__(self):
        return _math.hypot(*self)

    def __repr__(self):
        return f"({self[0]:.2f},{self[1]:.2f})"


# =====================================================================
# 화면 명령 (Screen)
# =====================================================================

class _ScreenAPI:
    """turtle.Screen() 이 돌려주는 화면. bgcolor, tracer, onkey, ontimer …"""

    def bgcolor(self, *args):
        """배경색."""
        scr = _screen()
        if not args:
            return scr.bg
        scr.add(("bg", _color_text(args, "배경")))
        return None

    def bgpic(self, picname=None):
        return None

    def tracer(self, n=None, delay=None):
        """tracer(0): 움직임을 보여 주지 않고 바로 그려요 (update() 와 같이 써요). 숫자가 크면 더 빨라요."""
        scr = _screen()
        if n is None:
            return scr.tracer_n
        scr.add(("call", setattr, (scr, "tracer_n", max(0, int(n)))))
        return None

    def update(self):
        return None

    def delay(self, delay=None):
        return 0 if delay is None else None

    def setup(self, width=None, height=None, startx=None, starty=None):
        """그림판 크기 (거북이 세상의 크기)."""
        w = _game.WIDTH if width is None else width
        h = _game.HEIGHT if height is None else height
        if isinstance(w, float) and w <= 1:
            w = _game.WIDTH * w
        if isinstance(h, float) and h <= 1:
            h = _game.HEIGHT * h
        _game.screen(int(w), int(h))
        _screen().rebuild = True

    def screensize(self, canvwidth=None, canvheight=None, bg=None):
        if bg is not None:
            self.bgcolor(bg)
        if canvwidth is None and canvheight is None:
            return _game.WIDTH, _game.HEIGHT
        return None

    def title(self, titlestring):
        return None

    def colormode(self, cmode=None):
        """색 숫자의 범위: 1.0 (기본, 0~1) 또는 255 (0~255)."""
        scr = _screen()
        if cmode is None:
            return scr.colormode
        if cmode not in (1, 1.0, 255):
            raise TurtleGraphicsError("colormode 는 1.0 이나 255 예요")
        scr.colormode = 255 if cmode == 255 else 1.0
        return None

    def window_width(self):
        return _game.WIDTH

    def window_height(self):
        return _game.HEIGHT

    def turtles(self):
        return list(_screen().turtles)

    def register_shape(self, name, shape=None):
        if isinstance(shape, (tuple, list)) and len(shape) >= 3:
            _SHAPES[str(name)] = tuple((float(x), float(y)) for x, y in shape)

    addshape = register_shape

    def getshapes(self):
        return sorted(_SHAPES)

    def clearscreen(self):
        """모두 지우고 처음처럼."""
        scr = _screen()
        scr.add(("clear", None))
        scr.add(("bg", "white"))
        for t in scr.turtles:
            t.hideturtle()
        scr.turtles = []
        global _default
        _default = None

    clear = clearscreen

    def resetscreen(self):
        for t in _screen().turtles:
            t.reset()

    reset = resetscreen

    # ---------- 반응하기 ----------
    def onkey(self, fun, key):
        """그 키를 누르면 fun() 을 불러요. 예: onkey(jump, "space"), onkey(go_left, "Left")"""
        k = _KEYS.get(str(key), str(key).lower())
        scr = _screen()
        if fun is None:
            scr.keys.pop(k, None)
        else:
            scr.keys[k] = fun

    onkeypress = onkey

    def onkeyrelease(self, fun, key):
        k = _KEYS.get(str(key), str(key).lower())
        scr = _screen()
        if fun is None:
            scr.keys_up.pop(k, None)
        else:
            scr.keys_up[k] = fun

    def onscreenclick(self, fun, btn=1, add=None):
        """화면을 누르면 fun(x, y) 를 불러요 (거북이 세상의 자리)."""
        scr = _screen()
        if fun is None:
            scr.clicks = []
        elif add:
            scr.clicks.append(fun)
        else:
            scr.clicks = [fun]

    onclick = onscreenclick

    def ontimer(self, fun, t=0):
        """t 밀리초 뒤에 fun() 을 한 번 불러요 (다시 부르려면 fun 안에서 또 ontimer)."""
        scr = _screen()
        scr.timers.append([_game._s.time + max(0, _number(t, "시간")) / 1000.0, fun])

    def listen(self, xdummy=None, ydummy=None):
        return None

    def mainloop(self):
        """(그림은 코드가 끝난 뒤에 보여 줘요. 이 줄은 없어도 돼요)"""
        return None

    done = mainloop

    def exitonclick(self):
        """화면을 누르면 끝나요."""
        _screen().exit_on_click = True

    def bye(self):
        _game.quit()

    def textinput(self, title, prompt):
        return input(f"{prompt} ")

    def numinput(self, title, prompt, default=None, minval=None, maxval=None):
        while True:
            text = input(f"{prompt} ")
            try:
                v = float(text)
            except ValueError:
                print("숫자를 넣어 주세요")
                continue
            if (minval is not None and v < minval) or (maxval is not None and v > maxval):
                print(f"{minval} ~ {maxval} 사이로 넣어 주세요")
                continue
            return v


def Screen():
    """화면 (하나예요)."""
    return _SCREEN_API


_SCREEN_API = _ScreenAPI()
_default = None


def _pen():
    global _default
    scr = _screen()
    if _default is None or _default._scr is not scr:
        _default = Turtle()
    return _default


def getturtle():
    return _pen()


getpen = getturtle


def getscreen():
    return Screen()


def _make_turtle_function(name):
    def fn(*args, **kw):
        return getattr(_pen(), name)(*args, **kw)
    fn.__name__ = name
    fn.__doc__ = getattr(Turtle, name).__doc__
    return fn


def _make_screen_function(name):
    def fn(*args, **kw):
        return getattr(_SCREEN_API, name)(*args, **kw)
    fn.__name__ = name
    fn.__doc__ = getattr(_ScreenAPI, name).__doc__
    return fn


for _name in ("forward", "fd", "backward", "bk", "back", "right", "rt", "left", "lt", "goto", "setpos", "setposition",
              "teleport", "setx", "sety", "setheading", "seth", "home", "circle", "dot", "stamp", "clearstamp",
              "clearstamps", "speed", "position", "pos", "xcor", "ycor", "heading", "towards", "distance", "penup", "pu",
              "up", "pendown", "pd", "down", "isdown", "pensize", "width", "pen", "color", "pencolor", "fillcolor",
              "filling", "begin_fill", "end_fill", "reset", "clear", "write", "showturtle", "st", "hideturtle", "ht",
              "isvisible", "shape", "shapesize", "turtlesize", "degrees", "radians"):
    globals()[_name] = _make_turtle_function(_name)

for _name in ("bgcolor", "bgpic", "tracer", "update", "delay", "setup", "title", "colormode", "screensize",
              "window_width", "window_height", "turtles", "register_shape", "addshape", "getshapes", "clearscreen",
              "resetscreen", "onkey", "onkeypress", "onkeyrelease", "onscreenclick", "ontimer", "listen", "mainloop",
              "done", "exitonclick", "bye", "textinput", "numinput"):
    globals()[_name] = _make_screen_function(_name)

# turtle.onclick(fn) 은 화면 누르기 (기본 거북이 누르기 대신)
onclick = _make_screen_function("onscreenclick")
del _name


# ---------- 엔진 안쪽 ----------

def _in_use():
    """이번 실행에서 거북이를 썼는지 (runner 가 게임 반복을 시작할지 볼 때)."""
    return getattr(_game._s, "turtle", None) is not None
