"""게임 엔진 파이썬 쪽 테스트: docs/py/game.py 와 runner.py 의 게임 반복 (보통 파이썬으로 실행).

    python -m unittest discover -s tests
"""

import json
import os
import sys
import textwrap
import unittest

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, "..", "docs", "py"))
import runner  # noqa: E402

GAME_SOURCE = open(os.path.join(HERE, "..", "docs", "py", "game.py"), encoding="utf-8").read()
WORLD_SOURCE = open(os.path.join(HERE, "..", "docs", "py", "game_world.py"), encoding="utf-8").read()


class FakeBridge:
    def __init__(self):
        self.out = []

    def post_output(self, stream, text):
        self.out.append((stream, text))

    def post_input_request(self, prompt):
        raise AssertionError("게임 테스트에서는 input 을 쓰지 않아요")

    def text(self):
        return "".join(t for s, t in self.out if s == "stdout")


def start(code):
    runner.install_game(GAME_SOURCE, WORLD_SOURCE)
    bridge = FakeBridge()
    result = json.loads(runner.run(textwrap.dedent(code), "[]", 1, "replay", bridge, "{}"))
    return result, bridge


def step(dt=1 / 60, **inp):
    return json.loads(runner.game_step(dt, json.dumps(inp)))


def end(reason="quit"):
    return json.loads(runner.game_end(reason))


class GameLoopTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_update_and_draw_start_a_game(self):
        result, bridge = start("""
            import game
            game.screen(320, 200)
            x = 10
            def update(dt):
                global x
                if game.key("right"):
                    x += 100 * dt
            def draw():
                game.clear("black")
                game.circle(x, 100, 5, (255, 200, 0))
                print("frame", game.frame())
        """)
        self.assertEqual(result["status"], "game")
        self.assertEqual(result["first"]["size"], [320, 200])

        frame = step(0.5, keys=["right"], frame=1)
        self.assertEqual(frame["cmds"][0], ["clear", "black"])
        self.assertEqual(frame["cmds"][1], ["circle", 60.0, 100.0, 5.0, "rgb(255,200,0)", 0.0])
        frame = step(0.5, keys=[], frame=2)
        self.assertEqual(frame["cmds"][1][1], 60.0)  # 키를 떼면 멈춰요
        self.assertIn("frame 2", bridge.text())

        done = end("stopped")
        self.assertEqual(done["status"], "stopped")
        self.assertTrue(done["game"])
        self.assertIn("x", [v["name"] for v in done["variables"]])

    def test_explicit_run_and_update_without_dt(self):
        result, _ = start("""
            from game import *
            n = 0
            def tick():
                global n
                n += 1
                if n == 3:
                    quit()
            def paint():
                text(f"n={n}", 10, 10, size=20, align="center", bold=True)
            run(tick, paint)
        """)
        self.assertEqual(result["status"], "game")
        self.assertEqual(step()["cmds"], [["text", "n=1", 10.0, 10.0, 20.0, "white", "center", True, 0.0, -1]])
        step()
        self.assertTrue(step().get("quit"))
        self.assertEqual(end()["status"], "ok")

    def test_error_inside_update_reports_the_line(self):
        start("""
            import game
            def update(dt):
                boom = 1 / 0
            def draw():
                pass
        """)
        self.assertTrue(step().get("error"))
        done = end()
        self.assertEqual(done["status"], "error")
        self.assertEqual(done["error"]["type"], "ZeroDivisionError")
        self.assertEqual(done["error"]["line"], 4)

    def test_input_is_blocked_during_the_game(self):
        start("""
            import game
            def update(dt):
                input("?")
        """)
        self.assertTrue(step().get("error"))
        self.assertIn("input()", end()["error"]["message"])

    def test_still_picture_without_loop(self):
        runner.install_game(GAME_SOURCE, WORLD_SOURCE)
        result = json.loads(runner.run(textwrap.dedent("""
            import game
            game.screen(100, 100)
            game.clear("#03020a")
            game.rect(10, 10, 30, 20, "gold", line=2, round=4)
        """), "[]", 1, "replay", FakeBridge(), "{}"))
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["picture"]["size"], [100, 100])
        self.assertEqual(result["picture"]["cmds"][1], ["rect", 10.0, 10.0, 30.0, 20.0, "gold", 2.0, 4.0])

    def test_normal_programs_are_untouched(self):
        runner.install_game(GAME_SOURCE, WORLD_SOURCE)
        result = json.loads(runner.run("print('hi')\n", "[]", 1, "replay", FakeBridge(), "{}"))
        self.assertEqual(result["status"], "ok")
        self.assertNotIn("picture", result)

    def test_input_state_and_helpers(self):
        start("""
            import game
            seen = []
            def update(dt):
                seen.append((game.key("space"), game.key_pressed("space"), game.pointer(), game.tapped(),
                             game.pointer_down(), game.touches(), round(game.time(), 2)))
        """)
        step(keys=["space"], pressed=["space"], pointer=[5, 6], taps=[[5, 6]], down=True,
             pointers=[[1, 5, 6]], time=1.25)
        step(keys=["space"])
        seen = runner._session["namespace"]["seen"]
        self.assertEqual(seen[0], (True, True, (5, 6), (5, 6), True, [(1, 5, 6)], 1.25))
        self.assertEqual(seen[1], (True, False, None, None, False, [], 0.0))

    def test_camera_push_pop_and_unbalanced_push(self):
        start("""
            import game
            def draw():
                with game.camera(100, 50, zoom=2):
                    game.rect(0, 0, 1, 1)
                game.push()
                game.rotate(90)
        """)
        cmds = step()["cmds"]
        self.assertEqual(cmds[0], ["push"])
        self.assertEqual(cmds[1], ["translate", 480.0, 270.0])
        self.assertEqual(cmds[2], ["scale", 2.0, 2.0])
        self.assertEqual(cmds[3], ["translate", -100.0, -50.0])
        self.assertEqual(cmds[5], ["pop"])
        self.assertAlmostEqual(cmds[7][1], 1.5707963, places=5)  # 90° = π/2
        self.assertEqual(cmds[-1], ["pop"])  # 잊은 pop 을 채워 줘요

    def test_images_sounds_ui_and_darkness(self):
        result, _ = start("""
            import game
            game.load_image("hero", "https://example.com/hero.png")
            game.pixel_art("cat", [".O.", "OOO"], {"O": "orange"}, pixel=4)
            def draw():
                game.image("cat", 10, 10)
                game.image("cat", 0, 0, w=24)
                game.sound("coin")
                game.tone(440, 0.2, "sine")
                game.touch_controls(True)
                game.darkness(0.9, [(50, 50, 30)])
        """)
        first = result["first"]
        self.assertEqual(first["requests"][0], ["load", "hero", "https://example.com/hero.png"])
        self.assertEqual(first["requests"][1], ["pixels", "cat", [".O.", "OOO"], {"O": "orange"}, 4])
        frame = step(images={"hero": [64, 32]})
        self.assertEqual(frame["cmds"][0][4:6], [12.0, 8.0])   # 글자 그림 크기 = 3×4, 2×4
        self.assertEqual(frame["cmds"][1][4:6], [24.0, 16.0])  # 너비만 주면 비율을 지켜요
        self.assertEqual(frame["sounds"], [["sound", "coin", 1.0], ["tone", 440.0, 0.2, "sine", 0.3]])
        self.assertEqual(frame["ui"], {"controls": True, "buttons": ["A", "B"]})
        self.assertEqual(frame["cmds"][2], ["dark", "#03020a", 0.9, [[50.0, 50.0, 30.0, 0.6]]])
        self.assertEqual(runner._session["game"].image_size("hero"), (64, 32))

    def test_friendly_errors_for_wrong_arguments(self):
        start("""
            import game
            def draw():
                game.circle(10, 10, "big")
        """)
        step()
        err = end()["error"]
        self.assertEqual(err["type"], "TypeError")
        self.assertIn("숫자", err["message"])
        self.assertEqual(err["line"], 4)

    def test_helpers(self):
        runner.install_game(GAME_SOURCE, WORLD_SOURCE)
        import game  # noqa: F401  (install_game 가 등록한 모듈)
        g = sys.modules["game"]
        self.assertTrue(g.overlaps((0, 0, 10, 10), (5, 5, 10, 10)))
        self.assertFalse(g.overlaps((0, 0, 10, 10), (10, 0, 5, 5)))
        self.assertTrue(g.circles_touch(0, 0, 5, 8, 0, 3))
        self.assertEqual(g.clamp(12, 0, 10), 10)
        self.assertEqual(g.lerp(0, 10, 0.25), 2.5)
        self.assertEqual(g.distance(0, 0, 3, 4), 5)


if __name__ == "__main__":
    unittest.main()


class SoundNameTest(unittest.TestCase):
    """D1.5.2: 사운드실에서 만든 소리를 이름으로 불러요 (game.sound("hero.jump"), game.sound("내점프"))."""

    def tearDown(self):
        runner.game_end("stopped")

    def test_project_sound_names_and_space_rule(self):
        result, _ = start("""
            import game
            def draw():
                game.sound("hero.jump.land")
                game.sound("내점프", 0.5)
        """)
        self.assertEqual(result["status"], "game")
        self.assertEqual(step()["sounds"], [["sound", "hero.jump.land", 1.0], ["sound", "내점프", 0.5]])
        runner.game_end("stopped")
        result, _ = start("""
            import game
            game.sound("내 점프")
        """)
        self.assertEqual(result["status"], "error")
        self.assertIn("빈칸", result["error"]["message"])
