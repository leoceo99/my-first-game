"""불씨 게임 엔진의 파이썬 쪽 (import game).

이 모듈은 그리기 명령을 목록으로 모아 두기만 해요. 매 프레임 끝에 그 목록을 화면 쪽(js/game/render.js)으로 넘기면
화면 쪽이 실제로 그려요. 입력(키보드·터치·게임패드)은 매 프레임 시작할 때 화면 쪽에서 받아 와요.
자세한 설계는 design/game-engine.md 에 있어요.
"""
import math as _math
import random as _stdrandom

WIDTH = 960
HEIGHT = 540

_SOUNDS = ("coin", "jump", "hit", "boom", "laser", "powerup", "click")
_WAVES = ("sine", "square", "sawtooth", "triangle")
_BLENDS = {
    "normal": "source-over", "add": "lighter", "multiply": "multiply", "screen": "screen",
    "overlay": "overlay", "darken": "darken", "lighten": "lighten",
}


class _State:
    def __init__(self):
        self.cmds = []          # 이번 프레임 그리기 명령
        self.requests = []      # 그림 불러오기 같은 한 번만 하는 부탁
        self.sounds = []
        self.ui = None          # 화면 버튼 설정이 바뀌면 여기에
        self.size_changed = False
        self.run_called = False
        self.quit = False
        self.held = set()
        self.pressed = set()
        self.released = set()
        self.pointers = []      # [(id, x, y)]
        self.taps = []          # [(x, y)]
        self.downs = []         # 이번 프레임에 닿은 손가락 [(번호, x, y)]
        self.ups = []           # 이번 프레임에 뗀 손가락 [(번호, x, y)]
        self.touch = False      # 터치 화면에서 한 번이라도 눌렀는지
        self.pointer_down = False
        self.pointer_pos = None
        self.images = {}        # 이름 → (너비, 높이), 다 불러온 그림만
        self.image_names = set()  # 불러오라고 한 그림 이름 (아직 못 불러온 것도)
        self.sheets = {}        # 이름 → (한 칸 너비, 한 칸 높이)  (load_sheet)
        self.overlay = []       # 맨 위에 그릴 것 (조이스틱, 대화 상자)
        self.time = 0.0
        self.frame = 0
        self.fps = 0.0
        self.depth = 0          # push/pop 짝 맞추기
        self.rng = None         # game.random 의 씨앗 상태 (seed 로 정하거나, 처음 쓸 때 실행 씨앗에서)
        self.saved = []         # 이번 프레임에 저장한 칸 [[칸 이름, 저장 꼴], …] → 화면이 저장소에 써요
        self.namespace = {}     # 사용자 코드가 실행되는 이름 공간 (update, draw 를 찾는 곳)


_s = _State()


def _reset(namespace=None):
    """실행할 때마다 처음 상태로 (runner.py 가 불러요)."""
    global _s, WIDTH, HEIGHT
    _s = _State()
    _s.namespace = namespace if namespace is not None else {}
    WIDTH, HEIGHT = 960, 540


# ---------- 색 ----------

def _color(c):
    if c is None:
        return None
    if isinstance(c, str):
        return c
    if isinstance(c, (tuple, list)):
        if len(c) == 3:
            r, g, b = c
            return f"rgb({int(r)},{int(g)},{int(b)})"
        if len(c) == 4:
            r, g, b, a = c
            return f"rgba({int(r)},{int(g)},{int(b)},{float(a)})"
    raise TypeError(f"색은 'gold', '#ffd685', (255, 214, 133) 처럼 써요. 받은 값: {c!r}")


def _num(v, name):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise TypeError(f"{name}에는 숫자를 넣어요. 받은 값: {v!r}")
    return float(v)


# ---------- 그림판 ----------

