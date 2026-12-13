"""AI 연결(A1) 파이썬 쪽 테스트: docs/py/ai.py 와 runner.py 연결. 진짜 AI 대신 가짜 백엔드를 써요.

    python -m unittest discover -s tests
"""

import json
import os
import sys
import textwrap
import unittest

HERE = os.path.dirname(__file__)
sys.path.insert(0, HERE)
from test_game import GAME_SOURCE, WORLD_SOURCE, runner  # noqa: E402
from test_runner import FakeBridge  # noqa: E402

AI_SOURCE = open(os.path.join(HERE, "..", "docs", "py", "ai.py"), encoding="utf-8").read()


class FakeBackend:
    """워커의 _bulssi_ai 모듈 흉내. request 는 바로 답하고, start 는 번호만 주고 나중에 deliver 로 답해요."""

    def __init__(self, connected=True, reply=None):
        self.connected = connected
        self.requests = []
        self.started = []
        self.reply = reply or (lambda req: {"text": "답:" + req["messages"][-1]["content"]})

    def configured(self):
        return self.connected

    def request(self, raw):
        req = json.loads(raw)
        self.requests.append(req)
        return json.dumps(self.reply(req), ensure_ascii=False)

    def start(self, raw):
        self.started.append(json.loads(raw))
        return len(self.started)


def setup_ai(backend):
    runner.install_game(GAME_SOURCE, WORLD_SOURCE)
    runner.install_ai(AI_SOURCE)
    sys.modules["ai"]._s.backend = backend


def run(code, answers=(), bridge=None):
    bridge = bridge or FakeBridge()
    result = json.loads(runner.run(textwrap.dedent(code), json.dumps(list(answers)), 1, "replay", bridge, "{}"))
    return result, bridge


def step(**inp):
    return json.loads(runner.game_step(1 / 60, json.dumps(inp)))


class AskTest(unittest.TestCase):
    def test_ask_sends_one_request_and_returns_text(self):
        backend = FakeBackend()
        setup_ai(backend)
        result, bridge = run("""
            import ai
            print(ai.ready())
            print(ai.ask("안녕", system="짧게", effort="low", max_tokens=100))
        """)
        self.assertEqual(result["status"], "ok", result["error"])
        self.assertEqual(bridge.text(), "True\n답:안녕\n")
        self.assertEqual(backend.requests, [{
            "messages": [{"role": "user", "content": "안녕"}],
            "system": "짧게", "effort": "low", "max_tokens": 100,
        }])

    def test_default_max_tokens(self):
        backend = FakeBackend()
        setup_ai(backend)
        run("import ai\nai.ask('x')")
        self.assertEqual(backend.requests[0]["max_tokens"], 16000)

    def test_not_connected_is_a_friendly_error(self):
        setup_ai(FakeBackend(connected=False))
        result, _ = run("""
            import ai
            print(ai.ready())
            ai.ask("안녕")
        """)
        self.assertEqual(result["status"], "error")
        self.assertIn("AI 연결", result["error"]["message"])

    def test_http_error_becomes_ai_error_and_can_be_caught(self):
        setup_ai(FakeBackend(reply=lambda req: {"error": "열쇠가 맞지 않아요"}))
        result, bridge = run("""
            import ai
            try:
                ai.ask("안녕")
            except ai.AIError as e:
                print("문제:", e)
        """)
        self.assertEqual(result["status"], "ok", result["error"])
        self.assertEqual(bridge.text(), "문제: 열쇠가 맞지 않아요\n")

    def test_bad_arguments(self):
        setup_ai(FakeBackend())
        for code in ("ai.ask('')", "ai.ask('x', effort='fast')", "ai.ask('x', max_tokens=0)"):
            result, _ = run("import ai\n" + code)
            self.assertEqual(result["error"]["type"], "ValueError", code)

    def test_input_replay_reuses_answers_instead_of_asking_again(self):
        backend = FakeBackend()
        setup_ai(backend)
        code = """
            import ai
            print(ai.ask("첫 질문"))
            name = input("이름? ")
            print(ai.ask(name + "에게 인사"))
        """
        shown = FakeBridge()
        result, _ = run(code, [], bridge=shown)
        self.assertEqual(result["status"], "waiting")
        result, _ = run(code, ["철수"], bridge=shown)
        self.assertEqual(result["status"], "ok", result["error"])
        self.assertEqual([r["messages"][0]["content"] for r in backend.requests], ["첫 질문", "철수에게 인사"])
        self.assertEqual(shown.text(), "답:첫 질문\n답:철수에게 인사\n")
        # 새로 실행하면(답 없음) 다시 물어요
        run(code, [], bridge=FakeBridge())
        self.assertEqual(len(backend.requests), 3)

    def test_chat_remembers_history(self):
        backend = FakeBackend()
        setup_ai(backend)
        result, bridge = run("""
            import ai
            npc = ai.chat("너는 할머니야")
            npc.ask("안녕하세요")
            print(npc.ask("버섯은?"))
            print(len(npc.history))
        """)
        self.assertEqual(result["status"], "ok", result["error"])
        self.assertEqual(bridge.text(), "답:버섯은?\n4\n")
        last = backend.requests[-1]
        self.assertEqual(last["system"], "너는 할머니야")
        self.assertEqual([m["role"] for m in last["messages"]], ["user", "assistant", "user"])
        self.assertEqual(last["messages"][1]["content"], "답:안녕하세요")

    def test_ask_later_outside_a_game_finishes_right_away(self):
        setup_ai(FakeBackend())
        result, bridge = run("""
            import ai
            job = ai.ask_later("지금")
            print(job.done, job.ok, job.text)
        """)
        self.assertEqual(bridge.text(), "True True 답:지금\n")


