// C++ 모드 테스트: node --test tests/cpp.test.mjs
// 지금 되는 것(0단계)은 보통 테스트, 앞으로 만들 단계의 목표 프로그램은 todo 테스트예요 (design/cpp-plan.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { runC } from "../docs/js/c/index.js";

/** 앱처럼 입력이 필요할 때마다 답을 하나씩 넣어 다시 실행해요 (이미 본 출력은 다시 나오지 않아요). */
function run(code, inputs = []) {
  const answers = [];
  let out = "";
  const prompts = [];
  for (let round = 0; round < 50; round++) {
    const r = runC(code, {
      dialect: "cpp", answers: [...answers], startTime: 1700000000, onOutput: (t) => (out += t), onInput: (p) => prompts.push(p),
    });
    if (r.status !== "waiting") return { ...r, out, prompts };
    if (answers.length >= inputs.length) throw new Error("입력이 더 필요해요");
    answers.push(inputs[answers.length]);
  }
  throw new Error("너무 많이 반복했어요");
}

const ok = (code, want, inputs) => {
  const r = run(code, inputs);
  assert.ok(r.status === "ok" || r.status === "exit", JSON.stringify(r.error));
  assert.equal(r.out, want);
};

// ---------- 0단계: 지금 되는 것 ----------
test("C++ 모드: C 방식 코드와 <cstdio> 같은 헤더", () => {
  ok(`#include <cstdio>
#include <cstring>
#include <cmath>
int main() {
    char s[10];
    strcpy(s, "hi");
    printf("%s %.0f\\n", s, sqrt(16.0));
}`, "hi 4\n");
});

test("C++ 모드: bool, nullptr, __cplusplus는 헤더 없이", () => {
  ok(`#include <cstdio>
int main() {
    bool done = false;
    int *p = nullptr;
#ifdef __cplusplus
    printf("%d %d\\n", done, p == nullptr);
#endif
    return 0;
}`, "0 1\n");
});

test("C++ 모드: 구조체와 enum 이름을 바로 타입으로", () => {
  ok(`#include <cstdio>
struct Node { int value; Node *next; };
enum Color { RED, GREEN };
int main() {
    Node b = {2, nullptr};
    Node a = {1, &b};
    Color c = GREEN;
    printf("%d %d\\n", a.next->value, c);
}`, "2 1\n");
});

test("C++ 모드: void*를 그냥 넣으면 C++ 규칙대로 알려요", () => {
  const r = run("#include <cstdlib>\nint main() { int *p = malloc(sizeof(int)); return 0; }");
  assert.equal(r.status, "error");
  assert.equal(r.error.type, "C++ 컴파일 오류");
  assert.match(r.error.title, /void\*/);
  ok("#include <cstdlib>\n#include <cstdio>\nint main() { int *p = (int *)malloc(sizeof(int)); *p = 3; printf(\"%d\", *p); free(p); }", "3");
});

test("C++ 모드: 아직 없는 기능은 친절하게 안내해요", () => {
  const cases = [
    ["#include <sstream>\nint main() {}", /<sstream>.*다음 단계/],
    ["struct A { virtual void f() {} };\nstruct B : A {};\nint main() { A *a = new B; B *b = dynamic_cast<B*>(a); }", /'dynamic_cast'.*지원하지 않아요/],
    ["#include <iostream>\nint main() { std::tuple<int, int> t; }", /std::tuple/],
    ["int main() { auto f = [](auto x) { return x; }; }", /auto는 아직/],
  ];
  for (const [code, pattern] of cases) {
    const r = run(code);
    assert.equal(r.status, "error", code);
    assert.match(r.error.title, pattern);
  }
});

test("C++ 낱말도 C 모드에서는 보통 이름이에요", () => {
  let out = "";
  const r = runC("#include <stdio.h>\nint main(void) { int new = 1, class = 2; printf(\"%d\", new + class); return 0; }", { onOutput: (t) => (out += t) });
  assert.equal(r.status, "ok", JSON.stringify(r.error));
  assert.equal(out, "3");
});


// ---------- 1단계: <iostream>, <iomanip> ----------
test("C++ 1단계: cin으로 읽고 cout으로 출력, 질문은 말풍선으로", () => {
  const r = run(`#include <iostream>
using namespace std;
int main() {
    int a, b;
    cout << "첫 번째 수? ";
    cin >> a;
    cout << "두 번째 수? ";
    cin >> b;
    cout << "합: " << a + b << endl;
}`, ["3", "4"]);
  assert.equal(r.status, "ok", JSON.stringify(r.error));
  assert.deepEqual(r.prompts, ["첫 번째 수? ", "두 번째 수? "]);
  assert.equal(r.out, "합: 7\n");
});

const H1 = "#include <iostream>\n#include <iomanip>\nusing namespace std;\n";
const STAGE1 = [
  ["한 줄에 두 값", H1 + 'int main() { int a, b; cin >> a >> b; cout << "합: " << a + b << endl; }', "합: 7\n", ["3 4"]],
  ["std:: 붙여 쓰기", '#include <iostream>\nint main() { std::cout << "x=" << 5 << std::endl; return 0; }', "x=5\n"],
  ["using std::cout", "#include <iostream>\nusing std::cout; using std::endl;\nint main() { cout << 1 << endl; }", "1\n"],
  ["char, bool, double 출력 규칙", H1 + "int main() { char c = 'A'; bool b = true; cout << c << ' ' << b << ' ' << 3.14159265 << ' ' << 2.5 << ' ' << 1e20 << ' ' << 100.0 << endl; }", "A 1 3.14159 2.5 1e+20 100\n"],
  ["boolalpha와 비교 결과(bool)", H1 + "int main() { cout << boolalpha << (3 > 2) << ' ' << (1 == 2) << ' ' << !true << endl; }", "true false false\n"],
  ["fixed와 setprecision", H1 + "int main() { cout << fixed << setprecision(2) << 2.0 / 3 << ' ' << 10.0 << endl; }", "0.67 10.00\n"],
  ["setprecision만 쓰면 유효숫자", H1 + "int main() { cout << setprecision(3) << 3.14159 << ' ' << 1234.5 << endl; }", "3.14 1.23e+03\n"],
  ["setw, setfill, left", H1 + "int main() { cout << setw(5) << 42 << '|' << setfill('0') << setw(4) << 7 << '|' << left << setfill(' ') << setw(4) << \"ab\" << '|' << endl; }", "   42|0007|ab  |\n"],
  ["hex, dec, showpoint, showpos", H1 + "int main() { cout << hex << 255 << ' ' << -1 << dec << ' ' << 10 << ' ' << showpoint << 2.0 << ' ' << noshowpoint << showpos << 3 << endl; }", "ff ffffffff 10 2.00000 +3\n"],
  ["while (cin >> x)는 입력 끝(EOF)까지", H1 + "int main() { int x, s = 0; while (cin >> x) s += x; cout << s << endl; }", "6\n", ["1 2", "3", null]],
  ["숫자 자리에 글자: 실패하고 0, clear와 ignore", H1 + "int main() { int x = 5; cin >> x; if (cin.fail()) cout << \"fail \" << x << endl; cin.clear(); cin.ignore(100, '\\n'); cin >> x; cout << x << endl; }", "fail 0\n9\n", ["abc", "9"]],
  ["char 배열과 char 읽기", H1 + "int main() { char name[20]; char a, b; cin >> name >> a >> b; cout << name << b << a << endl; }", "민지yx\n", ["민지 x y"]],
  ["double과 float 읽기", H1 + "int main() { double d; float f; cin >> d >> f; cout << d * 2 << ' ' << f << endl; }", "5 0.1\n", ["2.5 0.1"]],
  ["cin.get은 공백도 읽어요", H1 + "int main() { char c = cin.get(); cout << (int)c << endl; }", "32\n", [" a"]],
  ["printf와 섞어 써도 순서대로", "#include <iostream>\n#include <cstdio>\nusing namespace std;\nint main() { cout << \"a\"; printf(\"b\"); cout << \"c\" << endl; printf(\"%d\\n\", 1 < 2); }", "abc\n1\n"],
  ["std::min, std::max", H1 + "int main() { cout << max(3, 7) << min(2.5, 1.5) << std::max('a', 'b') << endl; }", "71.5b\n"],
  ["cerr도 화면에", H1 + "int main() { cerr << \"err\" << endl; }", "err\n"],
  ["char *는 문자열로", H1 + "int main() { const char *s = \"hi\"; cout << s << ' ' << (s == nullptr) << endl; }", "hi 0\n"],
  ["<bits/stdc++.h>", "#include <bits/stdc++.h>\nusing namespace std;\nint main() { cout << sqrt(16.0) << ' ' << strlen(\"abc\") << endl; }", "4 3\n"],
  ["long long, unsigned", H1 + "int main() { long long a = 1LL << 40; unsigned u = 4000000000u; cout << a << ' ' << u << ' ' << -5 << endl; }", "1099511627776 4000000000 -5\n"],
  ["setw로 표 만들기", H1 + "int main() { for (int i = 1; i <= 3; i++) cout << setw(2) << i << \" x 3 = \" << setw(2) << i * 3 << \"\\n\"; }", " 1 x 3 =  3\n 2 x 3 =  6\n 3 x 3 =  9\n"],
  ["sizeof('a')는 C++에서 1", H1 + "int main() { cout << sizeof('a') << endl; }", "1\n"],
];
for (const [name, code, want, inputs] of STAGE1) {
  test(`C++ 1단계: ${name}`, () => ok(code, want, inputs));
}