def screen(width=960, height=540):
    """그림판 크기를 정해요 (게임 속 단위). 화면에는 크기에 맞춰 늘리거나 줄여서 보여 줘요."""
    global WIDTH, HEIGHT
    w, h = int(_num(width, "너비")), int(_num(height, "높이"))
    if not (16 <= w <= 4096 and 16 <= h <= 4096):
        raise ValueError("그림판 크기는 16 ~ 4096 사이로 정해요")
    WIDTH, HEIGHT = w, h
    _s.size_changed = True


def quit():
    """이번 프레임이 끝나면 게임을 끝내요."""
    _s.quit = True


# ---------- 그리기 ----------

def clear(color="black"):
    """그림판 전체를 한 색으로 칠해요."""
    _s.cmds.append(["clear", _color(color)])


def rect(x, y, w, h, color="white", line=0, round=0):
    """사각형. line 이 0 이면 속을 칠하고, 0보다 크면 그 굵기로 테두리만 그려요. round 는 모서리 둥글기."""
    _s.cmds.append(["rect", _num(x, "x"), _num(y, "y"), _num(w, "너비"), _num(h, "높이"),
                    _color(color), _num(line, "line"), _num(round, "round")])


def circle(x, y, r, color="white", line=0):
    """원. (x, y) 가 가운데, r 이 반지름."""
    _s.cmds.append(["circle", _num(x, "x"), _num(y, "y"), max(0.0, _num(r, "반지름")), _color(color), _num(line, "line")])


def ellipse(x, y, rx, ry, color="white", line=0):
    """타원. rx 는 가로 반지름, ry 는 세로 반지름."""
    _s.cmds.append(["ellipse", _num(x, "x"), _num(y, "y"), max(0.0, _num(rx, "rx")), max(0.0, _num(ry, "ry")),
                    _color(color), _num(line, "line")])


def line(x1, y1, x2, y2, color="white", width=2):
    """선."""
    _s.cmds.append(["line", _num(x1, "x1"), _num(y1, "y1"), _num(x2, "x2"), _num(y2, "y2"),
                    _color(color), _num(width, "width")])


def polygon(points, color="white", line=0):
    """다각형. points 는 [(x, y), (x, y), ...] 처럼 점 목록."""
    flat = []
    for p in points:
        flat.append(_num(p[0], "x"))
        flat.append(_num(p[1], "y"))
    if len(flat) < 6:
        raise ValueError("다각형은 점이 3개 이상 필요해요")
    _s.cmds.append(["poly", flat, _color(color), _num(line, "line")])


def text(s, x, y, size=24, color="white", align="left", bold=False, width=None):
    """글자. (x, y) 는 글자의 왼쪽 위 (align="center" 면 가운데 위, "right" 면 오른쪽 위).
    width 를 주면 그 너비를 넘을 때 다음 줄로 넘겨요."""
    _text_cmd(s, x, y, size, color, align, bold, width, -1)


def _text_cmd(s, x, y, size, color, align, bold, width, reveal):
    if align not in ("left", "center", "right"):
        raise ValueError("align 은 'left', 'center', 'right' 중 하나예요")
    w = 0.0 if width is None else max(0.0, _num(width, "width"))
    _s.cmds.append(["text", str(s), _num(x, "x"), _num(y, "y"), _num(size, "size"), _color(color), align, bool(bold),
                    w, int(reveal)])


def image(name, x, y, w=None, h=None, angle=0, alpha=1, flip=False, center=True, part=None, frame=None):
    """불러온 그림(load_image, pixel_art, load_sheet)을 그려요.
    center=True 면 (x, y) 가 그림의 가운데예요. angle 은 도(°). part=(sx, sy, sw, sh) 로 그림의 일부만 그릴 수 있어요.
    frame 은 load_sheet 로 불러온 그림의 몇 번째 칸인지 (0 부터)."""
    size = _s.images.get(name)
    if frame is not None and part is None:
        part = _sheet_part(name, frame)
        if part is None:
            return  # 아직 못 불러왔어요
    if part is not None:
        part = [_num(v, "part") for v in part]
        if len(part) != 4:
            raise ValueError("part 는 (x, y, 너비, 높이) 네 숫자예요")
    if w is None or h is None:
        base_w, base_h = (part[2], part[3]) if part else (size or (0, 0))
        if w is None and h is None:
            w, h = base_w, base_h
        elif w is None:
            w = base_w * (h / base_h) if base_h else 0
        else:
            h = base_h * (w / base_w) if base_w else 0
    _s.cmds.append(["image", str(name), _num(x, "x"), _num(y, "y"), _num(w, "너비"), _num(h, "높이"),
                    _num(angle, "angle"), _num(alpha, "alpha"), bool(flip), bool(center), part])


