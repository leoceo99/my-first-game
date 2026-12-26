"""불씨 게임 엔진 2단계 (N2): 장면·물체·물리·카메라·타일맵·파티클·타이머·UI.

이 파일은 따로 import 하지 않아요. 엔진을 켤 때 game.py 바로 뒤에 **같은 모듈(game)** 안에서 실행돼서,
rect(), image(), _s 같은 game.py 의 이름을 그대로 써요. 사용자는 전부 game.Actor, game.world 처럼 써요.
설계는 design/game-engine.md 의 "N2" 에 있어요.

물리는 게임용(아케이드식)이에요: 사각형·원, 중력, 벽·바닥 충돌, 튕김, 미끄러짐, 서로 밀기, 한쪽으로만 통과하는 발판.
물체가 돌면서 부딪히는 진짜 강체 물리(회전)는 아직 없어요.
"""
import json as _json
import random as _random
import inspect as _inspect
import sys as _sys

_STEP = 1 / 60           # 물리 한 걸음의 가장 긴 시간 (이보다 긴 프레임은 나눠서 계산)
_EPS = 0.01              # 딱 붙어 있는 것은 겹친 게 아니에요
_CELL = 64               # 가까운 물체만 찾으려고 나누는 칸 크기
_BODIES = (None, "dynamic", "static", "kinematic")
_BODY_HELP = "body 는 None(물리 없음), 'dynamic'(움직이고 부딪힘), 'static'(벽·바닥), 'kinematic'(움직이는 발판) 중 하나예요"


# 엔진 바탕(B4.1 한 벌): 브라우저(Pyodide) 안에서는 물리를 JS 바탕(docs/js/engine-core/physics.js)이 해요.
# 보통 파이썬(시험)에는 바탕이 없어서 아래 파이썬 물리로 돌아요 — 둘은 마지막 자리까지 같은 값을 내요
# (tests/apps/dev/core-physics.test.mjs). 바탕 시험 5·6번이 통과하기 전엔 파이썬 물리를 지우지 않아요.
try:
    from _bulssi_core import World as _CoreWorld   # 일꾼(worker.js)이 등록해요
except ImportError:
    _CoreWorld = None
_BODY_NUM = {None: 0, "dynamic": 1, "static": 2, "kinematic": 3}
_uid_count = [0]


def _hyp(a, b):
    """물리용 길이. math.hypot 대신 sqrt(a*a+b*b) — JS 엔진 바탕(engine-core/physics.js)과 마지막 자리까지 같게."""
    return _math.sqrt(a * a + b * b)


def _call_arity(fn):
    """update 가 dt 를 받는지 (update(dt) / update()) 알아내요."""
    try:
        params = _inspect.signature(fn).parameters.values()
    except (TypeError, ValueError):
        return 1
    return sum(1 for p in params if p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD) and p.default is p.empty)


def _vec2(v, name):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return (0.0, float(v))
    if isinstance(v, (tuple, list)) and len(v) == 2:
        return (_num(v[0], name), _num(v[1], name))
    raise TypeError(f"{name} 은(는) 숫자 하나(아래쪽으로 당기는 세기) 또는 (x, y) 예요. 받은 값: {v!r}")


def _rect4(v, name):
    if v is None:
        return None
    if isinstance(v, (tuple, list)) and len(v) == 4:
        return tuple(_num(n, name) for n in v)
    raise TypeError(f"{name} 은(는) (x, y, 너비, 높이) 네 숫자예요. 받은 값: {v!r}")


def _circle_rect(cx, cy, r, l, t, rr, b):
    px = l if cx < l else rr if cx > rr else cx
    py = t if cy < t else b if cy > b else cy
    return (cx - px) ** 2 + (cy - py) ** 2 < r * r


def _image_base(name, frame=None):
    sheet = _s.sheets.get(name)
    if sheet is not None:
        return sheet
    return _s.images.get(name)


# =====================================================================
# 물체 (Actor)
# =====================================================================

class Actor:
    """화면 속 물체 하나 (주인공, 적, 동전, 총알, 벽 …).

    hero = game.Actor(100, 200, 32, 48, color="gold", body="dynamic")
    coin = game.Actor(300, 200, r=10, color="yellow", tag="coin")

    (x, y) 는 물체의 가운데예요. 만들면 지금 장면의 세계(game.world)에 저절로 들어가서,
    매 프레임 움직이고(vx, vy), 부딪히고, world.draw() 때 그려져요.
    class Enemy(game.Actor): 처럼 물려받아 update(self, dt), on_hit(self, other), draw(self) 를 고쳐 쓸 수 있어요.
    """

    def __init__(self, x=0, y=0, w=None, h=None, image=None, color="white", shape=None, r=None, body=None,
                 tag="", layer=0, bounce=0.0, friction=0.0, drag=0.0, mass=1.0, sensor=False, gravity=1.0,
                 angle=0, frame=None, life=None, oneway=False, world=None):
        if body not in _BODIES:
            raise ValueError(_BODY_HELP)
        self.x, self.y = _num(x, "x"), _num(y, "y")
        if r is not None:
            shape = shape or "circle"
            w = h = 2 * max(0.0, _num(r, "r"))
        shape = shape or "rect"
        if shape not in ("rect", "circle"):
            raise ValueError("shape 는 'rect'(사각형) 또는 'circle'(원) 이에요")
        self.shape = shape
        self.image = None if image is None else str(image)
        self.frame = frame
        self._auto_size = False
        if (w is None or h is None) and self.image is not None:
            base = _image_base(self.image)
            if base is None:
                self._auto_size = w is None and h is None
                base = (32, 32)
            bw, bh = base
            if w is None and h is None:
                w, h = bw, bh
            elif w is None:
                w = bw * (_num(h, "높이") / bh) if bh else 32
            else:
                h = bh * (_num(w, "너비") / bw) if bw else 32
        if w is None:
            w = 32
        if h is None:
            h = w if shape == "circle" else 32
        self.w, self.h = max(0.0, _num(w, "너비")), max(0.0, _num(h, "높이"))
        if shape == "circle":
            self.h = self.w
        self.color = color
        self.body = body
        self.vx = self.vy = 0.0
        self.angle = _num(angle, "angle")
        self.spin = 0.0           # 1초에 몇 도 돌지 (보기만, 물리는 안 돌아요)
        self.scale = 1.0          # 그릴 때만 크게/작게 (부딪히는 크기는 w, h)
        self.flip = False
        self.alpha = 1.0
        self.visible = True
        self.layer = layer
        self.bounce = _num(bounce, "bounce")
        self.friction = _num(friction, "friction")
        self.drag = _num(drag, "drag")
        self.max_speed = None
        m = _num(mass, "mass")
        if m <= 0:
            raise ValueError("mass(무게)는 0보다 커야 해요")
        self.mass = m
        self.sensor = bool(sensor)
        self.gravity = _num(gravity, "gravity")
        self.oneway = bool(oneway)
        self.life = None if life is None else _num(life, "life")
        self.age = 0.0
        self.alive = True
        self.tags = set(str(tag).split())
        self.on_ground = self.on_ceiling = False
        self.on_wall = 0          # 1 = 오른쪽 벽, -1 = 왼쪽 벽
        self._carrier = None      # 올라타 있는 움직이는 발판
        self._support = False     # 이번 물리 걸음에 바닥(벽·지도·테두리)에 받쳐졌는지
        self._dx = self._dy = 0.0
        _uid_count[0] += 1
        self._uid = _uid_count[0]   # 바탕이 닿기 짝을 이어 기억할 때 쓰는 번호
        self._anim = None
        cls = type(self)
        self._has_update = cls.update is not Actor.update
        self._has_hit = cls.on_hit is not Actor.on_hit
        self.world = None
        (world if world is not None else _current_world()).add(self)

    # ----- 고쳐 쓰는 곳 -----
    def update(self, dt):
        """매 프레임 한 번 (물려받아 고쳐 써요)."""

    def on_hit(self, other):
        """다른 물체와 닿기 시작할 때 한 번 (물려받아 고쳐 써요)."""

    def draw(self):
        """이 물체 그리기 (물려받아 고쳐 쓸 수 있어요)."""
        _s.actor_drawn = True
        sc = self.scale
        if self.image is not None:
            if self.frame is not None and _s.images.get(self.image) is None:
                return
            image(self.image, self.x, self.y, self.w * sc, self.h * sc, self.angle, self.alpha, self.flip,
                  frame=self.frame)
            return
        if self.color is None:
            return
        if self.alpha < 1:
            push()
            opacity(self.alpha)
        if self.shape == "circle":
            circle(self.x, self.y, self.w * 0.5 * sc, self.color)
        elif self.angle:
            push()
            translate(self.x, self.y)
            rotate(self.angle)
            rect(-self.w * sc / 2, -self.h * sc / 2, self.w * sc, self.h * sc, self.color)
            pop()
        else:
            rect(self.x - self.w * sc / 2, self.y - self.h * sc / 2, self.w * sc, self.h * sc, self.color)
        if self.alpha < 1:
            pop()

    # ----- 자리 -----
    @property
    def left(self):
        return self.x - self.w / 2

    @left.setter
    def left(self, v):
        self.x = v + self.w / 2

    @property
    def right(self):
        return self.x + self.w / 2

    @right.setter
    def right(self, v):
        self.x = v - self.w / 2

    @property
    def top(self):
        return self.y - self.h / 2

    @top.setter
    def top(self, v):
        self.y = v + self.h / 2

    @property
    def bottom(self):
        return self.y + self.h / 2

    @bottom.setter
    def bottom(self, v):
        self.y = v - self.h / 2

    @property
    def pos(self):
        return (self.x, self.y)

    @pos.setter
    def pos(self, p):
        self.x, self.y = _num(p[0], "x"), _num(p[1], "y")

    @property
    def r(self):
        return self.w / 2

    @property
    def tag(self):
        return next(iter(sorted(self.tags)), "")

    @tag.setter
    def tag(self, v):
        self.tags = set(str(v).split())

    def has_tag(self, tag):
        return tag in self.tags

    # ----- 움직임 -----
    def move(self, dx, dy):
        """그 자리에서 (dx, dy) 만큼 바로 옮겨요 (벽은 무시해요. 벽에 막히게 하려면 vx, vy 를 쓰세요)."""
        self.x += _num(dx, "dx")
        self.y += _num(dy, "dy")

    def move_toward(self, x, y, speed):
        """(x, y) 쪽으로 1초에 speed 만큼 가도록 속도를 정해요. 도착하면 멈춰요."""
        if isinstance(x, Actor):
            speed, x, y = y, x.x, x.y
        dx, dy = x - self.x, y - self.y
        d = _math.hypot(dx, dy)
        if d < 1e-6:
            self.vx = self.vy = 0.0
            return True
        self.vx, self.vy = dx / d * speed, dy / d * speed
        return False

    def push(self, vx, vy):
        """속도에 (vx, vy) 를 더해요 (점프, 넉백)."""
        self.vx += _num(vx, "vx")
        self.vy += _num(vy, "vy")

    def look_at(self, x, y=None):
        """(x, y) 나 다른 물체 쪽으로 angle 을 돌려요 (오른쪽이 0°)."""
        self.angle = self.angle_to(x, y)

    def angle_to(self, x, y=None):
        if isinstance(x, Actor):
            x, y = x.x, x.y
        return _math.degrees(_math.atan2(y - self.y, x - self.x))

    def distance_to(self, x, y=None):
        if isinstance(x, Actor):
            x, y = x.x, x.y
        return _math.hypot(x - self.x, y - self.y)

    def remove(self):
        """세계에서 빼요 (다음 프레임부터 안 보이고 안 부딪혀요)."""
        self.alive = False

    # ----- 닿기 -----
    def overlaps(self, other):
        """다른 물체와 겹치거나 맞닿아 있으면 True."""
        return other is not self and self.alive and other.alive and _overlap(self, other, 0.5)

    def touching(self, tag=None):
        """지금 닿아 있는 물체 목록. tag 를 주면 그 이름표가 붙은 것만."""
        w = self.world
        if w is None:
            return []
        return [a for a in w.actors if a is not self and a.alive and (tag is None or tag in a.tags)
                and _overlap(self, a, 0.5)]

    def contains(self, x, y):
        """점 (x, y) 가 이 물체 안에 있으면 True."""
        if self.shape == "circle":
            return (x - self.x) ** 2 + (y - self.y) ** 2 <= (self.w / 2) ** 2
        return self.left <= x <= self.right and self.top <= y <= self.bottom

    def on_screen(self, margin=0):
        """카메라에 보이는 곳에 있으면 True (화면 밖으로 나간 총알 지우기 등)."""
        w = self.world or _current_world()
        l, t, vw, vh = w.camera.view()
        return (self.right >= l - margin and self.left <= l + vw + margin
                and self.bottom >= t - margin and self.top <= t + vh + margin)

    # ----- 움직이는 그림 -----
    def animate(self, frames, fps=8, loop=True, events=None, then=None):
        """그림을 차례로 바꿔 움직이게 해요. frames 는 그림 이름 목록 ['walk1', 'walk2'] 이나
        load_sheet 그림의 칸 번호 목록 [0, 1, 2, 3]. 매 프레임 불러도 처음부터 다시 시작하지 않아요.
        events={2: 발소리} 처럼 몇 번째 그림(0부터)이 나올 때 부를 함수, then 은 한 번만 도는 애니메이션이 끝날 때."""
        frames = list(frames)
        if not frames:
            raise ValueError("animate 에는 그림이 하나 이상 필요해요")
        events = dict(events or {})
        for k, fn in events.items():
            if not isinstance(k, int) or not callable(fn):
                raise TypeError("events 는 {그림 번호: 함수} 처럼 써요 (예: {2: 발소리})")
        if then is not None and not callable(then):
            raise TypeError("then 에는 함수를 넣어요")
        if self._anim is not None and self._anim[0] == frames and self._anim[1] == fps and self._anim[2] == loop:
            self._anim[4], self._anim[5] = events, then
            return
        self._anim = [frames, float(fps), bool(loop), 0.0, events, then, 0]
        self._show_frame(frames[0])
        if 0 in events:
            events[0]()

    def stop_animation(self):
        self._anim = None

    @property
    def animation_done(self):
        a = self._anim
        return a is None or (not a[2] and a[3] * a[1] >= len(a[0]))

    def _show_frame(self, f):
        if isinstance(f, int):
            self.frame = f
        else:
            self.image = str(f)

    def _step_anim(self, dt):
        a = self._anim
        a[3] += dt
        n = len(a[0])
        raw = int(a[3] * a[1])
        i = raw % n if a[2] else min(raw, n - 1)
        self._show_frame(a[0][i])
        if raw > a[6]:
            events, then, last = a[4], a[5], a[6]
            a[6] = raw
            if events:
                for k in range(last + 1, raw + 1):   # 낮은 fps 로 건너뛴 그림의 이벤트도 불러요
                    if not a[2] and k >= n:
                        break
                    fn = events.get(k % n)
                    if fn is not None:
                        fn()
            if then is not None and not a[2] and last < n <= raw:
                then()

    def __repr__(self):
        name = type(self).__name__
        tag = f" tag={' '.join(sorted(self.tags))!r}" if self.tags else ""
        return f"<{name} x={self.x:.1f} y={self.y:.1f}{tag}>"


