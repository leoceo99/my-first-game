"""파이썬 → C++ 변환기 테스트.

같은 프로그램을 진짜 파이썬으로 돌린 출력과, 바꾼 C++ 코드를 이 앱의 C++ 실행기로 돌린 출력이 같은지 봐요.

    python -m unittest tests.test_convert
"""

import contextlib
import io
import json
import os
import subprocess
import sys
import textwrap
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, os.path.join(ROOT, "docs", "py"))
import convert  # noqa: E402


def run_python(code, inputs):
    feed = iter(inputs)

    def fake_input(prompt=""):
        print(prompt, end="")
        try:
            return next(feed)
        except StopIteration:
            raise EOFError
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        exec(compile(code, "main.py", "exec"), {"__name__": "__main__", "input": fake_input})
    return out.getvalue()


def run_cpp(code, inputs):
    p = subprocess.run(["node", os.path.join(ROOT, "tests", "helpers", "run_cpp.mjs")],
                       input=json.dumps({"code": code, "inputs": list(inputs)}), capture_output=True, text=True, timeout=120)
    if p.returncode != 0:
        raise AssertionError(p.stderr)
    return json.loads(p.stdout)


# (이름, 파이썬 코드, 입력들)
PROGRAMS = [
    ("인사와 계산", """
        name = input("이름? ")
        age = int(input("나이? "))
        print(f"안녕, {name}! 10년 뒤에는 {age + 10}살이에요.")
        print("나눗셈", 7 / 2, 7 // 2, -7 // 2, -7 % 3, 2 ** 10)
    """, ["민지", "15"]),
    ("실수 출력", """
        x = 0.1 + 0.2
        print(x, 1.0, 2.5, 1e20, 1/3, 100.0, -0.5, 3.0 * 2)
        print(round(2.5), round(3.5), round(3.14159, 2))
        print(f"{x:.2f}", f"{1/3:.3f}")
    """, []),
    ("조건과 반복", """
        total = 0
        for i in range(1, 11):
            if i % 2 == 0:
                total += i
            elif i == 5:
                continue
        print("짝수 합", total)
        n = 10
        while n > 0:
            n -= 3
        print(n)
        for i in range(10, 0, -3):
            print(i, end=" ")
        print()
    """, []),
    ("함수와 재귀", """
        def fib(n):
            if n < 2:
                return n
            return fib(n - 1) + fib(n - 2)

        def average(a, b):
            return (a + b) / 2

        def greet(name, times=1):
            for _ in range(times):
                print("안녕", name)

        print([fib(i) for i in range(10)])
        print(average(3, 4))
        greet("철수")
        greet("영희", 2)
    """, []),
    ("리스트", """
        nums = []
        for x in [5, 3, 8, 1]:
            nums.append(x * 2)
        print(nums, len(nums), sum(nums), max(nums), min(nums))
        nums.sort()
        print(nums, nums[0], nums[-1], nums[1:3])
        print(sorted(nums, reverse=True))
        squares = [x * x for x in range(6) if x % 2 == 1]
        print(squares, 9 in squares, 4 in squares)
        last = nums.pop()
        nums.insert(0, 100)
        print(last, nums, nums.index(100))
        zeros = [0] * 3
        zeros[1] = 7
        print(zeros)
    """, []),
    ("글자", """
        s = "Hello World"
        print(s.upper(), s.lower(), len(s), s[0], s[-1], s[0:5])
        words = s.split()
        print(words, "-".join(words))
        print(s.replace("World", "파이썬"), s.find("o"), s.count("l"))
        print("ab" * 3, "x" in s, "World" in s)
        for ch in "abc":
            print(ch, end="")
        print()
        line = "  공백  "
        print("[" + line.strip() + "]")
    """, []),
    ("딕셔너리와 단어 세기", """
        text = "a b a c b a"
        count = {}
        for w in text.split():
            if w in count:
                count[w] += 1
            else:
                count[w] = 1
        print(count)
        for k, v in count.items():
            print(k, v)
        print(count.get("z", 0), count["a"])
        ages = {"민지": 15, "철수": 17}
        for name in ages:
            print(name, ages[name])
    """, []),
    ("enumerate, zip, swap", """
        fruits = ["사과", "배", "포도"]
        for i, f in enumerate(fruits):
            print(i, f)
        prices = [1000, 2000, 3000]
        for f, p in zip(fruits, prices):
            print(f, p)
        a, b = 1, 2
        a, b = b, a
        print(a, b)
    """, []),
    ("전역 변수와 global", """
        score = 0

        def add(points):
            global score
            score += points

        add(10)
        add(5)
        print("점수", score)
    """, []),
    ("입력 반복과 평균", """
        n = int(input())
        values = []
        for i in range(n):
            values.append(float(input()))
        print("평균", sum(values) / len(values))
        print("최고", max(values))
    """, ["3", "90", "85.5", "70"]),
    ("main 함수 모양", """
        def is_prime(n):
            if n < 2:
                return False
            i = 2
            while i * i <= n:
                if n % i == 0:
                    return False
                i += 1
            return True

        def main():
            primes = [x for x in range(30) if is_prime(x)]
            print(primes)
            print(is_prime(7), is_prime(8))

        if __name__ == "__main__":
            main()
    """, []),
    ("try/except", """
        try:
            x = int(input("숫자? "))
            print(x * 2)
        except ValueError:
            print("숫자가 아니에요")
    """, ["abc"]),
    ("math", """
        import math
        print(math.sqrt(16), math.floor(3.7), math.ceil(3.2), round(math.pi, 4))
        print(abs(-5), abs(-2.5), max(3, 7), min(2.5, 1.5))
    """, []),
]


class ConvertTest(unittest.TestCase):
    def test_programs_give_the_same_output(self):
        for name, code, inputs in PROGRAMS:
            with self.subTest(name):
                code = textwrap.dedent(code)
                want = run_python(code, inputs)
                result = convert.convert(code)
                self.assertTrue(result["ok"], result["notes"])
                got = run_cpp(result["code"], inputs)
                self.assertEqual(got["status"], "ok", f"{got['error']}\n{result['code']}")
                # 파이썬의 input("질문")은 질문을 출력으로 보내요. C++ 쪽도 cout으로 보내서 같아요.
                self.assertEqual(got["out"], want, result["code"])

    def test_unsupported_lines_are_reported(self):
        result = convert.convert("class Dog:\n    pass\nprint(1)\n")
        self.assertTrue(result["ok"])
        self.assertTrue(any("클래스" in n for n in result["notes"]))

    def test_syntax_error(self):
        result = convert.convert("if True print(1)")
        self.assertFalse(result["ok"])
        self.assertIn("문법", result["notes"][0])


if __name__ == "__main__":
    unittest.main()
