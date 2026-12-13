# 언어 사이 변환 (파이썬 → C++)

불씨의 처음 목표인 "언어 사이의 다리"의 첫 단계예요. 파이썬 코드를 연 채로 위쪽의 **C++로** 버튼을 누르면,
바꾼 C++ 코드가 새 파일로 열려요. [실행]을 누르면 파이썬과 **같은 결과**가 나와요.

## 어떻게 바꾸나요

1. 파이썬의 구문 트리(`ast`)를 읽어요. 변환기(`docs/py/convert.py`)는 앱 안의 파이썬 엔진에서 돌아가요.
2. **타입 짐작**: 값(`3`, `"글자"`, `[1, 2]`), 계산, `append`로 넣는 값, 함수를 부르는 곳에 넣은 값,
   `return` 하는 값을 보고 변수와 함수의 타입을 정해요. 타입 힌트(`def f(x: int) -> float`)가 있으면 그대로 써요.
3. **C++ 코드 만들기**: 처음 값을 넣는 곳에서 변수를 만들고, 안쪽 블록에서 처음 만들지만 밖에서도 쓰는 변수는 미리 만들어요.
   리스트나 딕셔너리를 바꾸는 함수는 참조(`&`)로, 바꾸지 않으면 `const &`로 받아요.
4. **파이썬처럼 동작하게 돕는 함수**(`py_`로 시작)를 쓴 것만 넣어요. 파이썬과 C++이 다르게 동작하는 곳이에요:
   - `//`, `%`: 음수에서 파이썬은 더 작은 쪽으로 내려요 (`-7 // 2 == -4`, C++의 `/`는 `-3`)
   - `/`: 파이썬은 정수끼리도 실수 결과 (`7 / 2 == 3.5`)
   - 실수 출력: 파이썬은 가장 짧게 (`0.30000000000000004`, `2.0`), `round()`는 짝수 쪽으로 (`round(2.5) == 2`)
   - `print(리스트)`, `print(True)`, 글자의 `split`·`join`·`upper`·`strip`·`replace`·`find`, 슬라이스 `a[1:3]`, `in`

## 바꿀 수 있는 것

| 파이썬 | C++ |
|---|---|
| `int`, `float`, `str`, `bool`, `list`, `dict`, `set` | `int`, `double`, `string`, `bool`, `vector`, `map`, `set` |
| `input()`, `int(input())`, `float(input())` | `input()` 도우미, `stoi`, `stod` |
| `print(a, b, sep=…, end=…)`, f-string(`{x}`, `{x:.2f}`) | `cout << …`, `to_string`, `py_fixed` |
| `if`/`elif`/`else`, `while`, `for … in range(…)`, `for x in 리스트/글자/딕셔너리`, `enumerate`, `zip`, `.items()` | `if`, `while`, `for (…; …; …)`, 범위 기반 `for`, `for (auto &[k, v] : m)` |
| `def`(기본값, 재귀), `global`, 모듈 변수 | 함수(기본 인자), 전역 변수 |
| 리스트: `append`, `pop`, `insert`, `remove`, `index`, `count`, `sort`, `reverse`, `len`, `sum`, `max`, `min`, `sorted`, `[x for x in … if …]`, `[0] * n` | `push_back`, `sort`, `accumulate`, `max_element`, 람다, `vector<int>(n, 0)` |
| 딕셔너리: `d[k]`, `k in d`, `d.get(k, 기본)` | `map`, `count`, `at` |
| `a, b = b, a` | `swap(a, b)` |
| `try`/`except ValueError` | `try`/`catch (const invalid_argument &e)` |
| `import math`(`sqrt`, `floor`, `pi` …), `random.randint` | `<cmath>`, `rand()` |
| `raise ValueError("…")` | `throw invalid_argument("…")` |
| `f(a, b=2)` (이름 붙여 넘기기) | 순서대로 늘어놓기 `f(a, 2)` |

## 클래스

