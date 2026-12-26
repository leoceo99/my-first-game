"""B4.11.1 명령 원본 만들기: 지금 파이썬 game(game.py + game_world.py)과 C/C++ game.h(docs/js/c/game.js)를 읽어
docs/js/engine-core/commands.json 을 써요. 블록(A3)·도움말(B1.8)·자동 완성(B1.3)·AI 지식(B10)이 이 파일을 읽어요.

    python3 tools/commands/build.py          # 다시 쓰기
    python3 tools/commands/build.py --check  # 파일이 지금 코드와 같은지만 (시험이 불러요)

지금은 코드에서 원본을 뽑아요(뒤집힌 방향). 바탕을 다 옮긴 뒤엔 이 파일이 원본이 되고 겉을 여기서 만들어요(B4.11.1 ②).
"""
import ast
import inspect
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "docs", "py"))
import runner  # noqa: E402

OUT = os.path.join(ROOT, "docs", "js", "engine-core", "commands.json")

GROUPS = {
    "화면": "screen quit frame fps WIDTH HEIGHT",
    "그리기": "clear rect circle ellipse line polygon text image darkness light push pop translate rotate scale opacity blend camera paper",
    "그림": "load_image load_sheet pixel_art image_size",
    "입력": "key key_pressed key_released keys pointer pointer_down tapped touches touch_controls joystick",
    "소리": "sound tone",
    "수학": "overlaps circles_touch distance clamp lerp",
    "무작위": "random random_int seed choice",
    "데이터": "data table",
    "저장": "state save load slots delete_save",
    "물체": "Actor Tilemap Camera World world on_collide burst",
    "장면": "Scene run go restart scene",
    "시간": "after every tween",
    "화면 글": "button bar panel say talking",
}
GROUP_OF = {n: g for g, names in GROUPS.items() for n in names.split()}
# 코드에 설명 줄(독스트링)이 없는 것의 한국어 설명
KO_EXTRA = {
    "pop": "push 로 넣어 둔 그리기 상태(옮기기·돌리기·크기)를 되돌려요",
    "scale": "그 뒤에 그리는 것을 크게·작게 해요",
    "key_released": "그 키를 이번 프레임에 뗐으면 True",
    "distance": "두 점 사이 거리",
    "clamp": "값을 lo 와 hi 사이로 묶어요",
    "Actor.left": "왼쪽 끝 x", "Actor.right": "오른쪽 끝 x", "Actor.top": "위쪽 끝 y", "Actor.bottom": "아래쪽 끝 y",
    "Actor.pos": "가운데 자리 (x, y)", "Actor.r": "원의 반지름", "Actor.tag": "이름표(띄어 쓴 글)",
    "Actor.has_tag": "그 이름표가 있으면 True", "Actor.angle_to": "그 자리까지의 방향(도)",
    "Actor.distance_to": "그 자리나 물체까지의 거리", "Actor.stop_animation": "움직이는 그림을 멈춰요",
    "Actor.animation_done": "한 번만 도는 움직이는 그림이 끝났으면 True",
    "Tilemap.cols": "칸 수(가로)", "Tilemap.rows": "칸 수(세로)", "Tilemap.width": "지도 너비", "Tilemap.height": "지도 높이",
    "Tilemap.is_solid": "그 자리가 벽 칸이면 True", "Tilemap.draw": "지도를 그려요", "Tilemap.remove": "지도를 세계에서 빼요",
    "Camera.x": "카메라 가운데 x", "Camera.y": "카메라 가운데 y", "Camera.stop": "따라가기·흔들기를 멈춰요",
    "Camera.shake": "화면을 흔들어요", "World.gravity": "아래로 당기는 힘 (x, y)", "World.bounds": "물체가 못 나가는 테두리",
    "World.add": "물체나 지도를 넣어요", "World.remove": "물체나 지도를 빼요", "World.first": "그 이름표의 첫 물체",
    "World.count": "그 이름표의 물체 수",
    "data": "기획실 표 모음: data.무기[\"펄스총\"].피해 (B4.10.3)", "state": "저장되는 게임 값 사전 (game.save / game.load)",
}
# 물체 칸(__init__ 에서 self.칸 = …)의 설명 — 줄 끝 # 설명이 있으면 그것을 써요
KO_FIELDS = {
    "Actor.x": "가운데 x", "Actor.y": "가운데 y", "Actor.w": "너비", "Actor.h": "높이",
    "Actor.shape": "모양 'rect'(사각형) 또는 'circle'(원)", "Actor.image": "그림 이름", "Actor.frame": "지금 그림 칸 번호",
    "Actor.color": "색", "Actor.body": "몸 종류 (None·dynamic·static·kinematic)", "Actor.vx": "가로 속도 (1초에 몇 칸)",
    "Actor.vy": "세로 속도 (1초에 몇 칸, 아래가 +)", "Actor.angle": "돌아간 각도(도)", "Actor.visible": "보이면 True, 숨기려면 False",
    "Actor.layer": "그리는 층 (클수록 위)", "Actor.bounce": "튕김 (0~1)", "Actor.friction": "땅에서 미끄러짐을 줄이는 힘",
    "Actor.drag": "공기 저항", "Actor.max_speed": "가장 빠른 속도 (None 이면 끝없음)", "Actor.mass": "무게",
    "Actor.sensor": "닿기만 알고 막지 않으면 True", "Actor.gravity": "중력을 받는 정도 (1 = 보통, 0 = 안 받음)",
    "Actor.oneway": "위에서만 밟히는 발판이면 True", "Actor.life": "남은 수명(초) — 0 이 되면 사라져요",
    "Actor.age": "만들어지고 흐른 시간(초)", "Actor.alive": "세계에 있으면 True", "Actor.tags": "이름표 모음",
    "Actor.on_ground": "땅(바닥·발판) 위에 서 있으면 True", "Actor.on_ceiling": "머리가 천장에 닿았으면 True",
    "Tilemap.size": "한 칸 크기", "Tilemap.x": "지도 왼쪽 위 x", "Tilemap.y": "지도 왼쪽 위 y",
    "Tilemap.layer": "그리는 층", "Tilemap.visible": "보이면 True",
    "World.actors": "세계에 있는 물체 목록", "World.maps": "세계에 있는 지도 목록", "World.background": "배경색",
    "World.paused": "True 면 물리가 멈춰요", "World.time": "세계가 흐른 시간(초)", "World.camera": "이 세계의 카메라",
}
SKIP_MODULES = {"math", "random", "sys", "json", "time", "inspect"}


