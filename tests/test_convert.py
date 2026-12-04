"""파이썬 → C++ 변환기 테스트.

같은 프로그램을 진짜 파이썬으로 돌린 출력과, 바꾼 C++ 코드를 이 앱의 C++ 실행기로 돌린 출력이 같은지 봐요.

    python -m unittest tests.test_convert
"""

import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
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
    ("클래스: 계수기 (값 객체, 클래스 변수)", """
        class Counter:
            '''숫자를 세는 계수기'''
            total = 0

            def __init__(self, name, start=0):
                self.name = name
                self.count = start
                self.history = []
                Counter.total += 1

            def add(self, n=1):
                self.count += n
                self.history.append(n)

            def get(self):
                return self.count

            def __str__(self):
                return f"{self.name}: {self.count}"

        c = Counter("사과")
        c.add()
        c.add(5)
        d = Counter("배", 10)
        d.add(2)
        print(c)
        print(str(d), c.get() + d.get())
        print(f"계수기 {Counter.total}개, 기록 {c.history}")
        counters = [c, d]
        for x in counters:
            x.add(100)
        for x in counters:
            print(x)
    """, []),
    ("클래스: 상속과 가상 함수", """
        class Animal:
            def __init__(self, name):
                self.name = name

            def sound(self):
                raise NotImplementedError

            def speak(self):
                return f"{self.name}: {self.sound()}"

        class Dog(Animal):
            def __init__(self, name, tricks):
                super().__init__(name)
                self.tricks = tricks

            def sound(self):
                return "멍멍"

        class Cat(Animal):
            def sound(self):
                return "야옹"

            def speak(self):
                return super().speak() + "!"

        animals = [Dog("바둑이", 3), Cat("나비")]
        for a in animals:
            print(a.speak())
        d = animals[0]
        print(d.name, len(animals))
    """, []),
    ("클래스: 연산자 (__add__, __eq__, __lt__)", """
        class Vec:
            def __init__(self, x, y):
                self.x = x
                self.y = y

            def __add__(self, other):
                return Vec(self.x + other.x, self.y + other.y)

            def __eq__(self, other):
                return self.x == other.x and self.y == other.y

            def __lt__(self, other):
                return self.length() < other.length()

            def length(self):
                return (self.x ** 2 + self.y ** 2) ** 0.5

            def __str__(self):
                return f"({self.x}, {self.y})"

        def total(vs):
            s = Vec(0, 0)
            for v in vs:
                s = s + v
            return s

        a = Vec(1, 2)
        b = Vec(3, 4)
        print(a + b, a == b, a == Vec(1, 2), a < b)
        print(total([a, b, Vec(10, 10)]))
        print(b.length())
    """, []),
    ("클래스: 스택과 예외", """
        class Stack:
            def __init__(self):
                self.items = []

            def push(self, x):
                self.items.append(x)

            def pop(self):
                return self.items.pop()

            def is_empty(self):
                return len(self.items) == 0

            def __len__(self):
                return len(self.items)

        class BankAccount:
            def __init__(self, owner, balance=0):
                self.owner = owner
                self.balance = balance

            def withdraw(self, amount):
                if amount > self.balance:
                    raise ValueError("잔액이 부족해요")
                self.balance -= amount

        s = Stack()
        for i in range(5):
            s.push(i * i)
        print(len(s), s.pop(), s.pop(), s.is_empty())
        acc = BankAccount("민지", 1000)
        try:
            acc.withdraw(300)
            acc.withdraw(5000)
        except ValueError as e:
            print("오류:", e)
        print(acc.owner, acc.balance)
    """, []),
    ("클래스: 객체를 담는 객체 (함께 쓰는 객체는 포인터)", """
        class Student:
            def __init__(self, name, score):
                self.name = name
                self.score = score

            def __repr__(self):
                return f"Student({self.name}, {self.score})"

        class Classroom:
            def __init__(self):
                self.students = []

            def add(self, s):
                self.students.append(s)

            def best(self):
                top = self.students[0]
                for s in self.students:
                    if s.score > top.score:
                        top = s
                return top

            def average(self):
                return sum([s.score for s in self.students]) / len(self.students)

        def bonus(room, points):
            for s in room.students:
                s.score += points

        room = Classroom()
        room.add(Student("민지", 90))
        room.add(Student("철수", 75))
        kim = Student("영희", 88)
        room.add(kim)
        bonus(room, 5)
        kim.score += 10
        print(room.best())
        print(f"평균 {room.average():.1f}")
        print(kim)
    """, []),
    ("클래스: @staticmethod, @property", """
        class Circle:
            PI = 3.14

            def __init__(self, r):
                self.r = r

            @property
            def area(self):
                return Circle.PI * self.r * self.r

            @staticmethod
            def unit():
                return Circle(1)

            def grow(self, k):
                self.r *= k

        c = Circle.unit()
        print(c.area)
        c.grow(3)
        print(c.area, c.r)
    """, []),
    ("클래스: 속성 없는 클래스, return self", """
        class Greeter:
            def hello(self, name):
                return "안녕, " + name

            def twice(self, name):
                return self.hello(name) + " / " + self.hello(name)

        g = Greeter()
        print(g.twice("민지"))

        class Point:
            def __init__(self, x=0, y=0):
                self.x = x
                self.y = y

            def move(self, dx, dy):
                self.x += dx
                self.y += dy
                return self

            def __str__(self):
                return f"Point({self.x}, {self.y})"

        p = Point()
        p.move(1, 2).move(3, 4)
        print(p)
        q = Point(5)
        print(q, p.x + q.x)
    """, []),
]


