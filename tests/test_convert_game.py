"""변환기 N3: import game 을 쓰는 파이썬 게임 → #include "game.h" C++.

파이썬 게임과 바꾼 C++ 게임에 같은 입력(키·누르기·시간)을 넣고, 프레임마다 나온 그리기 명령이 같은지 봐요.

    python -m unittest discover -s tests
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import unittest

HERE = os.path.dirname(__file__)
ROOT = os.path.join(HERE, "..")
PY = os.path.join(ROOT, "docs", "py")
sys.path.insert(0, PY)
import convert  # noqa: E402
import runner  # noqa: E402

GAME_SOURCE = open(os.path.join(PY, "game.py"), encoding="utf-8").read()
WORLD_SOURCE = open(os.path.join(PY, "game_world.py"), encoding="utf-8").read()


class Bridge:
    def __init__(self):
        self.out = []

    def post_output(self, stream, text):
        self.out.append((stream, text))

    def post_input_request(self, prompt):
        raise AssertionError("input 을 쓰지 않아요")


def example(name):
    src = open(os.path.join(ROOT, "docs", "js", "examples.js"), encoding="utf-8").read()
    i = src.index(f'name: "{name}"')
    j = src.index("code: `", i) + 7
    k = src.index("`,", j)
    return src[j:k].replace("\\`", "`").replace("\\\\", "\\")


def script(n=150):
    """프레임마다 넣을 입력: 오른쪽 키, 스페이스, 아래 키, 톡 누르기, 손가락 끌기"""
    frames = []
    for f in range(1, n + 1):
        keys = []
        if 10 <= f < 40:
            keys.append("right")
        if 60 <= f < 70:
            keys.append("down")
        data = {
            "keys": keys, "pressed": ["space"] if f == 45 else (["right"] if f == 10 else []),
            "released": ["right"] if f == 40 else [], "pointers": [], "taps": [[700, 120]] if f == 80 else [],
            "downs": [], "ups": [], "pointer": [300, 200] if f >= 100 else None, "down": 100 <= f < 120,
            "touch": False, "images": {}, "time": f / 60, "frame": f, "fps": 60,
        }
        frames.append({"dt": 1 / 60, "data": data})
    return frames


def run_python_game(code, frames):
    runner.install_game(GAME_SOURCE, WORLD_SOURCE)
    result = json.loads(runner.run(code, "[]", 1, "replay", Bridge(), "{}"))
    if result["status"] != "game":
        return result, []
    outs = []
    try:
        for fr in frames:
            out = json.loads(runner.game_step(fr["dt"], json.dumps(fr["data"])))
            outs.append(out)
            if out.get("quit") or out.get("error"):
                break
        end = json.loads(runner.game_end("stopped"))
    finally:
        runner.game_end("stopped")
    result["end"] = end
    return result, outs


def run_cpp_game(code, frames):
    p = subprocess.run(["node", os.path.join(HERE, "helpers", "run_cgame.mjs")],
                       input=json.dumps({"code": code, "frames": frames}), capture_output=True, text=True, timeout=120)
    if p.returncode != 0:
        raise AssertionError(p.stderr)
    return json.loads(p.stdout)


def same(a, b, path="", tol=1e-6):
    """같은 명령인지 (실수는 아주 작은 차이까지 봐줘요)"""
    if isinstance(a, bool) or isinstance(b, bool):
        return a == b or (path, a, b)
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) <= tol * max(1, abs(a)) or (path, a, b)
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return (path + " 길이", a, b)
        for i, (x, y) in enumerate(zip(a, b)):
            r = same(x, y, f"{path}[{i}]", tol)
            if r is not True:
                return r
        return True
    if isinstance(a, dict) and isinstance(b, dict):
        if set(a) != set(b):
            return (path + " 키", sorted(a), sorted(b))
        for k in a:
            r = same(a[k], b[k], f"{path}.{k}", tol)
            if r is not True:
                return r
        return True
    return a == b or (path, a, b)


class ConvertGameTest(unittest.TestCase):
    def converted(self, code):
        r = convert.convert(textwrap.dedent(code))
        self.assertTrue(r["ok"], r["notes"])
        self.assertIn('#include "game.h"', r["code"])
        return r

    def check_same_frames(self, code, frames=None):
        code = textwrap.dedent(code)
        frames = frames or script()
        r = self.converted(code)
        py, py_frames = run_python_game(code, frames)
        cpp = run_cpp_game(r["code"], frames)
        self.assertEqual(py["status"], "game", py)
        self.assertEqual(cpp["status"], "game", cpp)
        self.assertIs(same(py["first"], cpp["first"], "first"), True)
        self.assertEqual(len(py_frames), len(cpp["frames"]))
        for i, (a, b) in enumerate(zip(py_frames, cpp["frames"])):
            res = same(a, b, f"frame {i + 1}")
            self.assertIs(res, True, f"{res}\n\n{r['code']}")
        return r, py_frames

    def test_ball_example_draws_the_same(self):
        r, frames = self.check_same_frames(example("게임: 움직이는 공"))
        self.assertIn("void update(double dt)", r["code"])
        self.assertIn("void draw()", r["code"])
        self.assertIn("py_game_tapped()", r["code"])
        # 움직였는지도 (키와 톡 누르기가 들어갔어요)
        self.assertIn("click", json.dumps([f["sounds"] for f in frames]))

    def test_many_commands_draw_the_same(self):
        self.check_same_frames("""
            import game
            import math
            game.screen(640, 360)
            game.pixel_art("cat", [".OO.", "OGGO", ".OO."], {"O": "orange", "G": "#2f7d32"}, pixel=4)
            angle = 0
            hits = 0
            boxes = [[10.0, 10.0, 40.0, 30.0], [100.0, 50.0, 20.0, 20.0]]

            def update(dt):
                global angle, hits
                angle += 90 * dt
                if game.key_pressed("space"):
                    game.tone(440, 0.1, wave="sine")
                if game.overlaps((boxes[0][0], boxes[0][1], 40, 30), (30, 20, 10, 10)):
                    hits += 1
                for b in boxes:
                    b[0] += 10 * dt
                if game.key("down"):
                    game.quit()

            def draw():
                game.clear((10, 20, 30))
                game.rect(20, 20, 100, 60, "tomato", round=8)
                game.rect(140, 20, 100, 60, color="white", line=3)
                game.ellipse(320, 50, 40, 20, (0, 255, 0, 0.5))
                game.line(0, 0, game.WIDTH, game.HEIGHT, width=4)
                game.polygon([(10, 300), (60, 250), (110, 300)], "gold")
                game.push()
                game.translate(400, 200)
                game.rotate(angle)
                game.scale(2)
                game.rect(-10, -10, 20, 20, "skyblue")
                game.pop()
                game.image("cat", 500, 100)
                game.image("cat", 500, 200, 64, 48, angle=30, flip=True, center=False)
                for b in boxes:
                    game.rect(b[0], b[1], b[2], b[3], "pink", 1)
                game.text("안녕 " + str(hits), game.WIDTH / 2, 330, size=20, align="center", bold=True)
                game.text(f"각도 {int(angle)}", 10, 330)
                x = game.clamp(math.sin(angle) * 100, -50, 50)
                game.circle(game.lerp(0, 640, 0.5) + x, 180, 5 + game.distance(0, 0, 3, 4))
                game.darkness(0.5, lights=[(320, 180, 120), (100, 100, 60, 0.3)])
        """)

    def test_function_scene_without_draw_and_globals_become_double(self):
        r, _ = self.check_same_frames("""
            import game
            x = 0
            speed = 2
            def update(dt):
                global x
                x += speed * dt * 60
                game.circle(x, 100, 10, "red")
        """)
        self.assertIn("double x", r["code"])

    def test_stars_example_runs_in_cpp(self):
        code = example("게임: 별 피하기")
        r = self.converted(code)
        self.assertTrue(any("random" in n for n in r["notes"]))
        cpp = run_cpp_game(r["code"], script(300))
        self.assertEqual(cpp["status"], "game", cpp)
        self.assertEqual(cpp["end"]["error"], None)
        self.assertGreater(len(cpp["frames"]), 100)
        polys = [c for f in cpp["frames"] for c in f["cmds"] if c[0] == "poly"]
        self.assertTrue(polys)   # 별이 떨어져요
        self.assertTrue(all(len(c[1]) == 20 for c in polys))

    def test_unsupported_game_parts_are_explained(self):
        # 바꾸지 못한 줄은 주석으로 남기고 안내해요 (game.h 에는 물체·물리가 아직 없어요)
        r = convert.convert("import game\nhero = game.Actor(10, 10, 20, 20)\n")
        self.assertIn("// [바꾸지 못한 줄] hero = game.Actor", r["code"])
        self.assertTrue(any("game.Actor()" in n for n in r["notes"]), r["notes"])
        r = convert.convert("import game\ngame.circle(1, 2, 3, mood=1)\n")
        self.assertTrue(any("mood" in n for n in r["notes"]), r["notes"])

    @unittest.skipUnless(shutil.which("g++"), "g++가 없어요")
    def test_gpp_compiles_converted_games(self):
        """바꾼 게임 코드가 진짜 C++ 컴파일러로도 경고 없이 컴파일돼요 (game.h 는 모양만 있는 테스트용)."""
        for name in ("게임: 움직이는 공", "게임: 별 피하기"):
            r = self.converted(example(name))
            with tempfile.TemporaryDirectory() as d:
                src = os.path.join(d, "game.cpp")
                with open(src, "w", encoding="utf-8") as f:
                    f.write(r["code"])
                c = subprocess.run(["g++", "-std=c++17", "-Wall", "-fsyntax-only", "-I", os.path.join(HERE, "helpers"), src],
                                   capture_output=True, text=True)
                self.assertEqual(c.returncode, 0, f"{name}\n{c.stderr}\n{r['code']}")
                self.assertEqual(c.stderr, "", name)


if __name__ == "__main__":
    unittest.main()