def first_line(obj):
    doc = inspect.getdoc(obj) or ""
    return doc.strip().split("\n")[0].strip()


def arg_list(fn):
    try:
        sig = inspect.signature(fn)
    except (TypeError, ValueError):
        return None
    out = []
    for p in sig.parameters.values():
        if p.name == "self":
            continue
        a = [p.name]
        if p.default is not inspect.Parameter.empty:
            a.append(repr(p.default))
        if p.kind is p.VAR_POSITIONAL:
            a = ["*" + p.name]
        elif p.kind is p.VAR_KEYWORD:
            a = ["**" + p.name]
        out.append(a)
    return out


def init_fields(cls):
    """__init__ 에서 self.칸 = … 으로 만드는 공개 칸 [(이름, 줄 끝 설명)]."""
    try:
        src = inspect.getsource(cls.__init__)
    except (TypeError, OSError):
        return []
    lines = src.splitlines()
    import textwrap
    tree = ast.parse(textwrap.dedent(src))
    out = {}
    for node in ast.walk(tree):
        targets = []
        if isinstance(node, ast.Assign):
            for tg in node.targets:
                targets.extend(tg.elts if isinstance(tg, ast.Tuple) else [tg])
        for tg in targets:
            if isinstance(tg, ast.Attribute) and isinstance(tg.value, ast.Name) and tg.value.id == "self" \
                    and not tg.attr.startswith("_") and tg.attr not in out:
                line = lines[node.lineno - 1]
                out[tg.attr] = line.split("#", 1)[1].strip() if "#" in line else ""
    return list(out.items())


def c_names():
    src = open(os.path.join(ROOT, "docs", "js", "c", "game.js"), encoding="utf-8").read()
    return set(re.findall(r"^\s+game_([a-z_0-9]+): B\(", src, re.M))


def build():
    runner.install_game(open(os.path.join(ROOT, "docs/py/game.py"), encoding="utf-8").read(),
                        open(os.path.join(ROOT, "docs/py/game_world.py"), encoding="utf-8").read())
    g = sys.modules["game"]
    cset = c_names()
    cmds = []
    for name, v in vars(g).items():
        if name.startswith("_") or name in SKIP_MODULES or inspect.ismodule(v):
            continue
        kind = "class" if isinstance(v, type) else "function" if callable(v) else "value"
        if kind == "value" and name not in ("WIDTH", "HEIGHT", "world", "data", "state"):
            continue
        e = {"name": name, "group": GROUP_OF.get(name, "기타"), "kind": kind, "ko": (first_line(v) or KO_EXTRA.get(name, "")) if kind != "value" else KO_EXTRA.get(name, ""),
             "py": f"game.{name}", "cpp": f"game::{name}" if name in cset else None, "phase": 1}
        if kind == "function":
            e["args"] = arg_list(v)
        if kind == "class":
            e["args"] = arg_list(v.__init__)
            members = []
            for mn, mv in vars(v).items():
                if mn.startswith("_"):
                    continue
                if isinstance(mv, property):
                    members.append({"name": mn, "kind": "property", "ko": (first_line(mv.fget) if mv.fget else "") or KO_EXTRA.get(f"{name}.{mn}", "")})
                elif callable(mv) or isinstance(mv, (staticmethod, classmethod)):
                    f = mv.__func__ if isinstance(mv, (staticmethod, classmethod)) else mv
                    members.append({"name": mn, "kind": "method", "args": arg_list(f), "ko": first_line(f) or KO_EXTRA.get(f"{name}.{mn}", "")})
            have = {m["name"] for m in members}
            for fn_, note in init_fields(v):
                if fn_ not in have:
                    members.append({"name": fn_, "kind": "field", "ko": KO_FIELDS.get(f"{name}.{fn_}") or note})
            e["members"] = members
        cmds.append(e)
    py_names = {c["name"] for c in cmds}
    c_only = sorted(cset - py_names)
    return {"about": "B4.11.1 명령 원본 — tools/commands/build.py 가 만들어요. 손으로 고치지 마세요.",
            "commands": cmds, "c_only": c_only}


def dump(data):
    return json.dumps(data, ensure_ascii=False, indent=1) + "\n"


if __name__ == "__main__":
    text = dump(build())
    if "--check" in sys.argv:
        old = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else ""
        if old != text:
            print("commands.json 이 코드와 달라요 — python3 tools/commands/build.py 로 다시 써요")
            sys.exit(1)
        print("ok")
    else:
        open(OUT, "w", encoding="utf-8").write(text)
        d = json.loads(text)
        print(len(d["commands"]), "commands;", sum(1 for c in d["commands"] if c["cpp"]), "in C++; c_only:", d["c_only"])
