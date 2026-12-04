"""파이썬 코드를 C++ 코드로 바꿔요 (파이브릿지 변환기).

파이썬의 구문 트리(ast)를 읽고, 값의 타입을 짐작한 뒤 C++ 코드를 만들어요.
파이썬과 C++이 다르게 동작하는 곳(음수의 //와 %, 실수 출력, 리스트 출력 …)은
작은 도우미 함수(py_로 시작)를 함께 넣어서 실행 결과가 같게 해요.

    convert(source) -> {"ok": bool, "code": C++ 코드, "notes": [안내...]}

보통 파이썬에서도 그대로 돌아가서 테스트할 수 있어요.
"""

import ast
import json

# ---------- 타입 ----------
INT = ("int",)
FLOAT = ("float",)
STR = ("str",)
BOOL = ("bool",)
NONE = ("none",)
UNKNOWN = ("unknown",)


def list_of(t):
    return ("list", t)


def dict_of(k, v):
    return ("dict", k, v)


def set_of(t):
    return ("set", t)


def is_num(t):
    return t in (INT, FLOAT, BOOL)


def known(t):
    if t is None or t == UNKNOWN:
        return False
    if t[0] in ("list", "set"):
        return known(t[1])
    if t[0] == "dict":
        return known(t[1]) and known(t[2])
    return True


def merge(a, b):
    """두 타입 중 더 많이 아는 쪽 (int와 float가 섞이면 float)."""
    if a is None or a == UNKNOWN:
        return b
    if b is None or b == UNKNOWN:
        return a
    if a == b:
        return a
    if {a, b} <= {INT, FLOAT, BOOL}:
        return FLOAT if FLOAT in (a, b) else INT
    if a[0] == b[0] == "list" or a[0] == b[0] == "set":
        return (a[0], merge(a[1], b[1]))
    if a[0] == b[0] == "dict":
        return dict_of(merge(a[1], b[1]), merge(a[2], b[2]))
    return a


def cpp_type(t):
    if t == INT:
        return "int"
    if t == FLOAT:
        return "double"
    if t == STR:
        return "string"
    if t == BOOL:
        return "bool"
    if t == NONE:
        return "void"
    if t[0] == "list":
        return f"vector<{cpp_type(t[1])}>"
    if t[0] == "set":
        return f"set<{cpp_type(t[1])}>"
    if t[0] == "dict":
        return f"map<{cpp_type(t[1])}, {cpp_type(t[2])}>"
    return "int"


def default_value(t):
    if t == INT:
        return "0"
    if t == FLOAT:
        return "0.0"
    if t == BOOL:
        return "false"
    if t == STR:
        return '""'
    return None  # 컨테이너는 비어 있는 채로 시작해요


CPP_RESERVED = {
    "int", "double", "float", "char", "bool", "long", "short", "void", "auto", "class", "struct", "union", "enum",
    "new", "delete", "this", "template", "typename", "namespace", "using", "public", "private", "protected",
    "virtual", "operator", "friend", "switch", "case", "default", "goto", "do", "const", "static", "extern",
    "signed", "unsigned", "sizeof", "typedef", "volatile", "register", "inline", "explicit", "throw", "catch",
    "try", "string", "vector", "map", "set", "cout", "cin", "endl", "main", "std", "max", "min", "swap", "sort",
    "count", "find", "reverse", "input", "abs", "pow", "sqrt", "floor", "ceil", "round", "exp", "log", "and",
    "or", "not", "xor", "bitand", "bitor", "compl", "true", "false", "nullptr", "printf", "scanf", "rand", "time",
}


def cname(name):
    return f"{name}_" if name in CPP_RESERVED else name


# ---------- 도우미 함수들 (C++) ----------
HELPERS = {
    "py_input": ("", """// 파이썬의 input(): 질문을 보여 주고 한 줄을 읽어요
string input(const string &prompt = "") {
    cout << prompt;
    string line;
    getline(cin, line);
    return line;
}"""),
    "py_str": ("", """// 파이썬처럼 값을 글자로 바꿔요 (실수는 2.0, 0.1처럼 가장 짧게)
string py_str(int x) { return to_string(x); }
string py_str(long long x) { return to_string(x); }
string py_str(bool b) { return b ? "True" : "False"; }
string py_str(const string &s) { return s; }
string py_str(const char *s) { return string(s); }
string py_str(double x) {
    if (x != x) return "nan";
    if (x > 1.7976931348623157e308) return "inf";
    if (x < -1.7976931348623157e308) return "-inf";
    if (x == 0) return 1 / x < 0 ? "-0.0" : "0.0";
    char buf[64];
    for (int p = 0; p <= 16; p++) {
        string f = "%." + to_string(p) + "e";
        snprintf(buf, sizeof buf, f.c_str(), x);
        if (strtod(buf, nullptr) == x) break;
    }
    string s = buf;
    string sign = "";
    if (s[0] == '-') { sign = "-"; s = s.substr(1); }
    size_t e = s.find('e');
    int ex = stoi(s.substr(e + 1));
    string digits = "";
    for (char c : s.substr(0, e)) if (c != '.') digits += c;
    if (ex >= -4 && ex < 16) {
        if (ex < 0) return sign + "0." + string(-ex - 1, '0') + digits;
        while ((int)digits.size() <= ex) digits += '0';
        string frac = digits.substr(ex + 1);
        return sign + digits.substr(0, ex + 1) + "." + (frac == "" ? "0" : frac);
    }
    string m = digits.substr(0, 1);
    if (digits.size() > 1) m += "." + digits.substr(1);
    string es = to_string(ex < 0 ? -ex : ex);
    if (es.size() < 2) es = "0" + es;
    return sign + m + "e" + (ex < 0 ? "-" : "+") + es;
}
string py_repr(int x) { return to_string(x); }
string py_repr(double x) { return py_str(x); }
string py_repr(bool b) { return b ? "True" : "False"; }
string py_repr(const string &s) { return "'" + s + "'"; }
template <typename T> string py_repr(const vector<T> &v) { return py_str(v); }
template <typename T> string py_str(const vector<T> &v) {
    string out = "[";
    for (int i = 0; i < (int)v.size(); i++) {
        if (i > 0) out += ", ";
        out += py_repr(v[i]);
    }
    return out + "]";
}
template <typename K, typename V> string py_str(const map<K, V> &m) {
    string out = "{";
    bool first = true;
    for (const auto &[k, v] : m) {
        if (!first) out += ", ";
        first = false;
        out += py_repr(k) + ": " + py_repr(v);
    }
    return out + "}";
}
template <typename T> string py_str(const set<T> &s) {
    if (s.empty()) return "set()";
    string out = "{";
    bool first = true;
    for (const auto &x : s) {
        if (!first) out += ", ";
        first = false;
        out += py_repr(x);
    }
    return out + "}";
}"""),
    "py_floordiv": ("", """// 파이썬의 //: 음수일 때도 '더 작은 쪽'으로 내려요 (C++의 /는 0 쪽으로 버려요)
int py_floordiv(int a, int b) {
    int q = a / b;
    if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
    return q;
}"""),
    "py_mod": ("", """// 파이썬의 %: 나머지의 부호가 나누는 수를 따라가요 (C++의 %와 음수에서 달라요)
int py_mod(int a, int b) {
    int r = a % b;
    if (r != 0 && ((r < 0) != (b < 0))) r += b;
    return r;
}"""),
    "py_fmod": ("", """double py_fmod(double a, double b) {
    double r = fmod(a, b);
    if (r != 0 && ((r < 0) != (b < 0))) r += b;
    return r;
}"""),
    "py_pow": ("", """// 정수의 거듭제곱 (a ** b)
int py_pow(int a, int b) {
    int r = 1;
    for (int i = 0; i < b; i++) r *= a;
    return r;
}"""),
    "py_round": ("", """// 파이썬의 round(): 딱 절반이면 짝수 쪽으로 (round(2.5) == 2)
int py_round(double x) {
    double f = floor(x);
    double d = x - f;
    if (d > 0.5 || (d == 0.5 && fmod(f, 2) != 0)) f += 1;
    return (int)f;
}
double py_round(double x, int n) {
    double p = pow(10, n);
    double y = x * p;
    double f = floor(y);
    double d = y - f;
    if (d > 0.5 || (d == 0.5 && fmod(f, 2) != 0)) f += 1;
    return f / p;
}"""),
    "py_fixed": ("", """// f"{x:.2f}" 처럼 소수점 아래 자릿수를 정해서 글자로
string py_fixed(double x, int digits) {
    char buf[64];
    string f = "%." + to_string(digits) + "f";
    snprintf(buf, sizeof buf, f.c_str(), x);
    return buf;
}"""),
    "py_repeat": ("", """// "ab" * 3 → "ababab"
string py_repeat(const string &s, int n) {
    string out = "";
    for (int i = 0; i < n; i++) out += s;
    return out;
}"""),
    "py_slice": ("", """// 파이썬의 슬라이스 a[start:stop] (음수 번호도 돼요)
int py_index_fix(int i, int n) {
    if (i < 0) i += n;
    if (i < 0) i = 0;
    if (i > n) i = n;
    return i;
}
string py_slice(const string &s, int a, int b) {
    int n = s.size();
    a = py_index_fix(a, n);
    b = py_index_fix(b, n);
    return a < b ? s.substr(a, b - a) : "";
}
template <typename T> vector<T> py_slice(const vector<T> &v, int a, int b) {
    int n = v.size();
    a = py_index_fix(a, n);
    b = py_index_fix(b, n);
    vector<T> out;
    for (int i = a; i < b; i++) out.push_back(v[i]);
    return out;
}"""),
    "py_contains": ("", """// x in 리스트
template <typename T> bool py_contains(const vector<T> &v, const T &x) {
    return find(v.begin(), v.end(), x) != v.end();
}"""),
    "py_pop": ("", """// 리스트.pop(): 마지막 것을 꺼내서 돌려줘요
template <typename T> T py_pop(vector<T> &v) {
    T x = v.back();
    v.pop_back();
    return x;
}
template <typename T> T py_pop(vector<T> &v, int i) {
    if (i < 0) i += v.size();
    T x = v[i];
    v.erase(v.begin() + i);
    return x;
}"""),
    "py_remove": ("", """// 리스트.remove(x): 처음 나온 x를 지워요
template <typename T> void py_remove(vector<T> &v, const T &x) {
    auto it = find(v.begin(), v.end(), x);
    if (it != v.end()) v.erase(it);
}"""),
    "py_index": ("", """// 리스트.index(x)
template <typename T> int py_index(const vector<T> &v, const T &x) {
    return find(v.begin(), v.end(), x) - v.begin();
}"""),
    "py_sorted": ("", """// sorted(리스트): 정렬한 새 리스트
template <typename T> vector<T> py_sorted(vector<T> v, bool rev = false) {
    sort(v.begin(), v.end());
    if (rev) reverse(v.begin(), v.end());
    return v;
}"""),
    "py_upper": ("", """string py_upper(string s) {
    for (char &c : s) c = toupper(c);
    return s;
}
string py_lower(string s) {
    for (char &c : s) c = tolower(c);
    return s;
}"""),
    "py_strip": ("", """// 앞뒤 공백 지우기
string py_strip(const string &s) {
    int a = 0, b = s.size();
    while (a < b && isspace(s[a])) a++;
    while (b > a && isspace(s[b - 1])) b--;
    return s.substr(a, b - a);
}"""),
    "py_split": ("", """// 글자.split(): 공백으로 나누기 / split(sep): sep으로 나누기
vector<string> py_split(const string &s) {
    vector<string> out;
    string cur = "";
    for (char c : s) {
        if (isspace(c)) {
            if (cur != "") out.push_back(cur);
            cur = "";
        } else cur += c;
    }
    if (cur != "") out.push_back(cur);
    return out;
}
vector<string> py_split(const string &s, const string &sep) {
    vector<string> out;
    size_t start = 0, pos;
    while ((pos = s.find(sep, start)) != string::npos) {
        out.push_back(s.substr(start, pos - start));
        start = pos + sep.size();
    }
    out.push_back(s.substr(start));
    return out;
}"""),
    "py_join": ("", """// sep.join(리스트)
string py_join(const string &sep, const vector<string> &v) {
    string out = "";
    for (int i = 0; i < (int)v.size(); i++) {
        if (i > 0) out += sep;
        out += v[i];
    }
    return out;
}"""),
    "py_replace": ("", """// 글자.replace(a, b): 모두 바꾸기
string py_replace(string s, const string &a, const string &b) {
    if (a == "") return s;
    size_t pos = 0;
    while ((pos = s.find(a, pos)) != string::npos) {
        s.replace(pos, a.size(), b);
        pos += b.size();
    }
    return s;
}"""),
    "py_find": ("", """// 글자.find(x): 없으면 -1
int py_find(const string &s, const string &x) {
    size_t p = s.find(x);
    return p == string::npos ? -1 : (int)p;
}"""),
    "py_starts": ("", """bool py_startswith(const string &s, const string &x) { return s.substr(0, x.size()) == x; }
bool py_endswith(const string &s, const string &x) { return s.size() >= x.size() && s.substr(s.size() - x.size()) == x; }"""),
    "py_isdigit": ("", """bool py_isdigit(const string &s) {
    if (s == "") return false;
    for (char c : s) if (!isdigit(c)) return false;
    return true;
}
bool py_isalpha(const string &s) {
    if (s == "") return false;
    for (char c : s) if (!isalpha(c)) return false;
    return true;
}"""),
    "py_count_str": ("", """// 글자.count(x)
int py_count(const string &s, const string &x) {
    if (x == "") return s.size() + 1;
    int n = 0;
    size_t pos = 0;
    while ((pos = s.find(x, pos)) != string::npos) {
        n++;
        pos += x.size();
    }
    return n;
}"""),
    "py_chars": ("", """// 글자를 하나씩 (파이썬에서 글자 하나도 글자(str)예요)
vector<string> py_chars(const string &s) {
    vector<string> out;
    for (char c : s) out.push_back(string(1, c));
    return out;
}"""),
    "py_randint": ("", """// random.randint(a, b): a부터 b까지 (파이썬과 같은 수가 나오지는 않아요)
int py_randint(int a, int b) {
    static bool ready = false;
    if (!ready) { srand(time(nullptr)); ready = true; }
    return a + rand() % (b - a + 1);
}"""),
    "py_gcd": ("", """int py_gcd(int a, int b) {
    if (a < 0) a = -a;
    if (b < 0) b = -b;
    while (b != 0) { int t = a % b; a = b; b = t; }
    return a;
}"""),
}
HELPER_ORDER = list(HELPERS)

