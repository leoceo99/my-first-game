"""게임 예제(docs/js/examples.js 의 파이썬 'import game' 예제)를 같은 입력으로 150프레임 돌려 그림 명령을 모아요.

    python3 tests/helpers/examples_frames.py     # 보통 파이썬 (옛 파이썬 물리)
Pyodide 안에서 엔진 바탕(JS)을 켜고 같은 함수 run_all() 을 불러 결과가 똑같은지 tests/apps/dev/core-examples.test.mjs 가 봐요
(바탕 확정 시험 6번: 지금 예제가 새 바탕에서 그대로 돌아요).
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
from test_game import runner, start, step  # noqa: E402
from test_convert_game import script  # noqa: E402


def examples(root):
    src = open(os.path.join(root, "docs", "js", "examples.js"), encoding="utf-8").read()
    out = []
    for m in re.finditer(r'lang: "python",\s*name: "([^"]+)"', src):
        j = src.index("code: `", m.end()) + 7
        k = src.index("`,", j)
        code = src[j:k].replace("\\`", "`").replace("\\\\", "\\")
        if "import game" in code:
            out.append((m.group(1), code))
    return out


def run_all(root=os.path.join(HERE, "..", ".."), frames=150):
    result = {}
    for name, code in examples(root):
        first, _ = start(code)
        seq = [first.get("first") or first.get("status")]
        if first.get("status") == "game":
            for fr in script(frames):
                out = step(fr["dt"], **fr["data"])
                seq.append(out)
                if out.get("quit") or "error" in out:
                    break
        runner.game_end("stopped")
        result[name] = seq
    return json.dumps(result, sort_keys=True)


if __name__ == "__main__":
    print(run_all())