# R3(초보자 예제로 변환기 시험, design/roadmap.md)에서 나온 모양들
PROGRAMS += [
    ('정렬 key=lambda, reverse, 튜플 리스트', """
        students = [("민지", 90), ("철수", 75), ("영희", 85)]
        students.sort(key=lambda s: s[1], reverse=True)
        for name, score in students:
            print(name, score)
        print(sorted([3, 1, 2]))
        words = ["banana", "kiwi", "apple"]
        print(sorted(words, key=len))
    """, []),
    ('튜플 돌려주기와 나눠 넣기', """
        def min_max(nums):
            return min(nums), max(nums)
        lo, hi = min_max([4, 8, 1, 9])
        print(lo, hi)
        a, b = 1, 2
        a, b = b, a
        print(a, b)
    """, []),
    ('f-string 형식 (너비, 정렬, 천 단위 쉼표)', """
        items = [("사과", 1200), ("바나나", 800), ("수박", 15000)]
        for name, price in items:
            print(f"{name:<5}|{price:>7,}원")
        print(f"{3.14159:8.2f}|{42:05d}|{255:x}")
    """, []),
    ('리스트 + 리스트, print(*리스트), 간격 있는 슬라이스', """
        a = [1, 2, 3]
        b = [4, 5]
        c = a + b
        print(c)
        print(*c)
        print(c[::-1], c[::2])
        print(c[-1], c[1:3])
        c.insert(0, 0)
        c.remove(3)
        print(c, len(c), c.index(4), 5 in c)
        print(sum(c), max(c), min(c))
    """, []),
    ('for … else, while … else', """
        for n in range(2, 20):
            for d in range(2, n):
                if n % d == 0:
                    break
            else:
                print(n, end=" ")
        print()
        i = 0
        while i < 3:
            i += 1
        else:
            print("끝", i)
    """, []),
    ('단어 세기: get, pop, max(key=딕셔너리.get)', """
        text = "the cat and the hat and the bat"
        count = {}
        for w in text.split():
            count[w] = count.get(w, 0) + 1
        for w in sorted(count):
            print(w, count[w])
        print(count.pop("cat"))
        print(len(count), "cat" in count)
        best = max(count, key=count.get)
        print(best)
    """, []),
    ('글자 메서드와 [::-1]', """
        s = "  Hello, World  "
        t = s.strip()
        print(t.upper(), t.lower(), t.replace("World", "Python"))
        print(t.split(", "))
        print("-".join(["a", "b", "c"]))
        print(t.startswith("Hello"), t.find("World"), t.count("l"))
        print(t[::-1])
        print("abc".isalpha(), "123".isdigit())
    """, []),
    ('2차원 리스트 만들기', """
        m = [[1, 2, 3], [4, 5, 6]]
        t = [[m[r][c] for r in range(2)] for c in range(3)]
        for row in t:
            print(row)
        grid = [[0] * 3 for _ in range(2)]
        grid[1][2] = 5
        print(grid)
    """, []),
    ('객체가 든 리스트 출력 (__repr__)', """
        class Point:
            def __init__(self, x, y):
                self.x = x
                self.y = y
            def __repr__(self):
                return f"Point({self.x}, {self.y})"
        pts = [Point(1, 2), Point(3, 4)]
        print(pts)
        print(pts[0])
    """, []),
    ('집합 계산 & | -', """
        a = {1, 2, 3, 4}
        b = {3, 4, 5}
        print(sorted(a & b), sorted(a | b), sorted(a - b))
        a.add(10)
        a.discard(1)
        print(len(a), 10 in a)
        uniq = sorted(set([3, 1, 3, 2, 1]))
        print(uniq)
    """, []),
    ('any, all, zip, enumerate, map, filter', """
        nums = [2, 4, 6, 7]
        print(any(n % 2 == 1 for n in nums), all(n > 0 for n in nums))
        names = ["a", "b", "c"]
        for n, v in zip(names, nums):
            print(n, v)
        for i, n in enumerate(names, 1):
            print(i, n)
        print(list(map(str, nums)), list(filter(lambda x: x > 3, nums)))
    """, []),
    ('버블 정렬 (리스트를 바꾸는 함수에 바로 만든 리스트 넘기기)', """
        def bubble(a):
            n = len(a)
            for i in range(n):
                for j in range(n - 1 - i):
                    if a[j] > a[j + 1]:
                        a[j], a[j + 1] = a[j + 1], a[j]
            return a
        print(bubble([5, 2, 9, 1, 3]))
    """, []),
    ('stack, queue라는 변수 이름', """
        stack = []
        stack.append(1)
        stack.append(2)
        print(stack.pop(), stack)
        queue = [1, 2, 3]
        first = queue.pop(0)
        print(first, queue)
    """, []),
    ('기본값, 이름 붙인 값, *매개변수', """
        def greet(name, greeting="안녕"):
            print(f"{greeting}, {name}!")
        greet("민지")
        greet("철수", greeting="반가워")
        def total(*nums):
            return sum(nums)
        print(total(1, 2, 3))
    """, []),
    ('divmod, pow, bool(), str(True)', """
        q, r = divmod(17, 5)
        print(q, r, abs(-3), pow(2, 8), max(3, 7, 5), round(7 / 3, 2))
        print(10 / 4, 10 // 4, 10 % 4, -10 // 4)
        print(int(3.9), float(2), bool(0), str(True))
    """, []),
    ('글자 in "aeiou", capitalize', """
        word = input("단어: ")
        vowels = 0
        for ch in word:
            if ch in "aeiou":
                vowels += 1
        print(f"모음 {vowels}개")
        print(word.capitalize(), word * 2, len(word))
        print(ord("A"), chr(66), str(12) + "3", int("7") + 1, float("2.5"))
    """, ['banana']),
    ('튜플: pair, 구조 분해, 튜플 리스트 출력, 슬라이스 간격', """
        def min_max(nums):
            return min(nums), max(nums)
        lo, hi = min_max([4, 8, 1, 9])
        print(lo, hi)
        p = min_max([3, 5])
        print(p, p[0], p[1])
        students = [("민지", 90), ("철수", 75)]
        for name, score in students:
            print(name, score)
        print(students, students[1][0])
        s = "hello"
        print(s[::-1], s[::2], s[1:4:2], [1, 2, 3, 4, 5][::-2], s[3::-1])
        d = {"a": [1, 2], "b": [3]}
        print(d)
        q, r = divmod(17, 5)
        print(q, r, divmod(-7, 2))
    """, []),
    ('형식 지정 모두: f-string, .format(), format()', """
        items = [("사과", 1200), ("바나나", 800), ("수박", 15000)]
        for name, price in items:
            print(f"{name:<5}|{price:>7,}원")
        x = 3.14159
        n = 42
        print(f"{x:8.2f}|{n:05d}|{255:x}|{255:#x}|{n:+d}|{-n:6}|{x:.3}|{x:e}|{0.25:.1%}|{n:^9}|{n:*^9}|{'ab':>4}|{'ab':.1}|")
        print(f"{1234567.891:,.2f}|{-3.5:08.2f}|{2.0:5}|{1e20:,}|{x:10}|{True:>3}|{7:b}|{1234567:_}")
        print("{} 님은 {:>3}살, {}".format("민지", 15, 2.5))
        print("{0}-{1}-{0}".format("a", "b"))
        print(format(3.14159, ".2f"), format(42, ">6"), format(1234, ","))
    """, []),
    ('__str__과 __repr__, 상속한 클래스의 리스트 출력', """
        class Point:
            def __init__(self, x, y):
                self.x = x
                self.y = y
            def __repr__(self):
                return f"Point({self.x}, {self.y})"
        class Item:
            def __init__(self, name):
                self.name = name
            def __str__(self):
                return "아이템 " + self.name
            def __repr__(self):
                return f"Item({self.name!r})"
        class Animal:
            def __init__(self, n):
                self.n = n
            def __repr__(self):
                return "Animal:" + self.n
        class Dog(Animal):
            def __repr__(self):
                return "Dog:" + self.n
        pts = [Point(1, 2), Point(3, 4)]
        print(pts)
        print(pts[0])
        its = [Item("칼")]
        print(its, its[0])
        zoo = [Animal("a"), Dog("b")]
        print(zoo)
    """, []),
]