def darkness(amount=0.85, lights=(), color="#03020a"):
    """화면을 어둡게 덮고, lights 자리만 밝게 뚫어요. lights 는 [(x, y, 반지름), ...].
    빛 하나는 (x, y, 반지름, 부드러움 0~1) 로도 쓸 수 있어요."""
    out = []
    for light in lights:
        if len(light) not in (3, 4):
            raise ValueError("빛은 (x, y, 반지름) 또는 (x, y, 반지름, 부드러움) 이에요")
        soft = light[3] if len(light) == 4 else 0.6
        out.append([_num(light[0], "x"), _num(light[1], "y"), max(0.0, _num(light[2], "반지름")),
                    min(1.0, max(0.0, _num(soft, "부드러움")))])
    _s.cmds.append(["dark", _color(color), min(1.0, max(0.0, _num(amount, "amount"))), out])


# ---------- 변환 ----------

def push():
    """지금의 위치·회전·크기·투명도를 저장해요. pop() 으로 되돌려요."""
    _s.depth += 1
    _s.cmds.append(["push"])


def pop():
    if _s.depth <= 0:
        raise RuntimeError("pop() 이 push() 보다 많아요")
    _s.depth -= 1
    _s.cmds.append(["pop"])


def translate(x, y):
    """앞으로 그릴 것들을 (x, y) 만큼 옮겨요."""
    _s.cmds.append(["translate", _num(x, "x"), _num(y, "y")])


def rotate(degrees):
    """앞으로 그릴 것들을 돌려요 (도 단위, 시계 방향)."""
    _s.cmds.append(["rotate", _math.radians(_num(degrees, "각도"))])


def scale(sx, sy=None):
    _s.cmds.append(["scale", _num(sx, "sx"), _num(sx if sy is None else sy, "sy")])


def opacity(alpha):
    """앞으로 그릴 것들의 불투명도 (0 = 투명, 1 = 그대로)."""
    _s.cmds.append(["alpha", min(1.0, max(0.0, _num(alpha, "alpha")))])


def blend(mode="normal"):
    """겹쳐 그리는 방식: normal, add(빛처럼 더하기), multiply, screen, overlay, darken, lighten"""
    if mode not in _BLENDS:
        raise ValueError(f"blend 는 {', '.join(_BLENDS)} 중 하나예요")
    _s.cmds.append(["blend", _BLENDS[mode]])


class camera:
    """with game.camera(x, y, zoom): 안에서 그린 것은 (x, y) 를 화면 가운데에 두고 zoom 배로 보여요."""

    def __init__(self, x, y, zoom=1, angle=0):
        self.x, self.y = _num(x, "x"), _num(y, "y")
        self.zoom, self.angle = _num(zoom, "zoom"), _num(angle, "angle")

    def __enter__(self):
        push()
        translate(WIDTH / 2, HEIGHT / 2)
        if self.angle:
            rotate(-self.angle)
        scale(self.zoom)
        translate(-self.x, -self.y)
        return self

    def __exit__(self, *exc):
        pop()
        return False