| 파이썬 | C++ |
|---|---|
| `class Dog:` | `class Dog { public: … };` |
| `__init__` 의 `self.name = name` | 생성자와 초기화 목록 `Dog(const string &name) : name(name) {}` |
| `self.x` (메서드 안) | `x` (매개변수와 이름이 겹치면 `this->x`) |
| 클래스 변수 `count = 0`, `Dog.count` | `static int count;` + `int Dog::count = 0;`, `Dog::count` |
| 속성을 바꾸지 않는 메서드 | `const` 메서드 (const 객체로도 부를 수 있어요) |
| `__str__` / `__repr__`, `print(d)`, `str(d)`, `f"{d}"` | `string str() const`, `d.str()` |
| `__eq__` `__lt__` `__add__` `__sub__` `__mul__` …, `__len__` | `operator==` `operator<` `operator+` …, `size()` (`!=`는 `__eq__`의 반대, `>`는 뒤집은 `<`) |
| `class Dog(Animal):`, `super().__init__(name)` | `class Dog : public Animal`, `: Animal(name)` |
| 자식이 다시 만드는 메서드 | `virtual` / `override` |
| `raise NotImplementedError` 만 있는 메서드 | 순수 가상 함수 `= 0` |
| `super().speak()` | `Animal::speak()` |
| `@staticmethod`, `Circle.unit()` | `static` 메서드, `Circle::unit()` |
| `@property` (`c.area`) | 메서드 `c.area()` |
| `return self` (`p.move(1, 2).move(3, 4)`) | 참조를 돌려줘요 `Point &move(…) { …; return *this; }` |

### 값 객체와 포인터 객체

파이썬의 변수는 모두 객체를 **가리키기만** 해요. `b = a` 나 `[a, b]` 를 해도 같은 객체를 함께 써요.
C++의 객체 값은 넣을 때마다 **복사**돼요. 그래서 변환기가 클래스마다 고르는 방법이 달라요.

- **값 객체** (`Dog d("바둑이"); d.speak();`): 보통의 클래스. C++답고 읽기 쉬워요.
  반복은 `for (Dog &d : dogs)` 처럼 참조로 돌아서, 고치면 원래 객체가 바뀌어요.
- **포인터 객체** (`Animal *a = new Dog("바둑이"); a->speak();`): 이럴 때 골라요.
  - 부모나 자식 클래스가 있을 때: `vector<Animal *>` 에 `Dog`, `Cat` 을 함께 넣고 가상 함수로 부르려면 포인터가 필요해요.
  - 객체를 다른 변수·리스트·속성에 넣어 **함께 쓰면서**, 그 객체를 **바꾸는** 클래스일 때
    (예: `room.add(kim)` 다음 `kim.score += 10` 이 `room` 안의 학생에게도 보여야 해요).
  - 바뀌지 않는 객체(모든 메서드가 `const`)는 복사해도 결과가 같아서 값 객체로 둬요.

### 클래스에서 아직 못 바꾸는 것

`isinstance`, `@classmethod`, `@x.setter`, 여러 부모(첫 부모만 써요), 객체가 든 리스트 출력, `__str__` 없는 객체 출력,
메서드 안의 함수. 포인터 객체는 `delete` 하지 않아요(파이썬처럼 프로그램이 끝날 때 정리돼요).

## 아직 못 바꾸는 것

함수 안의 함수, 람다, 튜플 값, `None`, `*args`/`**kwargs`, 리스트 + 리스트, 간격이 있는 슬라이스,
`while`/`for`의 `else`, 대부분의 모듈. 이런 줄은 `// [바꾸지 못한 줄]`로 남기고 무엇을 못 바꿨는지 알려 줘요.
타입을 알 수 없으면 `int`로 두고 알려 줘요.

## 진짜 C++과 다른 점, 알아 둘 것

- 파이썬 정수는 한없이 커지지만 C++ `int`는 약 21억까지예요.
- 같은 변수에 다른 종류의 값을 넣으면(`n = input()` 다음 `n = int(n)`) C++에서는 타입이 바뀌지 않아서 알려 줘요.
- `random`은 파이썬과 같은 수가 나오지 않아요.

## 검사

`tests/test_convert.py`는 여러 예제 프로그램을 **진짜 파이썬으로 돌린 출력**과
**바꾼 C++ 코드를 이 앱의 C++ 실행기로 돌린 출력**이 한 글자도 다르지 않은지 확인해요.

## 게임 (`import game` → `#include "game.h"`, N3)