BUILTIN_RESULT = {
    "input": STR, "len": INT, "str": STR, "int": INT, "float": FLOAT, "bool": BOOL, "abs": None, "round": INT,
    "ord": INT, "chr": STR,
}


class Unsupported(Exception):
    pass


class FuncInfo:
    def __init__(self, node):
        self.node = node
        self.name = node.name
        self.params = [a.arg for a in node.args.args]
        self.param_types = [None] * len(self.params)
        self.defaults = node.args.defaults
        self.ret = None
        self.locals = {}
        for i, a in enumerate(node.args.args):
            if a.annotation is not None:
                self.param_types[i] = annotation_type(a.annotation)
        if node.returns is not None:
            self.ret = annotation_type(node.returns)


def annotation_type(a):
    if isinstance(a, ast.Name):
        return {"int": INT, "float": FLOAT, "str": STR, "bool": BOOL}.get(a.id, UNKNOWN) if a.id != "None" else NONE
    if isinstance(a, ast.Constant) and a.value is None:
        return NONE
    if isinstance(a, ast.Subscript) and isinstance(a.value, ast.Name):
        inner = a.slice
        if a.value.id in ("list", "List"):
            return list_of(annotation_type(inner))
        if a.value.id in ("set", "Set"):
            return set_of(annotation_type(inner))
        if a.value.id in ("dict", "Dict") and isinstance(inner, ast.Tuple) and len(inner.elts) == 2:
            return dict_of(annotation_type(inner.elts[0]), annotation_type(inner.elts[1]))
    return UNKNOWN


def names_in(node):
    return {n.id for n in ast.walk(node) if isinstance(n, ast.Name)}


def assigned_names(stmts):
    """이 문장들 안에서 값을 넣는 이름들 (함수 정의 안쪽은 빼요)."""
    out = []

    def target(t):
        if isinstance(t, ast.Name):
            if t.id not in out:
                out.append(t.id)
        elif isinstance(t, (ast.Tuple, ast.List)):
            for e in t.elts:
                target(e)

    def walk(ss):
        for s in ss:
            if isinstance(s, (ast.FunctionDef, ast.ClassDef)):
                continue
            if isinstance(s, ast.Assign):
                for t in s.targets:
                    target(t)
            elif isinstance(s, (ast.AugAssign, ast.AnnAssign)):
                target(s.target)
            elif isinstance(s, ast.For):
                target(s.target)
            for field in ("body", "orelse", "finalbody"):
                walk(getattr(s, field, []) or [])
            for h in getattr(s, "handlers", []) or []:
                walk(h.body)
    walk(stmts)
    return out