class GameTest(unittest.TestCase):
    def tearDown(self):
        runner.game_end("stopped")

    def test_ask_inside_a_frame_explains_ask_later(self):
        setup_ai(FakeBackend())
        result, _ = run("""
            import ai, game
            def update(dt):
                if game.frame() == 2:
                    ai.ask("멈춰")
        """)
        self.assertEqual(result["status"], "game")
        self.assertNotIn("error", step(frame=1))
        out = step(frame=2)
        self.assertIn("error", out)
        self.assertIn("ask_later", runner._session["error"]["message"])

    def test_ask_later_in_a_game_is_delivered_in_a_later_frame(self):
        backend = FakeBackend()
        setup_ai(backend)
        result, bridge = run("""
            import ai, game
            npc = ai.chat("상인")
            job = None
            def update(dt):
                global job
                if game.frame() == 1:
                    job = npc.ask_later("인사해")
                    print("waiting", npc.waiting, job.done)
                elif job and job.done and not getattr(job, "shown", False):
                    job.shown = True
                    print("got", job.text, len(npc.history), npc.waiting)
        """)
        self.assertEqual(result["status"], "game")
        step(frame=1)
        self.assertEqual(backend.requests, [])       # 게임 중에는 기다리지 않고
        self.assertEqual(len(backend.started), 1)    # 따로 보내요
        self.assertEqual(backend.started[0]["system"], "상인")
        step(frame=2)
        step(frame=3, ai={"1": {"text": "어서 오세요"}})
        self.assertIn("waiting True False", bridge.text())
        self.assertIn("got 어서 오세요 2 False", bridge.text())

    def test_failed_job_reports_error_and_chat_can_ask_again(self):
        setup_ai(FakeBackend())
        result, bridge = run("""
            import ai, game
            npc = ai.chat()
            jobs = []
            def update(dt):
                if game.frame() in (1, 3):
                    jobs.append(npc.ask_later("또"))
                if game.frame() == 4:
                    print(jobs[0].error, jobs[1].text, len(npc.history))
        """)
        step(frame=1)
        step(frame=2, ai={"1": {"error": "너무 많이 물었어요"}})
        step(frame=3)
        step(frame=4, ai={"2": {"text": "좋아"}})
        self.assertIn("너무 많이 물었어요 좋아 2", bridge.text())


if __name__ == "__main__":
    unittest.main()
