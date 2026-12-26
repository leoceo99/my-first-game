"""물리 비교의 파이썬 쪽: 장면(JSON, 표준 입력)을 지금 파이썬 엔진(game_world.py)으로 돌려 틱마다 상태를 찍어요.

    python3 tests/helpers/physics_ref.py < scene.json
엔진 바탕(docs/js/engine-core/physics.js)이 같은 장면에서 같은 값을 내는지 tests/apps/dev/core-physics.test.mjs 가 봐요.
"""
import json
import os
import sys

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, ".."))
from test_game import runner, start, step  # noqa: E402

sc = json.load(sys.stdin)
lines = ["import game", f"game.world.gravity = {tuple(sc.get('gravity', [0, 0]))!r}",
         f"game.world.bounds = {tuple(sc['bounds']) if sc.get('bounds') else None!r}", "maps = []", "A = []", "hits = []"]
for m in sc.get("maps", []):
    lines.append(f"maps.append(game.Tilemap({m['rows']!r}, size={m.get('size', 32)!r}, tiles={{}}, solid={m.get('solid', '')!r}, "
                 f"oneway={m.get('oneway', '')!r}, x={m.get('x', 0)!r}, y={m.get('y', 0)!r}))")
for i, a in enumerate(sc.get("actors", [])):
    args = dict(w=a.get("w", 32), h=a.get("h", 32), shape=a.get("shape", "rect"), body=a.get("body"),
                bounce=a.get("bounce", 0.0), friction=a.get("friction", 0.0), drag=a.get("drag", 0.0),
                mass=a.get("mass", 1.0), sensor=a.get("sensor", False), gravity=a.get("gravity", 1.0),
                oneway=a.get("oneway", False), tag=f"all a{i}")
    lines.append(f"a = game.Actor({a.get('x', 0)!r}, {a.get('y', 0)!r}, **{args!r})")
    lines.append(f"a.vx, a.vy = {a.get('vx', 0.0)!r}, {a.get('vy', 0.0)!r}")
    if a.get("maxSpeed"):
        lines.append(f"a.max_speed = {a['maxSpeed']!r}")
    lines.append("A.append(a)")
lines.append("game.world.on_collide('all', 'all', lambda p, q: hits.append((A.index(p), A.index(q))))")
lines.append("def update(dt):\n    pass")
result, _ = start("\n".join(lines))
if result.get("status") != "game":
    print(json.dumps({"error": result}))
    sys.exit(1)
ns = runner._session["namespace"]
frames = []
for _ in range(sc.get("frames", 60)):
    del ns["hits"][:]
    out = step(sc.get("dt", 1 / 60))
    if "error" in out:
        print(json.dumps({"error": runner._session["error"]}))
        sys.exit(1)
    frames.append({"s": [[a.x, a.y, a.vx, a.vy, int(a.on_ground), int(a.on_ceiling), a.on_wall] for a in ns["A"]],
                   "hits": [list(h) for h in ns["hits"]]})
runner.game_end("stopped")
print(json.dumps(frames))