class paper:
    """도화지: 그린 것이 지워지지 않고 남아 있는 그림.

    with game.paper("bg"):          # 이 안에서 그린 것은 'bg' 도화지에 남아요 (한 번만 그리면 돼요)
        game.circle(100, 100, 30, "gold")
    game.image("bg", 0, 0, center=False)   # 매 프레임 도화지를 붙여요

    clear=True 면 그리기 전에 도화지를 깨끗이 지워요. 크기를 안 주면 그림판 크기예요.
    별이 많은 배경, 그림 그리기 놀이, 거북이 그림처럼 쌓이는 그림을 빠르게 그릴 때 써요."""

    def __init__(self, name, width=None, height=None, clear=False):
        self.name = str(name)
        self.w = int(_num(WIDTH if width is None else width, "너비"))
        self.h = int(_num(HEIGHT if height is None else height, "높이"))
        if not (1 <= self.w <= 4096 and 1 <= self.h <= 4096):
            raise ValueError("도화지 크기는 1 ~ 4096 사이예요")
        self.clear = bool(clear)

    def __enter__(self):
        self._saved = (_s.cmds, _s.depth)
        _s.cmds, _s.depth = [], 0
        return self

    def __exit__(self, *exc):
        cmds = _s.cmds + [["pop"]] * _s.depth
        _s.cmds, _s.depth = self._saved
        if exc[0] is None:
            _s.requests.append(["paper", self.name, self.w, self.h, self.clear, cmds])
            _s.images[self.name] = (self.w, self.h)
            _s.image_names.add(self.name)
        return False


# ---------- 그림 파일 ----------

def load_image(name, url):
    """주소(url)의 그림을 name 이라는 이름으로 불러와요. 다 불러오기 전에는 그려도 안 보여요."""
    _s.requests.append(["load", str(name), str(url)])
    _s.image_names.add(str(name))


def load_sheet(name, url, frame_w, frame_h):
    """한 장에 여러 칸(동작)이 그려진 그림을 불러와요. image(name, x, y, frame=번호) 나
    Actor 의 animate([0, 1, 2]) 로 칸을 골라 그려요. 칸 번호는 왼쪽 위부터 오른쪽으로, 줄이 끝나면 다음 줄."""
    load_image(name, url)
    _s.sheets[str(name)] = (max(1, int(_num(frame_w, "칸 너비"))), max(1, int(_num(frame_h, "칸 높이"))))


