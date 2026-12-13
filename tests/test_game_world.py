"""게임 엔진 2단계(N2) 테스트: 물체·물리·타일맵·카메라·장면·타이머·UI (docs/py/game_world.py).

    python -m unittest discover -s tests
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(__file__))
from test_game import end, runner, start, step  # noqa: E402

DT = 1 / 60


def game():
    return runner._session["game"]


def ns():
    return runner._session["namespace"]


def run_frames(n, **inp):
    out = None
    for _ in range(n):
        out = step(DT, **inp)
        assert "error" not in out, runner._session["error"]
    return out


def cmds_named(frame, name):
    return [c for c in frame["cmds"] if c[0] == name]


class PhysicsTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_falls_onto_tilemap_floor_and_stands(self):
        result, _ = start("""
            import game
            game.world.gravity = 1000
            level = game.Tilemap([
                "......",
                "......",
                "######",
            ], size=40, tiles={"#": "brown"})
            hero = game.Actor(100, 20, 20, 30, body="dynamic")
        """)
        self.assertEqual(result["status"], "game")   # 움직이는 물체가 있으면 저절로 게임이 돼요
        run_frames(90)
        hero = ns()["hero"]
        self.assertAlmostEqual(hero.bottom, 80, places=3)
        self.assertTrue(hero.on_ground)
        self.assertEqual(hero.vy, 0)

    def test_walls_ceiling_and_jump(self):
        start("""
            import game
            game.world.gravity = 1000
            game.Tilemap([
                "#######",
                "#.....#",
                "#.....#",
                "#.....#",
                "#######",
            ], size=40, tiles={"#": "gray"})
            hero = game.Actor(140, 120, 20, 20, body="dynamic")
        """)
        run_frames(60)
        hero = ns()["hero"]
        self.assertTrue(hero.on_ground)
        hero.vx = 2000          # 아주 빨라도 벽을 뚫지 않아요
        run_frames(30)
        self.assertAlmostEqual(hero.right, 240, places=3)
        hero.vx = 50
        run_frames(1)
        self.assertEqual(hero.on_wall, 1)
        hero.vx, hero.vy = 0, -2000
        tops, ceiling = [], False
        for _ in range(8):
            run_frames(1)
            tops.append(hero.top)
            ceiling = ceiling or hero.on_ceiling
        self.assertAlmostEqual(min(tops), 40, places=3)
        self.assertTrue(ceiling)

    def test_oneway_platform(self):
        start("""
            import game
            game.world.gravity = 1000
            game.Tilemap([
                "......",
                "..--..",
                "......",
                "######",
            ], size=40, tiles={"#": "gray", "-": "tan"}, oneway="-")
            hero = game.Actor(120, 100, 20, 20, body="dynamic")
        """)
        run_frames(30)
        hero = ns()["hero"]
        self.assertAlmostEqual(hero.bottom, 120, places=3)
        hero.vy = -600          # 아래에서 뚫고 올라가서
        run_frames(120)         # 발판 위에 서요
        self.assertAlmostEqual(hero.bottom, 40, places=3)
        self.assertTrue(hero.on_ground)

    def test_equal_balls_swap_speed(self):
        start("""
            import game
            a = game.Actor(100, 100, r=10, body="dynamic", bounce=1)
            b = game.Actor(200, 100, r=10, body="dynamic", bounce=1)
            a.vx, b.vx = 300, -300
        """)
        run_frames(30)
        a, b = ns()["a"], ns()["b"]
        self.assertAlmostEqual(a.vx, -300, delta=1)
        self.assertAlmostEqual(b.vx, 300, delta=1)
        self.assertLess(a.x, b.x)

    def test_boxes_stack_on_static_floor(self):
        start("""
            import game
            game.world.gravity = 900
            floor = game.Actor(200, 390, 400, 20, body="static")
            low = game.Actor(200, 300, 40, 40, body="dynamic")
            high = game.Actor(205, 200, 40, 40, body="dynamic")
        """)
        run_frames(180)
        low, high = ns()["low"], ns()["high"]
        self.assertAlmostEqual(low.bottom, 380, delta=1.5)
        self.assertAlmostEqual(high.bottom, low.top, delta=1.5)
        self.assertTrue(high.on_ground)

    def test_kinematic_platform_carries_rider(self):
        start("""
            import game
            game.world.gravity = 1000
            lift = game.Actor(100, 300, 100, 20, body="kinematic")
            rider = game.Actor(100, 270, 20, 20, body="dynamic")
        """)
        run_frames(30)
        lift, rider = ns()["lift"], ns()["rider"]
        self.assertAlmostEqual(rider.bottom, lift.top, delta=0.5)
        lift.vx = 120
        x0 = rider.x
        run_frames(60)
        self.assertAlmostEqual(rider.x - x0, 120, delta=3)
        lift.vx, lift.vy = 0, -100   # 올라가는 발판
        run_frames(60)
        self.assertAlmostEqual(rider.bottom, lift.top, delta=2)

    def test_world_bounds_keep_actor_inside(self):
        start("""
            import game
            game.world.bounds = True
            ball = game.Actor(900, 100, r=20, body="dynamic", bounce=1)
            ball.vx = 600
        """)
        run_frames(30)
        ball = ns()["ball"]
        self.assertLessEqual(ball.right, 960 + 1e-6)
        self.assertLess(ball.vx, 0)

    def test_free_actor_ignores_walls_and_life_removes(self):
        start("""
            import game
            wall = game.Actor(200, 100, 20, 200, body="static")
            bullet = game.Actor(100, 100, 6, 6, life=0.5)
            bullet.vx = 400
        """)
        run_frames(20)
        bullet = ns()["bullet"]
        self.assertGreater(bullet.x, 200)
        run_frames(20)
        self.assertFalse(bullet.alive)
        self.assertEqual(game().world.count(), 1)


class EventsTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_on_hit_once_per_contact_and_tag_handlers(self):
        start("""
            import game
            hits = []
            got = []
            class Hero(game.Actor):
                def on_hit(self, other):
                    hits.append(other.tag)
            hero = Hero(100, 100, 20, 20, tag="hero")
            hero.vx = 120
            for i in range(3):
                game.Actor(140 + i * 30, 100, r=6, tag="coin", sensor=True)
            @game.on_collide("hero", "coin")
            def take(h, c):
                got.append(round(c.x))
                c.remove()
        """)
        run_frames(60)
        self.assertEqual(ns()["got"], [140, 170, 200])
        self.assertEqual(ns()["hits"], ["coin", "coin", "coin"])
        self.assertEqual(game().world.count("coin"), 0)

    def test_touching_and_queries(self):
        start("""
            import game
            a = game.Actor(100, 100, 20, 20, tag="enemy flying")
            b = game.Actor(119, 100, 20, 20, tag="enemy")
            c = game.Actor(300, 100, 20, 20)
            def update(dt):
                pass
        """)
        g = game()
        a, b, c = ns()["a"], ns()["b"], ns()["c"]
        self.assertTrue(a.overlaps(b))
        self.assertFalse(a.overlaps(c))
        self.assertEqual(a.touching("enemy"), [b])
        self.assertEqual(g.world.get("flying"), [a])
        self.assertEqual(g.world.first("enemy"), a)
        self.assertEqual(g.world.at(300, 105), [c])
        self.assertAlmostEqual(a.distance_to(c), 200)
        self.assertAlmostEqual(a.angle_to(100, 200), 90)


class TilemapCameraTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_tilemap_find_set_and_draw(self):
        result, _ = start("""
            import game
            game.pixel_art("brick", ["##"], {"#": "red"}, pixel=16)
            level = game.Tilemap([
                "P..C",
                "#=#C",
            ], size=32, tiles={"#": "brick", "=": "#334455"})
            coins = level.find("C")
            spawn = level.find("P")[0]
            level.set(1, 1, ".")
            def draw():
                game.clear("black")
                game.world.draw()
        """)
        level = ns()["level"]
        self.assertEqual(ns()["coins"], [(112.0, 16.0), (112.0, 48.0)])
        self.assertEqual(ns()["spawn"], (16.0, 16.0))
        self.assertEqual(level.solid, {"#", "="})
        self.assertEqual(level.at(40, 40), ".")
        self.assertTrue(level.is_solid(10, 40))
        reqs = result["first"]["requests"]
        tilemap = [r for r in reqs if r[0] == "tilemap"][0]
        self.assertEqual(tilemap[2], ["....", "#.#."])   # 같은 프레임에 바꾼 칸은 지도에 바로
        self.assertEqual(tilemap[4], {"#": [None, "brick"], "=": ["#334455", None]})
        self.assertFalse([r for r in reqs if r[0] == "tile"])
        frame = step()
        self.assertEqual(frame["requests"], [])
        level.set(0, 0, "#")
        self.assertEqual(game()._s.requests, [["tile", level.id, 0, 0, "#"]])
        frame = step()
        self.assertEqual(cmds_named(frame, "tiles"), [["tiles", level.id, 0.0, 0.0]])

    def test_camera_follow_bounds_and_coordinates(self):
        start("""
            import game
            game.screen(400, 300)
            level = game.Tilemap(["." * 50] * 10, size=40)   # 2000 × 400
            hero = game.Actor(1000, 200, 20, 20)
            game.world.camera.follow(hero, speed=1)
            def draw():
                game.world.draw()
        """)
        cam = game().world.camera
        run_frames(2)
        self.assertEqual((cam.x, cam.y), (1000, 200))
        hero = ns()["hero"]
        hero.x, hero.y = 10, 390        # 지도 끝: 카메라는 지도 밖을 비추지 않아요
        run_frames(2)
        self.assertEqual((cam.x, cam.y), (200, 250))
        sx, sy = cam.to_screen(300, 300)
        self.assertEqual((sx, sy), (300, 200))
        self.assertEqual(cam.to_world(sx, sy), (300, 300))
        cam.zoom, cam.angle = 2, 30
        x, y = cam.to_world(*cam.to_screen(123, 77))
        self.assertAlmostEqual(x, 123)
        self.assertAlmostEqual(y, 77)

    def test_world_draw_uses_camera_and_layers(self):
        start("""
            import game
            back = game.Actor(100, 100, 10, 10, color="blue", layer=-1)
            front = game.Actor(100, 100, 10, 10, color="red", layer=5)
            far = game.Actor(5000, 100, 10, 10, color="green")
            def draw():
                game.clear("black")
                game.world.draw()
                game.text("HUD", 10, 10)
        """)
        frame = step()
        names = [c[0] for c in frame["cmds"]]
        self.assertEqual(names, ["clear", "push", "translate", "translate", "rect", "rect", "pop", "text"])
        self.assertEqual([c[5] for c in cmds_named(frame, "rect")], ["blue", "red"])   # 화면 밖 green 은 안 그려요

    def test_hint_when_world_not_drawn(self):
        _, bridge = start("""
            import game
            hero = game.Actor(100, 100)
            def draw():
                game.clear("black")
        """)
        for n in range(4):
            step(frame=n)
        end()
        err = "".join(t for s, t in bridge.out if s == "stderr")
        self.assertEqual(err.count("알림:"), 1)
        self.assertIn("game.world.draw()", err)


class SceneTimerTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_scenes_switch_with_own_worlds(self):
        result, _ = start("""
            import game
            log = []
            class Title(game.Scene):
                def start(self):
                    log.append("title")
                    game.Actor(10, 10, tag="logo")
                def update(self, dt):
                    if game.key_pressed("enter"):
                        game.go(Play)
            class Play(game.Scene):
                def start(self):
                    log.append("play")
                    self.hero = game.Actor(50, 50, tag="hero")
                def end(self):
                    log.append("end play")
                def update(self):
                    pass
            game.run(Title)
        """)
        self.assertEqual(result["status"], "game")
        self.assertEqual(ns()["log"], ["title"])
        step(pressed=["enter"], keys=["enter"])
        g = game()
        self.assertEqual(ns()["log"], ["title", "play"])
        self.assertEqual(type(g.scene()).__name__, "Play")
        self.assertEqual([a.tag for a in g.world.get()], ["hero"])
        frame = step()
        self.assertEqual(frame["cmds"][0], ["clear", "#000000"])   # 장면의 기본 draw
        g.restart()
        step()
        self.assertEqual(ns()["log"], ["title", "play", "end play", "play"])

    def test_after_every_and_tween(self):
        start("""
            import game
            ticks = []
            box = game.Actor(0, 0)
            game.after(0.5, lambda: ticks.append("after"))
            game.every(0.25, lambda: ticks.append("every"))
            game.tween(box, 1.0, "linear", x=100)
            def update(dt):
                pass
        """)
        run_frames(31)
        self.assertEqual(ns()["ticks"], ["every", "after", "every"])
        self.assertAlmostEqual(ns()["box"].x, 100 * 31 / 60, delta=0.5)
        run_frames(40)
        self.assertEqual(ns()["box"].x, 100)

    def test_animation_and_sheet_frames(self):
        start("""
            import game
            game.load_sheet("hero", "hero.png", 16, 16)
            hero = game.Actor(50, 50, image="hero")
            hero.animate([0, 1, 2, 3], fps=10)
            def draw():
                game.world.draw()
        """)
        frame = step(images={"hero": [32, 32]})
        hero = ns()["hero"]
        self.assertEqual((hero.w, hero.h), (16, 16))
        run_frames(15)
        self.assertEqual(hero.frame, 2)   # 16/60 초 = 0.266… 초 → 10 fps 로 2번째 칸
        frame = step()
        img = cmds_named(frame, "image")[0]
        self.assertEqual(img[10], [0.0, 16.0, 16.0, 16.0])
        hero.animate([0, 1, 2, 3], fps=10)   # 같은 걸 다시 불러도 처음부터 하지 않아요
        self.assertEqual(hero.frame, 2)


class UiTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_button_bar_and_panel(self):
        start("""
            import game
            clicks = []
            def draw():
                game.panel(10, 10, 200, 100)
                game.bar(20, 20, 100, 10, 30, 60)
                if game.button("시작", 300, 200, 200, 60):
                    clicks.append(game.frame())
        """)
        step(frame=1)
        step(frame=2, downs=[[1, 350, 220]], pointers=[[1, 350, 220]])
        step(frame=3, downs=[[2, 10, 10]])
        step(frame=4, pressed=["enter"])
        self.assertEqual(ns()["clicks"], [2])
        frame = step()
        bar_fill = frame["cmds"][3]
        self.assertEqual(bar_fill[:5], ["rect", 20.0, 20.0, 50.0, 10.0])

    def test_dialog_types_and_consumes_input(self):
        start("""
            import game
            jumps = []
            game.say(["안녕하세요", "두 번째 말"], name="할머니")
            def update(dt):
                if game.key_pressed("space"):
                    jumps.append(game.frame())
            def draw():
                game.clear("black")
        """)
        g = game()
        self.assertTrue(g.talking())
        frame = step()
        texts = cmds_named(frame, "text")
        self.assertEqual(texts[0][1], "할머니")
        self.assertEqual(texts[1][1], "안녕하세요")
        self.assertEqual(texts[1][9], 0)          # 아직 한 글자도 안 나왔어요
        step(pressed=["space"])                     # 한 번 누르면 글이 다 나오고
        self.assertTrue(g.talking())
        step(pressed=["space"])                     # 한 번 더 누르면 다음 말
        step(downs=[[1, 5, 5]])
        step(downs=[[1, 5, 5]])
        self.assertFalse(g.talking())
        self.assertEqual(ns()["jumps"], [])          # 대화를 넘긴 space 는 게임에 안 가요
        step(pressed=["space"])
        self.assertEqual(ns()["jumps"], [g.frame()])

    def test_joystick_touch_and_keyboard(self):
        start("""
            import game
            seen = []
            def update(dt):
                seen.append(game.joystick())
            def draw():
                game.clear("black")
        """)
        step(keys=["right", "down"])
        step(downs=[[7, 100, 400]], pointers=[[7, 100, 400]], touch=True)
        frame = step(pointers=[[7, 135, 400]])
        step(pointers=[[7, 100, 500]])
        step()
        seen = ns()["seen"]
        self.assertAlmostEqual(seen[0][0], 0.7071, places=3)
        self.assertEqual(seen[1], (0.0, 0.0))
        self.assertEqual(seen[2], (0.5, 0.0))
        self.assertEqual(seen[3], (0.0, 1.0))
        self.assertEqual(seen[4], (0.0, 0.0))
        self.assertEqual(len(cmds_named(frame, "circle")), 3)   # 조이스틱은 맨 위에 그려요
        self.assertEqual(frame["cmds"][0], ["clear", "black"])

    def test_burst_particles(self):
        start("""
            import game
            done = []
            def update(dt):
                if not done:
                    done.append(1)
                    game.burst(100, 100, 20, ["red", "gold"], life=0.2)
        """)
        frame = step()
        dots = cmds_named(frame, "dots")
        self.assertEqual(sum(len(d[2]) for d in dots), 80)
        self.assertTrue({d[1] for d in dots} <= {"red", "gold"})
        run_frames(20)
        self.assertEqual(game().world._particles, [])


class AutoStartTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_static_actors_make_a_picture(self):
        result, _ = start("""
            import game
            game.world.background = "navy"
            game.Actor(100, 100, 50, 20, color="red")
            game.Actor(200, 100, r=10, color="gold")
        """)
        self.assertEqual(result["status"], "ok")
        names = [c[0] for c in result["picture"]["cmds"]]
        self.assertEqual(names, ["clear", "push", "translate", "translate", "rect", "circle", "pop"])

    def test_bad_body_is_explained(self):
        start("""
            import game
            hero = game.Actor(1, 2, body="moving")
        """)
        result = runner._session
        self.assertIsNone(result)

    def test_bad_body_error_line(self):
        import json
        import textwrap
        from test_game import GAME_SOURCE, WORLD_SOURCE, FakeBridge
        runner.install_game(GAME_SOURCE, WORLD_SOURCE)
        res = json.loads(runner.run(textwrap.dedent("""
            import game

            hero = game.Actor(1, 2, body="moving")
        """), "[]", 1, "replay", FakeBridge(), "{}"))
        self.assertEqual(res["status"], "error")
        self.assertEqual(res["error"]["line"], 4)
        self.assertIn("dynamic", res["error"]["message"])


if __name__ == "__main__":
    unittest.main()