class Converter:
    def __init__(self, source):
        self.source = source
        self.lines = source.splitlines()
        self.notes = []
        self.helpers = set()
        self.includes = {"iostream", "string", "vector"}
        self.funcs = {}
        self.globals = {}  # 함수 안에서도 쓰는 모듈 변수: 이름 → 타입
        self.tmp = 0

    # ---------- 안내 ----------
    def note(self, node, text):
        line = getattr(node, "lineno", None)
        msg = f"{line}번째 줄: {text}" if line else text
        if msg not in self.notes:
            self.notes.append(msg)

    def unsupported(self, node, what):
        self.note(node, f"{what}은(는) 아직 C++로 바꾸지 못해요")
        raise Unsupported(what)

    def need(self, helper):
        self.helpers.add(helper)
        if helper in ("py_str", "py_round", "py_fmod", "py_fixed"):
            self.includes.add("cmath")
            self.includes.add("cstdio")
            self.includes.add("cstdlib")
        if helper in ("py_contains", "py_remove", "py_index", "py_sorted"):
            self.includes.add("algorithm")
        if helper == "py_str":
            self.includes.update({"map", "set"})
        if helper == "py_randint":
            self.includes.update({"cstdlib", "ctime"})
        if helper in ("py_upper", "py_strip", "py_split", "py_isdigit"):
            self.includes.add("cctype")

    # ---------- 타입 짐작 ----------
    def type_of(self, e, env):
        if isinstance(e, ast.Constant):
            v = e.value
            if isinstance(v, bool):
                return BOOL
            if isinstance(v, int):
                return INT
            if isinstance(v, float):
                return FLOAT
            if isinstance(v, str):
                return STR
            if v is None:
                return NONE
            return UNKNOWN
        if isinstance(e, ast.JoinedStr):
            return STR
        if isinstance(e, ast.Name):
            if e.id in env:
                return env[e.id]
            if e.id in self.globals:
                return self.globals[e.id]
            if e.id in ("True", "False"):
                return BOOL
            return UNKNOWN
        if isinstance(e, ast.BinOp):
            a = self.type_of(e.left, env)
            b = self.type_of(e.right, env)
            if isinstance(e.op, ast.Div):
                return FLOAT
            if isinstance(e.op, ast.Add) and a == STR:
                return STR
            if isinstance(e.op, ast.Mult) and STR in (a, b):
                return STR
            if isinstance(e.op, ast.Mult) and a and a[0] == "list":
                return a
            if isinstance(e.op, ast.Add) and a and a[0] == "list":
                return merge(a, b)
            if a == FLOAT or b == FLOAT:
                return FLOAT
            if is_num(a) and is_num(b):
                return INT
            return merge(a, b)
        if isinstance(e, ast.UnaryOp):
            if isinstance(e.op, ast.Not):
                return BOOL
            t = self.type_of(e.operand, env)
            return INT if t == BOOL else t
        if isinstance(e, (ast.BoolOp, ast.Compare)):
            if isinstance(e, ast.BoolOp):
                ts = [self.type_of(v, env) for v in e.values]
                if all(t == BOOL for t in ts):
                    return BOOL
                return BOOL
            return BOOL
        if isinstance(e, ast.IfExp):
            return merge(self.type_of(e.body, env), self.type_of(e.orelse, env))
        if isinstance(e, ast.List):
            t = UNKNOWN
            for x in e.elts:
                t = merge(t, self.type_of(x, env))
            return list_of(t)
        if isinstance(e, ast.Set):
            t = UNKNOWN
            for x in e.elts:
                t = merge(t, self.type_of(x, env))
            return set_of(t)
        if isinstance(e, ast.Dict):
            k = v = UNKNOWN
            for kk, vv in zip(e.keys, e.values):
                if kk is not None:
                    k = merge(k, self.type_of(kk, env))
                v = merge(v, self.type_of(vv, env))
            return dict_of(k, v)
        if isinstance(e, ast.ListComp):
            inner = dict(env)
            for g in e.generators:
                self.bind_for_target(g.target, self.iter_elem_type(g.iter, inner), inner)
            return list_of(self.type_of(e.elt, inner))
        if isinstance(e, ast.Subscript):
            base = self.type_of(e.value, env)
            if isinstance(e.slice, ast.Slice):
                return base
            if base == STR:
                return STR
            if base and base[0] == "list":
                return base[1]
            if base and base[0] == "dict":
                return base[2]
            return UNKNOWN
        if isinstance(e, ast.Call):
            return self.call_type(e, env)
        if isinstance(e, ast.Attribute):
            if isinstance(e.value, ast.Name) and e.value.id == "math":
                return FLOAT
            return UNKNOWN
        return UNKNOWN

    def call_type(self, e, env):
        f = e.func
        if isinstance(f, ast.Name):
            n = f.id
            if n in self.funcs:
                return self.funcs[n].ret or UNKNOWN
            if n == "abs" and e.args:
                return self.type_of(e.args[0], env)
            if n in ("min", "max"):
                if len(e.args) == 1:
                    t = self.type_of(e.args[0], env)
                    return t[1] if t and t[0] in ("list", "set") else UNKNOWN
                t = UNKNOWN
                for a in e.args:
                    t = merge(t, self.type_of(a, env))
                return t
            if n == "sum" and e.args:
                t = self.type_of(e.args[0], env)
                return t[1] if t and t[0] == "list" else INT
            if n == "sorted" and e.args:
                t = self.type_of(e.args[0], env)
                return list_of(t[1]) if t and t[0] in ("list", "set") else t
            if n == "round":
                return INT if len(e.args) == 1 else FLOAT
            if n == "list" and e.args:
                t = self.type_of(e.args[0], env)
                if t == STR:
                    return list_of(STR)
                return list_of(t[1]) if t and t[0] in ("list", "set") else UNKNOWN
            if n == "list":
                return list_of(UNKNOWN)
            if n == "set" and e.args:
                t = self.type_of(e.args[0], env)
                return set_of(t[1]) if t and t[0] in ("list", "set") else UNKNOWN
            if n == "set":
                return set_of(UNKNOWN)
            if n == "dict":
                return dict_of(UNKNOWN, UNKNOWN)
            return BUILTIN_RESULT.get(n) or UNKNOWN
        if isinstance(f, ast.Attribute):
            obj = self.type_of(f.value, env)
            m = f.attr
            if isinstance(f.value, ast.Name) and f.value.id == "math":
                return INT if m in ("floor", "ceil", "gcd", "factorial") else FLOAT
            if isinstance(f.value, ast.Name) and f.value.id == "random":
                return INT if m == "randint" else UNKNOWN
            if obj == STR:
                if m in ("upper", "lower", "strip", "replace", "lstrip", "rstrip", "capitalize", "title", "join"):
                    return STR
                if m == "split":
                    return list_of(STR)
                if m in ("find", "count", "index"):
                    return INT
                if m in ("startswith", "endswith", "isdigit", "isalpha"):
                    return BOOL
            if isinstance(f.value, ast.Constant) and isinstance(f.value.value, str) and m == "join":
                return STR
            if obj and obj[0] == "list":
                if m == "pop":
                    return obj[1]
                if m in ("index", "count"):
                    return INT
                if m == "copy":
                    return obj
            if obj and obj[0] == "dict":
                if m == "get":
                    return obj[2]
                if m == "pop":
                    return obj[2]
        return UNKNOWN

    def iter_elem_type(self, it, env):
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "range":
            return INT
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "enumerate" and it.args:
            return ("tuple", INT, self.iter_elem_type(it.args[0], env))
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "zip":
            return ("tuple",) + tuple(self.iter_elem_type(a, env) for a in it.args)
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Attribute) and it.func.attr in ("items", "keys", "values"):
            t = self.type_of(it.func.value, env)
            if t and t[0] == "dict":
                return {"items": ("tuple", t[1], t[2]), "keys": t[1], "values": t[2]}[it.func.attr]
        t = self.type_of(it, env)
        if t == STR:
            return STR
        if t and t[0] in ("list", "set"):
            return t[1]
        if t and t[0] == "dict":
            return t[1]
        return UNKNOWN

    def bind_for_target(self, target, t, env):
        if isinstance(target, ast.Name):
            env[target.id] = merge(env.get(target.id), t)
        elif isinstance(target, (ast.Tuple, ast.List)) and t and t[0] == "tuple":
            for x, tt in zip(target.elts, t[1:]):
                self.bind_for_target(x, tt, env)

    def infer_block(self, stmts, env, fn):
        for s in stmts:
            self.infer_stmt(s, env, fn)

    def infer_stmt(self, s, env, fn):
        if isinstance(s, ast.Assign):
            t = self.type_of(s.value, env)
            for tg in s.targets:
                self.infer_target(tg, s.value, t, env)
        elif isinstance(s, ast.AnnAssign) and isinstance(s.target, ast.Name):
            t = annotation_type(s.annotation)
            env[s.target.id] = merge(env.get(s.target.id), t if known(t) else self.type_of(s.value, env) if s.value else t)
        elif isinstance(s, ast.AugAssign):
            if isinstance(s.target, ast.Name):
                cur = env.get(s.target.id, self.globals.get(s.target.id))
                rt = self.type_of(s.value, env)
                if isinstance(s.op, ast.Div):
                    rt = FLOAT
                if cur and cur[0] == "list" and rt and rt[0] == "list":
                    env[s.target.id] = merge(cur, rt)
                elif cur in (INT, BOOL) and rt == FLOAT:
                    env[s.target.id] = FLOAT
        elif isinstance(s, ast.For):
            self.bind_for_target(s.target, self.iter_elem_type(s.iter, env), env)
            self.infer_block(s.body, env, fn)
            self.infer_block(s.orelse, env, fn)
        elif isinstance(s, (ast.While, ast.If)):
            self.infer_block(s.body, env, fn)
            self.infer_block(s.orelse, env, fn)
        elif isinstance(s, ast.Try):
            self.infer_block(s.body, env, fn)
            for h in s.handlers:
                self.infer_block(h.body, env, fn)
        elif isinstance(s, ast.Return) and fn is not None:
            fn.ret = merge(fn.ret, self.type_of(s.value, env) if s.value is not None else NONE)
        # 리스트에 append 같은 것으로 원소 타입 알아내기
        for node in ast.walk(s) if not isinstance(s, (ast.For, ast.While, ast.If, ast.Try)) else []:
            self.infer_effects(node, env)
        if isinstance(s, (ast.For, ast.While, ast.If)):
            self.infer_effects_shallow(s, env)
        # 사용자 함수를 부르는 곳에서 매개변수 타입 알아내기
        for node in ast.walk(s):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in self.funcs:
                f = self.funcs[node.func.id]
                for i, a in enumerate(node.args[:len(f.params)]):
                    f.param_types[i] = merge(f.param_types[i], self.type_of(a, env))

    def infer_effects_shallow(self, s, env):
        test = getattr(s, "test", None) or getattr(s, "iter", None)
        if test is not None:
            for node in ast.walk(test):
                self.infer_effects(node, env)

    def infer_effects(self, node, env):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name):
            name = node.func.value.id
            cur = env.get(name, self.globals.get(name))
            if cur and cur[0] == "list" and node.func.attr in ("append", "insert") and node.args:
                val = node.args[-1]
                target = env if name in env else self.globals
                target[name] = list_of(merge(cur[1], self.type_of(val, env)))
            if cur and cur[0] == "set" and node.func.attr == "add" and node.args:
                target = env if name in env else self.globals
                target[name] = set_of(merge(cur[1], self.type_of(node.args[0], env)))
            if cur and cur[0] == "list" and node.func.attr == "extend" and node.args:
                target = env if name in env else self.globals
                target[name] = merge(cur, self.type_of(node.args[0], env))

    def infer_target(self, tg, value, t, env):
        if isinstance(tg, ast.Name):
            env[tg.id] = merge(env.get(tg.id), t)
        elif isinstance(tg, (ast.Tuple, ast.List)) and isinstance(value, (ast.Tuple, ast.List)):
            for x, v in zip(tg.elts, value.elts):
                self.infer_target(x, v, self.type_of(v, env), env)
        elif isinstance(tg, ast.Subscript) and isinstance(tg.value, ast.Name):
            name = tg.value.id
            cur = env.get(name, self.globals.get(name))
            if cur and cur[0] == "dict":
                target = env if name in env else self.globals
                target[name] = dict_of(merge(cur[1], self.type_of(tg.slice, env)), merge(cur[2], t))
            elif cur and cur[0] == "list":
                target = env if name in env else self.globals
                target[name] = list_of(merge(cur[1], t))

    # ---------- 변환 시작 ----------
    def run(self):
        try:
            tree = ast.parse(self.source)
        except SyntaxError as e:
            return {"ok": False, "code": "", "notes": [f"{e.lineno}번째 줄: 파이썬 문법이 맞지 않아서 바꿀 수 없어요 ({e.msg})"]}
        main_stmts = []
        for s in tree.body:
            if isinstance(s, ast.FunctionDef):
                self.funcs[s.name] = FuncInfo(s)
            elif (isinstance(s, ast.If) and isinstance(s.test, ast.Compare) and isinstance(s.test.left, ast.Name)
                  and s.test.left.id == "__name__"):
                main_stmts.extend(s.body)
            elif isinstance(s, (ast.Import, ast.ImportFrom)):
                self.handle_import(s)
            elif isinstance(s, ast.ClassDef):
                self.note(s, "클래스(class)는 아직 C++로 바꾸지 못해요")
            else:
                main_stmts.append(s)
        self.main_stmts = main_stmts
        # 함수 안에서 쓰는 모듈 변수는 C++의 전역 변수가 돼요
        module_names = set(assigned_names(main_stmts))
        used_in_funcs = set()
        for f in self.funcs.values():
            local = set(assigned_names(f.node.body)) | set(f.params)
            declared_global = {n for s in ast.walk(f.node) if isinstance(s, ast.Global) for n in s.names}
            used_in_funcs |= (names_in(f.node) - local) | declared_global
        self.global_names = [n for n in assigned_names(main_stmts) if n in used_in_funcs and n in module_names]
        # 타입 짐작: 여러 번 돌면서 점점 더 알아내요
        main_env = {}
        for _ in range(6):
            main_env = {}
            for n in self.global_names:
                main_env[n] = self.globals.get(n)
            self.infer_block(main_stmts, main_env, None)
            for n in self.global_names:
                self.globals[n] = merge(self.globals.get(n), main_env.get(n))
            for f in self.funcs.values():
                env = {p: t for p, t in zip(f.params, f.param_types) if t}
                for i, d in enumerate(f.defaults):
                    idx = len(f.params) - len(f.defaults) + i
                    f.param_types[idx] = merge(f.param_types[idx], self.type_of(d, {}))
                    env[f.params[idx]] = f.param_types[idx]
                self.infer_block(f.node.body, env, f)
                f.locals = env
        self.main_env = main_env
        for f in self.funcs.values():
            if f.ret is None:
                f.ret = NONE
        # C++ 코드 만들기
        parts = []
        try:
            func_code = [self.emit_function(f) for f in self.funcs.values()]
            main_code = self.emit_main(main_stmts)
        except Unsupported:
            return {"ok": False, "code": "", "notes": self.notes}
        globals_code = []
        for n in self.global_names:
            t = self.globals.get(n) or UNKNOWN
            if not known(t):
                self.note(None, f"전역 변수 '{n}'의 타입을 알 수 없어서 int로 두었어요")
                t = INT
            dv = default_value(t)
            globals_code.append(f"{cpp_type(t)} {cname(n)}{(' = ' + dv) if dv else ''};")
        if self.helpers & {"py_contains", "py_remove", "py_index", "py_sorted"}:
            self.includes.add("algorithm")
        head = "\n".join(f"#include <{h}>" for h in sorted(self.includes))
        helper_code = [HELPERS[h][1] for h in HELPER_ORDER if h in self.helpers]
        banner = "// 파이브릿지가 파이썬 코드를 C++로 바꿨어요."
        if helper_code:
            banner += "\n// 내 코드는 아래 '여기부터 내 코드' 부분에 있어요. 그 위는 파이썬처럼 동작하게 돕는 함수들이에요."
        parts.append(banner + "\n" + head)
        parts.append("using namespace std;")
        if helper_code:
            parts.append("// ---- 파이썬과 똑같이 동작하게 도와주는 함수들 ----\n" + "\n\n".join(helper_code))
        mine = []
        if globals_code:
            mine.append("// 함수 안에서도 쓰는 변수 (전역 변수)\n" + "\n".join(globals_code))
        mine.extend(func_code)
        if helper_code:
            first = mine[0] if mine else ""
            marker = "// ======== 여기부터 내 코드 ========"
            if mine:
                mine[0] = marker + "\n\n" + first
        parts.extend(mine)
        if helper_code and not mine:
            main_code = "// ======== 여기부터 내 코드 ========\n\n" + main_code
        parts.append(main_code)
        return {"ok": True, "code": "\n\n".join(parts) + "\n", "notes": self.notes}

    def handle_import(self, s):
        names = [a.name for a in s.names] if isinstance(s, ast.Import) else [s.module]
        for n in names:
            if n == "math":
                self.includes.add("cmath")
            elif n == "random":
                self.need("py_randint")
                self.note(s, "random은 C++의 rand()로 바꿨어요. 파이썬과 같은 수가 나오지는 않아요")
            else:
                self.note(s, f"모듈 {n}은(는) 아직 C++로 바꾸지 못해요")

    # ---------- 함수 ----------
    def emit_function(self, f):
        self.cur = f
        self.env = dict(f.locals)
        params = []
        for i, (p, t) in enumerate(zip(f.params, f.param_types)):
            if not known(t):
                self.note(f.node, f"함수 {f.name}의 매개변수 {p}의 타입을 알 수 없어서 int로 두었어요 (타입 힌트 {p}: int 처럼 적어 주면 좋아요)")
                t = INT
                f.param_types[i] = t
            self.env[p] = t
            pt = cpp_type(t)
            if t[0] in ("list", "dict", "set") or t == STR:
                pt = f"const {pt} &" if not self.mutated(f, p) else f"{pt} &"
            default = ""
            di = i - (len(f.params) - len(f.defaults))
            if di >= 0:
                default = " = " + self.expr(f.defaults[di], t)[0]
            params.append(f"{pt}{'' if pt.endswith('&') else ' '}{cname(p)}{default}")
        ret = f.ret if known(f.ret) else (NONE if f.ret in (None, NONE) else INT)
        if not known(f.ret) and f.ret not in (None, NONE):
            self.note(f.node, f"함수 {f.name}가 돌려주는 값의 타입을 알 수 없어서 int로 두었어요")
        self.ret_type = ret
        declared = set(f.params)
        body = self.block(f.node.body, 1, declared, hoist=True)
        sig = f"{cpp_type(ret)} {cname(f.name)}({', '.join(params)})"
        doc = ast.get_docstring(f.node)
        comment = f"// {doc.splitlines()[0]}\n" if doc else ""
        return f"{comment}{sig} {{\n{body}}}"

    def mutated(self, f, name):
        """함수 안에서 이 리스트/딕셔너리를 바꾸나요? (그러면 참조로 받아서 밖에서도 바뀌게 해요)"""
        for node in ast.walk(f.node):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name):
                if node.func.value.id == name and node.func.attr in (
                        "append", "insert", "pop", "remove", "sort", "reverse", "clear", "extend", "add", "update"):
                    return True
            if isinstance(node, (ast.Assign, ast.AugAssign)):
                targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                for t in targets:
                    if isinstance(t, ast.Subscript) and isinstance(t.value, ast.Name) and t.value.id == name:
                        return True
        return False

    def emit_main(self, stmts):
        self.cur = None
        self.env = dict(self.main_env)
        for n in self.global_names:
            self.env.pop(n, None)
        self.ret_type = INT
        declared = set()
        body = self.block(stmts, 1, declared, hoist=True)
        return f"int main() {{\n{body}    return 0;\n}}"

    # ---------- 문장 ----------
    def block(self, stmts, depth, declared, hoist=False):
        out = []
        ind = "    " * depth
        if hoist:
            # 안쪽 블록에서 처음 값을 넣지만 밖에서도 쓰는 변수는 미리 만들어 둬요
            top = set()
            for s in stmts:
                if isinstance(s, ast.Assign):
                    for t in s.targets:
                        if isinstance(t, ast.Name) and t.id not in top:
                            top.add(t.id)
                        if isinstance(t, ast.Name):
                            break
                elif isinstance(s, ast.AnnAssign) and isinstance(s.target, ast.Name):
                    top.add(s.target.id)
            first_top = self.first_assigned_at_top(stmts)
            for name in assigned_names(stmts):
                if name in declared or name in self.global_names_for_scope():
                    continue
                if name in first_top:
                    continue
                if self.only_loop_var(stmts, name):
                    continue
                t = self.env.get(name) or UNKNOWN
                if not known(t):
                    self.note(None, f"변수 '{name}'의 타입을 알 수 없어서 int로 두었어요")
                    t = INT
                    self.env[name] = t
                dv = default_value(t)
                out.append(f"{ind}{cpp_type(t)} {cname(name)}{(' = ' + dv) if dv else ''};")
                declared.add(name)
        for s in stmts:
            try:
                out.append(self.stmt(s, depth, declared))
            except Unsupported:
                src = self.lines[s.lineno - 1].strip() if 0 < s.lineno <= len(self.lines) else ""
                out.append(f"{ind}// [바꾸지 못한 줄] {src}")
        return "".join(x if x.endswith("\n") else x + "\n" for x in out if x)

    def global_names_for_scope(self):
        if self.cur is None:
            return set(self.global_names)
        g = set(self.global_names)
        local = set(assigned_names(self.cur.node.body))
        declared_global = {n for s in ast.walk(self.cur.node) if isinstance(s, ast.Global) for n in s.names}
        return (g - local) | (declared_global & g)

    def first_assigned_at_top(self, stmts):
        """블록 맨 위 줄에서 처음 값을 넣는 이름들 (그 자리에서 바로 만들어요)."""
        seen_inner = set()
        top = set()
        for s in stmts:
            if isinstance(s, (ast.Assign, ast.AnnAssign)):
                targets = s.targets if isinstance(s, ast.Assign) else [s.target]
                for t in targets:
                    for n in ([t] if isinstance(t, ast.Name) else getattr(t, "elts", [])):
                        if isinstance(n, ast.Name) and n.id not in seen_inner and n.id not in top:
                            # 앞에서 이미 읽은 이름이면 안 돼요
                            top.add(n.id)
            else:
                for n in assigned_names([s]):
                    if n not in top:
                        seen_inner.add(n)
        return top

    def only_loop_var(self, stmts, name):
        """for 문의 변수로만 쓰이면 for 머리에서 만들어요."""
        def walk(node):
            # [x for x in …] 의 x는 따로예요: 리스트 만들기 안쪽은 세지 않아요
            yield node
            for child in ast.iter_child_nodes(node):
                if isinstance(child, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp, ast.Lambda)):
                    continue
                yield from walk(child)
        module = ast.Module(body=stmts, type_ignores=[])
        loops = [s for s in walk(module) if isinstance(s, ast.For) and name in names_in(s.target)]
        if not loops:
            return False
        if name in assigned_names([s for s in stmts if not isinstance(s, ast.For)]):
            return False
        for l in loops:
            if name in assigned_names(l.body):
                return False
        uses = sum(1 for n in walk(module) if isinstance(n, ast.Name) and n.id == name)
        inside = sum(1 for l in loops for n in walk(l) if isinstance(n, ast.Name) and n.id == name)
        return uses <= inside

    def stmt(self, s, depth, declared):
        ind = "    " * depth
        if isinstance(s, ast.Expr):
            if isinstance(s.value, ast.Constant) and isinstance(s.value.value, str):
                text = s.value.value.strip().splitlines()
                return "".join(f"{ind}// {t}\n" for t in text) if text else ""
            if isinstance(s.value, ast.Call) and isinstance(s.value.func, ast.Name) and s.value.func.id == "print":
                return ind + self.print_stmt(s.value)
            return f"{ind}{self.expr(s.value)[0]};"
        if isinstance(s, ast.Assign):
            return self.assign(s, depth, declared)
        if isinstance(s, ast.AnnAssign):
            if s.value is None:
                t = annotation_type(s.annotation)
                declared.add(s.target.id)
                dv = default_value(t)
                return f"{ind}{cpp_type(t)} {cname(s.target.id)}{(' = ' + dv) if dv else ''};"
            return self.assign(ast.Assign(targets=[s.target], value=s.value, lineno=s.lineno), depth, declared)
        if isinstance(s, ast.AugAssign):
            return ind + self.aug_assign(s) + ";"
        if isinstance(s, ast.If):
            return self.if_stmt(s, depth, declared)
        if isinstance(s, ast.While):
            if s.orelse:
                self.unsupported(s, "while … else")
            cond = self.cond(s.test)
            body = self.block(s.body, depth + 1, set(declared))
            return f"{ind}while ({cond}) {{\n{body}{ind}}}"
        if isinstance(s, ast.For):
            return self.for_stmt(s, depth, declared)
        if isinstance(s, ast.Break):
            return f"{ind}break;"
        if isinstance(s, ast.Continue):
            return f"{ind}continue;"
        if isinstance(s, ast.Pass):
            return f"{ind}// (pass: 아무것도 하지 않아요)"
        if isinstance(s, ast.Return):
            if s.value is None:
                return f"{ind}return;" if self.cur is not None else f"{ind}return 0;"
            return f"{ind}return {self.expr(s.value, self.ret_type)[0]};"
        if isinstance(s, ast.Global):
            return ""
        if isinstance(s, (ast.Import, ast.ImportFrom)):
            self.handle_import(s)
            return ""
        if isinstance(s, ast.Try):
            return self.try_stmt(s, depth, declared)
        if isinstance(s, ast.FunctionDef):
            self.unsupported(s, "함수 안의 함수")
        if isinstance(s, ast.ClassDef):
            self.unsupported(s, "클래스(class)")
        self.unsupported(s, type(s).__name__)

    def declare(self, name, t, value_code, declared, ind):
        if name in declared or name in self.global_names_for_scope():
            return f"{ind}{cname(name)} = {value_code};"
        declared.add(name)
        if not known(t):
            self.note(None, f"변수 '{name}'의 타입을 알 수 없어서 int로 두었어요")
            t = INT
        self.env[name] = t
        prefix = cpp_type(t) + "{"
        if value_code.startswith(prefix) and value_code.endswith("}"):
            value_code = value_code[len(cpp_type(t)):]  # vector<int> a = {1, 2, 3};
        if value_code == "{}" and t[0] in ("list", "dict", "set"):
            return f"{ind}{cpp_type(t)} {cname(name)};"
        return f"{ind}{cpp_type(t)} {cname(name)} = {value_code};"

    def assign(self, s, depth, declared):
        ind = "    " * depth
        out = []
        for tg in s.targets:
            if isinstance(tg, ast.Name):
                t = self.env.get(tg.id) or self.globals.get(tg.id) or self.type_of(s.value, self.env)
                vt = self.type_of(s.value, self.env)
                if known(t) and known(vt) and t != vt and not (is_num(t) and is_num(vt)) and t[0] == vt[0] == "list" is False:
                    self.note(s, f"변수 '{tg.id}'에 다른 종류의 값을 넣어요. C++에서는 변수의 타입이 바뀌지 않아요")
                out.append(self.declare(tg.id, t, self.expr(s.value, t)[0], declared, ind))
            elif isinstance(tg, (ast.Tuple, ast.List)):
                if not isinstance(s.value, (ast.Tuple, ast.List)) or len(s.value.elts) != len(tg.elts):
                    self.unsupported(s, "이런 모양의 나눠 넣기(a, b = …)")
                pairs = list(zip(tg.elts, s.value.elts))
                if (len(pairs) == 2 and all(isinstance(x, ast.Name) for x, _ in pairs)
                        and isinstance(pairs[0][1], ast.Name) and isinstance(pairs[1][1], ast.Name)
                        and pairs[0][0].id == pairs[1][1].id and pairs[1][0].id == pairs[0][1].id):
                    out.append(f"{ind}swap({cname(pairs[0][0].id)}, {cname(pairs[1][0].id)});")
                    continue
                temps = []
                for x, v in pairs:
                    self.tmp += 1
                    tn = f"tmp{self.tmp}"
                    vt = self.type_of(v, self.env)
                    temps.append((x, tn, vt))
                    out.append(f"{ind}{cpp_type(vt) if known(vt) else 'auto'} {tn} = {self.expr(v, vt)[0]};")
                for x, tn, vt in temps:
                    if isinstance(x, ast.Name):
                        out.append(self.declare(x.id, self.env.get(x.id) or vt, tn, declared, ind))
                    else:
                        out.append(f"{ind}{self.expr(x)[0]} = {tn};")
            elif isinstance(tg, ast.Subscript):
                base_t = self.type_of(tg.value, self.env)
                target = self.subscript(tg, store=True)
                vt = base_t[2] if base_t and base_t[0] == "dict" else base_t[1] if base_t and base_t[0] == "list" else None
                out.append(f"{ind}{target} = {self.expr(s.value, vt)[0]};")
            else:
                self.unsupported(s, "이런 곳에 값 넣기")
        return "\n".join(out)

    def aug_assign(self, s):
        tg = s.target
        if isinstance(tg, ast.Name):
            name = cname(tg.id)
            t = self.env.get(tg.id) or self.globals.get(tg.id) or UNKNOWN
        elif isinstance(tg, ast.Subscript):
            name = self.subscript(tg, store=True)
            t = self.type_of(tg, self.env)
        else:
            self.unsupported(s, "이런 곳에 값 넣기")
        rt = self.type_of(s.value, self.env)
        val = self.expr(s.value, t)[0]
        op = s.op
        if t and t[0] == "list" and isinstance(op, ast.Add):
            return f"{name}.insert({name}.end(), {self.expr_paren(s.value, 15)}.begin(), {self.expr_paren(s.value, 15)}.end())"
        if t == STR and isinstance(op, ast.Mult):
            self.need("py_repeat")
            return f"{name} = py_repeat({name}, {val})"
        if isinstance(op, ast.FloorDiv) and t == INT and rt == INT:
            self.need("py_floordiv")
            return f"{name} = py_floordiv({name}, {val})"
        if isinstance(op, ast.Mod) and t == INT and rt == INT:
            self.need("py_mod")
            return f"{name} = py_mod({name}, {val})"
        if isinstance(op, ast.Pow):
            if t == INT and rt == INT:
                self.need("py_pow")
                return f"{name} = py_pow({name}, {val})"
            self.includes.add("cmath")
            return f"{name} = pow({name}, {val})"
        if isinstance(op, ast.Div) and t == INT:
            self.note(s, f"정수 변수 {name}를 /= 로 나누면 파이썬에서는 실수가 돼요. C++에서는 정수로 남아요")
        ops = {ast.Add: "+=", ast.Sub: "-=", ast.Mult: "*=", ast.Div: "/=", ast.Mod: "%=", ast.BitAnd: "&=",
               ast.BitOr: "|=", ast.BitXor: "^=", ast.LShift: "<<=", ast.RShift: ">>=", ast.FloorDiv: "/="}
        return f"{name} {ops[type(op)]} {val}"

    def if_stmt(self, s, depth, declared, is_elif=False):
        ind = "    " * depth
        cond = self.cond(s.test)
        body = self.block(s.body, depth + 1, set(declared))
        out = f"{'' if is_elif else ind}if ({cond}) {{\n{body}{ind}}}"
        if s.orelse:
            if len(s.orelse) == 1 and isinstance(s.orelse[0], ast.If):
                out += " else " + self.if_stmt(s.orelse[0], depth, declared, True)
            else:
                out += f" else {{\n{self.block(s.orelse, depth + 1, set(declared))}{ind}}}"
        return out

    def for_stmt(self, s, depth, declared):
        ind = "    " * depth
        if s.orelse:
            self.unsupported(s, "for … else")
        it = s.iter
        inner = set(declared)

        def loop_var(name, t):
            if name in declared or name in self.global_names_for_scope():
                return cname(name), False
            inner.add(name)
            self.env[name] = t
            return cname(name), True

        if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "range" and isinstance(s.target, ast.Name):
            args = it.args
            if len(args) == 1:
                a, b, step = "0", self.expr(args[0], INT)[0], None
            elif len(args) in (2, 3):
                a, b = self.expr(args[0], INT)[0], self.expr(args[1], INT)[0]
                step = args[2] if len(args) == 3 else None
            else:
                self.unsupported(s, "이런 range")
            name, fresh = loop_var(s.target.id, INT)
            decl = f"int {name}" if fresh else name
            body = self.block(s.body, depth + 1, inner)
            if step is None:
                return f"{ind}for ({decl} = {a}; {name} < {b}; {name}++) {{\n{body}{ind}}}"
            st = self.const_int(step)
            if st is None:
                self.unsupported(s, "숫자가 아닌 range의 간격")
            cmp = "<" if st > 0 else ">"
            inc = f"{name}++" if st == 1 else f"{name}--" if st == -1 else f"{name} += {st}" if st > 0 else f"{name} -= {-st}"
            return f"{ind}for ({decl} = {a}; {name} {cmp} {b}; {inc}) {{\n{body}{ind}}}"
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "enumerate":
            if not (isinstance(s.target, ast.Tuple) and len(s.target.elts) == 2 and all(isinstance(e, ast.Name) for e in s.target.elts)):
                self.unsupported(s, "이런 enumerate")
            seq_t = self.type_of(it.args[0], self.env)
            seq = self.expr_paren(it.args[0], 15)
            start = self.expr(it.args[1], INT)[0] if len(it.args) > 1 else "0"
            elem = STR if seq_t == STR else seq_t[1] if seq_t and seq_t[0] == "list" else UNKNOWN
            i_name, _ = loop_var(s.target.elts[0].id, INT)
            x_name, _ = loop_var(s.target.elts[1].id, elem)
            self.tmp += 1
            k = f"k{self.tmp}"
            item = f"string(1, {seq}[{k}])" if elem == STR and seq_t == STR else f"{seq}[{k}]"
            body = self.block(s.body, depth + 2, inner)
            return (f"{ind}for (int {k} = 0; {k} < (int){seq}.size(); {k}++) {{\n"
                    f"{ind}    int {i_name} = {k} + {start};\n"
                    f"{ind}    {cpp_type(elem)} {x_name} = {item};\n{self.reindent(body, -1)}{ind}}}")
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Attribute) and it.func.attr in ("items", "keys", "values"):
            dt = self.type_of(it.func.value, self.env)
            d = self.expr_paren(it.func.value, 15)
            if it.func.attr == "items" and isinstance(s.target, ast.Tuple) and len(s.target.elts) == 2:
                kn, _ = loop_var(s.target.elts[0].id, dt[1])
                vn, _ = loop_var(s.target.elts[1].id, dt[2])
                body = self.block(s.body, depth + 1, inner)
                return f"{ind}for (const auto &[{kn}, {vn}] : {d}) {{\n{body}{ind}}}"
            if isinstance(s.target, ast.Name):
                n, _ = loop_var(s.target.id, dt[1] if it.func.attr == "keys" else dt[2])
                self.tmp += 1
                other = f"v{self.tmp}"
                pair = f"[{n}, {other}]" if it.func.attr == "keys" else f"[{other}, {n}]"
                body = self.block(s.body, depth + 1, inner)
                return f"{ind}for (const auto &{pair} : {d}) {{\n{body}{ind}}}"
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "zip":
            if not (isinstance(s.target, ast.Tuple) and len(s.target.elts) == len(it.args)):
                self.unsupported(s, "이런 zip")
            self.tmp += 1
            k = f"k{self.tmp}"
            seqs = [self.expr_paren(a, 15) for a in it.args]
            size = seqs[0] + ".size()"
            for q in seqs[1:]:
                size = f"min({size}, {q}.size())"
            lines = [f"{ind}for (int {k} = 0; {k} < (int)({size}); {k}++) {{"]
            for tgt, a, q in zip(s.target.elts, it.args, seqs):
                et = self.iter_elem_type(a, self.env)
                n, _ = loop_var(tgt.id, et)
                lines.append(f"{ind}    {cpp_type(et)} {n} = {q}[{k}];")
            body = self.block(s.body, depth + 1, inner)
            return "\n".join(lines) + "\n" + body + f"{ind}}}"
        if not isinstance(s.target, ast.Name):
            self.unsupported(s, "이런 for 문")
        t = self.type_of(it, self.env)
        et = self.iter_elem_type(it, self.env)
        name, fresh = loop_var(s.target.id, et)
        body = self.block(s.body, depth + 1, inner)
        if t == STR:
            self.need("py_chars")
            return f"{ind}for (string {name} : py_chars({self.expr(it)[0]})) {{\n{body}{ind}}}"
        if t and t[0] == "dict":
            self.tmp += 1
            return f"{ind}for (const auto &[{name}, v{self.tmp}] : {self.expr(it)[0]}) {{\n{body}{ind}}}"
        if not known(et):
            self.unsupported(s, "무엇을 돌지 알 수 없는 for 문")
        if not fresh:
            # 반복이 끝난 뒤에도 쓰는 변수: 하나씩 꺼내서 그 변수에 넣어요
            self.tmp += 1
            item = f"item{self.tmp}"
            return f"{ind}for ({cpp_type(et)} {item} : {self.expr(it)[0]}) {{\n{ind}    {name} = {item};\n{body}{ind}}}"
        return f"{ind}for ({cpp_type(et)} {name} : {self.expr(it)[0]}) {{\n{body}{ind}}}"

    def reindent(self, text, delta):
        if delta >= 0:
            return text
        return "".join(line[4 * -delta:] if line.startswith("    " * -delta) else line for line in text.splitlines(True))

    def try_stmt(self, s, depth, declared):
        ind = "    " * depth
        self.includes.add("stdexcept")
        body = self.block(s.body, depth + 1, set(declared))
        out = f"{ind}try {{\n{body}{ind}}}"
        for h in s.handlers:
            hb = self.block(h.body, depth + 1, set(declared))
            name = h.type.id if isinstance(h.type, ast.Name) else None
            if h.type is None or name in ("Exception", "BaseException"):
                catch = "const exception &e" if h.name else "..."
            elif name == "ValueError":
                catch = "const invalid_argument &e"
            elif name in ("IndexError", "KeyError"):
                catch = "const out_of_range &e"
            else:
                self.note(h, f"except {name}은(는) C++에서 같은 예외가 없어서 catch (...)로 바꿨어요")
                catch = "..."
            out += f" catch ({catch}) {{\n{hb}{ind}}}"
        if s.orelse or s.finalbody:
            self.unsupported(s, "try의 else/finally")
        return out

    def const_int(self, e):
        if isinstance(e, ast.Constant) and isinstance(e.value, int):
            return e.value
        if isinstance(e, ast.UnaryOp) and isinstance(e.op, ast.USub) and isinstance(e.operand, ast.Constant):
            return -e.operand.value
        return None

    def print_stmt(self, call):
        sep = " "
        end = "\\n"
        for kw in call.keywords:
            if kw.arg == "sep" and isinstance(kw.value, ast.Constant):
                sep = self.cstr_body(kw.value.value)
            elif kw.arg == "end" and isinstance(kw.value, ast.Constant):
                end = self.cstr_body(kw.value.value)
            else:
                self.unsupported(call, f"print의 {kw.arg}=")
        if any(isinstance(a, ast.Starred) for a in call.args):
            self.unsupported(call, "print(*리스트)")
        parts = [self.out_expr(a) for a in call.args]
        pieces = []
        for i, p in enumerate(parts):
            if i > 0 and sep:
                pieces.append(f'"{sep}"')
            pieces.append(p)
        if end == "\\n":
            pieces.append("endl")
        elif end:
            pieces.append(f'"{end}"')
        if not pieces:
            return "cout;"
        # 붙어 있는 글자 조각은 하나로: "점수" << " " → "점수 "
        merged = []
        for p in pieces:
            if merged and p.startswith('"') and merged[-1].startswith('"') and self.is_literal(p) and self.is_literal(merged[-1]):
                merged[-1] = merged[-1][:-1] + p[1:]
            else:
                merged.append(p)
        return "cout << " + " << ".join(merged) + ";"

    def is_literal(self, code):
        if len(code) < 2 or not (code.startswith('"') and code.endswith('"')):
            return False
        body = code[1:-1]
        i = 0
        while i < len(body):
            if body[i] == "\\":
                i += 2
                continue
            if body[i] == '"':
                return False
            i += 1
        return True

    def out_expr(self, e):
        """cout으로 내보낼 모양 (실수, 참/거짓, 리스트는 파이썬처럼)."""
        t = self.type_of(e, self.env)
        if t in (FLOAT, BOOL) or (t and t[0] in ("list", "dict", "set")):
            self.need("py_str")
            return f"py_str({self.expr(e, t)[0]})"
        return self.expr_paren(e, 11)

    # ---------- 식 ----------
    def cond(self, e):
        """조건 자리: 리스트/글자는 비어 있지 않으면 참."""
        t = self.type_of(e, self.env)
        if t == STR or (t and t[0] in ("list", "dict", "set")):
            return f"!{self.expr_paren(e, 15)}.empty()"
        return self.expr(e, BOOL)[0]

    def cstr_body(self, s):
        return json.dumps(s, ensure_ascii=False)[1:-1].replace("\\u0000", "\\0")

    def strlit(self, s):
        return '"' + self.cstr_body(s) + '"'

    def expr_paren(self, e, need, want=None):
        code, prec = self.expr(e, want)
        return f"({code})" if prec < need else code

    def to_str(self, e):
        """값을 글자(string)로 (f-string, str())."""
        t = self.type_of(e, self.env)
        if t == STR:
            return self.expr(e, STR)[0]
        if t == INT:
            return f"to_string({self.expr(e)[0]})"
        self.need("py_str")
        return f"py_str({self.expr(e)[0]})"

    def expr(self, e, want=None):
        """C++ 식과 우선순위(클수록 단단해요)를 돌려줘요."""
        if isinstance(e, ast.Constant):
            v = e.value
            if isinstance(v, bool):
                return ("true" if v else "false"), 17
            if isinstance(v, int):
                return str(v), 17
            if isinstance(v, float):
                r = repr(v)
                if r in ("inf", "-inf", "nan"):
                    self.includes.add("cmath")
                    return {"inf": "INFINITY", "-inf": "-INFINITY", "nan": "NAN"}[r], 17
                return r, 17
            if isinstance(v, str):
                return self.strlit(v), 17
            if v is None:
                self.unsupported(e, "None 값")
        if isinstance(e, ast.Name):
            if e.id in ("True", "False"):
                return ("true" if e.id == "True" else "false"), 17
            return cname(e.id), 17
        if isinstance(e, ast.JoinedStr):
            return self.fstring(e), 12
        if isinstance(e, ast.BinOp):
            return self.binop(e)
        if isinstance(e, ast.UnaryOp):
            if isinstance(e.op, ast.Not):
                return "!" + self.cond_paren(e.operand), 15
            op = {ast.USub: "-", ast.UAdd: "+", ast.Invert: "~"}[type(e.op)]
            return op + self.expr_paren(e.operand, 15), 15
        if isinstance(e, ast.BoolOp):
            op = " && " if isinstance(e.op, ast.And) else " || "
            prec = 5 if isinstance(e.op, ast.And) else 4
            return op.join(self.cond_paren(v, prec + 1) for v in e.values), prec
        if isinstance(e, ast.Compare):
            return self.compare(e)
        if isinstance(e, ast.IfExp):
            t = want or self.type_of(e, self.env)
            return f"{self.cond_paren(e.test, 4)} ? {self.expr_paren(e.body, 4, t)} : {self.expr_paren(e.orelse, 4, t)}", 3
        if isinstance(e, ast.Call):
            return self.call(e, want)
        if isinstance(e, ast.Subscript):
            return self.subscript(e), 16
        if isinstance(e, ast.List):
            t = self.type_of(e, self.env)
            if want and want[0] == "list" and known(want):
                t = want
            if not known(t):
                if not e.elts:
                    return "{}", 17
                self.unsupported(e, "원소 타입을 알 수 없는 리스트")
            return f"{cpp_type(t)}{{{', '.join(self.expr(x, t[1])[0] for x in e.elts)}}}", 16
        if isinstance(e, ast.Set):
            t = want if want and want[0] == "set" and known(want) else self.type_of(e, self.env)
            self.includes.add("set")
            return f"{cpp_type(t)}{{{', '.join(self.expr(x, t[1])[0] for x in e.elts)}}}", 16
        if isinstance(e, ast.Dict):
            t = want if want and want[0] == "dict" and known(want) else self.type_of(e, self.env)
            self.includes.add("map")
            if not e.keys:
                return "{}", 17
            items = ", ".join(f"{{{self.expr(k, t[1])[0]}, {self.expr(v, t[2])[0]}}}" for k, v in zip(e.keys, e.values))
            return f"{cpp_type(t)}{{{items}}}", 16
        if isinstance(e, ast.ListComp):
            return self.listcomp(e), 16
        if isinstance(e, ast.Attribute):
            if isinstance(e.value, ast.Name) and e.value.id == "math":
                self.includes.add("cmath")
                if e.attr == "pi":
                    return "M_PI", 17
                if e.attr == "e":
                    return "M_E", 17
                if e.attr == "inf":
                    return "INFINITY", 17
            self.unsupported(e, f".{e.attr}")
        if isinstance(e, ast.Tuple):
            self.unsupported(e, "튜플")
        self.unsupported(e, type(e).__name__)

    def cond_paren(self, e, need=15):
        code = self.cond(e)
        t = self.type_of(e, self.env)
        if t == STR or (t and t[0] in ("list", "dict", "set")):
            return code
        return self.expr_paren(e, need, BOOL)

    def fstring(self, e):
        parts = []
        for v in e.values:
            if isinstance(v, ast.Constant):
                if v.value:
                    parts.append(self.strlit(v.value))
            else:
                spec = v.format_spec
                if spec is not None:
                    fmt = "".join(x.value for x in spec.values if isinstance(x, ast.Constant))
                    if fmt.startswith(".") and fmt.endswith("f") and fmt[1:-1].isdigit():
                        self.need("py_fixed")
                        parts.append(f"py_fixed({self.expr(v.value)[0]}, {fmt[1:-1]})")
                        continue
                    self.unsupported(e, f"f-string의 형식 {{:{fmt}}}")
                if v.conversion != -1:
                    self.unsupported(e, "f-string의 !r 같은 변환")
                parts.append(self.to_str(v.value))
        if not parts:
            return 'string("")'
        if parts[0].startswith('"'):
            parts[0] = f"string({parts[0]})"
        return " + ".join(parts)

    def binop(self, e):
        a = self.type_of(e.left, self.env)
        b = self.type_of(e.right, self.env)
        op = e.op
        if isinstance(op, ast.Add):
            if a == STR or b == STR:
                left = self.expr_paren(e.left, 12, STR)
                if isinstance(e.left, ast.Constant) and isinstance(e.right, ast.Constant):
                    left = f"string({left})"
                return f"{left} + {self.expr_paren(e.right, 13, STR)}", 12
            if a and a[0] == "list":
                self.unsupported(e, "리스트 + 리스트 (새 리스트 만들기)")
            return f"{self.expr_paren(e.left, 12)} + {self.expr_paren(e.right, 13)}", 12
        if isinstance(op, ast.Sub):
            return f"{self.expr_paren(e.left, 12)} - {self.expr_paren(e.right, 13)}", 12
        if isinstance(op, ast.Mult):
            if a == STR or b == STR:
                self.need("py_repeat")
                s, n = (e.left, e.right) if a == STR else (e.right, e.left)
                return f"py_repeat({self.expr(s, STR)[0]}, {self.expr(n)[0]})", 16
            if a and a[0] == "list":
                if isinstance(e.left, ast.List) and len(e.left.elts) == 1:
                    et = a[1] if known(a[1]) else INT
                    return f"vector<{cpp_type(et)}>({self.expr(e.right)[0]}, {self.expr(e.left.elts[0], et)[0]})", 16
                self.unsupported(e, "리스트 * 숫자")
            return f"{self.expr_paren(e.left, 13)} * {self.expr_paren(e.right, 14)}", 13
        if isinstance(op, ast.Div):
            left = self.expr_paren(e.left, 13)
            if a in (INT, BOOL) and b in (INT, BOOL):
                left = f"(double){self.expr_paren(e.left, 15)}"
            return f"{left} / {self.expr_paren(e.right, 14)}", 13
        if isinstance(op, ast.FloorDiv):
            if a in (INT, BOOL) and b in (INT, BOOL):
                self.need("py_floordiv")
                return f"py_floordiv({self.expr(e.left)[0]}, {self.expr(e.right)[0]})", 16
            self.includes.add("cmath")
            return f"floor({self.expr(e.left)[0]} / {self.expr_paren(e.right, 14)})", 16
        if isinstance(op, ast.Mod):
            if a == STR:
                self.unsupported(e, "글자 % 값 (옛날 방식 형식)")
            if a in (INT, BOOL) and b in (INT, BOOL):
                self.need("py_mod")
                return f"py_mod({self.expr(e.left)[0]}, {self.expr(e.right)[0]})", 16
            self.need("py_fmod")
            return f"py_fmod({self.expr(e.left)[0]}, {self.expr(e.right)[0]})", 16
        if isinstance(op, ast.Pow):
            if a == INT and b == INT and not (self.const_int(e.right) is not None and self.const_int(e.right) < 0):
                self.need("py_pow")
                return f"py_pow({self.expr(e.left)[0]}, {self.expr(e.right)[0]})", 16
            self.includes.add("cmath")
            return f"pow({self.expr(e.left)[0]}, {self.expr(e.right)[0]})", 16
        ops = {ast.BitAnd: ("&", 8), ast.BitOr: ("|", 6), ast.BitXor: ("^", 7), ast.LShift: ("<<", 11), ast.RShift: (">>", 11)}
        if type(op) in ops:
            sym, prec = ops[type(op)]
            return f"{self.expr_paren(e.left, prec)} {sym} {self.expr_paren(e.right, prec + 1)}", prec
        self.unsupported(e, "이 계산")

    def compare(self, e):
        parts = []
        left = e.left
        for op, right in zip(e.ops, e.comparators):
            parts.append(self.compare_one(left, op, right))
            left = right
        if len(parts) == 1:
            return parts[0]
        return " && ".join(p if prec > 5 else f"({p})" for p, prec in parts), 5

    def compare_one(self, a, op, b):
        if isinstance(op, (ast.In, ast.NotIn)):
            t = self.type_of(b, self.env)
            neg = isinstance(op, ast.NotIn)
            if t == STR:
                code = f"{self.expr_paren(b, 15)}.find({self.expr(a, STR)[0]}) {'==' if neg else '!='} string::npos"
                return code, 9
            if t and t[0] in ("dict", "set"):
                return f"{self.expr_paren(b, 15)}.count({self.expr(a, t[1])[0]}) {'==' if neg else '>'} 0", 10
            if t and t[0] == "list":
                self.need("py_contains")
                code = f"py_contains({self.expr(b)[0]}, {self.expr(a, t[1])[0]})"
                return (f"!{code}" if neg else code), 15
            self.unsupported(a, "이런 in")
        if isinstance(op, (ast.Is, ast.IsNot)):
            self.unsupported(a, "is 비교")
        sym, prec = {ast.Eq: ("==", 9), ast.NotEq: ("!=", 9), ast.Lt: ("<", 10), ast.LtE: ("<=", 10),
                     ast.Gt: (">", 10), ast.GtE: (">=", 10)}[type(op)]
        ta = self.type_of(a, self.env)
        tb = self.type_of(b, self.env)
        la = self.expr_paren(a, prec + 1)
        rb = self.expr_paren(b, prec + 1)
        if ta == STR and tb == STR and isinstance(a, ast.Constant) and isinstance(b, ast.Constant):
            la = f"string({la})"
        return f"{la} {sym} {rb}", prec

    def subscript(self, e, store=False):
        base_t = self.type_of(e.value, self.env)
        base = self.expr_paren(e.value, 16)
        if isinstance(e.slice, ast.Slice):
            if e.slice.step is not None:
                self.unsupported(e, "간격이 있는 슬라이스 [a:b:c]")
            self.need("py_slice")
            lo = self.expr(e.slice.lower, INT)[0] if e.slice.lower is not None else "0"
            hi = self.expr(e.slice.upper, INT)[0] if e.slice.upper is not None else f"(int){base}.size()"
            return f"py_slice({self.expr(e.value)[0]}, {lo}, {hi})"
        if base_t and base_t[0] == "dict":
            return f"{base}[{self.expr(e.slice, base_t[1])[0]}]"
        k = self.const_int(e.slice)
        if k is not None and k < 0:
            idx = f"{base}.size() - {-k}"
        else:
            idx = self.expr(e.slice, INT)[0]
        if base_t == STR and not store:
            return f"string(1, {base}[{idx}])"
        return f"{base}[{idx}]"

    def listcomp(self, e):
        t = self.type_of(e, self.env)
        if not known(t):
            self.unsupported(e, "원소 타입을 알 수 없는 리스트 만들기")
        saved = dict(self.env)
        loops = []
        for g in e.generators:
            et = self.iter_elem_type(g.iter, self.env)
            if not isinstance(g.target, ast.Name):
                self.unsupported(e, "이런 리스트 만들기")
            self.env[g.target.id] = et
            it = g.iter
            name = cname(g.target.id)
            if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "range":
                args = [self.expr(a, INT)[0] for a in it.args]
                a, b = ("0", args[0]) if len(args) == 1 else (args[0], args[1])
                if len(args) == 3:
                    self.unsupported(e, "간격이 있는 range")
                head = f"for (int {name} = {a}; {name} < {b}; {name}++)"
            elif self.type_of(it, self.env) == STR:
                self.need("py_chars")
                head = f"for (string {name} : py_chars({self.expr(it)[0]}))"
            else:
                head = f"for ({cpp_type(et)} {name} : {self.expr(it)[0]})"
            conds = [self.cond(c) for c in g.ifs]
            loops.append((head, conds))
        body = f"r.push_back({self.expr(e.elt, t[1])[0]});"
        for head, conds in reversed(loops):
            if conds:
                body = f"if ({' && '.join(conds)}) {body}"
            body = f"{head} {body}"
        self.env = saved
        return f"[&]() {{ {cpp_type(t)} r; {body} return r; }}()"

    def call(self, e, want):
        f = e.func
        args = e.args
        if isinstance(f, ast.Name):
            n = f.id
            if n in self.funcs:
                fi = self.funcs[n]
                out = []
                for i, a in enumerate(args):
                    out.append(self.expr(a, fi.param_types[i] if i < len(fi.param_types) else None)[0])
                if e.keywords:
                    self.unsupported(e, "이름을 붙여 넘기는 값(a=1)")
                return f"{cname(n)}({', '.join(out)})", 16
            return self.builtin_call(e, n, args, want)
        if isinstance(f, ast.Attribute):
            return self.method_call(e, f, args)
        self.unsupported(e, "이런 함수 부르기")

    def builtin_call(self, e, n, args, want):
        t0 = self.type_of(args[0], self.env) if args else None
        if n == "input":
            self.need("py_input")
            return f"input({self.expr(args[0], STR)[0] if args else ''})", 16
        if n == "len":
            return f"(int){self.expr_paren(args[0], 15)}.size()", 15
        if n == "int":
            if t0 == STR:
                return f"stoi({self.expr(args[0])[0]})", 16
            if t0 == FLOAT:
                return f"(int){self.expr_paren(args[0], 15)}", 15
            return self.expr(args[0]) if args else ("0", 17)
        if n == "float":
            if t0 == STR:
                return f"stod({self.expr(args[0])[0]})", 16
            return f"(double){self.expr_paren(args[0], 15)}", 15
        if n == "str":
            return self.to_str(args[0]), 16
        if n == "bool":
            return self.cond(args[0]), 15
        if n == "abs":
            if t0 == FLOAT:
                self.includes.add("cmath")
                return f"fabs({self.expr(args[0])[0]})", 16
            self.includes.add("cstdlib")
            return f"abs({self.expr(args[0])[0]})", 16
        if n in ("min", "max"):
            self.includes.add("algorithm")
            if len(args) == 1:
                if not (t0 and t0[0] in ("list", "set")):
                    self.unsupported(e, f"{n}(…)")
                seq = self.expr_paren(args[0], 15)
                return f"*{n}_element({seq}.begin(), {seq}.end())", 15
            t = self.type_of(e, self.env)
            vals = [self.expr(a, t)[0] for a in args]
            if t == FLOAT:
                vals = [v if self.type_of(a, self.env) == FLOAT else f"(double){v}" for a, v in zip(args, vals)]
            code = vals[0]
            for v in vals[1:]:
                code = f"{n}({code}, {v})"
            return code, 16
        if n == "sum":
            self.includes.add("numeric")
            seq = self.expr_paren(args[0], 15)
            zero = "0.0" if t0 and t0[0] == "list" and t0[1] == FLOAT else "0"
            return f"accumulate({seq}.begin(), {seq}.end(), {zero})", 16
        if n == "sorted":
            self.need("py_sorted")
            rev = next((kw.value for kw in e.keywords if kw.arg == "reverse"), None)
            if any(kw.arg != "reverse" for kw in e.keywords):
                self.unsupported(e, "sorted의 key=")
            return f"py_sorted({self.expr(args[0])[0]}{', ' + self.cond(rev) if rev is not None else ''})", 16
        if n == "round":
            self.need("py_round")
            if len(args) == 2:
                return f"py_round({self.expr(args[0])[0]}, {self.expr(args[1])[0]})", 16
            return f"py_round({self.expr(args[0])[0]})", 16
        if n == "ord":
            return f"(int)(unsigned char){self.expr_paren(args[0], 16)}[0]", 15
        if n == "chr":
            return f"string(1, (char){self.expr_paren(args[0], 15)})", 16
        if n == "list" and args:
            if t0 == STR:
                self.need("py_chars")
                return f"py_chars({self.expr(args[0])[0]})", 16
            t = self.type_of(e, self.env)
            seq = self.expr_paren(args[0], 15)
            return f"{cpp_type(t)}({seq}.begin(), {seq}.end())", 16
        if n == "set" and args:
            t = self.type_of(e, self.env)
            self.includes.add("set")
            seq = self.expr_paren(args[0], 15)
            return f"{cpp_type(t)}({seq}.begin(), {seq}.end())", 16
        if n in ("list", "dict", "set") and not args:
            return "{}", 17
        if n == "print":
            self.unsupported(e, "식 안의 print")
        self.unsupported(e, f"{n}()")

    def method_call(self, e, f, args):
        obj = f.value
        m = f.attr
        if isinstance(obj, ast.Name) and obj.id == "math":
            self.includes.add("cmath")
            a = [self.expr(x)[0] for x in args]
            if m in ("sqrt", "sin", "cos", "tan", "log", "log10", "exp", "fabs", "atan", "asin", "acos", "atan2", "hypot", "log2"):
                if m == "log" and len(a) == 2:
                    return f"log({a[0]}) / log({a[1]})", 13
                return f"{m}({', '.join(a)})", 16
            if m in ("floor", "ceil"):
                return f"(int){m}({a[0]})", 15
            if m == "pow":
                return f"pow({a[0]}, {a[1]})", 16
            if m == "gcd":
                self.need("py_gcd")
                return f"py_gcd({a[0]}, {a[1]})", 16
            self.unsupported(e, f"math.{m}")
        if isinstance(obj, ast.Name) and obj.id == "random":
            if m == "randint":
                self.need("py_randint")
                return f"py_randint({self.expr(args[0])[0]}, {self.expr(args[1])[0]})", 16
            self.unsupported(e, f"random.{m}")
        t = self.type_of(obj, self.env)
        o = self.expr_paren(obj, 16)
        a = [self.expr(x)[0] for x in args]
        if isinstance(obj, ast.Constant) and isinstance(obj.value, str) and m == "join":
            self.need("py_join")
            return f"py_join({self.strlit(obj.value)}, {a[0]})", 16
        if t == STR:
            simple = {"upper": "py_upper", "lower": "py_lower", "strip": "py_strip", "isdigit": "py_isdigit",
                      "isalpha": "py_isalpha"}
            if m in simple and not args:
                self.need({"upper": "py_upper", "lower": "py_upper", "strip": "py_strip", "isdigit": "py_isdigit",
                           "isalpha": "py_isdigit"}[m])
                return f"{simple[m]}({o})", 16
            if m == "split":
                self.need("py_split")
                return f"py_split({o}{', ' + self.expr(args[0], STR)[0] if args else ''})", 16
            if m == "join":
                self.need("py_join")
                return f"py_join({o}, {a[0]})", 16
            if m == "replace":
                self.need("py_replace")
                return f"py_replace({o}, {self.expr(args[0], STR)[0]}, {self.expr(args[1], STR)[0]})", 16
            if m == "find":
                self.need("py_find")
                return f"py_find({o}, {self.expr(args[0], STR)[0]})", 16
            if m in ("startswith", "endswith"):
                self.need("py_starts")
                return f"py_{m}({o}, {self.expr(args[0], STR)[0]})", 16
            if m == "count":
                self.need("py_count_str")
                return f"py_count({o}, {self.expr(args[0], STR)[0]})", 16
            self.unsupported(e, f"글자.{m}()")
        if t and t[0] == "list":
            et = t[1]
            if m == "append":
                return f"{o}.push_back({self.expr(args[0], et)[0]})", 16
            if m == "pop":
                self.need("py_pop")
                return f"py_pop({o}{', ' + a[0] if args else ''})", 16
            if m == "insert":
                return f"{o}.insert({o}.begin() + {self.expr_paren(args[0], 13)}, {self.expr(args[1], et)[0]})", 16
            if m == "remove":
                self.need("py_remove")
                return f"py_remove({o}, {self.expr(args[0], et)[0]})", 16
            if m == "index":
                self.need("py_index")
                return f"py_index({o}, {self.expr(args[0], et)[0]})", 16
            if m == "count":
                self.includes.add("algorithm")
                return f"(int)count({o}.begin(), {o}.end(), {self.expr(args[0], et)[0]})", 15
            if m == "sort":
                self.includes.add("algorithm")
                rev = next((kw.value for kw in e.keywords if kw.arg == "reverse"), None)
                if any(kw.arg != "reverse" for kw in e.keywords):
                    self.unsupported(e, "sort의 key=")
                if rev is not None and isinstance(rev, ast.Constant) and rev.value:
                    return f"sort({o}.begin(), {o}.end(), greater<{cpp_type(et)}>())", 16
                return f"sort({o}.begin(), {o}.end())", 16
            if m == "reverse":
                self.includes.add("algorithm")
                return f"reverse({o}.begin(), {o}.end())", 16
            if m == "clear":
                return f"{o}.clear()", 16
            if m == "extend":
                return f"{o}.insert({o}.end(), {a[0]}.begin(), {a[0]}.end())", 16
            if m == "copy":
                return o, 16
            self.unsupported(e, f"리스트.{m}()")
        if t and t[0] == "dict":
            if m == "get":
                k = self.expr(args[0], t[1])[0]
                d = self.expr(args[1], t[2])[0] if len(args) > 1 else default_value(t[2]) or "{}"
                return f"({o}.count({k}) ? {o}.at({k}) : {d})", 16
            if m == "pop":
                self.unsupported(e, "딕셔너리.pop()")
            if m == "clear":
                return f"{o}.clear()", 16
            self.unsupported(e, f"딕셔너리.{m}()")
        if t and t[0] == "set":
            if m == "add":
                return f"{o}.insert({self.expr(args[0], t[1])[0]})", 16
            if m in ("remove", "discard"):
                return f"{o}.erase({self.expr(args[0], t[1])[0]})", 16
            self.unsupported(e, f"집합.{m}()")
        self.unsupported(e, f".{m}()")


def convert(source):
    """파이썬 코드를 C++ 코드로 바꿔요. 결과는 {"ok", "code", "notes"}."""
    return Converter(source).run()


def convert_json(source):
    return json.dumps(convert(source), ensure_ascii=False)