def _sheet_part(name, frame):
    sheet = _s.sheets.get(name)
    size = _s.images.get(name)
    if sheet is None:
        raise ValueError(f"'{name}' 은(는) load_sheet 로 불러온 그림이 아니에요 (frame 은 load_sheet 그림에만 써요)")
    if size is None:
        return None
    fw, fh = sheet
    cols = max(1, int(size[0]) // fw)
    n = int(_num(frame, "frame"))
    return [float((n % cols) * fw), float((n // cols) * fh), float(fw), float(fh)]


def pixel_art(name, rows, colors=None, pixel=1):
    """글자로 그린 그림을 만들어요. rows 의 글자마다 colors 의 색을 칠해요 ('.' 과 ' ' 은 투명).

    game.pixel_art("cat", [
        "..O..O..",
        ".OOOOOO.",
        "OO.OO.OO",
    ], {"O": "orange"}, pixel=4)
    """
    rows = [str(r) for r in rows]
    if not rows:
        raise ValueError("pixel_art 에는 줄이 하나 이상 필요해요")
    palette = {}
    for ch, c in (colors or {}).items():
        palette[str(ch)] = _color(c)
    for row in rows:
        for ch in row:
            if ch not in ".  " and ch not in palette:
                palette[ch] = "white"
    width = max(len(r) for r in rows)
    px = max(1, int(_num(pixel, "pixel")))
    _s.requests.append(["pixels", str(name), rows, palette, px])
    _s.images[str(name)] = (width * px, len(rows) * px)
    _s.image_names.add(str(name))


def image_size(name):
    """불러온 그림의 (너비, 높이). 아직 못 불러왔으면 None."""
    return _s.images.get(name)


# ---------- 입력 ----------

def key(name):
    """그 키를 누르고 있으면 True. 예: game.key("left"), game.key("space"), game.key("a")"""
    return str(name).lower() in _s.held


def key_pressed(name):
    """그 키를 이번 프레임에 막 눌렀으면 True (한 번만)."""
    return str(name).lower() in _s.pressed


def key_released(name):
    return str(name).lower() in _s.released


def keys():
    """지금 누르고 있는 키 이름 목록."""
    return sorted(_s.held)


def pointer():
    """손가락(또는 마우스)의 위치 (x, y). 그림판 위에 없으면 None."""
    return _s.pointer_pos


def pointer_down():
    """손가락으로 누르고 있거나 마우스 버튼을 누르고 있으면 True."""
    return _s.pointer_down


def tapped():
    """이번 프레임에 톡 누른 자리 (x, y). 없으면 None."""
    return _s.taps[0] if _s.taps else None


def touches():
    """지금 화면에 닿아 있는 손가락들 [(번호, x, y), ...]."""
    return list(_s.pointers)


def touch_controls(on=True, buttons=("A", "B")):
    """화면에 방향 버튼(◀▲▼▶)과 버튼(A, B)을 띄워요. 방향은 left/right/up/down, A 는 space, B 는 x 키가 돼요."""
    _s.ui = {"controls": bool(on), "buttons": [str(b) for b in buttons][:3]}


# ---------- 소리 ----------

def sound(name, volume=1.0):
    """소리 내기. 들어 있는 소리: coin, jump, hit, boom, laser, powerup, click.
    사운드실에서 만든 소리는 그 이름으로(예: "hero.jump", "내점프"), 소리 파일 주소(…/a.wav)도 돼요."""
    name = str(name)
    if not name or any(ch.isspace() for ch in name):
        raise ValueError("소리 이름에는 빈칸이 없어야 해요 (예: \"hero.jump\", \"내점프\")")
    _s.sounds.append(["sound", name, min(2.0, max(0.0, _num(volume, "volume")))])


def tone(freq, seconds=0.15, wave="square", volume=0.3):
    """음 하나 내기. freq 는 주파수(Hz, 라 = 440), wave 는 sine / square / sawtooth / triangle."""
    if wave not in _WAVES:
        raise ValueError(f"wave 는 {', '.join(_WAVES)} 중 하나예요")
    _s.sounds.append(["tone", _num(freq, "freq"), min(5.0, max(0.01, _num(seconds, "seconds"))), wave,
                      min(1.0, max(0.0, _num(volume, "volume")))])


# ---------- 시간·도우미 ----------

def time():
    """게임이 시작하고 흐른 시간(초)."""
    return _s.time


def frame():
    """지금이 몇 번째 프레임인지."""
    return _s.frame


def fps():
    """1초에 몇 번 그리고 있는지."""
    return _s.fps


def overlaps(a, b):
    """사각형 두 개 (x, y, 너비, 높이) 가 겹치면 True."""
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return ax < bx + bw and bx < ax + aw and ay < by + bh and by < ay + ah


def circles_touch(x1, y1, r1, x2, y2, r2):
    """원 두 개가 닿으면 True."""
    return (x1 - x2) ** 2 + (y1 - y2) ** 2 <= (r1 + r2) ** 2


def distance(x1, y1, x2, y2):
    return _math.hypot(x2 - x1, y2 - y1)


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def lerp(a, b, t):
    """a 에서 b 쪽으로 t 만큼 (t=0 이면 a, t=1 이면 b)."""
    return a + (b - a) * t


# ---------- 씨앗 있는 무작위 (B4.2: 같은 씨앗이면 파이썬·C++ 이 같은 수를 내요) ----------

_M32 = 0xFFFFFFFF


def _rand01():
    """0 이상 1 미만 수 하나 (mulberry32 — C++ game::random 과 같은 계산)."""
    if _s.rng is None:
        _s.rng = _stdrandom.getrandbits(32)
    a = _s.rng = (_s.rng + 0x6D2B79F5) & _M32
    t = ((a ^ (a >> 15)) * (a | 1)) & _M32
    t = ((t + (((t ^ (t >> 7)) * (t | 61)) & _M32)) & _M32) ^ t
    return ((t ^ (t >> 14)) & _M32) / 4294967296


def seed(n):
    """무작위 씨앗을 정해요. 같은 씨앗이면 game.random 이 늘 같은 차례로 나와요 (다시 하기·시험에 좋아요)."""
    if isinstance(n, bool) or not isinstance(n, (int, float, str)):
        raise TypeError(f"seed 에는 수나 글을 넣어요. 받은 값: {n!r}")
    if isinstance(n, str):
        h = 2166136261
        for ch in n.encode("utf-8"):
            h = ((h ^ ch) * 16777619) & _M32
        n = h
    _s.rng = int(n) & _M32


def random(lo=0.0, hi=1.0):
    """lo 이상 hi 미만의 아무 수 (씨앗을 따라요 — game.seed)."""
    lo, hi = _num(lo, "lo"), _num(hi, "hi")
    return lo + _rand01() * (hi - lo)


def random_int(lo, hi):
    """lo 부터 hi 까지(둘 다 포함) 아무 정수 (씨앗을 따라요 — game.seed)."""
    lo, hi = int(_num(lo, "lo")), int(_num(hi, "hi"))
    if hi < lo:
        raise ValueError("random_int(작은 수, 큰 수) 처럼 써요")
    return lo + int(_rand01() * (hi - lo + 1))


def choice(items):
    """목록에서 아무거나 하나 (씨앗을 따라요 — game.seed)."""
    items = list(items)
    if not items:
        raise ValueError("빈 목록에서는 고를 수 없어요")
    return items[int(_rand01() * len(items))]


# ---------- 엔진 안쪽 (runner.py 가 불러요) ----------

def _begin_frame(data):
    _s.cmds = []
    _s.requests = []
    _s.sounds = []
    _s.depth = 0
    _s.held = set(data.get("keys", ()))
    _s.pressed = set(data.get("pressed", ()))
    _s.released = set(data.get("released", ()))
    _s.pointers = [tuple(p) for p in data.get("pointers", ())]
    _s.taps = [tuple(t) for t in data.get("taps", ())]
    _s.downs = [tuple(d) for d in data.get("downs", ())]
    _s.ups = [tuple(u) for u in data.get("ups", ())]
    if data.get("touch"):
        _s.touch = True
    _s.overlay = []
    pos = data.get("pointer")
    _s.pointer_pos = tuple(pos) if pos else None
    _s.pointer_down = bool(data.get("down"))
    for name, size in (data.get("images") or {}).items():
        _s.images[name] = tuple(size)
    _s.time = float(data.get("time", 0.0))
    _s.frame = int(data.get("frame", 0))
    _s.fps = float(data.get("fps", 0.0))


def _end_frame():
    """이번 프레임에 모은 것을 화면 쪽으로 넘길 꾸러미로 만들어요."""
    cmds = _s.cmds
    for _ in range(_s.depth):  # push() 만 하고 pop() 을 잊어도 다음 프레임이 꼬이지 않게
        cmds.append(["pop"])
    out = {"cmds": cmds, "requests": _s.requests, "sounds": _s.sounds}
    if _s.saved:
        out["saved"], _s.saved = _s.saved, []
    if _s.size_changed:
        out["size"] = [WIDTH, HEIGHT]
        _s.size_changed = False
    if _s.ui is not None:
        out["ui"] = _s.ui
        _s.ui = None
    if _s.quit:
        out["quit"] = True
    _s.cmds, _s.requests, _s.sounds, _s.depth, _s.overlay = [], [], [], 0, []
    return out


def _has_output():
    return bool(_s.cmds or _s.requests or _s.sounds)