# R3 2차
PROGRAMS += [
    ('a, b = map(int, input().split())', """
        a, b = map(int, input().split())
        print(a + b)
        nums = list(map(int, input().split()))
        print(sum(nums), max(nums))
    """, ['3 4', '1 2 3']),
    ('% 형식 (옛날 방식)', """
        name = "민지"
        print("%s는 %d살, 키 %.1f" % (name, 15, 160.55))
        print("점수: %5d|" % 42)
    """, []),
    ('리스트를 가진 객체', """
        class Classroom:
            def __init__(self, name):
                self.name = name
                self.students = []
            def add(self, s):
                self.students.append(s)
            def count(self):
                return len(self.students)
        c = Classroom("1반")
        c.add("민지")
        c.add("철수")
        print(c.name, c.count(), c.students)
    """, []),
    ('글자 세기 (dict.get, sorted(딕셔너리))', """
        s = input("문장: ")
        counts = {}
        for ch in s:
            if ch != " ":
                counts[ch] = counts.get(ch, 0) + 1
        for ch in sorted(counts):
            print(ch, counts[ch])
    """, ['hello world']),
    ('while로 리스트 만들기, 생성기 식', """
        nums = []
        n = 1
        while n <= 100:
            nums.append(n)
            n *= 2
        print(nums, len(nums))
        evens = [x for x in nums if x % 4 == 0]
        print(evens)
        print(sum(x * x for x in range(5)))
    """, []),
    ('글자의 min/max, key=len', """
        words = ["pear", "apple", "fig"]
        print(min(words), max(words), min(words, key=len), sorted(words, key=lambda w: w[-1]))
        print("apple" < "banana", "a" * 3, "-".join(sorted(words)))
    """, []),
    ('행렬 합, join(str(x) for …)', """
        m = [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
        total = 0
        for row in m:
            for x in row:
                total += x
        print(total)
        print([sum(row) for row in m])
        print([m[i][i] for i in range(3)])
        for row in m:
            print(" ".join(str(x) for x in row))
    """, []),
    ('재귀와 이진 탐색', """
        def flatten_sum(nums, i=0):
            if i == len(nums):
                return 0
            return nums[i] + flatten_sum(nums, i + 1)
        def binary_search(a, t):
            lo, hi = 0, len(a) - 1
            while lo <= hi:
                mid = (lo + hi) // 2
                if a[mid] == t:
                    return mid
                elif a[mid] < t:
                    lo = mid + 1
                else:
                    hi = mid - 1
            return -1
        print(flatten_sum([1, 2, 3, 4]))
        print(binary_search([1, 3, 5, 7, 9], 7), binary_search([1, 3], 4))
    """, []),
    ('글자 슬라이스와 index, isupper, title, swapcase', """
        s = "Hello, World"
        print(s[:5], s[7:], s[-5:], s[::2], len(s))
        print(s.lower().count("o"), s.index("W"), s.split(","))
        print(s.isupper(), s.title(), s.swapcase())
        words = s.split()
        print(words[-1][::-1])
    """, []),
    ('튜플 리스트 정렬, max/min(key=)', """
        data = [(3, "c"), (1, "a"), (2, "b")]
        data.sort()
        print(data)
        print(max(data), min(data, key=lambda p: p[1]))
        best = sorted(data, key=lambda p: -p[0])[0]
        print(best[1])
    """, []),
    ('sort(reverse), copy, extend, del', """
        a = [5, 3, 8, 1]
        a.sort(reverse=True)
        print(a)
        b = a.copy()
        b.append(10)
        print(a, b, a.count(3), b.index(10))
        a.extend([7, 7])
        print(a, len(a))
        del a[0]
        print(a)
        print(a[1:-1])
    """, []),
    ('and/or/not 조건', """
        age = int(input("나이: "))
        member = input("회원(y/n): ") == "y"
        if age < 13 or age >= 65:
            price = 5000
        elif member and age < 20:
            price = 7000
        else:
            price = 10000
        print("가격:", price)
        print(not member, age >= 18 and member)
    """, ['15', 'y']),
    ('% 형식 모두', """
        name = "민지"
        print("%s는 %d살, 키 %.1f" % (name, 15, 160.55))
        print("점수: %5d|%-5d|%05d|%+d|%x|%5s|%-5s|%.2s|%%|%f|%e|%5.1f%%" % (42, 42, 42, 42, 255, "ab", "ab", "xyz", 3.5, 12345.678, 99.44))
        print("%d개" % 3, "%s" % 2.5, "%d" % 7.9)
    """, []),
    ('enumerate(딕셔너리.items()), for i, (x, y), del', """
        menu = {"김밥": 3000, "라면": 4000}
        for i, (food, price) in enumerate(menu.items(), 1):
            print(f"{i}. {food}: {price}원")
        for i, k in enumerate(menu):
            print(i, k)
        pts = [(1, 2), (3, 4)]
        for i, (x, y) in enumerate(pts):
            if i == 0:
                continue
            print(i, x + y)
        for i, ch in enumerate("ab"):
            print(i, ch)
        a = [5, 3, 8, 1, 9, 2]
        del a[0]
        del a[-1]
        print(a)
        del a[1:3]
        print(a)
        d = {"x": 1, "y": 2}
        del d["x"]
        print(d)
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

    @unittest.skipUnless(shutil.which("g++"), "g++가 없어요")
    def test_real_compiler_gives_the_same_output(self):
        """바꾼 코드는 진짜 C++ 컴파일러(g++)로도 경고 없이 컴파일되고, 같은 결과가 나와야 해요."""
        with tempfile.TemporaryDirectory() as d:
            for i, (name, code, inputs) in enumerate(PROGRAMS):
                with self.subTest(name):
                    code = textwrap.dedent(code)
                    result = convert.convert(code)
                    src = os.path.join(d, f"p{i}.cpp")
                    exe = os.path.join(d, f"p{i}")
                    with open(src, "w", encoding="utf-8") as f:
                        f.write(result["code"])
                    c = subprocess.run(["g++", "-std=c++17", "-Wall", "-o", exe, src], capture_output=True, text=True)
                    self.assertEqual(c.returncode, 0, c.stderr)
                    self.assertNotIn("warning", c.stderr, c.stderr)
                    out = subprocess.run([exe], input="\n".join(inputs) + "\n", capture_output=True, text=True, timeout=30).stdout
                    self.assertEqual(out, run_python(code, inputs), result["code"])

    def test_unsupported_lines_are_reported(self):
        result = convert.convert("import os\nx = lambda a: a\nprint(1)\n")
        self.assertTrue(result["ok"])
        self.assertTrue(any("os" in n for n in result["notes"]))
        self.assertTrue(any("Lambda" in n or "람다" in n for n in result["notes"]))
        self.assertIn("// [바꾸지 못한 줄] x = lambda a: a", result["code"])

    def test_class_notes(self):
        # 객체를 출력하려면 __str__ 이 있어야 해요
        result = convert.convert("class Dog:\n    pass\nd = Dog()\nprint(d)\n")
        self.assertTrue(any("__str__" in n for n in result["notes"]))
        self.assertIn("class Dog {", result["code"])

    def test_dict_order_note(self):
        # 파이썬 딕셔너리는 넣은 순서, C++ map은 열쇠 순서: 순서가 보이는 곳이면 알려 줘요
        result = convert.convert("d = {'b': 1, 'a': 2}\nfor k in d:\n    print(k)\nprint(sorted(d))\n")
        self.assertTrue(any("열쇠 순서" in n and n.startswith("2번째 줄") for n in result["notes"]), result["notes"])
        result = convert.convert("d = {'b': 1}\nprint(sorted(d), d['b'])\n")
        self.assertFalse(any("열쇠 순서" in n for n in result["notes"]), result["notes"])

    def test_mixed_list_and_number_types(self):
        result = convert.convert("a = [3, 'c']\nprint(a)\n")
        self.assertTrue(any("섞인 리스트" in n for n in result["notes"]), result["notes"])
        result = convert.convert("def f(a, b):\n    if b == 0:\n        return 0\n    return a / b\nprint(f(1, 2))\n")
        self.assertTrue(any("실수(double)" in n for n in result["notes"]), result["notes"])

    def test_zero_division_is_caught(self):
        code = "try:\n    x = 1 / 0\nexcept ZeroDivisionError:\n    print('0으로 나눌 수 없어요')\n"
        result = convert.convert(code)
        self.assertIn("py_div(1, 0)", result["code"])
        self.assertEqual(run_cpp(result["code"], [])["out"], run_python(code, []))

    def test_syntax_error(self):
        result = convert.convert("if True print(1)")
        self.assertFalse(result["ok"])
        self.assertIn("문법", result["notes"][0])


if __name__ == "__main__":
    unittest.main()