def _overlap(a, b, pad=0.0):
    if a.shape == "circle" and b.shape == "circle":
        rr = a.w / 2 + b.w / 2 + pad
        return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < rr * rr
    if a.shape == "circle":
        return _circle_rect(a.x, a.y, a.w / 2 + pad, b.x - b.w / 2, b.y - b.h / 2, b.x + b.w / 2, b.y + b.h / 2)
    if b.shape == "circle":
        return _circle_rect(b.x, b.y, b.w / 2 + pad, a.x - a.w / 2, a.y - a.h / 2, a.x + a.w / 2, a.y + a.h / 2)
    return (abs(a.x - b.x) * 2 < a.w + b.w + 2 * pad) and (abs(a.y - b.y) * 2 < a.h + b.h + 2 * pad)


def _grid(items, pad=0.0):
    g = {}
    for it in items:
        hw, hh = it.w * 0.5 + pad, it.h * 0.5 + pad
        x0, x1 = int((it.x - hw) // _CELL), int((it.x + hw) // _CELL)
        y0, y1 = int((it.y - hh) // _CELL), int((it.y + hh) // _CELL)
        for cx in range(x0, x1 + 1):
            for cy in range(y0, y1 + 1):
                cell = g.get((cx, cy))
                if cell is None:
                    g[(cx, cy)] = [it]
                else:
                    cell.append(it)
    return g


# =====================================================================
# 타일맵
# =====================================================================

class Tilemap:
    """글자로 그린 지도. 글자 하나가 칸(타일) 하나예요.

    level = game.Tilemap([
        "..........",
        "..C....C..",
        "P...####..",
        "##########",
    ], size=48, tiles={"#": "#5b4636"})

    tiles 에 모양(색 또는 그림 이름)을 준 글자는 그려지고, 벽(solid)이 돼요.
    모양이 없는 글자(P, C …)는 안 그려져요. find("C") 로 그 자리들을 찾아 물체를 놓을 때 써요.
    solid="#=" 로 벽이 될 글자를 직접 정하고, oneway="-" 로 아래에서는 뚫고 올라가는 발판을 만들어요.
    """

    def __init__(self, rows, size=32, tiles=None, solid=None, oneway="", x=0, y=0, layer=-1, world=None):
        rows = [str(r) for r in rows]
        if not rows:
            raise ValueError("타일맵에는 줄이 하나 이상 필요해요")
        width = max(len(r) for r in rows)
        self._grid = [list(r.ljust(width, ".")) for r in rows]
        self.size = max(1.0, _num(size, "size"))
        self.x, self.y = _num(x, "x"), _num(y, "y")
        self.layer = layer
        self.visible = True
        self._looks = {}
        for ch, look in (tiles or {}).items():
            ch = str(ch)
            if len(ch) != 1:
                raise ValueError(f"tiles 의 열쇠는 글자 하나예요: {ch!r}")
            look_s = look if isinstance(look, str) else None
            if look_s is not None and look_s in _s.image_names:
                self._looks[ch] = [None, look_s]
            else:
                self._looks[ch] = [_color(look), None]
        self.oneway = set(str(oneway))
        self.solid = set(self._looks) - self.oneway if solid is None else set(str(solid))
        _s.map_count += 1
        self._version = 0         # 칸이 바뀔 때마다 늘어요 (바탕에 지도를 다시 보낼지)
        self.id = _s.map_count
        self._req = ["tilemap", self.id, ["".join(r) for r in self._grid], self.size, self._looks]
        self._req_list = _s.requests   # 같은 프레임 안의 set() 은 부탁을 따로 보내지 않고 이 부탁을 고쳐요
        _s.requests.append(self._req)
        self.world = None
        (world if world is not None else _current_world()).add(self)

    @property
    def cols(self):
        return len(self._grid[0])

    @property
    def rows(self):
        return len(self._grid)

    @property
    def width(self):
        return self.cols * self.size

    @property
    def height(self):
        return self.rows * self.size

    def get(self, col, row):
        """(col, row) 칸의 글자. 지도 밖이면 None."""
        col, row = int(col), int(row)
        if 0 <= row < len(self._grid) and 0 <= col < len(self._grid[0]):
            return self._grid[row][col]
        return None

    def set(self, col, row, ch):
        """(col, row) 칸의 글자를 바꿔요 (벽 부수기, 문 열기 …)."""
        col, row, ch = int(col), int(row), str(ch)
        if len(ch) != 1:
            raise ValueError("타일 글자는 하나예요")
        if self.get(col, row) is None:
            raise IndexError(f"지도 밖이에요: ({col}, {row})")
        if self._grid[row][col] != ch:
            self._grid[row][col] = ch
            self._version += 1
            if self._req_list is _s.requests:
                self._req[2][row] = "".join(self._grid[row])
            else:
                _s.requests.append(["tile", self.id, col, row, ch])

    def cell(self, x, y):
        """세계 자리 (x, y) 가 몇 번째 칸인지 (col, row)."""
        return (int((x - self.x) // self.size), int((y - self.y) // self.size))

    def at(self, x, y):
        """세계 자리 (x, y) 에 있는 칸의 글자."""
        return self.get(*self.cell(x, y))

    def center(self, col, row):
        """(col, row) 칸 가운데의 세계 자리 (x, y)."""
        return (self.x + (int(col) + 0.5) * self.size, self.y + (int(row) + 0.5) * self.size)

    def is_solid(self, x, y):
        return self.at(x, y) in self.solid

    def find(self, ch, replace="."):
        """그 글자가 있는 칸들의 가운데 자리 [(x, y), ...]. 찾은 칸은 replace 글자로 바꿔요 (None 이면 그대로)."""
        found = []
        for row, line in enumerate(self._grid):
            for col, c in enumerate(line):
                if c == ch:
                    found.append(self.center(col, row))
                    if replace is not None:
                        self.set(col, row, replace)
        return found

    def draw(self):
        _s.actor_drawn = True
        if self.visible:
            _s.cmds.append(["tiles", self.id, self.x, self.y])

    def remove(self):
        if self.world is not None:
            self.world.remove(self)

    def _hits(self, l, t, r, b, out):
        s = self.size
        grid = self._grid
        c0 = max(0, int((l - self.x) // s))
        c1 = min(len(grid[0]) - 1, int((r - _EPS - self.x) // s))
        r0 = max(0, int((t - self.y) // s))
        r1 = min(len(grid) - 1, int((b - _EPS - self.y) // s))
        solid, oneway = self.solid, self.oneway
        for row in range(r0, r1 + 1):
            line = grid[row]
            ty = self.y + row * s
            for col in range(c0, c1 + 1):
                ch = line[col]
                if ch in solid:
                    tx = self.x + col * s
                    out.append((tx, ty, tx + s, ty + s, 0, None))
                elif ch in oneway:
                    tx = self.x + col * s
                    out.append((tx, ty, tx + s, ty + s, 1, None))

    def __repr__(self):
        return f"<Tilemap {self.cols}×{self.rows} size={self.size:g}>"


# =====================================================================
# 카메라
# =====================================================================

class Camera:
    """세계를 비추는 카메라. game.world.camera 로 써요.

    game.world.camera.follow(hero)        # 주인공 따라가기
    game.world.camera.zoom = 2            # 두 배로 크게
    game.world.camera.shake(10, 0.3)      # 흔들기
    with game.world.camera:               # 이 안에서 그린 것은 세계 자리로 그려져요
        game.darkness(0.9, [(hero.x, hero.y, 160)])
    """

    def __init__(self, world):
        self._world = world
        self._x = None
        self._y = None
        self.zoom = 1.0
        self.angle = 0.0
        self.target = None
        self.speed = 0.15
        self.offset = (0.0, 0.0)
        self.bounds = "auto"     # (x, y, 너비, 높이) / None / "auto"(지도나 world.bounds 안에서만)
        self._snap = False
        self._shake = 0.0
        self._shake_time = 0.0
        self._shake_left = 0.0
        self._sx = self._sy = 0.0

    @property
    def x(self):
        return WIDTH / 2 if self._x is None else self._x

    @x.setter
    def x(self, v):
        self._x = _num(v, "x")

    @property
    def y(self):
        return HEIGHT / 2 if self._y is None else self._y

    @y.setter
    def y(self, v):
        self._y = _num(v, "y")

    def look_at(self, x, y):
        """카메라 가운데를 (x, y) 에 바로 맞춰요."""
        self.x, self.y = x, y

    def follow(self, target, speed=0.15, offset=(0, 0)):
        """물체를 따라가요. speed 는 0~1 (1 이면 딱 붙어서, 작을수록 부드럽게 늦게 따라가요)."""
        self.target = target
        self.speed = min(1.0, max(0.01, _num(speed, "speed")))
        self.offset = (_num(offset[0], "offset"), _num(offset[1], "offset"))
        self._snap = True

    def stop(self):
        self.target = None

    def shake(self, strength=8, seconds=0.3):
        self._shake = _num(strength, "strength")
        self._shake_time = self._shake_left = max(0.01, _num(seconds, "seconds"))

    def _limits(self):
        b = self.bounds
        if b == "auto":
            w = self._world
            if w.bounds is not None:
                return w.bounds
            if w.maps:
                l = min(m.x for m in w.maps)
                t = min(m.y for m in w.maps)
                r = max(m.x + m.width for m in w.maps)
                bt = max(m.y + m.height for m in w.maps)
                return (l, t, r - l, bt - t)
            return None
        return _rect4(b, "camera.bounds")

    def _update(self, dt):
        t = self.target
        if t is not None:
            if not getattr(t, "alive", True):
                self.target = None
            else:
                tx, ty = t.x + self.offset[0], t.y + self.offset[1]
                if self._snap:
                    self._x, self._y = tx, ty
                    self._snap = False
                else:
                    k = 1 - (1 - self.speed) ** (dt * 60)
                    self._x = self.x + (tx - self.x) * k
                    self._y = self.y + (ty - self.y) * k
        lim = self._limits()
        if lim is not None and (self._x is not None or self._y is not None or t is not None):
            bx, by, bw, bh = lim
            vw, vh = WIDTH / self.zoom, HEIGHT / self.zoom
            self._x = bx + bw / 2 if vw >= bw else clamp(self.x, bx + vw / 2, bx + bw - vw / 2)
            self._y = by + bh / 2 if vh >= bh else clamp(self.y, by + vh / 2, by + bh - vh / 2)
        if self._shake_left > 0:
            self._shake_left = max(0.0, self._shake_left - dt)
            power = self._shake * (self._shake_left / self._shake_time)
            self._sx = _random.uniform(-power, power)
            self._sy = _random.uniform(-power, power)
        else:
            self._sx = self._sy = 0.0

    def _apply(self):
        translate(WIDTH / 2, HEIGHT / 2)
        if self.angle:
            rotate(-self.angle)
        if self.zoom != 1:
            scale(self.zoom)
        translate(-(self.x + self._sx), -(self.y + self._sy))

    def __enter__(self):
        push()
        self._apply()
        return self

    def __exit__(self, *exc):
        pop()
        return False

    def to_world(self, sx, sy):
        """화면 자리 → 세계 자리."""
        dx, dy = (sx - WIDTH / 2) / self.zoom, (sy - HEIGHT / 2) / self.zoom
        if self.angle:
            a = _math.radians(self.angle)
            dx, dy = dx * _math.cos(a) - dy * _math.sin(a), dx * _math.sin(a) + dy * _math.cos(a)
        return (dx + self.x + self._sx, dy + self.y + self._sy)

    def to_screen(self, x, y):
        """세계 자리 → 화면 자리."""
        dx, dy = x - self.x - self._sx, y - self.y - self._sy
        if self.angle:
            a = -_math.radians(self.angle)
            dx, dy = dx * _math.cos(a) - dy * _math.sin(a), dx * _math.sin(a) + dy * _math.cos(a)
        return (dx * self.zoom + WIDTH / 2, dy * self.zoom + HEIGHT / 2)

    def view(self):
        """카메라에 보이는 세계 영역 (왼쪽, 위, 너비, 높이)."""
        if self.angle:
            r = _math.hypot(WIDTH, HEIGHT) / 2 / self.zoom
            return (self.x - r, self.y - r, 2 * r, 2 * r)
        vw, vh = WIDTH / self.zoom, HEIGHT / self.zoom
        return (self.x - vw / 2, self.y - vh / 2, vw, vh)

    def pointer(self):
        """손가락(마우스)이 가리키는 세계 자리. 없으면 None."""
        p = pointer()
        return None if p is None else self.to_world(*p)

    def tapped(self):
        """이번 프레임에 톡 누른 세계 자리. 없으면 None."""
        p = tapped()
        return None if p is None else self.to_world(*p)


# =====================================================================
# 세계 (World)
# =====================================================================

class World:
    """물체·지도·파티클이 사는 곳. 장면마다 하나씩 있고, 지금 장면의 것은 game.world 예요.

    game.world.gravity = 1200          # 아래로 당기는 힘 (위에서 보는 게임은 0)
    game.world.bounds = (0, 0, 2000, 540)   # 물체가 못 나가는 테두리 (None 이면 없음)
    game.world.get("coin")             # 이름표가 coin 인 물체 목록
    """

    def __init__(self):
        self.actors = []
        self.maps = []
        self._gravity = (0.0, 0.0)
        self.bounds = None
        self.background = None
        self.paused = False
        self.time = 0.0
        self.camera = Camera(self)
        self._particles = []
        self._handlers = []
        self._pairs = set()
        self._core = None          # JS 바탕 세계 (있을 때만)
        self._core_maps = None

    # ----- 설정 -----
    @property
    def gravity(self):
        return self._gravity

    @gravity.setter
    def gravity(self, v):
        self._gravity = _vec2(v, "gravity")

    @property
    def bounds(self):
        return self._bounds

    @bounds.setter
    def bounds(self, v):
        if v is True:
            v = (0, 0, WIDTH, HEIGHT)
        self._bounds = _rect4(v, "bounds") if v is not None and v is not False else None

    # ----- 넣고 빼기 -----
    @property
    def map(self):
        """지금 세계의 지도 (가장 나중에 넣은 Tilemap, 없으면 None). 여럿이면 world.maps 목록."""
        return self.maps[-1] if self.maps else None

    def add(self, thing):
        if isinstance(thing, Tilemap):
            if thing.world is not None and thing.world is not self:
                thing.world.remove(thing)
            if thing not in self.maps:
                self.maps.append(thing)
        elif isinstance(thing, Actor):
            if thing.world is not None and thing.world is not self:
                thing.world.remove(thing)
            if thing.world is not self:
                self.actors.append(thing)
            thing.alive = True
        else:
            raise TypeError("world.add() 에는 Actor 나 Tilemap 을 넣어요")
        thing.world = self
        return thing

    def remove(self, thing):
        if isinstance(thing, Tilemap):
            if thing in self.maps:
                self.maps.remove(thing)
        else:
            thing.alive = False
            if thing in self.actors:
                self.actors.remove(thing)
        thing.world = None

    def clear(self, maps=True):
        """물체를 모두 빼요. maps=False 면 지도는 남겨요."""
        for a in self.actors:
            a.alive = False
            a.world = None
        self.actors = []
        self._particles = []
        self._pairs = set()
        if maps:
            for m in self.maps:
                m.world = None
            self.maps = []

    # ----- 찾기 -----
    def get(self, tag=None):
        """살아 있는 물체 목록. tag 를 주면 그 이름표가 붙은 것만."""
        return [a for a in self.actors if a.alive and (tag is None or tag in a.tags)]

    def first(self, tag=None):
        for a in self.actors:
            if a.alive and (tag is None or tag in a.tags):
                return a
        return None

    def count(self, tag=None):
        return len(self.get(tag))

    def at(self, x, y, tag=None):
        """점 (x, y) 에 있는 물체 목록 (위에 그려지는 것부터)."""
        hits = [a for a in self.actors if a.alive and (tag is None or tag in a.tags) and a.contains(x, y)]
        hits.sort(key=lambda a: a.layer, reverse=True)
        return hits

    def solid_at(self, x, y):
        """점 (x, y) 가 벽(지도의 벽 칸이나 static 물체) 안이면 True."""
        for m in self.maps:
            if m.at(x, y) in m.solid:
                return True
        return any(a.alive and a.body in ("static", "kinematic") and not a.sensor and a.contains(x, y)
                   for a in self.actors)

    def on_collide(self, tag_a, tag_b, fn=None):
        """이름표 tag_a 물체와 tag_b 물체가 닿기 시작하면 fn(a, b) 를 불러요. @world.on_collide("hero", "coin") 처럼도 써요."""
        def register(f):
            self._handlers.append((str(tag_a), str(tag_b), f))
            return f
        return register if fn is None else register(fn)

    # ----- 파티클 -----
    def burst(self, x, y, count=16, color="orange", speed=180, life=0.6, size=4, gravity=0, spread=360,
              angle=0, fade=True, shrink=True):
        """(x, y) 에서 작은 알갱이를 사방으로 뿌려요 (폭발, 반짝임, 먼지). color 는 색 하나나 색 목록."""
        colors = [_color(c) for c in color] if isinstance(color, (list, tuple)) and not (
            len(color) in (3, 4) and all(isinstance(v, (int, float)) for v in color)) else [_color(color)]
        n = max(0, min(500, int(_num(count, "count"))))
        sp, lf, sz = _num(speed, "speed"), max(0.01, _num(life, "life")), _num(size, "size")
        g, half = _num(gravity, "gravity"), _num(spread, "spread") / 2
        base = _num(angle, "angle")
        rnd = _random.random
        for _ in range(n):
            a = _math.radians(base + (rnd() * 2 - 1) * half)
            v = sp * (0.35 + 0.65 * rnd())
            self._particles.append([float(x), float(y), _math.cos(a) * v, _math.sin(a) * v, 0.0,
                                    lf * (0.6 + 0.4 * rnd()), sz, colors[int(rnd() * len(colors))], g,
                                    bool(fade), bool(shrink)])
        if len(self._particles) > 3000:
            del self._particles[:len(self._particles) - 3000]

    def _step_particles(self, dt):
        keep = []
        for p in self._particles:
            p[4] += dt
            if p[4] >= p[5]:
                continue
            p[3] += p[8] * dt
            p[0] += p[2] * dt
            p[1] += p[3] * dt
            keep.append(p)
        self._particles = keep

    def _draw_particles(self):
        groups = {}
        for p in self._particles:
            k = 1 - p[4] / p[5]
            r = p[6] * (k if p[10] else 1)
            if r <= 0.05:
                continue
            groups.setdefault(p[7], []).extend((round(p[0], 1), round(p[1], 1), round(r, 2),
                                                round(k if p[9] else 1, 3)))
        for color, flat in groups.items():
            _s.cmds.append(["dots", color, flat])

    # ----- 매 프레임 -----
    def needs_loop(self):
        """그림 한 장이 아니라 게임 반복이 필요한지 (움직이는 것이 있는지)."""
        if self._particles:
            return True
        for a in self.actors:
            if a.alive and (a.body in ("dynamic", "kinematic") or a.vx or a.vy or a.spin or a._has_update
                            or a._anim is not None or a.life is not None):
                return True
        return False

    def step(self, dt):
        """한 프레임: 물체의 update → 물리 → 닿기 알림 → 파티클 → 카메라. (엔진이 매 프레임 불러요)"""
        if self.paused:
            return
        self.time += dt
        for a in list(self.actors):
            if not a.alive:
                continue
            a.age += dt
            if a.life is not None and a.age >= a.life:
                a.alive = False
                continue
            if a._auto_size and a.image is not None:
                base = _image_base(a.image)
                if base is not None and _s.images.get(a.image) is not None:
                    a.w, a.h = float(base[0]), float(base[1])
                    a._auto_size = False
            if a._has_update:
                a.update(dt)
            if a._anim is not None:
                a._step_anim(dt)
            if a.spin:
                a.angle += a.spin * dt
        self._purge()
        for a in self.actors:
            a.on_ground = a.on_ceiling = False
            a.on_wall = 0
        if _CoreWorld is not None:
            self._core_step(dt)
        else:
            n = max(1, int(_math.ceil(dt / _STEP - 1e-9)))
            h = dt / n
            statics = [a for a in self.actors if a.body == "static" and not a.sensor]
            grid = _grid(statics) if statics else {}
            for _ in range(n):
                self._physics(h, grid)
            self._events()
        self._purge()
        if self._particles:
            self._step_particles(dt)
        self.camera._update(dt)

    def _purge(self):
        if any(not a.alive for a in self.actors):
            for a in self.actors:
                if not a.alive:
                    a.world = None
            self.actors = [a for a in self.actors if a.alive]

    # ----- 물리 -----
    def _physics(self, h, grid):
        gx, gy = self._gravity
        self._rest = abs(gy) * h * 3 + abs(gx) * h * 3 + 1.0
        kin = []
        for a in self.actors:
            if a.body == "kinematic" and a.alive:
                a._dx, a._dy = a.vx * h, a.vy * h
                a.x += a._dx
                a.y += a._dy
                if not a.sensor:
                    kin.append(a)
        dyn = []
        for a in self.actors:
            body = a.body
            if not a.alive or body == "static" or body == "kinematic":
                continue
            if body == "dynamic":
                a.vx += gx * a.gravity * h
                a.vy += gy * a.gravity * h
            if a.drag:
                f = max(0.0, 1 - a.drag * h)
                a.vx *= f
                a.vy *= f
            if a.max_speed:
                sp = _hyp(a.vx, a.vy)
                if sp > a.max_speed:
                    a.vx, a.vy = a.vx / sp * a.max_speed, a.vy / sp * a.max_speed
            dx, dy = a.vx * h, a.vy * h
            if body == "dynamic" and not a.sensor:
                a._support = False
                c = a._carrier
                a._carrier = None
                if c is not None and c.alive and c.body == "kinematic":
                    dx += c._dx
                    dy += c._dy
                if a.shape == "circle":
                    self._move_circle(a, dx, dy, grid, kin)
                else:
                    self._move_rect(a, dx, dy, grid, kin)
                self._keep_inside(a)
                if a.on_ground and a.friction:
                    a.vx *= max(0.0, 1 - a.friction * 10 * h)
                dyn.append(a)
            else:
                a.x += dx
                a.y += dy
        if len(dyn) > 1:
            self._resolve_dynamic(dyn)
            for a in dyn:   # 서로 밀다가 벽·바닥 속으로 들어간 것을 다시 꺼내요
                if a.shape == "circle":
                    self._move_circle(a, 0.0, 0.0, grid, kin)
                else:
                    self._unstick_rect(a, grid, kin)
                self._keep_inside(a)

    def _obstacles(self, l, t, r, b, grid, kin, exclude):
        out = []
        for m in self.maps:
            if m.solid or m.oneway:
                m._hits(l, t, r, b, out)
        if grid:
            seen = set()
            for cx in range(int(l // _CELL), int(r // _CELL) + 1):
                for cy in range(int(t // _CELL), int(b // _CELL) + 1):
                    for o in grid.get((cx, cy), ()):
                        if id(o) not in seen and o.alive:
                            seen.add(id(o))
                            out.append(self._obstacle(o))
        for o in kin:
            if o is not exclude:
                out.append(self._obstacle(o))
        return out

    @staticmethod
    def _obstacle(o):
        hw, hh = o.w * 0.5, o.h * 0.5
        return (o.x - hw, o.y - hh, o.x + hw, o.y + hh, 1 if o.oneway else 2, o)

    def _move_rect(self, a, dx, dy, grid, kin):
        hw, hh = a.w * 0.5, a.h * 0.5
        limit = max(1.0, min(hw, hh))
        steps = min(16, int(max(abs(dx), abs(dy)) / limit) + 1)
        sx, sy = dx / steps, dy / steps
        for _ in range(steps):
            if sx:
                prev_l, prev_r = a.x - hw, a.x + hw
                a.x += sx
                hit = None
                for o in self._obstacles(a.x - hw, a.y - hh, a.x + hw, a.y + hh, grid, kin, a):
                    l, t, r, b, kind, ref = o
                    if kind == 1 or not (a.y - hh < b - _EPS and a.y + hh > t + _EPS):
                        continue
                    if sx > 0:
                        if l >= prev_r - _EPS and a.x + hw > l + _EPS and (hit is None or l < hit[0]):
                            hit = o
                    elif r <= prev_l + _EPS and a.x - hw < r - _EPS and (hit is None or r > hit[2]):
                        hit = o
                if hit is not None:
                    if sx > 0:
                        a.x = hit[0] - hw
                        a.on_wall = 1
                    else:
                        a.x = hit[2] + hw
                        a.on_wall = -1
                    a.vx = self._bounced(a.vx, a.bounce)
                    sx = 0.0
            if sy:
                prev_t, prev_b = a.y - hh, a.y + hh
                a.y += sy
                hit = None
                for o in self._obstacles(a.x - hw, a.y - hh, a.x + hw, a.y + hh, grid, kin, a):
                    l, t, r, b, kind, ref = o
                    if not (a.x - hw < r - _EPS and a.x + hw > l + _EPS):
                        continue
                    if sy > 0:
                        if t >= prev_b - 0.5 and a.y + hh > t + _EPS and (hit is None or t < hit[1]):
                            hit = o
                    elif kind != 1 and b <= prev_t + _EPS and a.y - hh < b - _EPS and (hit is None or b > hit[3]):
                        hit = o
                if hit is not None:
                    if sy > 0:
                        a.y = hit[1] - hh
                        a.on_ground = a._support = True
                        if hit[5] is not None and hit[5].body == "kinematic":
                            a._carrier = hit[5]
                    else:
                        a.y = hit[3] + hh
                        a.on_ceiling = True
                    a.vy = self._bounced(a.vy, a.bounce)
                    sy = 0.0
        self._unstick_rect(a, grid, kin)

    def _unstick_rect(self, a, grid, kin):
        """움직이는 발판·다른 물체에 밀려 벽 속에 들어갔으면 가장 짧은 쪽으로 밀어내요."""
        hw, hh = a.w * 0.5, a.h * 0.5
        for o in self._obstacles(a.x - hw, a.y - hh, a.x + hw, a.y + hh, grid, kin, a):
            l, t, r, b, kind, ref = o
            if kind == 1:
                continue
            ox = min(a.x + hw, r) - max(a.x - hw, l)
            oy = min(a.y + hh, b) - max(a.y - hh, t)
            if ox <= _EPS or oy <= _EPS:
                continue
            if ox < oy:
                if a.x < (l + r) / 2:
                    a.x -= ox
                    a.on_wall = 1
                    a.vx = min(a.vx, 0.0)
                else:
                    a.x += ox
                    a.on_wall = -1
                    a.vx = max(a.vx, 0.0)
            elif a.y < (t + b) / 2:
                a.y -= oy
                a.on_ground = a._support = True
                a.vy = min(a.vy, 0.0)
                if ref is not None and ref.body == "kinematic":
                    a._carrier = ref
            else:
                a.y += oy
                a.on_ceiling = True
                a.vy = max(a.vy, 0.0)

    def _move_circle(self, a, dx, dy, grid, kin):
        rad = a.w * 0.5
        steps = min(16, int(max(abs(dx), abs(dy)) / max(1.0, rad)) + 1)
        sx, sy = dx / steps, dy / steps
        for _ in range(steps):
            prev_b = a.y + rad
            a.x += sx
            a.y += sy
            for o in self._obstacles(a.x - rad, a.y - rad, a.x + rad, a.y + rad, grid, kin, a):
                l, t, r, b, kind, ref = o
                if kind == 1 and (a.vy < 0 or prev_b > t + 0.5):
                    continue
                if ref is not None and ref.shape == "circle":
                    ddx, ddy = a.x - ref.x, a.y - ref.y
                    d = _hyp(ddx, ddy)
                    pen = rad + ref.w * 0.5 - d
                    if pen <= 0:
                        continue
                    nx, ny = (ddx / d, ddy / d) if d > 1e-9 else (0.0, -1.0)
                else:
                    px = l if a.x < l else r if a.x > r else a.x
                    py = t if a.y < t else b if a.y > b else a.y
                    ddx, ddy = a.x - px, a.y - py
                    d2 = ddx * ddx + ddy * ddy
                    if d2 >= rad * rad:
                        continue
                    if d2 > 1e-12:
                        d = _math.sqrt(d2)
                        nx, ny, pen = ddx / d, ddy / d, rad - d
                    else:  # 가운데가 벽 속: 가장 가까운 면으로
                        cand = ((a.x - l, -1.0, 0.0), (r - a.x, 1.0, 0.0), (a.y - t, 0.0, -1.0), (b - a.y, 0.0, 1.0))
                        dist, nx, ny = min(cand)
                        pen = dist + rad
                a.x += nx * pen
                a.y += ny * pen
                vn = a.vx * nx + a.vy * ny
                if vn < 0:
                    e = a.bounce if abs(vn) * a.bounce > self._rest else 0.0
                    a.vx -= (1 + e) * vn * nx
                    a.vy -= (1 + e) * vn * ny
                if ny < -0.5:
                    a.on_ground = a._support = True
                    if ref is not None and ref.body == "kinematic":
                        a._carrier = ref
                elif ny > 0.5:
                    a.on_ceiling = True
                if nx < -0.5:
                    a.on_wall = 1
                elif nx > 0.5:
                    a.on_wall = -1

    def _bounced(self, v, bounce):
        nv = -v * bounce
        return nv if abs(nv) > self._rest else 0.0

    def _keep_inside(self, a):
        b = self._bounds
        if b is None:
            return
        bx, by, bw, bh = b
        hw, hh = a.w * 0.5, a.h * 0.5
        if a.x - hw < bx:
            a.x = bx + hw
            a.vx = -self._bounced(-a.vx, a.bounce) if a.vx < 0 else a.vx
            a.on_wall = -1
        elif a.x + hw > bx + bw:
            a.x = bx + bw - hw
            a.vx = self._bounced(a.vx, a.bounce) if a.vx > 0 else a.vx
            a.on_wall = 1
        if a.y - hh < by:
            a.y = by + hh
            a.vy = -self._bounced(-a.vy, a.bounce) if a.vy < 0 else a.vy
            a.on_ceiling = True
        elif a.y + hh > by + bh:
            a.y = by + bh - hh
            a.vy = self._bounced(a.vy, a.bounce) if a.vy > 0 else a.vy
            a.on_ground = a._support = True

    def _resolve_dynamic(self, dyn):
        """서로 겹친 물체들을 밀어내요. 아래(바닥에 받쳐진 것)부터 여러 번 풀어서 쌓아도 덜 파고들어요."""
        grid = _grid(dyn, 1.0)
        pairs = []
        done = set()
        for cell in grid.values():
            if len(cell) < 2:
                continue
            for i in range(len(cell)):
                a = cell[i]
                for j in range(i + 1, len(cell)):
                    b = cell[j]
                    key = (id(a), id(b)) if id(a) < id(b) else (id(b), id(a))
                    if key not in done:
                        done.add(key)
                        pairs.append((a, b))
        if not pairs:
            return
        pairs.sort(key=lambda p: -max(p[0].y, p[1].y))
        for _ in range(4):
            for a, b in pairs:
                self._resolve_pair(a, b)

    def _resolve_pair(self, a, b):
        ac, bc = a.shape == "circle", b.shape == "circle"
        if ac and bc:
            dx, dy = b.x - a.x, b.y - a.y
            d = _hyp(dx, dy)
            pen = a.w * 0.5 + b.w * 0.5 - d
            if pen <= 0:
                return
            nx, ny = (dx / d, dy / d) if d > 1e-9 else (0.0, 1.0)
        elif ac or bc:
            c, rr = (a, b) if ac else (b, a)
            hw, hh = rr.w * 0.5, rr.h * 0.5
            px = clamp(c.x, rr.x - hw, rr.x + hw)
            py = clamp(c.y, rr.y - hh, rr.y + hh)
            dx, dy = c.x - px, c.y - py
            d = _hyp(dx, dy)
            rad = c.w * 0.5
            if d >= rad:
                return
            if d > 1e-9:
                nx, ny, pen = dx / d, dy / d, rad - d   # 사각형 → 원 쪽
            else:
                ox, oy = hw - abs(c.x - rr.x), hh - abs(c.y - rr.y)
                if ox < oy:
                    nx, ny, pen = (1.0 if c.x > rr.x else -1.0), 0.0, ox + rad
                else:
                    nx, ny, pen = 0.0, (1.0 if c.y > rr.y else -1.0), oy + rad
            if c is a:   # a → b 쪽으로 맞추기
                nx, ny = -nx, -ny
        else:
            ox = (a.w + b.w) * 0.5 - abs(a.x - b.x)
            oy = (a.h + b.h) * 0.5 - abs(a.y - b.y)
            if ox <= 0 or oy <= 0:
                return
            if ox < oy:
                nx, ny, pen = (1.0 if b.x > a.x else -1.0), 0.0, ox
            else:
                nx, ny, pen = 0.0, (1.0 if b.y > a.y else -1.0), oy
        ia, ib = 1 / a.mass, 1 / b.mass
        if ny > 0.5 and b._support and not a._support:      # b 가 바닥에 받쳐져 있으면 b 는 꿈쩍 안 해요
            ib = 0.0
            a._support = True
        elif ny < -0.5 and a._support and not b._support:
            ia = 0.0
            b._support = True
        corr = pen / (ia + ib)
        a.x -= nx * corr * ia
        a.y -= ny * corr * ia
        b.x += nx * corr * ib
        b.y += ny * corr * ib
        vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
        if vn < 0:
            e = max(a.bounce, b.bounce)
            if abs(vn) * e <= self._rest:
                e = 0.0
            j = -(1 + e) * vn / (ia + ib)
            a.vx -= j * ia * nx
            a.vy -= j * ia * ny
            b.vx += j * ib * nx
            b.vy += j * ib * ny
        if ny > 0.5:
            a.on_ground = True
            b.on_ceiling = True
        elif ny < -0.5:
            b.on_ground = True
            a.on_ceiling = True
        if nx > 0.5:
            a.on_wall, b.on_wall = 1, -1
        elif nx < -0.5:
            a.on_wall, b.on_wall = -1, 1

    # ----- JS 바탕으로 물리 -----
    def _core_step(self, dt):
        """물체 값을 칸마다 배열로 통째로 바탕에 넘기고(부르기 몇 번), 물리를 돌린 뒤 통째로 받아요."""
        import array as _array
        c = self._core
        if c is None:
            c = self._core = _CoreWorld.new(64)
        acts = self.actors
        n = len(acts)
        c.load(n)
        c.gx, c.gy = self._gravity
        b = self._bounds
        c.bounds = None if b is None else _to_js_list(b)
        key = [(id(m), m._version) for m in self.maps]
        if key != self._core_maps:
            self._core_maps = key
            c.setMaps(_to_js_list([_to_js_obj(rows=["".join(r) for r in m._grid], size=m.size, solid="".join(sorted(m.solid)),
                                                  oneway="".join(sorted(m.oneway)), x=m.x, y=m.y) for m in self.maps]))
        if n:
            index = {id(a): i for i, a in enumerate(acts)}
            D = _array.array
            put = (
                ("x", "d", [a.x for a in acts]), ("y", "d", [a.y for a in acts]),
                ("vx", "d", [a.vx for a in acts]), ("vy", "d", [a.vy for a in acts]),
                ("w", "d", [a.w for a in acts]), ("h", "d", [a.h for a in acts]),
                ("gravity", "d", [a.gravity for a in acts]), ("bounce", "d", [a.bounce for a in acts]),
                ("friction", "d", [a.friction for a in acts]), ("drag", "d", [a.drag for a in acts]),
                ("mass", "d", [a.mass for a in acts]), ("maxSpeed", "d", [a.max_speed or 0.0 for a in acts]),
                ("uid", "d", [a._uid for a in acts]),
                ("body", "B", [_BODY_NUM[a.body] for a in acts]), ("shape", "B", [a.shape == "circle" for a in acts]),
                ("sensor", "B", [a.sensor for a in acts]), ("oneway", "B", [a.oneway for a in acts]),
                ("support", "B", [a._support for a in acts]),
                ("carrier", "i", [index.get(id(a._carrier), -1) if a._carrier is not None else -1 for a in acts]),
            )
            for field, code, values in put:
                getattr(c, field).subarray(0, n).assign(D(code, values))
        want = bool(self._handlers) or any(a._has_hit for a in acts)
        c.step(dt, _to_js_obj(events=want))
        if n:
            D = _array.array
            got = {}
            for field, code in (("x", "d"), ("y", "d"), ("vx", "d"), ("vy", "d"), ("dx", "d"), ("dy", "d"),
                                ("onGround", "B"), ("onCeiling", "B"), ("onWall", "b"), ("support", "B"), ("carrier", "i")):
                buf = D(code, bytes(n * D(code).itemsize))
                getattr(c, field).subarray(0, n).assign_to(buf)
                got[field] = buf
            X, Y, VX, VY, DX, DY = got["x"], got["y"], got["vx"], got["vy"], got["dx"], got["dy"]
            G, CE, WL, SP, CA = got["onGround"], got["onCeiling"], got["onWall"], got["support"], got["carrier"]
            for i, a in enumerate(acts):
                a.x, a.y, a.vx, a.vy, a._dx, a._dy = X[i], Y[i], VX[i], VY[i], DX[i], DY[i]
                a.on_ground, a.on_ceiling, a.on_wall, a._support = bool(G[i]), bool(CE[i]), WL[i], bool(SP[i])
                a._carrier = acts[CA[i]] if CA[i] >= 0 else None
        if want:
            pairs = c.beginPairs.to_py()
            self._dispatch([(acts[p[0]], acts[p[1]]) for p in pairs])
        else:
            self._pairs = set()

    def _events(self):
        handlers = self._handlers
        if not handlers and not any(a._has_hit for a in self.actors):
            self._pairs = set()
            return
        cur = set()
        order = []
        for cell in _grid([a for a in self.actors if a.alive], 1.0).values():
            if len(cell) < 2:
                continue
            for i in range(len(cell)):
                a = cell[i]
                for j in range(i + 1, len(cell)):
                    b = cell[j]
                    key = (id(a), id(b)) if id(a) < id(b) else (id(b), id(a))
                    if key in cur or not _overlap(a, b, 0.5):
                        continue
                    cur.add(key)
                    if key not in self._pairs:
                        order.append((a, b))
        self._pairs = cur
        self._dispatch(order)

    def _dispatch(self, order):
        handlers = self._handlers
        for a, b in order:
            if not (a.alive and b.alive):
                continue
            if a._has_hit:
                a.on_hit(b)
            if b._has_hit and a.alive and b.alive:
                b.on_hit(a)
            for ta, tb, fn in handlers:
                if not (a.alive and b.alive):
                    break
                if ta in a.tags and tb in b.tags:
                    fn(a, b)
                elif ta in b.tags and tb in a.tags:
                    fn(b, a)

    # ----- 그리기 -----
    def draw(self):
        """카메라로 비춘 세계를 그려요: 지도 → 물체(layer 낮은 것부터) → 파티클."""
        _s.world_drawn = True
        cam = self.camera
        push()
        cam._apply()
        l, t, vw, vh = cam.view()
        r, b = l + vw + 64, t + vh + 64
        l, t = l - 64, t - 64
        items = [(m.layer, 0, i, m) for i, m in enumerate(self.maps)]
        items += [(a.layer, 1, i, a) for i, a in enumerate(self.actors)
                  if a.alive and a.visible and a.x + a.w * a.scale >= l and a.x - a.w * a.scale <= r
                  and a.y + a.h * a.scale >= t and a.y - a.h * a.scale <= b]
        items.sort(key=lambda it: it[:3])
        for it in items:
            it[3].draw()
        if self._particles:
            self._draw_particles()
        pop()

    def _has_content(self):
        return bool(self.maps or self._particles or any(a.alive and a.visible for a in self.actors))

    def __repr__(self):
        return f"<World 물체 {len(self.actors)}개, 지도 {len(self.maps)}개>"


def _to_js_list(v):
    from pyodide.ffi import to_js
    return to_js(list(v))


def _to_js_obj(**kw):
    from pyodide.ffi import to_js
    from js import Object
    return to_js(kw, dict_converter=Object.fromEntries)


def _current_world():
    return _s.world


# =====================================================================
# 장면 (Scene)
# =====================================================================

class Scene:
    """게임의 한 화면 (시작 화면, 게임, 끝 화면 …). 물려받아 start / update / draw 를 고쳐 써요.

    class Title(game.Scene):
        def draw(self):
            game.clear("black")
            if game.button("시작", 380, 300):
                game.go(Play)

    game.run(Title)

    장면마다 자기 세계(self.world)가 있어서, 장면을 바꾸면 물체도 새로 시작해요.
    """
    world = None

    def start(self):
        """장면이 시작될 때 한 번 (물체 만들기)."""

    def update(self, dt):
        """매 프레임."""

    def draw(self):
        """매 프레임 update 다음에. 기본: 배경색으로 칠하고 세계를 그려요."""
        clear(self.world.background or "#000000")
        self.world.draw()

    def end(self):
        """다른 장면으로 바뀔 때 한 번."""


class _FunctionScene(Scene):
    """def update(dt): / def draw(): 로 만든 게임 (장면 없이)."""

    def __init__(self, update_fn, draw_fn):
        self.update_fn = update_fn
        self.draw_fn = draw_fn
        self.fn_arity = _call_arity(update_fn) if update_fn is not None else 1

    def update(self, dt):
        if self.update_fn is not None:
            if self.fn_arity >= 1:
                self.update_fn(dt)
            else:
                self.update_fn()

    def draw(self):
        if self.draw_fn is not None:
            self.draw_fn()


def run(scene=None, draw=None):
    """게임을 시작해요.
    - game.run() : 같은 이름의 update(dt), draw() 함수를 찾아 써요 (안 써도 저절로 불러요)
    - game.run(Title) : 장면(Scene)으로 시작해요
    이 줄 다음에 쓴 코드도 먼저 다 실행된 뒤에 게임이 시작돼요."""
    if isinstance(scene, type) and issubclass(scene, Scene) or isinstance(scene, Scene):
        _s.run_called = True
        _enter(scene)
        return
    ns = _s.namespace
    update_fn = scene if scene is not None else ns.get("update")
    draw_fn = draw if draw is not None else ns.get("draw")
    for fn, name in ((update_fn, "update"), (draw_fn, "draw")):
        if fn is not None and not callable(fn):
            raise TypeError(f"{name} 은(는) 함수여야 해요")
    sc = _FunctionScene(update_fn, draw_fn)
    sc.world = _s.world
    sc._arity = 1
    _s.scene = sc
    _s.run_called = True


def go(scene):
    """다른 장면으로 바꿔요 (이번 프레임이 끝난 뒤). 장면 class 나 장면 하나를 넘겨요."""
    if not (isinstance(scene, type) and issubclass(scene, Scene) or isinstance(scene, Scene)):
        raise TypeError("go() 에는 game.Scene 을 물려받은 장면을 넘겨요")
    if _s.scene is None:
        run(scene)
    else:
        _s.next_scene = scene


def restart():
    """지금 장면을 처음부터 다시 시작해요 (장면으로 만든 게임에서)."""
    sc = _s.scene
    if sc is None or isinstance(sc, _FunctionScene):
        raise RuntimeError("restart() 는 game.Scene 으로 만든 게임에서 써요. 함수로 만든 게임은 world.clear() 로 지우고 다시 만들어요")
    go(type(sc))


def scene():
    """지금 장면."""
    return _s.scene


def _enter(sc):
    global world
    old = _s.scene
    if old is not None and not isinstance(old, _FunctionScene):
        old.end()
    if isinstance(sc, type):
        sc = sc()
    sc.world = World()
    sc._arity = _call_arity(sc.update)
    _s.world = world = sc.world
    _s.scene = sc
    _s.timers = []
    _s.tweens = []
    _s.dialog = []
    sc.start()


# =====================================================================
# 타이머·트윈
# =====================================================================

class _Timer:
    """after / every 가 돌려주는 타이머. .cancel() 취소, .pause() 멈춤, .resume() 다시, .running 도는 중인지, .left 남은 초."""
    __slots__ = ("fn", "left", "every", "alive", "paused")

    def __init__(self, fn, left, every):
        self.fn, self.left, self.every, self.alive, self.paused = fn, left, every, True, False

    def cancel(self):
        """타이머를 없애요 (다시 못 켜요)."""
        self.alive = False

    def pause(self):
        """남은 시간을 그대로 두고 멈춰요."""
        self.paused = True

    def resume(self):
        """멈춘 곳부터 다시 흘러요."""
        self.paused = False

    @property
    def running(self):
        """지금 흐르고 있는지 (취소·멈춤·끝나지 않았는지)."""
        return self.alive and not self.paused


def after(seconds, fn):
    """seconds 초 뒤에 fn() 을 한 번 불러요. 돌려받은 것의 .cancel() 로 취소해요."""
    if not callable(fn):
        raise TypeError("after(초, 함수) 처럼 함수를 넘겨요")
    t = _Timer(fn, _num(seconds, "seconds"), None)
    _s.timers.append(t)
    return t


def every(seconds, fn):
    """seconds 초마다 fn() 을 불러요 (적 만들기 등)."""
    if not callable(fn):
        raise TypeError("every(초, 함수) 처럼 함수를 넘겨요")
    sec = max(0.001, _num(seconds, "seconds"))
    t = _Timer(fn, sec, sec)
    _s.timers.append(t)
    return t


def _ease_bounce(t):
    if t < 1 / 2.75:
        return 7.5625 * t * t
    if t < 2 / 2.75:
        t -= 1.5 / 2.75
        return 7.5625 * t * t + 0.75
    if t < 2.5 / 2.75:
        t -= 2.25 / 2.75
        return 7.5625 * t * t + 0.9375
    t -= 2.625 / 2.75
    return 7.5625 * t * t + 0.984375


_EASES = {
    "linear": lambda t: t,
    "in": lambda t: t * t,
    "out": lambda t: 1 - (1 - t) * (1 - t),
    "smooth": lambda t: t * t * (3 - 2 * t),
    "back": lambda t: 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
    "bounce": _ease_bounce,
    "elastic": lambda t: t if t in (0, 1) else 2 ** (-10 * t) * _math.sin((t * 10 - 0.75) * (2 * _math.pi / 3)) + 1,
}


class _Tween:
    __slots__ = ("obj", "props", "time", "seconds", "ease", "then", "alive")

    def cancel(self):
        self.alive = False


def tween(obj, seconds, ease="smooth", then=None, **targets):
    """obj 의 값을 seconds 초 동안 부드럽게 바꿔요.
    game.tween(door, 0.5, y=100)  /  game.tween(hero, 0.3, "back", alpha=0)  /  game.tween(game.world.camera, 1, zoom=2)
    ease: linear, in, out, smooth, back, bounce, elastic.  then=함수 를 주면 끝날 때 불러요."""
    if ease not in _EASES:
        raise ValueError(f"ease 는 {', '.join(_EASES)} 중 하나예요")
    if not targets:
        raise ValueError("바꿀 값을 이름=값 으로 넘겨요. 예: game.tween(hero, 0.5, x=300)")
    is_dict = isinstance(obj, dict)
    tw = _Tween()
    tw.props = []
    for name, end in targets.items():
        start = obj[name] if is_dict else getattr(obj, name)
        tw.props.append((name, float(start), _num(end, name)))
    tw.obj, tw.time, tw.seconds = obj, 0.0, max(0.0001, _num(seconds, "seconds"))
    tw.ease, tw.then, tw.alive = _EASES[ease], then, True
    _s.tweens.append(tw)
    return tw


def _tick_timers(dt):
    if _s.timers:
        for t in list(_s.timers):
            if not t.alive or t.paused:
                continue
            t.left -= dt
            if t.left <= 0:
                if t.every is None:
                    t.alive = False
                else:
                    t.left += t.every
                t.fn()
        _s.timers = [t for t in _s.timers if t.alive]
    if _s.tweens:
        for tw in list(_s.tweens):
            if not tw.alive:
                continue
            tw.time += dt
            k = min(1.0, tw.time / tw.seconds)
            e = tw.ease(k)
            for name, a, b in tw.props:
                v = a + (b - a) * e
                if isinstance(tw.obj, dict):
                    tw.obj[name] = v
                else:
                    setattr(tw.obj, name, v)
            if k >= 1:
                tw.alive = False
                if tw.then is not None:
                    tw.then()
        _s.tweens = [t for t in _s.tweens if t.alive]


# =====================================================================
# UI (화면에 붙어 있는 것: 카메라와 상관없이 화면 자리로 그려요)
# =====================================================================

def _in(px, py, x, y, w, h):
    return x <= px <= x + w and y <= py <= y + h


def button(label, x, y, w=200, h=60, color="#2b3a55", text_color="white", size=None, key=None, round=14):
    """버튼을 그리고, 이번 프레임에 눌렀으면 True. draw() 안에서 써요.
    if game.button("다시 하기", 380, 300): ...      key="enter" 를 주면 그 키로도 눌러져요."""
    x, y, w, h = _num(x, "x"), _num(y, "y"), _num(w, "너비"), _num(h, "높이")
    size = h * 0.42 if size is None else _num(size, "size")
    clicked = any(_in(px, py, x, y, w, h) for _, px, py in _s.downs)
    held = any(_in(px, py, x, y, w, h) for _, px, py in _s.pointers)
    p = _s.pointer_pos
    hover = p is not None and _in(p[0], p[1], x, y, w, h)
    rect(x, y + 4, w, h, "rgba(0,0,0,0.35)", 0, round)
    oy = 3 if held else 0
    rect(x, y + oy, w, h, color, 0, round)
    if hover and not held:
        rect(x, y, w, h, "rgba(255,255,255,0.12)", 0, round)
    rect(x, y + oy, w, h, "rgba(255,255,255,0.22)", 2, round)
    _text_cmd(label, x + w / 2, y + oy + (h - size * 1.2) / 2, size, text_color, "center", True, None, -1)
    if key is not None and key_pressed(key):
        clicked = True
    return clicked


def bar(x, y, w, h, value, max_value=100, color="#e5484d", back="rgba(0,0,0,0.55)", border="rgba(255,255,255,0.8)",
        round=None, label=None):
    """체력바·진행 막대. value / max_value 만큼 채워요."""
    x, y, w, h = _num(x, "x"), _num(y, "y"), _num(w, "너비"), _num(h, "높이")
    rd = h / 2 if round is None else _num(round, "round")
    k = clamp(_num(value, "value") / _num(max_value, "max_value"), 0.0, 1.0) if max_value else 0.0
    rect(x, y, w, h, back, 0, rd)
    if k > 0:
        rect(x, y, max(w * k, min(w, rd * 2)), h, color, 0, rd)
    if border:
        rect(x, y, w, h, border, 2, rd)
    if label is not None:
        _text_cmd(label, x + w / 2, y + h / 2 - h * 0.36, h * 0.7, "white", "center", True, None, -1)


def panel(x, y, w, h, color="rgba(14,18,32,0.88)", border="rgba(255,255,255,0.25)", round=16):
    """글 상자·메뉴 바탕."""
    rect(x, y, w, h, color, 0, round)
    if border:
        rect(x, y, w, h, border, 2, round)


def say(text, name=None, color="#ffd685", speed=45):
    """화면 아래에 대화 상자를 띄워요. 글자가 한 자씩 나오고, 톡 누르거나 space/enter 로 넘겨요.
    목록을 주면 차례로 보여 줘요. 대화 중에는 game.talking() 이 True 예요."""
    lines = text if isinstance(text, (list, tuple)) else [text]
    for line in lines:
        _s.dialog.append({"text": str(line), "name": None if name is None else str(name), "color": _color(color),
                          "speed": max(1.0, _num(speed, "speed")), "shown": 0.0})


def talking():
    """대화 상자가 떠 있으면 True (그동안 주인공을 멈추게 할 때)."""
    return bool(_s.dialog)


_ADVANCE_KEYS = ("space", "enter", "z", "x", "pad_a")


def _dialog_input(dt):
    d = _s.dialog
    if not d:
        return
    cur = d[0]
    cur["shown"] += cur["speed"] * dt
    pressed = [k for k in _ADVANCE_KEYS if k in _s.pressed]
    if pressed or _s.downs:
        if cur["shown"] < len(cur["text"]):
            cur["shown"] = float(len(cur["text"]))
        else:
            d.pop(0)
            sound("click", 0.5)
        for k in pressed:   # 대화를 넘긴 키·터치는 게임에는 안 보내요 (점프하지 않게)
            _s.pressed.discard(k)
        _s.taps, _s.downs = [], []


def _draw_dialog():
    d = _s.dialog
    if not d:
        return
    cur = d[0]
    m = max(16.0, WIDTH * 0.03)
    h = max(110.0, HEIGHT * 0.26)
    x, y, w = m, HEIGHT - h - m, WIDTH - 2 * m
    size = clamp(HEIGHT * 0.045, 16, 30)
    panel(x, y, w, h)
    ty = y + size * 0.8
    if cur["name"]:
        _text_cmd(cur["name"], x + size, ty, size * 0.9, cur["color"], "left", True, None, -1)
        ty += size * 1.35
    _text_cmd(cur["text"], x + size, ty, size, "white", "left", False, w - size * 2, int(cur["shown"]))
    if cur["shown"] >= len(cur["text"]) and int(_s.time * 2.5) % 2 == 0:
        _text_cmd("▼", x + w - size * 1.6, y + h - size * 1.5, size * 0.8, cur["color"], "left", False, None, -1)


def joystick(side="left", radius=70, keys=True, show=True):
    """화면에 손가락을 대고 끄는 조이스틱. (x, y) 를 -1 ~ 1 로 돌려줘요 (오른쪽·아래가 +).
    side="left" 면 화면 왼쪽 절반에서, "right" 면 오른쪽 절반에서 시작해요.
    손가락이 없으면 키보드(왼쪽: 방향키·WASD)로 같은 값을 돌려줘요. update() 안에서 불러요."""
    if side not in ("left", "right", "any"):
        raise ValueError("side 는 'left', 'right', 'any' 중 하나예요")
    radius = max(10.0, _num(radius, "radius"))
    st = _s.sticks.get(side)
    if st is None:
        st = _s.sticks[side] = {"id": None, "ox": 0.0, "oy": 0.0, "v": (0.0, 0.0)}
    if st["id"] is None:
        for pid, px, py in _s.downs:
            if side == "any" or (side == "left") == (px < WIDTH / 2):
                st["id"], st["ox"], st["oy"] = pid, px, py
                break
    vx = vy = 0.0
    if st["id"] is not None:
        cur = next((p for p in _s.pointers if p[0] == st["id"]), None)
        if cur is None:
            st["id"] = None
        else:
            vx, vy = (cur[1] - st["ox"]) / radius, (cur[2] - st["oy"]) / radius
            d = _math.hypot(vx, vy)
            if d > 1:
                vx, vy = vx / d, vy / d
            elif d < 0.12:
                vx = vy = 0.0
    if st["id"] is None and keys and side != "right":
        held = _s.held
        vx = float(("right" in held or "d" in held)) - float(("left" in held or "a" in held))
        vy = float(("down" in held or "s" in held)) - float(("up" in held or "w" in held))
        if vx and vy:
            vx, vy = vx * 0.7071, vy * 0.7071
    if show and (st["id"] is not None or _s.touch):
        if st["id"] is not None:
            ox, oy = st["ox"], st["oy"]
        else:
            ox = radius + 40 if side != "right" else WIDTH - radius - 40
            oy = HEIGHT - radius - 40
        saved = _s.cmds
        _s.cmds = _s.overlay
        alpha = 1.0 if st["id"] is not None else 0.45
        circle(ox, oy, radius, f"rgba(255,255,255,{0.10 * alpha})")
        circle(ox, oy, radius, f"rgba(255,255,255,{0.35 * alpha})", 2)
        circle(ox + vx * radius, oy + vy * radius, radius * 0.42, f"rgba(255,255,255,{0.45 * alpha})")
        _s.cmds = saved
    st["v"] = (vx, vy)
    return (vx, vy)


def burst(x, y, count=16, color="orange", speed=180, life=0.6, size=4, gravity=0, spread=360, angle=0,
          fade=True, shrink=True):
    """(x, y) 에서 알갱이를 뿌려요 (지금 세계에). 자세한 것은 World.burst."""
    _s.world.burst(x, y, count, color, speed, life, size, gravity, spread, angle, fade, shrink)


def on_collide(tag_a, tag_b, fn=None):
    """지금 세계에서 tag_a 와 tag_b 물체가 닿기 시작하면 fn(a, b). @game.on_collide("hero", "coin") 처럼 써요."""
    return _s.world.on_collide(tag_a, tag_b, fn)


# =====================================================================
# 엔진 안쪽 (runner.py 가 불러요)
# =====================================================================

_core_reset = _reset


# =====================================================================
# 표 읽기 (B4.10.3 · A2.6): data.무기["펄스총"].피해  — 불씨가 실행 전에 기획실 표를 넣어 줘요
# 저장 (B4.10.1): game.state 는 늘 저장, game.save("칸1") / game.load("칸1") / game.slots()
# =====================================================================

_GAME_DATA = {"tables": {}}     # _set_data 로 바뀌어요 (실행이 바뀌어도 남아요 — 다음 실행 전 불씨가 다시 넣음)
_SAVES = {}                     # 칸 이름 → 저장 꼴 {판, 시각, 장면, 값들}
_SAVE_VERSION = 1


def _set_data(text):
    """불씨(일꾼)가 부르는 곳: {"tables": {표 이름: [{id, name, values: {칸: 값}}]}} JSON 글."""
    global _GAME_DATA
    d = _json.loads(text) if isinstance(text, str) else dict(text or {})
    _GAME_DATA = {"tables": dict(d.get("tables") or {})}


def _set_saves(text):
    """불씨가 실행 전에 이 게임 몫 저장소의 칸들을 넣어요: {칸 이름: 저장 꼴}."""
    global _SAVES
    _SAVES = dict(_json.loads(text) if isinstance(text, str) else (text or {}))


def _similar(word, names):
    import difflib
    near = difflib.get_close_matches(str(word), [str(n) for n in names], n=1, cutoff=0.5)
    return f" — 혹시 {near[0]}?" if near else ""


class _Row:
    """표의 줄 하나: 줄.피해 또는 줄["피해"]. 읽기만 해요."""
    __slots__ = ("_table", "_name", "_values")

    def __init__(self, table, name, values):
        object.__setattr__(self, "_table", table)
        object.__setattr__(self, "_name", name)
        object.__setattr__(self, "_values", values)

    def __getattr__(self, col):
        if col.startswith("__"):
            raise AttributeError(col)
        return self[col]

    def __getitem__(self, col):
        v = self._values
        if col not in v:
            raise KeyError(f"‘{self._table}’ 표 ‘{self._name}’ 줄에 ‘{col}’ 칸이 없어요{_similar(col, v)}")
        return v[col]

    def __setattr__(self, k, v):
        raise AttributeError("표 값은 읽기만 해요 — 게임이 바꾸는 값은 game.state 에 넣어요")

    def get(self, col, default=None):
        return self._values.get(col, default)

    @property
    def name(self):
        return self._name

    def __repr__(self):
        return f"<{self._table} {self._name}>"


class _Table:
    """표 하나: 표["펄스총"] 으로 줄, for 줄 in 표: 로 모든 줄, len(표)."""
    __slots__ = ("_name", "_rows")

    def __init__(self, name, rows):
        self._name = name
        self._rows = {}
        for r in rows:
            key = r.get("name") or r.get("id")
            self._rows[str(key)] = _Row(name, str(key), dict(r.get("values") or {}))
        for r in rows:  # id 로도 찾을 수 있게 (이름이 먼저)
            if r.get("id") is not None and str(r["id"]) not in self._rows:
                self._rows[str(r["id"])] = self._rows[str(r.get("name") or r["id"])]

    def __getitem__(self, row):
        r = self._rows.get(str(row))
        if r is None:
            raise KeyError(f"‘{self._name}’ 표에 ‘{row}’ 줄이 없어요{_similar(row, self.names())}")
        return r

    def __contains__(self, row):
        return str(row) in self._rows

    def names(self):
        """줄 이름 목록."""
        seen, out = set(), []
        for r in self._rows.values():
            if id(r) not in seen:
                seen.add(id(r))
                out.append(r.name)
        return out

    def __iter__(self):
        return iter([self._rows[n] for n in self.names()])

    def __len__(self):
        return len(self.names())

    def __repr__(self):
        return f"<{self._name} 표 {len(self)}줄>"


class _Data:
    """기획실 표 모음: data.무기 / data["무기"] → 표."""

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return table(name)

    def __getitem__(self, name):
        return table(name)

    def __contains__(self, name):
        return name in _GAME_DATA["tables"]

    def names(self):
        """표 이름 목록."""
        return list(_GAME_DATA["tables"])

    def __repr__(self):
        return f"<게임 표 {len(_GAME_DATA['tables'])}개>"


data = _Data()


def table(name):
    """기획실 표를 이름으로 읽어요: game.table("무기")["펄스총"].피해 (data.무기["펄스총"].피해 와 같아요)."""
    tables = _GAME_DATA["tables"]
    if name not in tables:
        raise KeyError(f"‘{name}’ 표가 없어요{_similar(name, tables)}")
    return _Table(name, tables[name])


def _save_slot(slot):
    slot = str(slot)
    if not slot.strip() or len(slot) > 40:
        raise ValueError("저장 칸 이름은 1~40글자예요 (예: \"칸1\")")
    return slot


def save(slot="자동"):
    """game.state 를 칸에 저장해요 (껐다 켜도 남아요). 저장할 수 있는 값: 수·글·참거짓·목록·사전."""
    slot = _save_slot(slot)
    try:
        values = _json.loads(_json.dumps({"state": state}, ensure_ascii=False))
    except (TypeError, ValueError) as e:
        raise TypeError(f"game.state 에 저장할 수 없는 값이 있어요 (수·글·참거짓·목록·사전만 돼요): {e}") from None
    sc = _s.scene
    entry = {"판": _SAVE_VERSION, "시각": round(_s.time, 3),
             "장면": type(sc).__name__ if sc is not None and not isinstance(sc, _FunctionScene) else None,
             "값들": values}
    _SAVES[slot] = entry
    _s.saved.append([slot, entry])
    return True


def load(slot="자동"):
    """칸에서 game.state 를 다시 꺼내요. 칸이 없으면 False (처음 하는 게임)."""
    slot = _save_slot(slot)
    entry = _SAVES.get(slot)
    if entry is None:
        return False
    state.clear()
    state.update((entry.get("값들") or {}).get("state") or {})
    return True


def slots():
    """저장된 칸 목록 [(칸 이름, 저장한 게임 시각), …]."""
    return [(k, v.get("시각", 0)) for k, v in _SAVES.items()]


def delete_save(slot):
    """칸을 지워요."""
    slot = _save_slot(slot)
    if _SAVES.pop(slot, None) is not None:
        _s.saved.append([slot, None])


state = {}


def _reset(namespace=None):
    global world, state
    _core_reset(namespace)
    state = {}
    if _GAME_DATA["tables"] and namespace is not None:
        namespace.setdefault("data", data)   # 블록이 만든 코드가 data.표[줄].칸 으로 읽어요
    _s.world = world = World()
    _s.scene = None
    _s.next_scene = None
    _s.timers = []
    _s.tweens = []
    _s.dialog = []
    _s.sticks = {}
    _s.map_count = 0
    _s.world_drawn = False
    _s.actor_drawn = False
    _s.hinted = False


def _auto_start(namespace):
    """사용자 코드를 다 실행한 뒤: 게임 반복을 시작해야 하면 True."""
    if not _s.run_called:
        if callable(namespace.get("update")) or callable(namespace.get("draw")) or _s.world.needs_loop() \
                or _s.timers or _s.tweens or _s.dialog or getattr(_s, "turtle", None) is not None:
            run()
    return _s.scene is not None


def _still():
    """반복 없이 그린 그림 한 장 (없으면 None)."""
    w = _s.world
    if not (_has_output() or _s.size_changed or w._has_content() or _s.dialog):
        return None
    if w._has_content() and not _s.world_drawn and not _s.actor_drawn:
        saved = _s.cmds
        _s.cmds = []
        clear(w.background or "#000000")
        w.draw()
        _s.cmds.extend(saved)
    _finish_overlay()
    return _end_frame()


def _finish_overlay():
    for _ in range(_s.depth):
        _s.cmds.append(["pop"])
    _s.depth = 0
    if _s.dialog:
        saved = _s.cmds
        _s.cmds = _s.overlay
        _draw_dialog()
        _s.cmds = saved
    if _s.overlay:
        _s.cmds.extend(_s.overlay)
        _s.overlay = []


def _turtle_own(fn):
    """from turtle import * 로 들어온 turtle.update 같은 것은 사용자 함수가 아니에요."""
    return fn is None or getattr(fn, "__module__", None) == "turtle"


def _step(dt, data):
    """한 프레임 전부: 입력 → 대화 → 타이머 → update → 세계(물리) → draw → 맨 위(UI) → 장면 바꾸기."""
    _begin_frame(data)
    sc = _s.scene
    _s.world_drawn = _s.actor_drawn = False
    _dialog_input(dt)
    _tick_timers(dt)
    ts = getattr(_s, "turtle", None)
    if ts is not None:   # import turtle: 거북이 움직임을 보여 주고 그려요 (사용자 update/draw 는 그 위에)
        only_turtle = (isinstance(sc, _FunctionScene) and _turtle_own(sc.update_fn) and _turtle_own(sc.draw_fn)
                       and not sc.world.needs_loop() and not _s.timers and not _s.tweens and not _s.dialog)
        ts.frame(dt, only_turtle)
    if sc._arity >= 1:
        sc.update(dt)
    else:
        sc.update()
    sc.world.step(dt)
    if isinstance(sc, _FunctionScene) and sc.draw_fn is None:
        saved = _s.cmds   # update 에서 그린 것은 세계 위에 보이게
        _s.cmds = []
        if sc.world._has_content():
            clear(sc.world.background or "#000000")
            sc.world.draw()
        _s.cmds.extend(saved)
    else:
        sc.draw()
        if (not _s.world_drawn and not _s.actor_drawn and not _s.hinted and _s.frame >= 2
                and sc.world._has_content()):
            _s.hinted = True
            print("알림: 물체(Actor)나 지도를 만들었는데 draw() 안에서 game.world.draw() 를 부르지 않아서 안 보여요. "
                  "배경을 칠한 다음 game.world.draw() 를 써 보세요.", file=_sys.stderr)
    _finish_overlay()
    if _s.next_scene is not None:
        nxt, _s.next_scene = _s.next_scene, None
        _enter(nxt)
    return _end_frame()


_reset()