`import game` 을 쓰는 파이썬 게임은 불씨의 C++ `game.h` 게임으로 바꿔요. 바꾼 코드는 같은 게임 탭에서 돌아요.

- `game.circle(x, y, 30, "gold")` → `game::circle(x, y, 30, "gold")`. 이름으로 준 값(`size=22`, `round=8`)은
  C++ 의 차례로 옮기고, 가운데 빠진 값은 기본값으로 채워요 (`game::rect(x, y, w, h, "white", 0, 8)`).
- 색 `(255, 214, 133)` → `game::rgb(255, 214, 133)`, `(r, g, b, 0.5)` → `game::rgba(…)`.
- `game.WIDTH` → `game::width()`. `def update(dt)` → `void update(double dt)`, `def draw()` → `void draw()`.
- `game.tapped()`·`game.pointer()` 는 자리 `{x, y}` 나 빈 목록을 돌려주는 도우미로 바꿔요 (파이썬의 `None` = 빈 목록).
  그래서 게임 코드에서는 `target = None` 같은 "없음" 도 목록 변수에 넣을 수 있어요.
- `game.polygon(점 목록)`, `game.pixel_art(줄들, {글자: 색})`, `game.darkness(lights=[…])`, `game.overlaps(a, b)`,
  `game.image(…, frame=n)` 도 바꿔요.
- 덤으로 더한 것(게임 밖에서도): `math.radians/degrees`, `random.uniform/random/choice/seed`,
  `for x, y, r in 목록의목록`, `a[:] = …`, `x, y = 1, 2` 를 임시 변수 없이, 함수 안에서 `global` 로 바꾸는 변수의 타입,
  `for s in 목록의목록` 에서 `s[1] += …` 하면 원래 목록이 바뀌게(복사하지 않고 `auto &`).
- 아직 못 바꾸는 것: N2 의 물체·물리·지도·장면·UI(`game.Actor`, `game.World`, `game.Scene`, `game.button` …),
  `game.keys()`, `game.touches()`. 그런 줄은 `// [바꾸지 못한 줄]` 로 남겨요.
- 알아 둘 것: `[10, 10]` 처럼 정수로 만든 목록에 나중에 실수를 더하면 C++ 에서는 정수로 남아요. `10.0` 으로 써 주세요.

검사: `tests/test_convert_game.py` 가 파이썬 게임과 바꾼 C++ 게임에 **같은 입력**(키·누르기·손가락·시간)을 넣고
**프레임마다 나온 그리기 명령이 같은지** 봐요 (움직이는 공 예제 150프레임 + 거의 모든 명령을 쓰는 프로그램).
g++ 로도 경고 없이 컴파일되는지 봐요 (`tests/helpers/game.h` 는 모양만 있는 머리 파일).

## 앞으로: 그래픽

나중에는 **그림 그리기와 게임 화면**도 되게 할 거예요. 계획:

1. **그림판 패널**: 실행 창 옆에 캔버스(`<canvas>`)를 하나 더 둬요. 아이패드에서 손가락으로 누른 위치도 프로그램이 읽을 수 있게 해요.
2. **파이썬 `turtle`**: 거북이 그래픽(`forward`, `left`, `color`, `circle` …)을 이 앱의 캔버스에 그리게 만들어요.
   지금은 "아직 없음" 안내가 나오는 모듈이에요. 이어서 간단한 그리기 모듈(사각형, 원, 글자, 색, `onclick`, 매 프레임 그리기)을 더해요.
3. **C/C++ 그리기 함수**: 같은 캔버스를 쓰는 작은 그래픽 라이브러리(예: `<bulssi/graphics.h>`의 `line`, `circle`, `fill`,
   `delay`, `key_pressed`)를 C 실행기에 넣어요. 파이썬과 C/C++이 **같은 그림 명령**을 쓰게 해서,
4. **변환도 이어지게**: 파이썬 `turtle` 코드를 C++로 바꾸면 같은 그림이 그려지게 해요.

그림 명령은 실행기(Pyodide 워커, C 워커)에서 "그리기 명령 묶음"으로 화면 쪽에 보내고, 화면 쪽은 한 프레임마다 그려요.
(워커는 화면에 직접 그릴 수 없기 때문이에요. `OffscreenCanvas`를 쓰는 방법도 함께 살펴볼 거예요.)
