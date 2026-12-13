"""거북이 그림 (import turtle) 테스트: docs/py/turtle.py 가 게임 엔진 위에서 돌아가는지.

    python -m unittest discover -s tests
"""

import json
import math
import os
import sys
import textwrap
import unittest

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, "..", "docs", "py"))
import runner  # noqa: E402

PY = os.path.join(HERE, "..", "docs", "py")
GAME_SOURCE = open(os.path.join(PY, "game.py"), encoding="utf-8").read()
WORLD_SOURCE = open(os.path.join(PY, "game_world.py"), encoding="utf-8").read()
TURTLE_SOURCE = open(os.path.join(PY, "turtle.py"), encoding="utf-8").read()


class FakeBridge:
    def __init__(self):
        self.out = []

    def post_output(self, stream, text):
        self.out.append((stream, text))

    def post_input_request(self, prompt):
        raise AssertionError("input 을 쓰지 않아요")

    def text(self, stream="stdout"):
        return "".join(t for s, t in self.out if s == stream)


def start(code):
    runner.install_game(GAME_SOURCE, WORLD_SOURCE)
    runner.install_turtle(TURTLE_SOURCE)
    bridge = FakeBridge()
    result = json.loads(runner.run(textwrap.dedent(code), "[]", 1, "replay", bridge, "{}"))
    return result, bridge


def step(dt=1 / 60, **inp):
    return json.loads(runner.game_step(dt, json.dumps(inp)))


def run_until_quit(limit=2000, dt=1 / 60):
    frames = []
    for _ in range(limit):
        out = step(dt)
        frames.append(out)
        if out.get("quit") or out.get("error"):
            return frames
    raise AssertionError("거북이가 끝나지 않았어요")


def paper_cmds(frames):
    """도화지에 그린 명령 (지우고 다시 그린 것까지 차례대로)"""
    cmds = []
    for f in frames:
        for r in f.get("requests", []):
            if r[0] == "paper":
                if r[4]:
                    cmds = []
                cmds.extend(r[5])
    return cmds


class TurtleTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_square_is_drawn_step_by_step_then_quits(self):
        result, _ = start("""
            import turtle
            t = turtle.Turtle()
            for i in range(4):
                t.forward(100)
                t.left(90)
            print(t.position(), t.heading())
        """)
        self.assertEqual(result["status"], "game")
        frames = run_until_quit()
        self.assertGreater(len(frames), 30)   # 기본 빠르기는 움직이는 모습을 보여 줘요
        lines = [c for c in paper_cmds(frames) if c[0] == "line"]
        self.assertEqual(len(lines), 4)
        # 거북이 (0,0) = 그림판 가운데 (480, 270), 위쪽이 y+
        self.assertEqual(lines[0][1:5], [480, 270, 580, 270])
        self.assertAlmostEqual(lines[1][4], 170)
        end = json.loads(runner.game_end("quit"))
        self.assertEqual(end["status"], "ok")

    def test_speed_zero_and_tracer_zero_draw_at_once(self):
        for setup in ("t.speed(0)", "turtle.tracer(0)"):
            start(f"""
                import turtle
                t = turtle.Turtle()
                {setup}
                for i in range(36):
                    t.forward(10)
                    t.right(10)
            """)
            frames = run_until_quit()
            self.assertEqual(len(frames), 1, setup)
            self.assertEqual(len([c for c in paper_cmds(frames) if c[0] == "line"]), 36)
            runner.game_end("quit")

    def test_module_functions_colors_fill_and_write(self):
        result, bridge = start("""
            from turtle import *
            speed(0)
            bgcolor("black")
            colormode(255)
            color((255, 128, 0), "yellow")
            pensize(3)
            begin_fill()
            circle(50)
            end_fill()
            penup()
            goto(-100, 50)
            write("안녕", font=("Arial", 18, "bold"), align="center")
            dot(20, "red")
            hideturtle()
            done()
            print(round(xcor()), round(ycor()), isdown())
        """)
        self.assertEqual(result["status"], "game", result)
        self.assertIn("-100 50 False", bridge.text())
        frames = run_until_quit()
        cmds = paper_cmds(frames)
        kinds = [c[0] for c in cmds]
        self.assertEqual(kinds[0], "poly")          # 채운 면이 선 아래에
        self.assertEqual(cmds[0][2], "yellow")
        self.assertIn("line", kinds)
        self.assertEqual([c for c in cmds if c[0] == "line"][0][5], "rgb(255,128,0)")
        text = [c for c in cmds if c[0] == "text"][0]
        self.assertEqual(text[1], "안녕")
        self.assertEqual(text[6], "center")
        self.assertTrue(text[7])
        self.assertIn(["circle", 380.0, 220.0, 10.0, "red", 0], cmds)
        last = frames[-1]["cmds"]
        self.assertEqual(last[0], ["clear", "black"])
        # 숨긴 거북이는 그리지 않아요 (도화지 그림 + 아무것도 없음)
        self.assertEqual([c[0] for c in last], ["clear", "image"])

    def test_circle_matches_python_turtle(self):
        start("""
            import turtle
            t = turtle.Turtle()
            t.speed(0)
            t.circle(100)
            print(round(t.xcor(), 6), round(t.ycor(), 6), round(t.heading(), 6))
            t.circle(50, 90)
            print(round(t.xcor(), 3), round(t.ycor(), 3), round(t.heading(), 3))
        """)
        frames = run_until_quit()
        lines = [c for c in paper_cmds(frames) if c[0] == "line"]
        # CPython: circle(100) 은 1 + int(min(11 + 100/6, 59)) = 28 조각
        self.assertEqual(len(lines), 28 + (1 + int(min(11 + 50 / 6, 59) * 0.25)))
        top = min(c[2] for c in lines[:28])
        self.assertAlmostEqual(top, 270 - 200, delta=1.5)   # 원의 맨 위 (지름 200)

    def test_turtle_shapes_follow_heading(self):
        start("""
            import turtle
            t = turtle.Turtle()
            t.shape("turtle")
            t.color("green")
            t.speed(0)
            t.left(90)
            turtle.onkey(lambda: t.forward(10), "Up")
            turtle.listen()
        """)
        out = step()
        polys = [c for c in out["cmds"] if c[0] == "poly"]
        self.assertEqual(len(polys), 1)
        xs, ys = polys[0][1][0::2], polys[0][1][1::2]
        # 위(90도)를 보면 머리 (0, 16) 가 위쪽 (그림판 y 가 작은 쪽)
        self.assertAlmostEqual(xs[0], 480, places=5)
        self.assertAlmostEqual(ys[0], 270 - 16, places=5)
        # 키 이벤트를 기다리는 동안은 끝나지 않아요
        for _ in range(5):
            self.assertNotIn("quit", step())
        step(pressed=["up"], held=["up"])
        out = step()
        polys = [c for c in out["cmds"] if c[0] == "poly"]
        self.assertAlmostEqual(polys[0][1][1], 270 - 16 - 10, places=5)

    def test_click_and_timer_events(self):
        result, bridge = start("""
            import turtle
            t = turtle.Turtle()
            t.speed(0)
            s = turtle.Screen()
            def clicked(x, y):
                print("누름", x, y)
                t.goto(x, y)
            def tick():
                print("시간")
            s.onscreenclick(clicked)
            s.ontimer(tick, 100)
        """)
        self.assertEqual(result["status"], "game")
        step(taps=[[580, 170]])
        self.assertIn("누름 100.0 100.0", bridge.text())
        for _ in range(10):
            step(dt=0.02, time=0)
        self.assertNotIn("시간", bridge.text())

    def test_clear_rebuilds_paper_and_stamps(self):
        start("""
            import turtle
            a = turtle.Turtle()
            b = turtle.Turtle()
            a.speed(0); b.speed(0)
            a.forward(50)
            b.right(90); b.forward(50)
            sid = b.stamp()
            a.clear()
            b.clearstamp(sid)
        """)
        frames = run_until_quit()
        cmds = paper_cmds(frames)
        self.assertEqual([c[0] for c in cmds], ["line"])
        self.assertEqual(cmds[0][1:5], [480, 270, 480, 320])

    def test_friendly_errors(self):
        result, bridge = start("""
            import turtle
            turtle.color("red")
            turtle.forward("열")
        """)
        self.assertEqual(result["status"], "error")
        self.assertIn("숫자", json.dumps(result["error"], ensure_ascii=False))
        result, _ = start("""
            import turtle
            turtle.pencolor(2, 0, 0)
        """)
        self.assertEqual(result["status"], "error")
        self.assertIn("colormode", json.dumps(result["error"], ensure_ascii=False))

    def test_each_run_starts_fresh(self):
        start("""
            import turtle
            turtle.speed(0)
            turtle.forward(30)
        """)
        run_until_quit()
        runner.game_end("quit")
        start("""
            import turtle
            turtle.speed(0)
            print(turtle.position(), len(turtle.turtles()))
        """)
        frames = run_until_quit()
        self.assertEqual([c for c in paper_cmds(frames) if c[0] == "line"], [])

    def test_with_game_update_draws_on_top(self):
        result, _ = start("""
            import game, turtle
            turtle.speed(0)
            turtle.forward(50)
            def draw():
                game.text("점수 0", 10, 10)
        """)
        self.assertEqual(result["status"], "game")
        out = step()
        kinds = [c[0] for c in out["cmds"]]
        self.assertEqual(kinds[:2], ["clear", "image"])
        self.assertEqual(kinds[-1], "text")
        self.assertNotIn("quit", step())   # draw() 가 있으면 게임처럼 계속 돌아요


class PaperTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_paper_request(self):
        result, _ = start("""
            import game
            game.screen(200, 100)
            with game.paper("bg", clear=True):
                game.push()
                game.circle(10, 10, 5, "red")
            def draw():
                game.image("bg", 0, 0, center=False)
        """)
        self.assertEqual(result["status"], "game")
        req = result["first"]["requests"]
        self.assertEqual(req[0][:5], ["paper", "bg", 200, 100, True])
        self.assertEqual(req[0][5][-1], ["pop"])   # push 만 해도 짝을 맞춰요
        out = step()
        self.assertEqual(out["cmds"][0][0], "image")


if __name__ == "__main__":
    unittest.main()
