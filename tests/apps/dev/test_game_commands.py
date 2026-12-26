"""A3 블록이 쓰는 게임 명령 (B4.11 부탁 ①~⑨): 씨앗 무작위·타이머 멈춤·지금 지도·표 읽기·저장·애니메이션 이벤트."""
import json
import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tests"))
import textwrap  # noqa: E402
from test_game import runner, step, FakeBridge, GAME_SOURCE, WORLD_SOURCE  # noqa: E402


def start(code, data=None, saves=None):
    """게임 모듈을 새로 깔고, 화면이 하듯 표·저장 칸을 넣은 뒤 실행해요."""
    runner.install_game(GAME_SOURCE, WORLD_SOURCE)
    g = sys.modules["game"]
    g._set_data(json.dumps(data or {"tables": {}}))
    g._set_saves(json.dumps(saves or {}))
    return json.loads(runner.run(textwrap.dedent(code), "[]", 1, "replay", FakeBridge(), "{}")), None


def game():
    return sys.modules["game"]


class GameCommandsTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_B4_2_3_1_seed_random_same_every_time(self):
        start("import game")
        g = game()
        g.seed(7)
        a = [g.random() for _ in range(10)]
        g.seed(7)
        self.assertEqual([g.random() for _ in range(10)], a)
        g.seed("숲")
        b = [g.random_int(1, 6) for _ in range(20)]
        self.assertTrue(all(1 <= v <= 6 for v in b))
        g.seed("숲")
        self.assertEqual([g.random_int(1, 6) for _ in range(20)], b)
        self.assertIn(g.choice(["가", "나"]), ("가", "나"))
        # C++ game::random 과 같은 계산 (tests/cgame.test.mjs 와 같은 수)
        g.seed(42)
        self.assertEqual([g.random_int(1, 1000) for _ in range(4)], [602, 449, 853, 670])

    def test_existing_fields_on_ground_velocity_visible(self):
        result, _ = start("""
            import game
            game.world.gravity = (0, 900)
            hero = game.Actor(100, 100, 20, 20, body="dynamic")
            floor = game.Actor(100, 200, 400, 20, body="static")
            hero.vx = 30
            hero.visible = False
            def update(dt):
                pass
        """)
        for _ in range(60):
            step()
        hero = [a for a in game().world.actors if a.body == "dynamic"][0]
        self.assertTrue(hero.on_ground)
        self.assertGreater(hero.x, 100)
        self.assertFalse(hero.visible)

    def test_timer_pause_resume_running(self):
        start("""
            import game
            hits = []
            t = game.every(0.5, lambda: hits.append(1))
            def update(dt):
                pass
        """)
        g = game()
        t = g._s.timers[0]
        self.assertTrue(t.running)
        for _ in range(40):
            step()
        n = len(g._s.namespace["hits"])
        t.pause()
        self.assertFalse(t.running)
        for _ in range(120):
            step()
        self.assertEqual(len(g._s.namespace["hits"]), n)
        t.resume()
        for _ in range(60):
            step()
        self.assertGreater(len(g._s.namespace["hits"]), n)

    def test_current_map(self):
        start("""
            import game
            game.Tilemap(["#..", "###"], size=16)
            m = game.world.map
            def update(dt):
                pass
        """)
        self.assertIsNotNone(game()._s.namespace["m"])
        self.assertEqual(game()._s.namespace["m"].cols, 3)

    def test_B4_10_3_1_table_read(self):
        tables = {"tables": {"무기": [
            {"id": "r1", "name": "펄스총", "values": {"피해": 12, "속도": 3}},
            {"id": "r2", "name": "검", "values": {"피해": 30, "속도": 1}}]}}
        result, _ = start(data=tables, code="""
            import game
            a = data.무기["펄스총"].피해
            b = game.table("무기")["검"].피해
            c = sum(w.피해 for w in data.무기)
            d = data["무기"]["r2"]["속도"]
        """)
        ns = game()._s.namespace
        self.assertEqual((ns["a"], ns["b"], ns["c"], ns["d"]), (12, 30, 42, 1))

    def test_B4_10_3_4_missing_row_suggests(self):
        tables = {"tables": {"무기": [{"id": "r1", "name": "펄스총", "values": {"피해": 12}}]}}
        result, _ = start(data=tables, code="""
            import game
            x = data.무기["펄스 총"].피해
        """)
        self.assertEqual(result["status"], "error")
        self.assertIn("혹시 펄스총", result["error"]["message"])
        result, _ = start(data=tables, code="""
            import game
            x = game.table("무귀")
        """)
        self.assertIn("‘무귀’ 표가 없어요 — 혹시 무기?", result["error"]["message"])

    def test_no_data_name_without_tables(self):
        result, _ = start("x = 1")
        self.assertNotIn("data", [v["name"] for v in result.get("variables", [])])

    def test_B4_10_1_1_save_then_restart_then_load(self):
        result, _ = start("""
            import game
            game.state["코인"] = 7
            game.state["가방"] = ["열쇠"]
            game.save("칸1")
            def update(dt):
                pass
        """)
        saved = result["first"]["saved"]
        self.assertEqual(saved[0][0], "칸1")
        self.assertEqual(saved[0][1]["값들"]["state"], {"코인": 7, "가방": ["열쇠"]})
        runner.game_end("stopped")
        # 껐다 켜기: 화면이 저장소에서 읽은 칸을 다시 넣어 줘요
        start(saves={"칸1": saved[0][1]}, code="""
            import game
            ok = game.load("칸1")
            none = game.load("없는칸")
            coins = game.state["코인"]
            def update(dt):
                pass
        """)
        ns = game()._s.namespace
        self.assertEqual((ns["ok"], ns["none"], ns["coins"]), (True, False, 7))
        self.assertEqual([s[0] for s in game().slots()], ["칸1"])

    def test_save_refuses_unsaveable_values(self):
        result, _ = start("""
            import game
            game.state["물체"] = game.Actor(0, 0)
            game.save()
        """)
        self.assertEqual(result["status"], "error")
        self.assertIn("저장할 수 없는 값", result["error"]["message"])

    def test_animation_events_and_then(self):
        start("""
            import game
            log = []
            hero = game.Actor(0, 0, 10, 10)
            hero.animate(["a", "b", "c"], fps=10, loop=False, events={1: lambda: log.append("b"), 2: lambda: log.append("c")},
                         then=lambda: log.append("끝"))
            def update(dt):
                pass
        """)
        for _ in range(40):
            step()
        self.assertEqual(game()._s.namespace["log"], ["b", "c", "끝"])


if __name__ == "__main__":
    unittest.main()