test("C++ 1단계: 실수는 친절하게 알려요", () => {
  const cases = [
    ["#include <iostream>\nint main() { cout << 1; }", /'cout'는 std::cout/],
    ["using namespace std;\nint main() { cout << 1; }", /#include <iostream>/],
    [H1 + "int main() { int x; cout >> x; }", /cout에는 <</],
    [H1 + "int main() { int x; cin << x; }", /cin에는 >>/],
    [H1 + "int main() { cin >> 5; }", /변수가 와야/],
    [H1 + "int main() { int a[3]; cin >> a; }", /배열 전체/],
    [H1 + "struct P { int x; };\nint main() { P p; cout << p; }", /구조체/],
    [H1 + "int main() { cout << max(3, 7.5); }", /타입이 같아야/],
    ["#include <iostream>\nusing namespace std;\nint main() { cout << setw(3) << 1; }", /<iomanip>/],
    [H1 + "int main() { cin.getline(); }", /cin\.getline\(\)는 아직/],
    // g++처럼 <iostream>만 넣어도 printf, rand, abs는 되지만 sqrt는 <cmath>가 필요해요
    ["#include <iostream>\nint main() { std::cout << sqrt(2.0); }", /<cmath>/],
    ["#include <iostream>\nint main() { char s[4]; strcpy(s, \"a\"); }", /<cstring>/],
  ];
  for (const [code, pattern] of cases) {
    const r = run(code);
    assert.equal(r.status, "error", code);
    assert.match(r.error.title, pattern, code);
  }
});


// ---------- 2단계 (앞부분): 참조, 기본 인자, 오버로딩, new/delete, auto, constexpr, 캐스트, 범위 for, 이름공간 ----------
const H2 = "#include <iostream>\nusing namespace std;\n";
const STAGE2A = [
  ["참조 변수", H2 + "int main() { int a = 1; int &r = a; r = 5; r++; cout << a << endl; }", "6\n"],
  ["참조 매개변수 swap", H2 + "void sw(int &x, int &y) { int t = x; x = y; y = t; }\nint main() { int a = 1, b = 2; sw(a, b); cout << a << b << endl; }", "21\n"],
  ["const 참조에 값", H2 + "int twice(const int &x) { return x * 2; }\nint main() { cout << twice(21) << endl; }", "42\n"],
  ["비const 참조에 값은 오류", H2 + "void f(int &x) {}\nint main() { f(3); }", "ERR"],
  ["참조 반환", H2 + "int arr[3];\nint &at(int i) { return arr[i]; }\nint main() { at(1) = 7; at(1) += 1; cout << arr[1] << endl; }", "8\n"],
  ["구조체 참조", H2 + "struct P { int x; };\nvoid inc(P &p) { p.x++; }\nint main() { P p = {1}; inc(p); P &q = p; q.x *= 10; cout << p.x << endl; }", "20\n"],
  ["참조 초기화 없음", H2 + "int main() { int &r; }", "ERR"],
  ["기본 인자", H2 + "int area(int w, int h = 2) { return w * h; }\nint main() { cout << area(3) << ' ' << area(3, 4) << endl; }", "6 12\n"],
  ["기본 인자 선언에만", H2 + "int f(int a, int b = 10);\nint main() { cout << f(1) << endl; }\nint f(int a, int b) { return a + b; }", "11\n"],
  ["오버로딩", H2 + "int sq(int x) { return x * x; }\ndouble sq(double x) { return x * x + 0.5; }\nint main() { cout << sq(3) << ' ' << sq(1.5) << endl; }", "9 2.75\n"],
  ["오버로딩 개수", H2 + "int add(int a, int b) { return a + b; }\nint add(int a, int b, int c) { return a + b + c; }\nint main() { cout << add(1, 2) << add(1, 2, 3) << endl; }", "36\n"],
  ["오버로딩 char*", H2 + "void show(int x) { cout << \"int\"; }\nvoid show(const char *s) { cout << \"str\"; }\nint main() { show(1); show(\"a\"); cout << endl; }", "intstr\n"],
  ["오버로딩 모호", H2 + "void f(int x) {}\nvoid f(double x) {}\nint main() { f(1L); }", "ERR"],
  ["new/delete", H2 + "int main() { int *p = new int(7); int *q = new int; *q = 3; cout << *p + *q << endl; delete p; delete q; }", "10\n"],
  ["new 배열", H2 + "int main() { int n = 4; int *a = new int[n]; for (int i = 0; i < n; i++) a[i] = i * i; cout << a[3] << endl; delete[] a; }", "9\n"],
  ["new 배열 0초기화", H2 + "int main() { int *a = new int[3](); cout << a[0] + a[2] << endl; delete[] a; }", "0\n"],
  ["new 구조체", H2 + "struct P { int x, y; };\nint main() { P *p = new P{3, 4}; cout << p->x * p->y << endl; delete p; }", "12\n"],
  ["delete 짝 틀림", H2 + "int main() { int *a = new int[3]; delete a; }", "ERR"],
  ["두 번 delete", H2 + "int main() { int *a = new int; delete a; delete a; }", "ERR"],
  ["delete nullptr", H2 + "int main() { int *p = nullptr; delete p; cout << \"ok\" << endl; }", "ok\n"],
  ["auto", H2 + "int main() { auto a = 3; auto b = 2.5; auto c = 'x'; auto d = a * b; cout << a << b << c << d << sizeof(a) << endl; }", "32.5x7.54\n"],
  ["auto 참조", H2 + "int main() { int x = 1; auto &r = x; r = 9; cout << x << endl; }", "9\n"],
  ["auto 처음 값 없음", H2 + "int main() { auto x; }", "ERR"],
  ["constexpr, const 배열 크기", H2 + "const int N = 3;\nconstexpr int M = N * 2;\nint main() { int a[N] = {1, 2, 3}; int b[M]; cout << sizeof(a) / sizeof(a[0]) << ' ' << sizeof(b) << endl; switch (2) { case N - 1: cout << \"case\" << endl; } }", "3 24\ncase\n"],
  ["static_cast", H2 + "int main() { int a = 7, b = 2; cout << static_cast<double>(a) / b << ' ' << static_cast<int>(3.9) << endl; }", "3.5 3\n"],
  ["범위 for", H2 + "int main() { int a[] = {1, 2, 3}; int s = 0; for (int x : a) s += x; for (auto &x : a) x *= 2; for (const auto &x : a) cout << x << ' '; cout << s << endl; }", "2 4 6 6\n"],
  ["범위 for break/continue", H2 + "int main() { int a[] = {1, 2, 3, 4, 5}; for (int x : a) { if (x == 2) continue; if (x == 4) break; cout << x; } cout << endl; }", "13\n"],
  ["범위 for 구조체", H2 + "struct P { int x; };\nint main() { P ps[2] = {{1}, {2}}; for (auto &p : ps) p.x += 10; for (P p : ps) cout << p.x << ' '; cout << endl; }", "11 12 \n"],
  ["범위 for 2차원", H2 + "int main() { int m[2][2] = {{1, 2}, {3, 4}}; for (auto &row : m) for (int v : row) cout << v; cout << endl; }", "1234\n"],
  ["범위 for 문자열 배열", H2 + "int main() { char s[] = \"hi\"; for (char c : s) if (c) cout << c << '.'; cout << endl; }", "h.i.\n"],
  ["이름공간", H2 + "namespace geo {\n  const double PI = 3.0;\n  double area(double r) { return PI * r * r; }\n  namespace inner { int f() { return 1; } }\n}\nint main() { cout << geo::area(2) << geo::inner::f() << endl; }", "121\n"],
  ["이름공간 안에서 짧은 이름", H2 + "namespace m { int twice(int x) { return x * 2; } int four(int x) { return twice(twice(x)); } }\nint main() { cout << m::four(1) << endl; }", "4\n"],
  ["using namespace 내 이름공간", H2 + "namespace m { int one() { return 1; } }\nusing namespace m;\nint main() { cout << one() << endl; }", "1\n"],
  ["이름공간 구조체", H2 + "namespace shp { struct Pt { int x; }; }\nint main() { shp::Pt p = {5}; cout << p.x << endl; }", "5\n"],
  ["swap", H2 + "int main() { int a = 1, b = 2; swap(a, b); double x = 1.5, y = 2.5; std::swap(x, y); cout << a << b << x << y << endl; }", "212.51.5\n"],
  ["f() 는 f(void)", H2 + "int f() { return 3; }\nint main() { cout << f() << endl; }", "3\n"],
  ["참조 cin", H2 + "void read(int &x) { cin >> x; }\nint main() { int a; read(a); cout << a * 2 << endl; }", "10\n", ["5"]],
  ["재귀 + 참조 누적", H2 + "void sum(int n, int &acc) { if (n == 0) return; acc += n; sum(n - 1, acc); }\nint main() { int t = 0; sum(4, t); cout << t << endl; }", "10\n"],
];
for (const [name, code, want, inputs] of STAGE2A) {
  test(`C++ 2단계: ${name}`, () => {
    const r = run(code, inputs);
    if (want === "ERR") assert.equal(r.status, "error", r.out);
    else ok(code, want, inputs);
  });
}


// ---------- 2단계 (뒷부분): std::string, std::vector ----------
const H2B = "#include <iostream>\n#include <string>\n#include <vector>\nusing namespace std;\n";
const STAGE2B = [
  ["string 기본", H2B + 'int main() { string s = "안녕"; string t("하세요"); string u = s + t + "!"; cout << u << " " << u.size() << endl; }', "안녕하세요! 16\n"],
  ["string 비교", H2B + 'int main() { string a = "apple", b = "banana"; cout << (a < b) << (a == "apple") << ("apple" != a) << (b >= a) << endl; }', "1101\n"],
  ["string 인덱스와 바꾸기", H2B + 'int main() { string s = "cat"; s[0] = \'b\'; s += \'s\'; s += "!"; s.push_back(\'?\'); cout << s << s.length() << s[1] << endl; }', "bats!?6a\n"],
  ["string 복사는 따로", H2B + 'int main() { string a = "x"; string b = a; b += "y"; cout << a << b << endl; }', "xxy\n"],
  ["string 함수", H2B + 'int main() { string s = "hello world"; cout << s.substr(6) << "|" << s.substr(0, 5) << "|" << s.find("o") << "|" << s.rfind("o") << "|" << (s.find("z") == string::npos) << endl; s.erase(5, 6); s.insert(0, ">> "); s.replace(3, 1, "H"); cout << s << endl; }', "world|hello|4|7|1\n>> Hello\n"],
  ["cin >> string, getline", H2B + 'int main() { string name, line; cin >> name; getline(cin, line); getline(cin, line); cout << name << "/" << line << endl; }', "민지/좋은 하루\n", ["민지", "좋은 하루"]],
  ["while getline", H2B + 'int main() { string line; int n = 0; while (getline(cin, line)) n += line.size(); cout << n << endl; }', "5\n", ["ab", "cde", null]],
  ["to_string, stoi, stod", H2B + 'int main() { string s = to_string(42) + "+" + to_string(1.5); int x = stoi("12") + 1; double d = stod("2.5"); cout << s << " " << x << " " << d * 2 << endl; }', "42+1.500000 13 5\n"],
  ["c_str과 printf", "#include <iostream>\n#include <cstdio>\n#include <cstring>\nusing namespace std;\nint main() { string s = \"abc\"; printf(\"%s %zu\\n\", s.c_str(), strlen(s.c_str())); }", "abc 3\n"],
  ["string 범위 for", H2B + 'int main() { string s = "abc"; for (char c : s) cout << c << \'-\'; for (char &c : s) c = c - 32; cout << s << endl; }', "a-b-c-ABC\n"],
  ["string 함수 인자, 참조", H2B + 'string shout(string s) { s += "!"; return s; }\nvoid add(string &s) { s += "?"; }\nint count(const string &s) { return s.size(); }\nint main() { string a = "hi"; string b = shout(a); add(a); cout << a << b << count("xyz") << endl; }', "hi?hi!3\n"],
  ["string 범위 밖", H2B + 'int main() { string s = "ab"; cout << s[5]; }', "ERR"],
  ["string + 숫자 오류", H2B + 'int main() { string s = "a"; s = s + 1; }', "ERR"],
  ["vector 기본", H2B + 'int main() { vector<int> v; v.push_back(3); v.push_back(1); v.push_back(2); cout << v.size() << v[0] << v.back() << v.front() << endl; }', "3323\n"],
  ["vector 초기화들", H2B + 'int main() { vector<int> a = {1, 2, 3}; vector<int> b(3); vector<int> c(2, 7); vector<int> d{4, 5}; cout << a[2] << b[1] << c[1] << d.size() << endl; }', "3072\n"],
  ["vector 반복", H2B + 'int main() { vector<int> v = {1, 2, 3}; int s = 0; for (int i = 0; i < v.size(); i++) s += v[i]; for (int &x : v) x *= 10; for (auto x : v) cout << x << " "; cout << s << endl; }', "10 20 30 6\n"],
  ["vector 복사는 따로", H2B + 'int main() { vector<int> a = {1}; vector<int> b = a; b.push_back(2); b[0] = 9; cout << a.size() << a[0] << b.size() << b[0] << endl; }', "1129\n"],
  ["vector 함수 인자", H2B + 'int sum(const vector<int> &v) { int s = 0; for (int x : v) s += x; return s; }\nvoid fill(vector<int> &v, int n) { for (int i = 0; i < n; i++) v.push_back(i); }\nvector<int> twice(vector<int> v) { for (int &x : v) x *= 2; return v; }\nint main() { vector<int> v; fill(v, 4); vector<int> w = twice(v); cout << sum(v) << " " << sum(w) << endl; }', "6 12\n"],
  ["vector 2차원", H2B + 'int main() { int n = 2, m = 3; vector<vector<int>> g(n, vector<int>(m, 0)); g[1][2] = 5; g[0].push_back(1); cout << g.size() << g[0].size() << g[1][2] << endl; }', "245\n"],
  ["vector<string>", H2B + 'int main() { vector<string> names = {"민지", "철수"}; names.push_back("영희"); for (const auto &n : names) cout << n << " "; cout << names[1].size() << endl; }', "민지 철수 영희 6\n"],
  ["vector 구조체", H2B + 'struct P { int x, y; };\nint main() { vector<P> ps; ps.push_back({1, 2}); ps.push_back(P{3, 4}); ps[1].x += 10; for (auto &p : ps) cout << p.x << "," << p.y << " "; cout << endl; }', "1,2 13,4 \n"],
  ["구조체 안 string", H2B + 'struct Student { string name; int score; };\nint main() { Student a = {"민지", 90}; Student b = a; b.name += "!"; vector<Student> all = {a, b}; for (auto &s : all) cout << s.name << s.score << " "; cout << endl; }', "민지90 민지!90 \n"],
  ["vector pop/insert/erase/clear", H2B + 'int main() { vector<int> v = {1, 2, 3, 4}; v.pop_back(); v.insert(v.begin() + 1, 9); v.erase(v.begin()); for (int x : v) cout << x; v.clear(); cout << " " << v.empty() << endl; }', "923 1\n"],
  ["vector resize, at", H2B + 'int main() { vector<int> v(2, 1); v.resize(4); v.resize(5, 7); cout << v.size() << v[1] << v[2] << v.at(4) << endl; }', "5107\n"],
  ["vector 범위 밖", H2B + 'int main() { vector<int> v(3); v[3] = 1; }', "ERR"],
  ["빈 vector back", H2B + 'int main() { vector<int> v; cout << v.back(); }', "ERR"],
  ["vector 반복자", H2B + 'int main() { vector<int> v = {5, 6, 7}; for (auto it = v.begin(); it != v.end(); ++it) cout << *it; cout << " " << v.end() - v.begin() << endl; }', "567 3\n"],
  ["vector cin 읽기", H2B + 'int main() { int n; cin >> n; vector<int> v(n); for (int i = 0; i < n; i++) cin >> v[i]; int best = v[0]; for (int x : v) best = max(best, x); cout << best << endl; }', "9\n", ["3", "4 9 2"]],
  ["vector 같음 비교", H2B + 'int main() { vector<int> a = {1, 2}, b = {1, 2}; cout << (a == b); b.push_back(3); cout << (a != b) << endl; }', "11\n"],
  ["vector 헤더 없음", "#include <iostream>\nusing namespace std;\nint main() { vector<int> v; }", "ERR"],
  ["cout << vector 오류", H2B + "int main() { vector<int> v; cout << v; }", "ERR"],
  ["auto와 string", H2B + 'int main() { auto s = string("ab") + "c"; auto n = s.size(); cout << s << n << endl; }', "abc3\n"],
  ["std:: 붙인 string/vector", '#include <iostream>\n#include <string>\n#include <vector>\nint main() { std::vector<std::string> v = {"a"}; std::string s = v[0] + "b"; std::cout << s << std::endl; }', "ab\n"],
  ["string 배열", H2B + 'int main() { string names[3] = {"a", "b"}; names[2] = "c"; for (string &n : names) cout << n; cout << names[1].size() << endl; }', "abc1\n"],
  ["new/delete와 string, vector 목표", H2B + 'int main() {\n    int *p = new int(7);\n    std::vector<std::string> names = {"민지", "철수"};\n    names.push_back("영희");\n    for (const auto &n : names) std::cout << n << " ";\n    std::cout << *p << "\\n";\n    delete p;\n}', "민지 철수 영희 7\n"],
];
for (const [name, code, want, inputs] of STAGE2B) {
  test(`C++ 2단계: ${name}`, () => {
    const r = run(code, inputs);
    if (want === "ERR") assert.equal(r.status, "error", r.out);
    else ok(code, want, inputs);
  });
}


// ---------- 3단계: 클래스 ----------
const H3 = "#include <iostream>\n#include <string>\n#include <vector>\nusing namespace std;\n";
const STAGE3 = [
  ["멤버 함수와 생성자", H3 + "class Counter {\n  int count;\npublic:\n  Counter() : count(0) {}\n  void add() { count++; }\n  int get() const { return count; }\n};\nint main() { Counter c; c.add(); c.add(); cout << c.get() << endl; }", "2\n"],
  ["소멸자 순서", H3 + 'class T {\n  string name;\npublic:\n  T(string n) : name(n) { cout << "만듦 " << name << endl; }\n  ~T() { cout << "없앰 " << name << endl; }\n};\nint main() { T a("a"); { T b("b"); } T c("c"); cout << "끝" << endl; }', "만듦 a\n만듦 b\n없앰 b\n만듦 c\n끝\n없앰 c\n없앰 a\n"],
  ["생성자 오버로딩, 기본 인자", H3 + "class P {\npublic:\n  int x, y;\n  P() : x(0), y(0) {}\n  P(int a, int b = 5) : x(a), y(b) {}\n};\nint main() { P a; P b(1); P c(2, 3); P d{4, 6}; P e = P(7, 8); cout << a.x << a.y << b.x << b.y << c.x << c.y << d.x << d.y << e.x << e.y << endl; }", "0015234678\n"],
  ["this와 멤버 이름 가리기", H3 + "class P {\n  int x;\npublic:\n  P(int x) { this->x = x; }\n  int getX() { return x; }\n  P *self() { return this; }\n};\nint main() { P p(9); cout << p.getX() << p.self()->getX() << endl; }", "99\n"],
  ["private 접근 오류", H3 + "class A { int secret = 1; };\nint main() { A a; cout << a.secret; }", "ERR"],
  ["private 함수 오류", H3 + "class A { void hide() {} public: void show() { hide(); } };\nint main() { A a; a.show(); a.hide(); }", "ERR"],
  ["struct는 기본 public", H3 + "struct S { int v = 3; int twice() { return v * 2; } };\nint main() { S s; cout << s.v << s.twice() << endl; }", "36\n"],
  ["기본 멤버 값", H3 + "class Box {\npublic:\n  int w = 2, h = 3;\n  string name = \"상자\";\n  int area() const { return w * h; }\n};\nint main() { Box b; b.w = 5; cout << b.name << b.area() << endl; }", "상자15\n"],
  ["클래스 밖 정의", H3 + "class Acc {\n  int bal;\npublic:\n  Acc(int b);\n  void dep(int m);\n  int get() const;\n  ~Acc();\n};\nAcc::Acc(int b) : bal(b) {}\nvoid Acc::dep(int m) { bal += m; }\nint Acc::get() const { return bal; }\nAcc::~Acc() { cout << \"bye\" << endl; }\nint main() { Acc a(10); a.dep(5); cout << a.get() << endl; }", "15\nbye\n"],
  ["const 객체에 const 아닌 함수", H3 + "class A { public: int v = 1; void inc() { v++; } int get() const { return v; } };\nint main() { const A a; cout << a.get(); a.inc(); }", "ERR"],
  ["const 함수에서 멤버 바꾸기", H3 + "class A { int v = 1; public: void bad() const { v = 2; } };\nint main() { A a; a.bad(); }", "ERR"],
  ["static 멤버", H3 + "class Dog {\npublic:\n  static int count;\n  string name;\n  Dog(string n) : name(n) { count++; }\n  static int total() { return count; }\n};\nint Dog::count = 0;\nint main() { Dog a(\"a\"), b(\"b\"); cout << Dog::count << Dog::total() << a.total() << endl; }", "222\n"],
  ["static 멤버 정의 빠짐", H3 + "class A { public: static int n; };\nint main() { cout << A::n; }", "ERR"],
  ["객체 배열", H3 + "class C { public: int v; C() : v(7) {} };\nint main() { C arr[3]; arr[1].v = 1; cout << arr[0].v << arr[1].v << arr[2].v << endl; }", "717\n"],
  ["vector<클래스>", H3 + "class P { public: int x; P(int a) : x(a) {} int dbl() const { return x * 2; } };\nint main() { vector<P> ps; ps.push_back(P(1)); ps.push_back(P(2)); int s = 0; for (const auto &p : ps) s += p.dbl(); cout << s << ps[1].x << endl; }", "62\n"],
  ["new/delete와 소멸자", H3 + 'class R { public: int id; R(int i) : id(i) { cout << "R" << id; } ~R() { cout << "~R" << id; } };\nint main() { R *p = new R(1); R *q = new R(2); delete q; delete p; cout << endl; }', "R1R2~R2~R1\n"],
  ["포인터로 멤버 함수", H3 + "class A { public: int v = 4; int get() { return v; } };\nint main() { A a; A *p = &a; p->v = 5; cout << p->get() << (*p).get() << endl; }", "55\n"],
  ["멤버 함수에서 다른 멤버 함수", H3 + "class Calc { int acc = 0; public: Calc &add(int x) { acc += x; return *this; } int twice() { return get() * 2; } int get() { return acc; } };\nint main() { Calc c; c.add(1).add(2); cout << c.twice() << endl; }", "6\n"],
  ["객체를 함수에 값/참조로", H3 + "class A { public: int v; A(int x) : v(x) {} };\nvoid byVal(A a) { a.v = 100; }\nvoid byRef(A &a) { a.v = 200; }\nint main() { A a(1); byVal(a); cout << a.v; byRef(a); cout << a.v << endl; }", "1200\n"],
  ["멤버로 다른 클래스", H3 + "class Engine { public: int hp; Engine() : hp(100) {} };\nclass Car { public: Engine e; string name; Car(string n) : name(n) {} };\nint main() { Car c(\"차\"); cout << c.name << c.e.hp << endl; }", "차100\n"],
  ["기본 생성자 없음", H3 + "class A { public: A(int x) {} };\nint main() { A a; }", "ERR"],
  ["생성자 값 개수 틀림", H3 + "class A { public: A(int x) {} };\nint main() { A a(1, 2); }", "ERR"],
  ["{ }로 private 멤버", H3 + "class A { int x; public: int get() { return x; } };\nint main() { A a{1}; }", "ERR"],
  ["전역 객체 생성/소멸", H3 + 'class G { public: G() { cout << "G" << endl; } ~G() { cout << "~G" << endl; } };\nG g;\nint main() { cout << "main" << endl; }', "G\nmain\n~G\n"],
  ["return 지역 객체 (복사 생략)", H3 + 'class T { public: int v; T(int x) : v(x) {} ~T() { cout << "~" << v; } };\nT make() { T t(3); return t; }\nint main() { T a = make(); cout << a.v; }', "3~3"],
  ["반복문 안 객체", H3 + 'class T { public: int v; T(int x) : v(x) {} ~T() { cout << "~" << v; } };\nint main() { for (int i = 0; i < 3; i++) { T t(i); } cout << endl; }', "~0~1~2\n"],
  ["this 바깥", H3 + "int main() { cout << this; }", "ERR"],
  ["클래스 이름공간", H3 + "namespace shop { class Item { public: int price; Item(int p) : price(p) {} int sale() const; }; int Item::sale() const { return price / 2; } }\nint main() { shop::Item it(100); cout << it.sale() << endl; }", "50\n"],
  ["값 대입은 멤버 복사", H3 + "class A { public: string s; vector<int> v; };\nint main() { A a; a.s = \"x\"; a.v.push_back(1); A b = a; b.s += \"y\"; b.v.push_back(2); cout << a.s << a.v.size() << b.s << b.v.size() << endl; }", "x1xy2\n"],
  ["클래스 cin", H3 + "class S { public: string name; int score; void read() { cin >> name >> score; } void print() const { cout << name << \":\" << score << endl; } };\nint main() { S s; s.read(); s.print(); }", "민지:90\n", ["민지 90"]],
  ["Counter 목표", "#include <iostream>\nclass Counter {\n    int count;\npublic:\n    Counter() : count(0) {}\n    ~Counter() { std::cout << \"끝 \" << count << \"\\n\"; }\n    void add() { count++; }\n};\nint main() { Counter c; c.add(); c.add(); }", "끝 2\n"],
];
for (const [name, code, want, inputs] of STAGE3) {
  test(`C++ 3단계: ${name}`, () => {
    const r = run(code, inputs);
    if (want === "ERR") assert.equal(r.status, "error", r.out);
    else ok(code, want, inputs);
  });
}


// ---------- 4단계: 연산자 오버로딩 ----------
const H4 = "#include <iostream>\n#include <string>\n#include <vector>\nusing namespace std;\n";
const V4 = "struct V {\n  int x, y;\n  V operator+(const V &o) const { return {x + o.x, y + o.y}; }\n  V operator-() const { return {-x, -y}; }\n  bool operator==(const V &o) const { return x == o.x && y == o.y; }\n  bool operator!=(const V &o) const { return !(*this == o); }\n  V &operator+=(const V &o) { x += o.x; y += o.y; return *this; }\n};\nostream &operator<<(ostream &os, const V &v) { return os << \"(\" << v.x << \",\" << v.y << \")\"; }\n";
const STAGE4 = [
  ["괄호 안의 Type(값)은 형 변환이 아니라 객체", H4 + "struct F { int n; F(int a) : n(a) {} bool operator==(const F &o) const { return n == o.n; } };\nint main() { cout << (F(2) == F(2) ? \"같음\" : \"다름\") << (F{3}.n) << endl; }", "같음3\n"],
  ["멤버 +, 일반 <<", H4 + V4 + "int main() { V a{1, 2}, b{3, 4}; cout << a + b << endl; }", "(4,6)\n"],
  ["단항 -, ==, !=", H4 + V4 + "int main() { V a{1, 2}; V b = -a; cout << b << (a == a) << (a != b) << endl; }", "(-1,-2)11\n"],
  ["+= 이어 쓰기", H4 + V4 + "int main() { V a{1, 1}; (a += V{1, 0}) += V{0, 5}; cout << a << endl; }", "(2,6)\n"],
  ["cout 이어 쓰기", H4 + V4 + "int main() { V a{1, 2}; cout << \"a=\" << a << \", -a=\" << -a << \"!\" << endl; }", "a=(1,2), -a=(-1,-2)!\n"],
  ["일반 함수 연산자", H4 + "struct M { int v; };\nM operator*(const M &a, int k) { return {a.v * k}; }\nM operator*(int k, const M &a) { return {a.v * k * 10}; }\nint main() { M m{2}; cout << (m * 3).v << (3 * m).v << endl; }", "660\n"],
  ["friend와 private", H4 + "class Money {\n  int won;\npublic:\n  Money(int w) : won(w) {}\n  Money operator+(const Money &o) const { return Money(won + o.won); }\n  friend ostream &operator<<(ostream &os, const Money &m);\n};\nostream &operator<<(ostream &os, const Money &m) { os << m.won << \"원\"; return os; }\nint main() { Money a(1000), b(500); cout << a + b << endl; }", "1500원\n"],
  ["friend 몸통 안", H4 + "class P {\n  int x;\npublic:\n  P(int v) : x(v) {}\n  friend ostream &operator<<(ostream &os, const P &p) { return os << \"P\" << p.x; }\n};\nint main() { cout << P(7) << endl; }", "P7\n"],
  ["operator>>", H4 + "struct Pt { int x, y; };\nistream &operator>>(istream &is, Pt &p) { return is >> p.x >> p.y; }\nostream &operator<<(ostream &os, const Pt &p) { return os << p.x + p.y; }\nint main() { Pt p; cin >> p; cout << p << endl; }", "7\n", ["3 4"]],
  ["operator[]", H4 + "class Arr {\n  int d[3] = {10, 20, 30};\npublic:\n  int &operator[](int i) { return d[i]; }\n};\nint main() { Arr a; a[1] = 5; a[2] += 1; cout << a[0] << a[1] << a[2] << endl; }", "10531\n"],
  ["operator()", H4 + "struct Add { int base; int operator()(int x) const { return base + x; } };\nint main() { Add add5{5}; cout << add5(3) << endl; }", "8\n"],
  ["++ 앞/뒤", H4 + "class C {\n  int n = 0;\npublic:\n  C &operator++() { n++; return *this; }\n  C operator++(int) { C old = *this; n++; return old; }\n  int get() const { return n; }\n};\nint main() { C c; ++c; C old = c++; cout << old.get() << c.get() << endl; }", "12\n"],
  ["< 비교", H4 + "struct S { int score; bool operator<(const S &o) const { return score < o.score; } };\nint main() { S a{3}, b{5}; cout << (a < b) << (b < a) << endl; }", "10\n"],
  ["operator= 와 복사 생성자", H4 + "class T {\npublic:\n  int v;\n  T(int x) : v(x) {}\n  T(const T &o) : v(o.v) { cout << \"copy \"; }\n  T &operator=(const T &o) { v = o.v * 10; cout << \"assign \"; return *this; }\n};\nvoid take(T t) { cout << t.v << \" \"; }\nint main() { T a(1); T b = a; T c(a); take(a); c = b; cout << c.v << endl; }", "copy copy copy 1 assign 10\n"],
  ["연산자 없음 안내", H4 + "struct P { int x; };\nint main() { P a{1}, b{2}; P c = a + b; }", "ERR"],
  ["cout 구조체 안내", H4 + "struct P { int x; };\nint main() { P a{1}; cout << a; }", "ERR"],
  ["== 없음 안내", H4 + "struct P { int x; };\nint main() { P a{1}; cout << (a == a); }", "ERR"],
  ["vector 안의 객체 출력", H4 + V4 + "int main() { vector<V> vs = {{1, 2}, {3, 4}}; V sum{0, 0}; for (const V &v : vs) sum += v; cout << sum << endl; }", "(4,6)\n"],
  ["클래스 밖 연산자 정의", H4 + "class F {\n  int n, d;\npublic:\n  F(int a, int b) : n(a), d(b) {}\n  F operator*(const F &o) const;\n  void print() const { cout << n << \"/\" << d << endl; }\n};\nF F::operator*(const F &o) const { return F(n * o.n, d * o.d); }\nint main() { F a(1, 2), b(3, 4); (a * b).print(); }", "3/8\n"],
  ["string 멤버와 연산자", H4 + "struct Name { string s; Name operator+(const Name &o) const { return {s + \" \" + o.s}; } };\nint main() { Name a{\"홍\"}, b{\"길동\"}; cout << (a + b).s << endl; }", "홍 길동\n"],
  ["return {} 로 string, vector", H4 + "vector<int> two() { return {1, 2}; }\nstring hi() { return {\"hi\"}; }\nint main() { cout << two().size() << hi() << endl; }", "2hi\n"],
  ["V 목표", "#include <iostream>\nstruct V { int x, y; V operator+(const V &o) const { return {x + o.x, y + o.y}; } };\nstd::ostream &operator<<(std::ostream &os, const V &v) { return os << \"(\" << v.x << \",\" << v.y << \")\"; }\nint main() { std::cout << V{1, 2} + V{3, 4} << \"\\n\"; }", "(4,6)\n"],
];
for (const [name, code, want, inputs] of STAGE4) {
  test(`C++ 4단계: ${name}`, () => {
    const r = run(code, inputs);
    if (want === "ERR") assert.equal(r.status, "error", r.out);
    else ok(code, want, inputs);
  });
}


// ---------- 5단계 (앞부분): 템플릿, 람다, pair, 알고리즘 ----------
const H5 = "#include <iostream>\n#include <string>\n#include <vector>\n#include <algorithm>\n#include <numeric>\nusing namespace std;\n";
const STAGE5A = [
  ["함수 템플릿", H5 + "template <typename T> T biggest(T a, T b) { return a > b ? a : b; }\nint main() { cout << biggest(3, 7) << \" \" << biggest(2.5, 1.5) << \" \" << biggest('a', 'z') << \" \" << biggest(string(\"ab\"), string(\"b\")) << endl; }", "7 2.5 z b\n"],
  ["템플릿 타입 직접", H5 + "template <typename T> T half(T x) { return x / 2; }\nint main() { cout << half(7) << \" \" << half<double>(7) << endl; }", "3 3.5\n"],
  ["템플릿 T 충돌", H5 + "template <typename T> T biggest(T a, T b) { return a > b ? a : b; }\nint main() { cout << biggest(1, 2.5); }", "ERR"],
  ["vector<T> 템플릿", H5 + "template <typename T> T sumAll(const vector<T> &v) { T s = 0; for (const T &x : v) s += x; return s; }\nint main() { vector<int> a = {1, 2, 3}; vector<double> b = {0.5, 0.25}; cout << sumAll(a) << \" \" << sumAll(b) << endl; }", "6 0.75\n"],
  ["템플릿 두 타입", H5 + "template <typename A, typename B> void show(A a, B b) { cout << a << \"/\" << b << endl; }\nint main() { show(1, \"x\"); show(2.5, 'c'); }", "1/x\n2.5/c\n"],
  ["클래스 템플릿", H5 + "template <typename T>\nclass Box {\n  T value;\npublic:\n  Box(T v) : value(v) {}\n  T get() const { return value; }\n  void set(T v) { value = v; }\n};\nint main() { Box<int> a(3); Box<string> b(\"hi\"); a.set(a.get() * 2); cout << a.get() << b.get() << endl; }", "6hi\n"],
  ["클래스 템플릿 자기 이름", H5 + "template <typename T>\nstruct Pair2 {\n  T a, b;\n  Pair2 swapped() const { return Pair2{b, a}; }\n};\nint main() { Pair2<int> p{1, 2}; Pair2<int> q = p.swapped(); cout << q.a << q.b << endl; }", "21\n"],
  ["템플릿 스택", H5 + "template <typename T>\nclass Stack {\n  vector<T> data;\npublic:\n  void push(const T &x) { data.push_back(x); }\n  T pop() { T x = data.back(); data.pop_back(); return x; }\n  bool empty() const { return data.empty(); }\n};\nint main() { Stack<string> s; s.push(\"a\"); s.push(\"b\"); while (!s.empty()) cout << s.pop(); cout << endl; }", "ba\n"],
  ["sort 기본", H5 + "int main() { vector<int> v = {5, 2, 8, 1}; sort(v.begin(), v.end()); for (int x : v) cout << x; cout << endl; }", "1258\n"],
  ["sort 배열, greater", H5 + "int main() { int a[] = {3, 1, 2}; sort(a, a + 3, greater<int>()); for (int x : a) cout << x; cout << endl; }", "321\n"],
  ["sort 람다", H5 + "int main() { vector<string> w = {\"ccc\", \"a\", \"bb\"}; sort(w.begin(), w.end(), [](const string &x, const string &y) { return x.size() < y.size(); }); for (auto &s : w) cout << s << \" \"; cout << endl; }", "a bb ccc \n"],
  ["sort 함수 이름", H5 + "bool desc(int a, int b) { return a > b; }\nint main() { vector<int> v = {1, 3, 2}; sort(v.begin(), v.end(), desc); cout << v[0] << v[1] << v[2] << endl; }", "321\n"],
  ["sort 구조체 operator<", H5 + "struct S { string name; int score; bool operator<(const S &o) const { return score > o.score; } };\nint main() { vector<S> v = {{\"a\", 1}, {\"b\", 3}, {\"c\", 2}}; sort(v.begin(), v.end()); for (auto &s : v) cout << s.name; cout << endl; }", "bca\n"],
  ["sort 구조체 < 없음", H5 + "struct S { int x; };\nint main() { vector<S> v = {{1}}; sort(v.begin(), v.end()); }", "ERR"],
  ["sort string", H5 + "int main() { vector<string> v = {\"banana\", \"apple\", \"cherry\"}; sort(v.begin(), v.end()); cout << v[0] << v[2] << endl; }", "applecherry\n"],
  ["reverse, find, count", H5 + "int main() { vector<int> v = {1, 2, 3, 2}; reverse(v.begin(), v.end()); cout << v[0]; auto it = find(v.begin(), v.end(), 3); cout << (it - v.begin()) << count(v.begin(), v.end(), 2) << (find(v.begin(), v.end(), 9) == v.end()) << endl; }", "2121\n"],
  ["max_element, min_element", H5 + "int main() { vector<int> v = {4, 9, 1}; cout << *max_element(v.begin(), v.end()) << *min_element(v.begin(), v.end()) << (max_element(v.begin(), v.end()) - v.begin()) << endl; }", "911\n"],
  ["accumulate", H5 + "int main() { vector<int> v = {1, 2, 3}; vector<string> w = {\"a\", \"b\"}; cout << accumulate(v.begin(), v.end(), 0) << accumulate(w.begin(), w.end(), string(\"\")) << accumulate(v.begin(), v.end(), 0.5) << endl; }", "6ab6.5\n"],
  ["count_if, find_if 람다", H5 + "int main() { vector<int> v = {1, 4, 6, 7}; int limit = 5; cout << count_if(v.begin(), v.end(), [&](int x) { return x > limit; }); cout << *find_if(v.begin(), v.end(), [](int x) { return x % 2 == 0; }) << endl; }", "24\n"],
  ["fill", H5 + "int main() { vector<int> v(3); fill(v.begin(), v.end(), 7); cout << v[0] + v[2] << endl; }", "14\n"],
  ["람다 변수와 캡처", H5 + "int main() { int total = 0; auto add = [&](int x) { total += x; }; add(3); add(4); auto sq = [](int x) { return x * x; }; cout << total << sq(5) << endl; }", "725\n"],
  ["람다 -> 타입", H5 + "int main() { auto f = [](int a, int b) -> double { return a / 2.0 + b; }; cout << f(3, 1) << endl; }", "2.5\n"],
  ["pair 기본", H5 + "int main() { pair<string, int> p = {\"민지\", 90}; pair<int, int> q(1, 2); auto r = make_pair(3, 'x'); cout << p.first << p.second << q.second << r.first << r.second << endl; }", "민지90 23x\n".replace(" ", "")],
  ["pair 정렬", H5 + "int main() { vector<pair<int, string>> v = {{2, \"b\"}, {1, \"z\"}, {2, \"a\"}}; sort(v.begin(), v.end()); for (auto &p : v) cout << p.first << p.second << \" \"; cout << (v[0] < v[1]) << endl; }", "1z 2a 2b 1\n"],
  ["템플릿 + 람다 인자", H5 + "template <typename F> int applyTwice(F f, int x) { return f(f(x)); }\nint main() { cout << applyTwice([](int v) { return v * 3; }, 2) << endl; }", "18\n"],
  ["알고리즘 헤더 없음", "#include <iostream>\n#include <vector>\nusing namespace std;\nint main() { vector<int> v; sort(v.begin(), v.end()); }", "ERR"],
  ["템플릿 목표", "#include <iostream>\n#include <vector>\n#include <algorithm>\ntemplate <typename T> T biggest(T a, T b) { return a > b ? a : b; }\nint main() {\n    std::vector<int> v = {3, 1, 2};\n    std::sort(v.begin(), v.end());\n    std::cout << v[0] << v[1] << v[2] << \" \" << biggest(2.5, 1.5) << \"\\n\";\n}", "123 2.5\n"],
];
for (const [name, code, want, inputs] of STAGE5A) {
  test(`C++ 5단계: ${name}`, () => {
    const r = run(code, inputs);
    if (want === "ERR") assert.equal(r.status, "error", r.out);
    else ok(code, want, inputs);
  });
}


// ---------- 5단계 (뒷부분): map, set, stack, queue, priority_queue, deque ----------
const H5B = "#include <iostream>\n#include <string>\n#include <vector>\n#include <map>\n#include <set>\n#include <stack>\n#include <queue>\n#include <unordered_map>\n#include <algorithm>\nusing namespace std;\n";
const STAGE5B = [
  ["map 기본", H5B + "int main() { map<string, int> age; age[\"민지\"] = 15; age[\"철수\"] = 17; age[\"민지\"] += 1; cout << age[\"민지\"] << age.size() << age.count(\"영희\") << age.size() << endl; }", "1620 2\n".replace(" ", "")],
  ["map 순서대로 돌기", H5B + "int main() { map<string, int> m = {{\"b\", 2}, {\"a\", 1}, {\"c\", 3}}; for (auto &p : m) cout << p.first << p.second << \" \"; cout << endl; }", "a1 b2 c3 \n"],
  ["map 구조화 바인딩", H5B + "int main() { map<int, string> m; m[3] = \"셋\"; m[1] = \"하나\"; for (auto &[k, v] : m) cout << k << v << \" \"; for (auto &[k, v] : m) v += \"!\"; cout << m[1] << endl; }", "1하나 3셋 하나!\n"],
  ["map 단어 세기", H5B + "int main() { map<string, int> cnt; string w; while (cin >> w) cnt[w]++; for (const auto &p : cnt) cout << p.first << \":\" << p.second << \" \"; cout << endl; }", "a:2 b:1 \n", ["a b a", null]],
  ["map find, erase, at", H5B + "int main() { map<string, int> m = {{\"x\", 1}, {\"y\", 2}}; auto it = m.find(\"y\"); if (it != m.end()) cout << it->first << it->second; cout << (m.find(\"z\") == m.end()); m.erase(\"x\"); cout << m.size() << m.at(\"y\") << m.contains(\"y\") << endl; }", "y21121\n"],
  ["map at 없는 키", H5B + "int main() { map<string, int> m; cout << m.at(\"없음\"); }", "ERR"],
  ["map insert, emplace", H5B + "int main() { map<int, int> m; m.insert({1, 10}); m.insert(make_pair(2, 20)); m.emplace(3, 30); m.insert({1, 99}); cout << m[1] << m.size() << endl; }", "103\n"],
  ["unordered_map", H5B + "int main() { unordered_map<string, int> m; m[\"k\"] = 5; cout << m[\"k\"] << m.count(\"k\") << endl; }", "51\n"],
  ["map<string, vector<int>>", H5B + "int main() { map<string, vector<int>> g; g[\"a\"].push_back(1); g[\"a\"].push_back(2); g[\"b\"]; cout << g[\"a\"].size() << g[\"b\"].size() << g.size() << endl; }", "202\n"],
  ["set", H5B + "int main() { set<int> s = {3, 1, 3, 2}; s.insert(5); s.insert(1); cout << s.size(); for (int x : s) cout << x; cout << s.count(2) << s.count(9); s.erase(3); cout << s.size() << endl; }", "41235103\n"],
  ["set<string> 중복 제거", H5B + "int main() { vector<string> w = {\"b\", \"a\", \"b\"}; set<string> s(w.begin(), w.end()); for (auto &x : s) cout << x; cout << endl; }", "ab\n"],
  ["stack", H5B + "int main() { stack<int> s; s.push(1); s.push(2); s.push(3); cout << s.top() << s.size(); s.pop(); cout << s.top(); while (!s.empty()) s.pop(); cout << s.empty() << endl; }", "3321\n"],
  ["queue", H5B + "int main() { queue<string> q; q.push(\"a\"); q.push(\"b\"); cout << q.front() << q.back(); q.pop(); cout << q.front() << q.size() << endl; }", "abb1\n"],
  ["priority_queue", H5B + "int main() { priority_queue<int> pq; for (int x : {3, 9, 1, 5}) pq.push(x); while (!pq.empty()) { cout << pq.top(); pq.pop(); } cout << endl; }", "9531\n"],
  ["priority_queue greater", H5B + "int main() { priority_queue<int, vector<int>, greater<int>> pq; pq.push(4); pq.push(1); pq.push(7); cout << pq.top(); pq.pop(); cout << pq.top() << endl; }", "14\n"],
  ["priority_queue pair (다익스트라 모양)", H5B + "int main() { priority_queue<pair<int, int>, vector<pair<int, int>>, greater<pair<int, int>>> pq; pq.push({5, 1}); pq.push({2, 9}); pq.push({2, 3}); auto [d, v] = pq.top(); cout << d << v << endl; }", "23\n"],
  ["빈 stack top", H5B + "int main() { stack<int> s; cout << s.top(); }", "ERR"],
  ["deque", H5B + "#include <deque>\nint main() { deque<int> d; d.push_back(2); d.push_front(1); d.push_back(3); d.pop_front(); cout << d[0] << d.back() << d.size() << endl; }", "232\n"],
  ["auto [a, b] = pair", H5B + "int main() { pair<string, int> p = {\"점수\", 90}; auto [name, score] = p; score += 1; cout << name << score << p.second << endl; }", "점수9190\n"],
  ["stack 함수로 넘기기", H5B + "int sum(stack<int> s) { int t = 0; while (!s.empty()) { t += s.top(); s.pop(); } return t; }\nint main() { stack<int> s; s.push(1); s.push(2); cout << sum(s) << s.size() << endl; }", "32\n"],
  ["BFS 모양", H5B + "int main() { vector<vector<int>> g = {{1, 2}, {3}, {3}, {}}; vector<int> dist(4, -1); queue<int> q; q.push(0); dist[0] = 0; while (!q.empty()) { int u = q.front(); q.pop(); for (int v : g[u]) if (dist[v] < 0) { dist[v] = dist[u] + 1; q.push(v); } } for (int d : dist) cout << d; cout << endl; }", "0112\n"],
  ["map 헤더 없음", "#include <iostream>\nusing namespace std;\nint main() { map<int, int> m; }", "ERR"],
  ["for로 stack 돌기 안내", H5B + "int main() { stack<int> s; for (int x : s) {} }", "ERR"],
  ["vector 범위로 만들기, { } 돌기", H5B + "int main() { int a[] = {3, 1, 2}; vector<int> v(a, a + 3); vector<double> w(v.begin(), v.end()); int s = 0; for (int x : {1, 2, 3}) s += x; cout << v.size() << w[0] / 2 << s << endl; }", "31.56\n"],
];
for (const [name, code, want, inputs] of STAGE5B) {
  test(`C++ 5단계: ${name}`, () => {
    const r = run(code, inputs);
    if (want === "ERR") assert.equal(r.status, "error", r.out);
    else ok(code, want, inputs);
  });
}


// ---------- 6단계: 상속, 가상 함수, 예외 ----------
const H6 = "#include <iostream>\n#include <string>\n#include <vector>\n#include <stdexcept>\nusing namespace std;\n";
const ANIMALS = "class Animal {\nprotected:\n  string name;\npublic:\n  Animal(string n) : name(n) {}\n  virtual ~Animal() {}\n  virtual string sound() const { return \"...\"; }\n  void speak() const { cout << name << \": \" << sound() << endl; }\n};\nclass Dog : public Animal {\npublic:\n  Dog(string n) : Animal(n) {}\n  string sound() const override { return \"멍멍\"; }\n};\nclass Cat : public Animal {\npublic:\n  Cat(string n) : Animal(n) {}\n  string sound() const override { return \"야옹\"; }\n};\n";
const STAGE6 = [
  ["상속과 부모 멤버", H6 + "class Base { public: int x = 1; int twice() const { return x * 2; } };\nclass Child : public Base { public: int y = 5; };\nint main() { Child c; c.x = 3; cout << c.x << c.y << c.twice() << endl; }", "356\n"],
  ["가상 함수", H6 + ANIMALS + "int main() { Dog d(\"바둑이\"); Cat c(\"나비\"); d.speak(); c.speak(); }", "바둑이: 멍멍\n나비: 야옹\n"],
  ["부모 포인터 vector", H6 + ANIMALS + "int main() { vector<Animal*> zoo = {new Dog(\"a\"), new Cat(\"b\"), new Animal(\"c\")}; for (Animal *a : zoo) cout << a->sound(); for (Animal *a : zoo) delete a; cout << endl; }", "멍멍야옹...\n"],
  ["부모 참조", H6 + ANIMALS + "void hear(const Animal &a) { cout << a.sound() << endl; }\nint main() { Dog d(\"x\"); hear(d); Animal &r = d; cout << r.sound() << endl; }", "멍멍\n멍멍\n"],
  ["값으로 자르기(slicing)", H6 + ANIMALS + "int main() { Dog d(\"x\"); Animal a = d; cout << a.sound() << endl; }", "...\n"],
  ["생성자·소멸자 순서", H6 + "struct A { A() { cout << \"A \"; } virtual ~A() { cout << \"~A \"; } };\nstruct B : A { B() { cout << \"B \"; } ~B() { cout << \"~B \"; } };\nint main() { { B b; } cout << \"| \"; A *p = new B(); delete p; cout << endl; }", "A B ~B ~A | A B ~B ~A \n"],
  ["부모 생성자에 값 넘기기", H6 + "class P { protected: int v; public: P(int x) : v(x) {} };\nclass Q : public P { int w; public: Q(int a, int b) : P(a), w(b) {} int sum() const { return v + w; } };\nint main() { Q q(2, 3); cout << q.sum() << endl; }", "5\n"],
  ["순수 가상 함수와 추상 클래스", H6 + "struct Shape { virtual double area() const = 0; virtual ~Shape() {} };\nstruct Rect : Shape { double w, h; Rect(double a, double b) : w(a), h(b) {} double area() const override { return w * h; } };\nstruct Circle : Shape { double r; Circle(double x) : r(x) {} double area() const override { return 3 * r * r; } };\nint main() { vector<Shape*> s = {new Rect(2, 3), new Circle(1)}; double t = 0; for (auto p : s) t += p->area(); cout << t << endl; for (auto p : s) delete p; }", "9\n"],
  ["추상 클래스로 객체", H6 + "struct Shape { virtual double area() const = 0; };\nint main() { Shape s; }", "ERR"],
  ["override 틀림", H6 + "struct A { virtual void f(int) {} };\nstruct B : A { void f(double) override {} };\nint main() {}", "ERR"],
  ["부모 함수 직접 부르기", H6 + "struct A { virtual string hi() const { return \"A\"; } };\nstruct B : A { string hi() const override { return A::hi() + \"B\"; } };\nint main() { B b; A *p = &b; cout << p->hi() << endl; }", "AB\n"],
  ["private 부모 멤버", H6 + "class A { int secret = 1; };\nclass B : public A { public: int get() { return secret; } };\nint main() { B b; cout << b.get(); }", "ERR"],
  ["protected는 자식에서", H6 + "class A { protected: int v = 7; };\nclass B : public A { public: int get() { return v; } };\nint main() { B b; cout << b.get() << endl; }", "7\n"],
  ["protected 밖에서 오류", H6 + "class A { protected: int v = 7; };\nint main() { A a; cout << a.v; }", "ERR"],
  ["3대 상속", H6 + "struct A { virtual int id() const { return 1; } };\nstruct B : A { int id() const override { return 2; } };\nstruct C : B { int id() const override { return 3; } };\nint main() { C c; A &a = c; B &b = c; cout << a.id() << b.id() << endl; }", "33\n"],
  ["try/catch 기본", H6 + "int main() { try { throw runtime_error(\"앗\"); cout << \"안 나옴\"; } catch (const exception &e) { cout << \"잡음: \" << e.what() << endl; } cout << \"계속\" << endl; }", "잡음: 앗\n계속\n"],
  ["catch 순서와 종류", H6 + "void f(int k) { if (k == 1) throw 42; if (k == 2) throw string(\"글자\"); if (k == 3) throw out_of_range(\"범위\"); }\nint main() { for (int k = 1; k <= 3; k++) { try { f(k); } catch (int e) { cout << \"int \" << e << endl; } catch (const string &s) { cout << \"string \" << s << endl; } catch (const logic_error &e) { cout << \"logic \" << e.what() << endl; } } }", "int 42\nstring 글자\nlogic 범위\n"],
  ["catch (...)와 다시 던지기", H6 + "int main() { try { try { throw 1.5; } catch (...) { cout << \"안쪽 \"; throw; } } catch (double d) { cout << \"바깥 \" << d << endl; } }", "안쪽 바깥 1.5\n"],
  ["함수 밖으로 던지고 소멸자", H6 + "struct R { string n; R(string x) : n(x) {} ~R() { cout << \"~\" << n << \" \"; } };\nvoid g() { R r(\"g\"); throw 1; }\nint main() { try { R a(\"a\"); g(); } catch (int) { cout << \"잡음\" << endl; } }", "~g ~a 잡음\n"],
  ["받지 않은 예외", H6 + "int main() { throw runtime_error(\"큰일\"); }", "ERR"],
  ["vector.at 예외", H6 + "int main() { vector<int> v(3); try { v.at(5) = 1; } catch (const out_of_range &e) { cout << \"범위 밖\" << endl; } }", "범위 밖\n"],
  ["stoi 예외", H6 + "int main() { try { int x = stoi(\"abc\"); cout << x; } catch (const invalid_argument &e) { cout << \"숫자 아님 \" << e.what() << endl; } }", "숫자 아님 stoi\n"],
  ["직접 만든 예외 클래스", H6 + "class MyError : public runtime_error { public: int code; MyError(int c) : runtime_error(\"내 오류\"), code(c) {} };\nint main() { try { throw MyError(7); } catch (const MyError &e) { cout << e.what() << e.code << endl; } }", "내 오류7\n"],
  ["예외 + 입력", H6 + "int main() { int a, b; cin >> a >> b; try { if (b == 0) throw runtime_error(\"0으로 나눌 수 없어요\"); cout << a / b << endl; } catch (const exception &e) { cout << e.what() << endl; } }", "0으로 나눌 수 없어요\n", ["5 0"]],
  ["static_cast 아래로", H6 + ANIMALS + "int main() { Animal *a = new Dog(\"d\"); Dog *d = static_cast<Dog*>(a); cout << d->sound() << endl; delete a; }", "멍멍\n"],
  ["부모 주소를 자식에 그냥", H6 + ANIMALS + "int main() { Animal *a = new Dog(\"d\"); Dog *d = a; }", "ERR"],
  ["6단계 목표", "#include <iostream>\n#include <stdexcept>\nstruct Shape { virtual double area() const = 0; virtual ~Shape() {} };\nstruct Sq : Shape { double s; Sq(double s) : s(s) {} double area() const override { return s * s; } };\nint main() {\n    Shape *p = new Sq(3);\n    std::cout << p->area() << \"\\n\";\n    delete p;\n    try { throw std::runtime_error(\"앗\"); } catch (const std::exception &e) { std::cout << e.what() << \"\\n\"; }\n}", "9\n앗\n"],
];
for (const [name, code, want, inputs] of STAGE6) {
  test(`C++ 6단계: ${name}`, () => {
    const r = run(code, inputs);
    if (want === "ERR") assert.equal(r.status, "error", r.out);
    else ok(code, want, inputs);
  });
}

test("C++: 함수 모양 형 변환 int(x), double(n), 값 없는 T()", () => {
  ok("#include <iostream>\n#include <string>\nusing namespace std;\ntemplate <typename T> T zero() { T s = T(); return s; }\n" +
    "int main() { cout << int() << \" \" << double() << \" \" << int(3.7) << \" \" << double(7) / 2 << \" \" << int{} << \" \" << char(65) << \" \" << zero<int>() + 5 << zero<string>() + \"x\" << endl; }",
  "0 0 3 3.5 0 A 5x\n");
});

// ---------- 진짜 컴파일러(gcc/g++)와 비교해서 찾은 것 (design/roadmap.md R1) ----------
// 기대 출력은 gcc 13 / g++ 13 으로 실행한 결과예요.
const REAL = [
  ["실수하기 쉬운 C 계산 (정수, 부호 없는 수, 16진수, printf)", "#include <stdio.h>\n#include <math.h>\n#include <ctype.h>\nint fib(int n) { return n < 2 ? n : fib(n-1) + fib(n-2); }\nenum Color { RED, GREEN = 5, BLUE };\nint main(void) {\n  printf(\"%d %d %d\\n\", fib(20), GREEN, BLUE);\n  switch (3) { case 1: printf(\"1\"); case 3: printf(\"3\"); case 4: printf(\"4\"); break; default: printf(\"d\"); } printf(\"\\n\");\n  int i = 0; do { i += 3; } while (i < 10); printf(\"%d\\n\", i);\n  printf(\"%.4f %.0f %.0f %.0f %d\\n\", sqrt(2), 2.5, 3.5, -2.5, (int)-2.7);\n  printf(\"%c%c %d\\n\", toupper('q'), tolower('Z'), isdigit('7') != 0);\n  unsigned x = 0xF0; printf(\"%u %u %u %u\\n\", x & 0x3C, x | 1, x ^ 0xFFu, ~x >> 28);\n  float f = 0.1f; printf(\"%.10f %d\\n\", f, f == 0.1);\n  char buf[32]; sprintf(buf, \"%05.1f|%+d\", 3.14159, 0); printf(\"%s\\n\", buf);\n  int a = 3, b = (a++, a * 2); printf(\"%d %d\\n\", a, b);\n  return 0; }", "6765 5 6\n34\n12\n1.4142 2 4 -2 -2\nQz 1\n48 241 15 15\n0.1000000015 0\n003.1|+0\n4 8\n", true],
  ["실수하기 쉬운 C 계산 2", "#include <stdio.h>\n#include <limits.h>\nint main(void) {\n  unsigned u = -1; int i = -7; char c = 'A' + 2; short s = 40000; unsigned char uc = 300;\n  printf(\"%u %d %d %d %d %d\\n\", u, i / 2, i % 3, c, s, uc);\n  printf(\"%d %d %u\\n\", -1 < 0u, (int)(unsigned)-1, (unsigned)INT_MAX + 1u);\n  long long big = 1LL << 40; printf(\"%lld %d %d\\n\", big, 7 >> 1, -7 >> 1);\n  printf(\"%d %d %d\\n\", 'a' < 'b', sizeof(char), sizeof(long long));\n  int x = 5; int y = x++ + ++x; printf(\"%d %d\\n\", x, 10 / 3 * 3);\n  double d = 7 / 2; printf(\"%.1f %.3f %g %g %g\\n\", d, 1.0/3, 100000.0, 1e6, 0.1+0.2);\n  printf(\"%5.2s| %-3d| %03d %x %o %e\\n\", \"abcdef\", 4, -4, 3054, 64, 0.000123);\n  return 0; }", "4294967295 -3 -1 67 -25536 44\n0 -1 2147483648\n1099511627776 3 -4\n1 1 8\n7 9\n3.0 0.333 100000 1e+06 0.3\n   ab| 4  | -04 bee 100 1.230000e-04\n", true],
  ["포인터, 구조체 복사, qsort, strtok, static", "#include <stdio.h>\n#include <string.h>\n#include <stdlib.h>\nstruct P { int x; char name[8]; };\nvoid f(int *a, int n) { for (int i = 0; i < n; i++) a[i] *= 2; }\nint cmp(const void *a, const void *b) { return *(const int *)b - *(const int *)a; }\nint main(void) {\n  int a[5] = {3, 1, 4, 1, 5}; f(a + 1, 3); for (int i = 0; i < 5; i++) printf(\"%d \", a[i]); printf(\"\\n\");\n  qsort(a, 5, sizeof a[0], cmp); for (int i = 0; i < 5; i++) printf(\"%d \", a[i]); printf(\"%td\\n\", &a[4] - &a[1]);\n  struct P p = {1, \"hi\"}, q = p; q.name[0] = 'H'; printf(\"%s %s %zu\\n\", p.name, q.name, sizeof(struct P));\n  char s[20] = \"hello\"; strcat(s, \" world\"); printf(\"%s %zu %d\\n\", s, strlen(s), strcmp(\"abc\", \"abd\") < 0);\n  char *t = strtok(s, \" \"); while (t) { printf(\"[%s]\", t); t = strtok(NULL, \" \"); } printf(\"\\n\");\n  int m[2][3] = {{1,2,3},{4,5,6}}; int (*r)[3] = m; printf(\"%d %d\\n\", r[1][2], *(*(m+1)+1));\n  static int cnt; for (int i = 0; i < 3; i++) { static int k = 10; k++; cnt += k; } printf(\"%d\\n\", cnt);\n  return 0; }", "3 2 8 2 5 \n8 5 3 2 2 3\nhi Hi 12\nhello world 11 1\n[hello][world]\n6 5\n36\n", true],
  ["람다 캡처: [=] [&] [x] [&x], 참조 복사, 안쪽 람다, mutable", "#include <iostream>\n#include <vector>\n#include <string>\n#include <algorithm>\nusing namespace std;\nint g = 5;\nint main() {\n  int base = 10; string tag = \"t\"; vector<int> v = {3, 1, 2};\n  auto a = [=]() { return base + (int)v.size() + g; };\n  auto b = [&]() { base++; v.push_back(9); return base; };\n  auto c = [base, &tag](int x) { tag += \"!\"; return base * x; };\n  base = 100; v.clear();\n  cout << a() << ' ' << b() << ' ' << c(2) << ' ' << tag << ' ' << base << ' ' << v.size() << endl;\n  int &r = base; auto d = [r]() { return r; }; base = 7; cout << d() << endl;\n  int k = 2; auto outer = [=]() { auto inner = [=]() { return k * 3; }; return inner(); }; k = 50; cout << outer() << endl;\n  vector<int> w = {5, 2, 8}; int pivot = 4; sort(w.begin(), w.end(), [pivot](int x, int y) { return abs(x - pivot) < abs(y - pivot); });\n  for (int x : w) cout << x; cout << endl;\n  const int N = 3; auto e = []() { return N * 2; }; cout << e() << endl;\n  for (int i = 0; i < 3; i++) { auto f = [i]() { return i * i; }; cout << f(); } cout << endl;\n}\n", "18 101 20 t! 101 1\n101\n6\n528\n6\n014\n", false],
  ["멤버가 하나인 구조체를 값으로 넘기고 돌려받기", "#include <iostream>\n#include <string>\n#include <vector>\nusing namespace std;\nstruct W { string n; };\nstruct I { int v; };\nvoid f(W w) { cout << w.n << endl; }\nvoid g(I i) { cout << i.v << endl; }\nW mk() { W w{\"made\"}; return w; }\nint main() { W a{\"one\"}; f(a); I b{7}; g(b); f(mk()); vector<W> v = {a, mk()}; for (W x : v) f(x); auto h = [](W w) { return w.n + \"!\"; }; cout << h(a) << endl; }\n", "one\n7\nmade\none\nmade\none!\n", false],
  ["멤버가 하나인 구조체를 컨테이너에", "#include <iostream>\n#include <string>\n#include <vector>\n#include <map>\n#include <set>\n#include <queue>\n#include <stack>\n#include <algorithm>\nusing namespace std;\nstruct S { int v; bool operator<(const S &o) const { return v < o.v; } };\nstruct N { string s; };\nS twice(S x) { x.v *= 2; return x; }\nint main() {\n  priority_queue<S> pq; for (int x : {3, 9, 1}) pq.push(S{x}); while (!pq.empty()) { cout << pq.top().v; pq.pop(); } cout << endl;\n  set<S> st = {S{5}, S{2}, S{5}}; for (const S &x : st) cout << x.v; cout << endl;\n  map<string, N> m; m[\"a\"] = N{\"x\"}; m[\"b\"].s = \"y\"; for (auto &[k, n] : m) cout << k << n.s; cout << endl;\n  vector<S> v = {S{4}, S{1}, S{3}}; sort(v.begin(), v.end()); for (S x : v) cout << twice(x).v << ' '; cout << endl;\n  S arr[3] = {{1}, {2}, {3}}; S c = arr[2]; c.v = 9; cout << arr[2].v << c.v << endl;\n  stack<N> sk; sk.push(N{\"p\"}); sk.push({\"q\"}); cout << sk.top().s << sk.size() << endl;\n  pair<S, N> p = {S{1}, N{\"z\"}}; cout << p.first.v << p.second.s << endl;\n  vector<N> ns(2, N{\"k\"}); ns[1].s += \"!\"; cout << ns[0].s << ns[1].s << endl;\n}\n", "931\n25\naxby\n2 6 8 \n39\nq2\n1z\nkk!\n", false],
  ["복사 생략: T c = make(); T h(make());", "#include <iostream>\n#include <string>\nusing namespace std;\nstruct T { string n; T(string s) : n(s) { cout << \"make \" << n << endl; } T(const T &o) : n(o.n + \"'\") { cout << \"copy \" << n << endl; } };\nT make(string s) { T t(s); return t; }\nT make2(string s) { return T(s); }\nT &ref(T &x) { return x; }\nvoid byval(T t) { cout << \"in \" << t.n << endl; }\nint main() { T a = make(\"a\"); T b = make2(\"b\"); T c = T(\"c\"); T d = ref(a); T e = a; byval(make(\"f\")); byval(T(\"g\")); byval(e); T h(make(\"h\")); cout << a.n << b.n << c.n << d.n << e.n << h.n << endl; }\n", "make a\nmake b\nmake c\ncopy a'\ncopy a'\nmake f\nin f\nmake g\nin g\ncopy a''\nin a''\nmake h\nabca'a'h\n", false],
  ["참조, string 복사, map, pair 정렬, 실수 출력", "#include <iostream>\n#include <string>\n#include <vector>\n#include <map>\n#include <algorithm>\nusing namespace std;\nint &pick(vector<int> &v, int i) { return v[i]; }\nint main() {\n  vector<int> v = {5, 3, 8}; pick(v, 1) = 99; for (int x : v) cout << x << ' '; cout << endl;\n  for (auto &x : v) x++; for (auto x : v) x = 0; for (int x : v) cout << x << ' '; cout << endl;\n  string s = \"hello\"; string t = s; t[0] = 'J'; cout << s << ' ' << t << ' ' << s.substr(1, 3) << ' ' << s.find(\"l\") << ' ' << (s.find(\"z\") == string::npos) << endl;\n  map<string, int> m; m[\"b\"]++; m[\"a\"] += 2; m[\"b\"]++; for (auto &[k, val] : m) cout << k << val; cout << ' ' << m.size() << ' ' << m.count(\"c\") << ' ' << m.size() << endl;\n  vector<pair<int, string>> ps = {{2, \"b\"}, {1, \"z\"}, {2, \"a\"}}; sort(ps.begin(), ps.end()); for (auto &p : ps) cout << p.first << p.second; cout << endl;\n  int n = 3; auto add = [n](int x) { return x + n; }; n = 100; auto add2 = [&n](int x) { return x + n; }; cout << add(1) << ' ' << add2(1) << endl;\n  int k = 1; auto f = [=]() mutable { k += 10; return k; }; cout << f() << f() << ' ' << k << endl;\n  cout << boolalpha << (s < t) << ' ' << noboolalpha << (s == \"hello\") << endl;\n  cout << 7 / 2 << ' ' << 7.0 / 2 << ' ' << -7 % 3 << ' ' << 1e10 << ' ' << 123456789.0 << ' ' << 0.1 + 0.2 << ' ' << 2.0 << endl;\n}", "5 99 8 \n6 100 9 \nhello Jello ell 2 1\na2b2 2 0 2\n1z2a2b\n4 101\n1121 1\nfalse 1\n3 3.5 -1 1e+10 1.23457e+08 0.3 2\n", false],
  ["템플릿, set, priority_queue, iota, reverse", "#include <iostream>\n#include <vector>\n#include <string>\n#include <set>\n#include <stack>\n#include <queue>\n#include <numeric>\n#include <algorithm>\nusing namespace std;\ntemplate <typename T> T biggest(const vector<T> &v) { T b = v[0]; for (const T &x : v) if (b < x) b = x; return b; }\ntemplate <typename T> struct Box { T val; Box(T v) : val(v) {} T get() const { return val; } };\nint main() {\n  cout << biggest(vector<int>{3, 9, 2}) << ' ' << biggest(vector<string>{\"b\", \"abc\"}) << endl;\n  Box<double> b(2.5); Box<string> s(\"x\"); cout << b.get() * 2 << s.get() + \"y\" << endl;\n  set<int> st = {5, 1, 5, 3}; for (int x : st) cout << x; cout << ' ' << st.size() << endl;\n  priority_queue<int> pq; for (int x : {4, 9, 1}) pq.push(x); while (!pq.empty()) { cout << pq.top(); pq.pop(); } cout << endl;\n  stack<int> sk; sk.push(1); sk.push(2); cout << sk.top() << sk.size() << endl;\n  vector<int> v(5); iota(v.begin(), v.end(), 1); cout << accumulate(v.begin(), v.end(), 0) << ' ' << count_if(v.begin(), v.end(), [](int x) { return x % 2; }) << endl;\n  reverse(v.begin(), v.end()); cout << v[0] << *max_element(v.begin(), v.end()) << (find(v.begin(), v.end(), 3) - v.begin()) << endl;\n}", "9 b\n5xy\n135 3\n941\n22\n15 3\n552\n", false],
  ["예외와 소멸자", "#include <iostream>\n#include <stdexcept>\n#include <string>\nusing namespace std;\nstruct G { string n; G(string s) : n(s) {} ~G() { cout << \"~\" << n << endl; } };\nint divide(int a, int b) { G g(\"div\"); if (b == 0) throw runtime_error(\"zero\"); return a / b; }\nint main() {\n  try { G g(\"try\"); cout << divide(6, 3) << endl; cout << divide(1, 0) << endl; } catch (const exception &e) { cout << \"caught \" << e.what() << endl; }\n  try { throw 42; } catch (int x) { cout << \"int \" << x << endl; }\n  try { try { throw out_of_range(\"in\"); } catch (const logic_error &e) { cout << \"logic \" << e.what() << endl; throw; } } catch (...) { cout << \"rethrown\" << endl; }\n}", "~div\n2\n~div\n~try\ncaught zero\nint 42\nlogic in\nrethrown\n", false],
  ["가상 함수: 생성자 안, 잘라내기(slicing), 참조", "#include <iostream>\nusing namespace std;\nstruct B { B() { hi(); } virtual void hi() { cout << \"B::hi\" << endl; } virtual ~B() { cout << \"~B\" << endl; } void call() { hi(); } };\nstruct D : B { int x = 7; D() { hi(); } void hi() override { cout << \"D::hi \" << x << endl; } ~D() { cout << \"~D\" << endl; } };\nint main() { B *p = new D(); p->call(); delete p; D d; B b = d; b.hi(); B &r = d; r.hi(); }", "B::hi\nD::hi 7\nD::hi 7\n~D\n~B\nB::hi\nD::hi 7\nB::hi\nD::hi 7\n~B\n~D\n~B\n", false],
];
for (const [name, code, want, isC] of REAL) {
  test(`진짜 컴파일러와 같아요: ${name}`, () => {
    if (!isC) return ok(code, want);
    let out = "";
    const r = runC(code, { startTime: 1700000000, onOutput: (t) => (out += t) });
    assert.equal(r.status, "ok", JSON.stringify(r.error));
    assert.equal(out, want);
  });
}

test("람다: 캡처하지 않은 바깥 변수를 쓰면 알려 줘요", () => {
  const r = run("#include <iostream>\nint main() { int x = 1; auto f = []() { return x; }; std::cout << f(); }");
  assert.equal(r.status, "error");
  assert.match(r.error.title, /캡처/);
});

// ---------- 객체의 일생: 진짜 g++와 비교 (design/roadmap.md F5) ----------
// 기대 출력과 끝 코드는 g++ 13 -std=c++17 로 실행한 결과예요.
const LIFE = [
  ["객체의 일생: 생성자 인자, 복사, 소멸 순서", "#include <iostream>\n#include <string>\n#include <vector>\nusing namespace std;\nstruct T { string n; T(string s) : n(s) { cout << \"make \" << n << endl; } T(const T &o) : n(o.n + \"'\") { cout << \"copy \" << n << endl; } ~T() { cout << \"bye \" << n << endl; } };\nT make(string s) { T t(s); return t; }\nvoid byval(T t) { cout << \"in \" << t.n << endl; }\nint main() {\n  T a(\"a\"); { T b(\"b\"); } byval(a); T c = make(\"c\"); T d = a;\n  vector<T> v; v.reserve(4); v.push_back(T(\"tmp\"));\n  cout << \"end\" << endl;\n}", "make a\nmake b\nbye b\ncopy a'\nin a'\nbye a'\nmake c\ncopy a'\nmake tmp\ncopy tmp'\nbye tmp\nend\nbye tmp'\nbye a'\nbye c\nbye a\n", 0],
  ["임시 객체: 문장이 끝나면 소멸, const 참조는 수명 연장", "#include <iostream>\n#include <string>\nusing namespace std;\nstruct T { string n; T(string s) : n(s) { cout << \"make \" << n << endl; } T(const T &o) : n(o.n + \"'\") { cout << \"copy \" << n << endl; } ~T() { cout << \"bye \" << n << endl; } T operator+(const T &o) const { return T(n + o.n); } string get() const { return n; } };\nT make(string s) { T t(s); return t; }\nvoid show(const T &t) { cout << \"show \" << t.n << endl; }\nvoid byval(T t) { cout << \"in \" << t.n << endl; }\nint main() {\n  T a(\"a\");\n  cout << T(\"x\").get() << endl;\n  show(T(\"y\"));\n  show(make(\"z\"));\n  byval(T(\"v\"));\n  T s = a + T(\"b\");\n  cout << (a + a).get() << endl;\n  const T &r = make(\"ref\");\n  if (make(\"cond\").n.size() > 2) cout << \"long\" << endl;\n  for (int i = 0; i < 2; i++) show(T(\"loop\"));\n  a = T(\"assign\");\n  cout << \"end\" << endl;\n}\n", "make a\nmake x\nx\nbye x\nmake y\nshow y\nbye y\nmake z\nshow z\nbye z\nmake v\nin v\nbye v\nmake b\nmake ab\nbye b\nmake aa\naa\nbye aa\nmake ref\nmake cond\nbye cond\nlong\nmake loop\nshow loop\nbye loop\nmake loop\nshow loop\nbye loop\nmake assign\nbye assign\nend\nbye ref\nbye ab\nbye assign\n", 0],
  ["vector 안 객체: 용량이 두 배로 늘 때 복사하고 옛것 소멸", "#include <iostream>\n#include <string>\n#include <vector>\nusing namespace std;\nstruct T { string n; T(string s) : n(s) { cout << \"make \" << n << endl; } T(const T &o) : n(o.n + \"'\") { cout << \"copy \" << n << endl; } ~T() { cout << \"bye \" << n << endl; } };\nint main() {\n  vector<T> v;\n  cout << \"-- push a\" << endl; v.push_back(T(\"a\"));\n  cout << \"-- push b\" << endl; T b(\"b\"); v.push_back(b);\n  cout << \"-- push c\" << endl; v.push_back(T(\"c\"));\n  cout << \"-- pop\" << endl; v.pop_back();\n  cout << \"-- reserve\" << endl; v.reserve(10);\n  cout << \"-- emplace\" << endl; v.emplace_back(\"e\");\n  cout << \"-- erase first\" << endl; v.erase(v.begin());\n  cout << \"-- copy vector\" << endl; vector<T> w = v;\n  cout << \"-- clear\" << endl; v.clear();\n  cout << \"-- init list\" << endl; vector<T> z = {T(\"x\"), T(\"y\")};\n  cout << \"-- end \" << v.capacity() << ' ' << w.capacity() << ' ' << z.size() << endl;\n}\n", "-- push a\nmake a\ncopy a'\nbye a\n-- push b\nmake b\ncopy b'\ncopy a''\nbye a'\n-- push c\nmake c\ncopy c'\ncopy a'''\ncopy b''\nbye a''\nbye b'\nbye c\n-- pop\nbye c'\n-- reserve\ncopy a''''\ncopy b'''\nbye a'''\nbye b''\n-- emplace\nmake e\n-- erase first\nbye e\n-- copy vector\ncopy b''''\ncopy e'\n-- clear\nbye b'''\nbye e\n-- init list\nmake x\nmake y\ncopy x'\ncopy y'\nbye y\nbye x\n-- end 10 2 2\nbye x'\nbye y'\nbye b''''\nbye e'\nbye b\n", 0],
  ["vector·map·stack 안 객체: emplace, erase, pop, 값으로 도는 for, 돌려주기", "#include <iostream>\n#include <string>\n#include <vector>\n#include <map>\nusing namespace std;\nstruct T { string n; T(string s = \"d\") : n(s) { cout << \"make \" << n << endl; } T(const T &o) : n(o.n + \"'\") { cout << \"copy \" << n << endl; } ~T() { cout << \"bye \" << n << endl; } };\nstruct Box { vector<T> items; string name; };\nvector<T> build() { vector<T> r; r.reserve(2); r.emplace_back(\"p\"); r.emplace_back(\"q\"); return r; }\nvoid look(const vector<T> &v) { cout << \"look \" << v.size() << endl; }\nvoid take(vector<T> v) { cout << \"take \" << v.size() << endl; }\nvector<T> g;\nint main() {\n  cout << \"-- v(2)\" << endl; vector<T> a(2);\n  cout << \"-- v(2, x)\" << endl; vector<T> b(2, T(\"x\"));\n  cout << \"-- resize\" << endl; a.resize(3); a.resize(1);\n  cout << \"-- build\" << endl; vector<T> c = build();\n  cout << \"-- look/take\" << endl; look(c); take(c);\n  cout << \"-- for ref\" << endl; for (const T &t : c) cout << t.n << endl;\n  cout << \"-- for val\" << endl; for (T t : c) cout << t.n << endl;\n  cout << \"-- box\" << endl; { Box bx; bx.items.emplace_back(\"in\"); bx.name = \"box\"; }\n  cout << \"-- insert\" << endl; c.insert(c.begin(), T(\"i\"));\n  cout << \"-- global\" << endl; g.emplace_back(\"gl\");\n  cout << \"-- map\" << endl; { map<int, T> m; m.emplace(2, \"two\"); m.emplace(1, \"one\"); cout << \"map made\" << endl; }\n  cout << \"-- end\" << endl;\n}\n", "-- v(2)\nmake d\nmake d\n-- v(2, x)\nmake x\ncopy x'\ncopy x'\nbye x\n-- resize\nmake d\ncopy d'\ncopy d'\nbye d\nbye d\nbye d'\nbye d\n-- build\nmake p\nmake q\n-- look/take\nlook 2\ncopy p'\ncopy q'\ntake 2\nbye p'\nbye q'\n-- for ref\np\nq\n-- for val\ncopy p'\np'\nbye p'\ncopy q'\nq'\nbye q'\n-- box\nmake in\nbye in\n-- insert\nmake i\ncopy i'\ncopy p'\ncopy q'\nbye p\nbye q\nbye i\n-- global\nmake gl\n-- map\nmake two\nmake one\nmap made\nbye two\nbye one\n-- end\nbye i'\nbye p'\nbye q'\nbye x'\nbye x'\nbye d'\nbye gl\n", 0],
  ["전역, static 지역, 멤버, 배열, new[], 예외로 빠져나갈 때", "#include <iostream>\n#include <string>\n#include <vector>\n#include <stdexcept>\nusing namespace std;\nstruct T { string n; T(string s = \"d\") : n(s) { cout << \"make \" << n << endl; } T(const T &o) : n(o.n + \"'\") { cout << \"copy \" << n << endl; } ~T() { cout << \"bye \" << n << endl; } };\nstruct Pair { T a; T b; Pair() : b(\"pb\"), a(\"pa\") { cout << \"pair\" << endl; } ~Pair() { cout << \"~pair\" << endl; } };\nT global(\"global\");\nT &once() { static T s(\"static\"); return s; }\nvoid boom() { T x(\"x\"); throw runtime_error(\"boom\"); }\nint main() {\n  cout << \"main\" << endl;\n  { Pair p; }\n  T arr[2] = {T(\"a0\"), T(\"a1\")};\n  T *h = new T[2]; delete[] h;\n  once(); once();\n  try { T y(\"y\"); boom(); } catch (const exception &e) { cout << e.what() << endl; }\n  vector<T> v; v.emplace_back(\"v0\");\n  try { v.at(5); } catch (const out_of_range &) { cout << \"range\" << endl; }\n  cout << \"end\" << endl;\n}\n", "make global\nmain\nmake pa\nmake pb\npair\n~pair\nbye pb\nbye pa\nmake a0\nmake a1\nmake d\nmake d\nbye d\nbye d\nmake static\nmake y\nmake x\nbye x\nbye y\nboom\nmake v0\nrange\nend\nbye v0\nbye a1\nbye a0\nbye static\nbye global\n", 0],
  ["static 지역 변수는 처음 왔을 때 한 번, exit()에도 소멸자", "#include <iostream>\n#include <cstdlib>\n#include <string>\nusing namespace std;\nstruct T { string n; T(string s) : n(s) { cout << \"make \" << n << endl; } ~T() { cout << \"bye \" << n << endl; } };\nT g(\"g\");\nint counter() { static int c = 0; return ++c; }\nint start(int x) { static int first = x * 10; return first; }\nvoid f() { static T s(\"s\"); T loc(\"loc\"); exit(3); }\nint main() {\n  counter(); counter(); cout << counter() << endl;\n  cout << start(1) << \" \" << start(2) << endl;\n  for (int i = 0; i < 2; i++) { static T once(\"loop\"); }\n  f();\n}\n", "make g\n3\n10 10\nmake loop\nmake s\nmake loc\nbye s\nbye loop\nbye g\n", 3],
  ["atexit 함수와 static 객체 소멸 순서", "#include <iostream>\n#include <cstdlib>\n#include <string>\nusing namespace std;\nstruct T { string n; T(string s) : n(s) { cout << \"make \" << n << endl; } ~T() { cout << \"bye \" << n << endl; } };\nT g(\"g\");\nvoid last() { cout << \"atexit\" << endl; }\nint main() { atexit(last); static T s(\"s\"); cout << \"main\" << endl; return 0; }\n", "make g\nmake s\nmain\nbye s\natexit\nbye g\n", 0],
];
for (const [name, code, want, exitCode] of LIFE) {
  test(`진짜 컴파일러와 같아요: ${name}`, () => {
    let out = "";
    const r = runC(code, { dialect: "cpp", startTime: 1700000000, onOutput: (t) => (out += t) });
    assert.ok(r.status === "ok" || r.status === "exit", JSON.stringify(r.error));
    assert.equal(out, want);
    assert.equal(r.exitCode, exitCode);
  });
}

// ---------- 변환기가 쓰는 C++ 모양 (design/roadmap.md F3) ----------
test("C++의 true/false는 bool이라서 f(bool)을 골라요", () => {
  ok(`#include <iostream>
#include <string>
using namespace std;
string f(int x) { return "int"; }
string f(bool b) { return "bool"; }
int main() { cout << f(true) << f(1) << f([&]() { return false; }()) << endl; }`, "boolintbool\n");
});

test("vector, set에 범위를 통째로 넣기 (insert(위치, 처음, 끝))", () => {
  ok(`#include <iostream>
#include <vector>
#include <set>
#include <string>
using namespace std;
int main() {
  vector<int> a = {1, 2}, b = {3, 4};
  a.insert(a.end(), b.begin(), b.end());
  a.insert(a.begin() + 1, b.begin(), b.begin() + 1);
  for (int x : a) cout << x;
  set<string> s = {"b"}; vector<string> w = {"c", "a"};
  s.insert(w.begin(), w.end());
  for (auto &x : s) cout << x;
  cout << endl;
}`, "13234abc\n");
});

test("string의 find_first_of, find_first_not_of, find_last_of, find_last_not_of", () => {
  ok(`#include <iostream>
#include <string>
using namespace std;
int main() {
  string s = "  12.5kg ";
  cout << s.find_first_not_of(" ") << s.find_first_of(".") << s.find_last_of("0123456789") << s.find_last_not_of(" ") << endl;
  cout << (s.find_first_of("xyz") == string::npos) << endl;
}`, "2457\n1\n");
});

test("함수 템플릿을 미리 알려 두고 아래에서 만들기, 람다마다 따로 만드는 템플릿", () => {
  ok(`#include <iostream>
#include <vector>
#include <string>
using namespace std;
template <typename T> string show(const vector<T> &v);
template <typename T> string show(const T &x) { return to_string(x); }
template <typename T> string show(const vector<T> &v) { string o = "["; for (const T &x : v) o += show(x) + ";"; return o + "]"; }
template <typename R, typename T, typename F> vector<R> mapv(const vector<T> &v, F f) { vector<R> out; for (const T &x : v) out.push_back(f(x)); return out; }
int main() {
  vector<vector<int>> m = {{1, 2}, {3}};
  cout << show(m) << endl;
  vector<int> a = mapv<int>(vector<int>{1, 2}, [&](int x) { return x * 10; });
  vector<string> b = mapv<string>(vector<int>{1, 2}, [&](int x) { return to_string(x) + "!"; });
  cout << a[1] << b[1] << endl;
}`, "[[1;2;];[3;];]\n202!\n");
  const r = run("template <typename T> T f(T x);\nint main() { return f(1); }");
  assert.equal(r.status, "error");
  assert.match(r.error.title, /몸통/);
});
