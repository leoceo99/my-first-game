# 언어 사이 변환 (파이썬 → C++)

파이브릿지의 처음 목표인 "언어 사이의 다리"의 첫 단계예요. 파이썬 코드를 연 채로 위쪽의 **C++로** 버튼을 누르면,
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

## 아직 못 바꾸는 것

클래스, 함수 안의 함수, 튜플 값, `None`, `*args`/`**kwargs`, 이름을 붙여 넘기는 값(`f(a=1)`), 리스트 + 리스트, 간격이 있는 슬라이스,
`while`/`for`의 `else`, 대부분의 모듈. 이런 줄은 `// [바꾸지 못한 줄]`로 남기고 무엇을 못 바꿨는지 알려 줘요.
타입을 알 수 없으면 `int`로 두고 알려 줘요.

## 진짜 C++과 다른 점, 알아 둘 것

- 파이썬 정수는 한없이 커지지만 C++ `int`는 약 21억까지예요.
- 같은 변수에 다른 종류의 값을 넣으면(`n = input()` 다음 `n = int(n)`) C++에서는 타입이 바뀌지 않아서 알려 줘요.
- `random`은 파이썬과 같은 수가 나오지 않아요.

## 검사

`tests/test_convert.py`는 여러 예제 프로그램을 **진짜 파이썬으로 돌린 출력**과
**바꾼 C++ 코드를 이 앱의 C++ 실행기로 돌린 출력**이 한 글자도 다르지 않은지 확인해요.
