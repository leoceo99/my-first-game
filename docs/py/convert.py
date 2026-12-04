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
EXC = ("exc",)  # except … as e 의 e
UNKNOWN = ("unknown",)


def list_of(t):
    return ("list", t)


def dict_of(k, v):
    return ("dict", k, v)


def set_of(t):
    return ("set", t)


def obj_of(name):
    return ("obj", name)


def is_obj(t):
    return bool(t) and t[0] == "obj"


# 클래스 정보 (변환할 때마다 다시 채워요): 이름 → 부모 이름, 포인터로 다룰 클래스들
_class_bases = {}
_ptr_classes = set()


def is_ptr_obj(t):
    return is_obj(t) and t[1] in _ptr_classes


def ancestors(name):
    out = []
    while name:
        out.append(name)
        name = _class_bases.get(name)
    return out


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
    if a[0] == b[0] == "obj":
        # 서로 다른 클래스: 둘의 공통 부모 클래스
        mine = ancestors(a[1])
        for n in ancestors(b[1]):
            if n in mine:
                return obj_of(n)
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
    if t[0] == "obj":
        return f"{t[1]} *" if t[1] in _ptr_classes else t[1]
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
    if is_ptr_obj(t):
        return "nullptr"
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
    "py_sum": ("", """// sum(…), min(…), max(…): 바로 만든 리스트에도 쓸 수 있게
template <typename T> T py_sum(const vector<T> &v) {
    T s = T();
    for (const T &x : v) s += x;
    return s;
}
template <typename T> T py_min(const vector<T> &v) { return *min_element(v.begin(), v.end()); }
template <typename T> T py_max(const vector<T> &v) { return *max_element(v.begin(), v.end()); }"""),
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
    def __init__(self, node, cls=None, static=False):
        self.node = node
        self.name = node.name
        self.cls = cls  # 메서드면 그 클래스
        self.static = static  # @staticmethod
        self.prop = False  # @property
        args = node.args.args[1:] if cls is not None and not static else node.args.args  # 메서드의 첫 매개변수 self는 빼요
        self.self_name = node.args.args[0].arg if cls is not None and node.args.args and not static else None
        self.params = [a.arg for a in args]
        self.param_types = [None] * len(self.params)
        self.defaults = node.args.defaults
        self.ret = None
        self.locals = {}
        self.is_const = False
        for i, a in enumerate(args):
            if a.annotation is not None:
                self.param_types[i] = annotation_type(a.annotation)
        if node.returns is not None:
            self.ret = annotation_type(node.returns)


class ClassInfo:
    """파이썬 클래스 하나: 속성(필드), 메서드, 부모 클래스."""

    def __init__(self, node, conv):
        self.node = node
        self.name = node.name
        self.base = None
        if node.bases:
            b = node.bases[0]
            if isinstance(b, ast.Name) and b.id != "object":
                self.base = b.id
            if len(node.bases) > 1:
                conv.note(node, "여러 부모 클래스(다중 상속)는 첫 번째 부모만 바꿨어요")
        self.fields = {}  # 이름 → 타입 (처음 나온 순서)
        self.methods = {}
        self.class_attrs = []
        self.subclasses = []
        for st in node.body:
            if isinstance(st, ast.FunctionDef):
                decos = [d.id if isinstance(d, ast.Name) else ast.unparse(d) for d in st.decorator_list]
                if st.name in self.methods and decos:
                    conv.note(st, f"{decos[0]} 메서드 {st.name}는 C++로 바꾸지 못했어요 (속성 값 바꾸기는 메서드로 만들어 주세요)")
                    continue
                if any(d not in ("staticmethod", "property") for d in decos):
                    conv.note(st, f"@{decos[0]} 는 아직 C++로 바꾸지 못해서 보통 메서드로 바꿨어요")
                info = FuncInfo(st, self, static="staticmethod" in decos)
                info.prop = "property" in decos
                self.methods[st.name] = info
            elif isinstance(st, ast.Assign) and len(st.targets) == 1 and isinstance(st.targets[0], ast.Name):
                self.class_attrs.append((st.targets[0].id, st.value))
            elif isinstance(st, ast.Pass) or (isinstance(st, ast.Expr) and isinstance(st.value, ast.Constant)):
                continue
            else:
                conv.note(st, "클래스 안의 이런 문장은 바꾸지 못했어요")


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
        self.classes = {}
        self.cur_class = None
        self.cur = None
        self.env = {}
        self.ret_type = NONE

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
        if helper in ("py_contains", "py_remove", "py_index", "py_sorted", "py_sum"):
            self.includes.add("algorithm")
        if helper == "py_str":
            self.includes.update({"map", "set"})
        if helper == "py_randint":
            self.includes.update({"cstdlib", "ctime"})
        if helper in ("py_upper", "py_strip", "py_split", "py_isdigit"):
            self.includes.add("cctype")

    # ---------- 클래스 도우미 ----------
    def find_field(self, cname_, attr):
        c = self.classes.get(cname_)
        while c:
            if attr in c.fields:
                return c.fields[attr], c
            c = self.classes.get(c.base)
        return None, None

    def find_method(self, cname_, name):
        c = self.classes.get(cname_)
        while c:
            if name in c.methods:
                return c.methods[name]
            c = self.classes.get(c.base)
        return None

    def class_attr(self, cname_, attr):
        c = self.classes.get(cname_)
        while c:
            for n, v in c.class_attrs:
                if n == attr:
                    return c, v
            c = self.classes.get(c.base)
        return None, None

    def ctor_of(self, cname_):
        return self.find_method(cname_, "__init__")

    def is_self(self, e):
        return (isinstance(e, ast.Name) and self.cur is not None and self.cur.cls is not None and self.cur.self_name is not None
                and e.id == self.cur.self_name)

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
            if is_obj(a):
                dunder = {ast.Add: "__add__", ast.Sub: "__sub__", ast.Mult: "__mul__"}.get(type(e.op))
                meth = self.find_method(a[1], dunder) if dunder else None
                return (meth.ret or UNKNOWN) if meth else UNKNOWN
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
            if isinstance(e.value, ast.Name) and e.value.id in self.classes:
                owner, v = self.class_attr(e.value.id, e.attr)
                return self.type_of(v, {}) if owner else UNKNOWN
            t = self.type_of(e.value, env)
            if is_obj(t):
                ft, _ = self.find_field(t[1], e.attr)
                if ft:
                    return ft
                meth = self.find_method(t[1], e.attr)
                if meth is not None and meth.prop:
                    return meth.ret or UNKNOWN
                owner, v = self.class_attr(t[1], e.attr)
                return self.type_of(v, {}) if owner else UNKNOWN
            return UNKNOWN
        return UNKNOWN

    def call_type(self, e, env):
        f = e.func
        if isinstance(f, ast.Name):
            n = f.id
            if n in self.classes:
                return obj_of(n)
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
            if isinstance(f.value, ast.Name) and f.value.id in self.classes and f.value.id not in env:
                meth = self.find_method(f.value.id, f.attr)
                return (meth.ret or UNKNOWN) if meth else UNKNOWN
            if self.is_super(f.value) and self.cur_class_info(env):
                meth = self.find_method(self.cur_class_info(env).base, f.attr)
                return meth.ret or UNKNOWN if meth else UNKNOWN
            obj = self.type_of(f.value, env)
            m = f.attr
            if is_obj(obj):
                meth = self.find_method(obj[1], m)
                return (meth.ret or UNKNOWN) if meth else UNKNOWN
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

    def is_super(self, e):
        return isinstance(e, ast.Call) and isinstance(e.func, ast.Name) and e.func.id == "super" and not e.args

    def cur_class_info(self, env):
        t = env.get(" class")
        return self.classes.get(t) if t else None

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
                if h.name:
                    env[h.name] = EXC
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
            if not isinstance(node, ast.Call):
                continue
            target = None
            if isinstance(node.func, ast.Name) and node.func.id in self.funcs:
                target = self.funcs[node.func.id]
            elif isinstance(node.func, ast.Name) and node.func.id in self.classes:
                target = self.ctor_of(node.func.id)
            elif isinstance(node.func, ast.Attribute):
                if isinstance(node.func.value, ast.Name) and node.func.value.id in self.classes:
                    target = self.find_method(node.func.value.id, node.func.attr)
                elif self.is_super(node.func.value) and self.cur_class_info(env):
                    target = self.find_method(self.cur_class_info(env).base, node.func.attr)
                else:
                    ot = self.type_of(node.func.value, env)
                    if is_obj(ot):
                        target = self.find_method(ot[1], node.func.attr)
            if target is not None:
                for i, a in enumerate(node.args[:len(target.params)]):
                    target.param_types[i] = merge(target.param_types[i], self.type_of(a, env))

    def infer_effects_shallow(self, s, env):
        test = getattr(s, "test", None) or getattr(s, "iter", None)
        if test is not None:
            for node in ast.walk(test):
                self.infer_effects(node, env)

    def infer_effects(self, node, env):
        if (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Attribute)
                and node.func.attr in ("append", "insert", "add") and node.args):
            # self.items.append(x): 속성 리스트의 원소 타입
            ot = self.type_of(node.func.value.value, env)
            if is_obj(ot):
                ft, owner = self.find_field(ot[1], node.func.value.attr)
                if owner and ft and ft[0] in ("list", "set"):
                    owner.fields[node.func.value.attr] = (ft[0], merge(ft[1], self.type_of(node.args[-1], env)))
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
        elif isinstance(tg, ast.Attribute):
            ot = self.type_of(tg.value, env)
            if is_obj(ot) and ot[1] in self.classes:
                ft, owner = self.find_field(ot[1], tg.attr)
                c = owner or self.classes[ot[1]]
                c.fields[tg.attr] = merge(c.fields.get(tg.attr), t)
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
                self.classes[s.name] = ClassInfo(s, self)
            else:
                main_stmts.append(s)
        self.main_stmts = main_stmts
        _class_bases.clear()
        _ptr_classes.clear()
        for c in self.classes.values():
            if c.base and c.base not in self.classes:
                self.note(c.node, f"부모 클래스 {c.base}를 찾을 수 없어서 상속을 뺐어요")
                c.base = None
            if c.base:
                _class_bases[c.name] = c.base
                self.classes[c.base].subclasses.append(c.name)
        for c in self.classes.values():
            # 부모나 자식이 있는 클래스는 포인터로 다뤄요 (파이썬처럼 같은 객체를 함께 쓰고, 다형성이 돼요)
            if c.base or c.subclasses:
                _ptr_classes.add(c.name)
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
            for c in self.classes.values():
                for meth in c.methods.values():
                    if meth.name in self.OPERATORS and meth.params and meth.param_types[0] is None:
                        meth.param_types[0] = obj_of(c.name)  # other: 보통 같은 클래스
                    env = {" class": c.name}
                    if meth.self_name:
                        env[meth.self_name] = obj_of(c.name)
                    env.update({p: t for p, t in zip(meth.params, meth.param_types) if t})
                    for i, d in enumerate(meth.defaults):
                        idx = len(meth.params) - len(meth.defaults) + i
                        meth.param_types[idx] = merge(meth.param_types[idx], self.type_of(d, {}))
                        env[meth.params[idx]] = meth.param_types[idx]
                    self.infer_block(meth.node.body, env, meth)
                    meth.locals = env
                    if meth.name in ("__str__", "__repr__"):
                        meth.ret = STR
                    if meth.name in ("__eq__", "__lt__", "__le__", "__gt__", "__ge__", "__ne__"):
                        meth.ret = BOOL
                    if meth.name == "__len__":
                        meth.ret = INT
            # 부모와 자식의 같은 이름 메서드는 모양(매개변수, 돌려주는 값)이 같아야 해요
            for c in self.classes.values():
                for meth in c.methods.values():
                    base_m = self.find_method(c.base, meth.name) if c.base else None
                    if base_m is None or meth.name == "__init__":
                        continue
                    base_m.ret = meth.ret = merge(base_m.ret if base_m.ret != NONE or meth.ret is None else None, meth.ret) or base_m.ret
                    for i in range(min(len(base_m.params), len(meth.params))):
                        base_m.param_types[i] = meth.param_types[i] = merge(base_m.param_types[i], meth.param_types[i])
        self.main_env = main_env
        for f in self.funcs.values():
            if f.ret is None:
                f.ret = NONE
        for c in self.classes.values():
            for meth in c.methods.values():
                if meth.ret is None:
                    meth.ret = NONE
        self.mark_const_methods()
        self.choose_pointer_classes()
        # C++ 코드 만들기
        parts = []
        try:
            class_code = [self.emit_class(c) for c in self.class_order()]
            func_code = [self.emit_function(f) for f in self.funcs.values()]
            main_code = self.emit_main(main_stmts)
        except Unsupported:
            return {"ok": False, "code": "", "notes": self.notes}
        if class_code and func_code:
            # 클래스의 메서드가 아래쪽 함수를 부를 수 있게, 함수 모양(선언)을 먼저 알려 줘요
            funcs = list(self.funcs.values())
            protos = [f.sig + ";" for f in funcs]
            # 기본값은 미리 알려 주는 곳에만 적어요 (C++ 규칙)
            func_code = [code.replace(f.sig, f.sig_plain, 1) for f, code in zip(funcs, func_code)]
            fwd = [f"class {c.name};" for c in self.class_order()]
            func_code = ["// 함수 모양 미리 알려 주기\n" + "\n".join(protos)] + func_code
            class_code = ["\n".join(fwd)] + class_code
        func_code = class_code + func_code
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
        code = "\n\n".join(parts) + "\n"
        if _ptr_classes:
            import re
            code = re.sub(r"\b(" + "|".join(sorted(_ptr_classes)) + r") \* (?=\w)", r"\1 *", code)
        return {"ok": True, "code": code, "notes": self.notes}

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
            pt = self.param_cpp_type(f, p, t)
            default = ""
            di = i - (len(f.params) - len(f.defaults))
            if di >= 0:
                default = " = " + self.expr(f.defaults[di], t)[0]
            params.append((f"{pt}{'' if pt.endswith(('&', '*')) else ' '}{cname(p)}", default))
        ret = f.ret if known(f.ret) else (NONE if f.ret in (None, NONE) else INT)
        if not known(f.ret) and f.ret not in (None, NONE):
            self.note(f.node, f"함수 {f.name}가 돌려주는 값의 타입을 알 수 없어서 int로 두었어요")
        self.ret_type = ret
        declared = set(f.params)
        body = self.block(f.node.body, 1, declared, hoist=True)
        sig = f"{cpp_type(ret)} {cname(f.name)}({', '.join(a + d for a, d in params)})"
        f.sig = sig
        f.sig_plain = f"{cpp_type(ret)} {cname(f.name)}({', '.join(a for a, d in params)})"
        doc = ast.get_docstring(f.node)
        comment = f"// {doc.splitlines()[0]}\n" if doc else ""
        return f"{comment}{sig} {{\n{body}}}"

    def param_cpp_type(self, f, p, t):
        """매개변수 타입: 큰 값은 참조(&)로, 바꾸지 않으면 const & 로."""
        pt = cpp_type(t)
        if is_ptr_obj(t):
            return pt
        if is_obj(t):
            return f"const {pt} &" if not self.obj_mutated(f, p, t) else f"{pt} &"
        if t[0] in ("list", "dict", "set") or t == STR:
            return f"const {pt} &" if not self.mutated(f, p) else f"{pt} &"
        return pt

    def obj_mutated(self, f, name, t):
        """함수 안에서 이 객체의 속성을 바꾸거나, 바꾸는 메서드를 부르나요?"""
        for node in ast.walk(f.node):
            if isinstance(node, (ast.Assign, ast.AugAssign)):
                targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                for tg in targets:
                    root = tg
                    while isinstance(root, (ast.Attribute, ast.Subscript)):
                        root = root.value
                    if isinstance(root, ast.Name) and root.id == name and tg is not root:
                        return True
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                root = node.func.value
                while isinstance(root, (ast.Attribute, ast.Subscript)):
                    root = root.value
                if isinstance(root, ast.Name) and root.id == name:
                    if isinstance(node.func.value, ast.Name):
                        meth = self.find_method(t[1], node.func.attr)
                        if meth is None or not meth.is_const:
                            return True
                    else:
                        return True
        return False

    def class_order(self):
        """부모 클래스를 먼저 써요."""
        out = []
        def add(c):
            if c.name in [x.name for x in out]:
                return
            if c.base:
                add(self.classes[c.base])
            out.append(c)
        for c in self.classes.values():
            add(c)
        return out

    def mark_const_methods(self):
        """속성을 바꾸지 않는 메서드는 const를 붙여요 (const 객체로도 부를 수 있게)."""
        for c in self.classes.values():
            for m in c.methods.values():
                m.is_const = m.name not in ("__init__",) and not m.static
        changed = True
        while changed:
            changed = False
            for c in self.classes.values():
                for m in c.methods.values():
                    if not m.is_const:
                        continue
                    if self.method_mutates(c, m):
                        m.is_const = False
                        changed = True
        # 부모의 가상 함수와 const가 같아야 해요: 자식이 바꾸면 부모도 const를 빼요
        for c in self.classes.values():
            for m in c.methods.values():
                base_m = self.find_method(c.base, m.name) if c.base else None
                if base_m and base_m.is_const != m.is_const:
                    base_m.is_const = m.is_const = False

    def choose_pointer_classes(self):
        """파이썬의 객체는 여러 변수·리스트가 '같은 객체'를 함께 가리켜요.
        C++의 객체 값은 넣을 때마다 복사되니까, 함께 쓰면서 바꾸는 클래스는 포인터(new)로 바꿔요."""
        shared = set()
        changed_outside = set()
        scopes = [(self.main_stmts, self.main_env, None)]
        scopes += [(f.node.body, f.locals, f) for f in self.funcs.values()]
        scopes += [(m.node.body, m.locals, m) for c in self.classes.values() for m in c.methods.values()]

        def obj_name(e, env):
            if isinstance(e, (ast.Name, ast.Subscript, ast.Attribute)):
                t = self.type_of(e, env)
                if is_obj(t):
                    return t[1]
            return None
        for stmts, env, fn in scopes:
            for node in ast.walk(ast.Module(body=stmts, type_ignores=[])):
                vals = []
                if isinstance(node, ast.Assign):
                    vals = [node.value]
                    for tg in node.targets:
                        if isinstance(tg, ast.Attribute):
                            n = obj_name(tg.value, env)
                            if n and not (fn is not None and fn.cls is not None and self.is_self_of(tg.value, fn)):
                                changed_outside.add(n)
                elif isinstance(node, ast.AugAssign) and isinstance(node.target, ast.Attribute):
                    n = obj_name(node.target.value, env)
                    if n and not (fn is not None and fn.cls is not None and self.is_self_of(node.target.value, fn)):
                        changed_outside.add(n)
                elif isinstance(node, (ast.List, ast.Set, ast.Tuple)):
                    vals = node.elts
                elif isinstance(node, ast.Dict):
                    vals = node.values
                elif isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr in ("append", "insert", "add"):
                    vals = node.args[-1:]
                elif isinstance(node, ast.Return) and node.value is not None and fn is not None and fn.cls is not None:
                    # 메서드가 속성 객체를 돌려줘요: 밖에서 고치면 안의 객체도 바뀌어야 해요
                    if isinstance(node.value, ast.Attribute) and self.is_self_of(node.value.value, fn):
                        vals = [node.value]
                for v in vals:
                    n = obj_name(v, env)
                    if n:
                        shared.add(n)
        for name in shared:
            c = self.classes[name]
            mutable = name in changed_outside or any(not m.is_const for m in c.methods.values() if m.name != "__init__")
            if mutable:
                # 가족(부모·자식) 모두 같은 방식으로
                root = ancestors(name)[-1]
                family = [root] + self.all_subclasses(root)
                _ptr_classes.update(family)

    def is_self_of(self, e, fn):
        return isinstance(e, ast.Name) and e.id == fn.self_name

    def method_mutates(self, c, m):
        me = m.self_name
        for node in ast.walk(m.node):
            if isinstance(node, (ast.Assign, ast.AugAssign)):
                targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                for tg in targets:
                    root = tg
                    while isinstance(root, (ast.Attribute, ast.Subscript)):
                        root = root.value
                    if isinstance(root, ast.Name) and root.id == me and tg is not root:
                        return True
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                v = node.func.value
                if isinstance(v, ast.Name) and v.id == me:
                    other = self.find_method(c.name, node.func.attr)
                    if other is not None and not other.is_const:
                        return True
                elif isinstance(v, ast.Attribute) and isinstance(v.value, ast.Name) and v.value.id == me:
                    if node.func.attr in ("append", "insert", "pop", "remove", "sort", "reverse", "clear", "extend", "add"):
                        return True
                elif self.is_super(v):
                    other = self.find_method(c.base, node.func.attr) if c.base else None
                    if other is not None and not other.is_const:
                        return True
        return False

    OPERATORS = {"__eq__": "==", "__ne__": "!=", "__lt__": "<", "__le__": "<=", "__gt__": ">", "__ge__": ">=",
                 "__add__": "+", "__sub__": "-", "__mul__": "*"}

    def emit_class(self, c):
        ptr = c.name in _ptr_classes
        head = f"class {c.name}" + (f" : public {c.base}" if c.base else "") + " {\npublic:"
        lines = [head]
        doc = ast.get_docstring(c.node)
        if doc:
            lines.insert(0, f"// {doc.splitlines()[0]}")
        after = []
        for name, v in c.class_attrs:
            t = self.type_of(v, {})
            if not known(t):
                self.note(c.node, f"클래스 변수 {name}의 타입을 알 수 없어요")
                continue
            self.cur = None
            self.env = {}
            # 클래스 변수 = static 멤버: 클래스 밖에서 처음 값을 정해요
            lines.append(f"    static {cpp_type(t)} {cname(name)};")
            after.append(f"{cpp_type(t)} {c.name}::{cname(name)} = {self.expr(v, t)[0]};")
            if name in c.fields or any(self.find_field(x, name)[0] for x in ancestors(c.name)):
                self.note(c.node, f"{c.name}의 {name}는 클래스 변수이면서 객체 속성이에요. C++에서는 둘 중 하나만 돼요 (Dog.{name} 처럼 써 주세요)")
        init = c.methods.get("__init__")
        order = []
        if init is not None:
            for node in ast.walk(init.node):
                if isinstance(node, ast.Attribute) and isinstance(node.ctx, ast.Store) and isinstance(node.value, ast.Name) \
                        and node.value.id == init.self_name and node.attr not in order:
                    order.append(node.attr)
        names = [n for n in order if n in c.fields] + [n for n in c.fields if n not in order]
        for name in names:
            t = c.fields[name]
            if c.base and self.find_field(c.base, name)[0] is not None:
                continue  # 부모에게서 물려받은 속성
            if not known(t):
                self.note(c.node, f"{c.name}의 속성 {name}의 타입을 알 수 없어서 int로 두었어요")
                t = INT
                c.fields[name] = t
            lines.append(f"    {cpp_type(t)} {cname(name)};")
        if c.fields or c.class_attrs:
            lines.append("")
        ctor = c.methods.get("__init__")
        if ctor is None and c.base:
            # __init__이 없으면 부모의 생성자를 그대로 써요
            base_ctor = self.ctor_of(c.base)
            if base_ctor and base_ctor.params:
                ps = [f"{self.param_cpp_type(base_ctor, p, t)}{'' if self.param_cpp_type(base_ctor, p, t).endswith(('&', '*')) else ' '}{cname(p)}"
                      for p, t in zip(base_ctor.params, base_ctor.param_types)]
                lines.append(f"    {c.name}({', '.join(ps)}) : {c.base}({', '.join(cname(p) for p in base_ctor.params)}) {{}}")
        for m in c.methods.values():
            lines.append(self.emit_method(c, m))
        if ptr and not c.base and c.subclasses:
            lines.append(f"    virtual ~{c.name}() {{}}")
        lines.append("};")
        if after:
            lines.append("\n".join(after))
        return "\n".join(x for x in lines if x)

    def emit_method(self, c, m):
        self.cur = m
        self.cur_class = c
        self.env = dict(m.locals)
        params = []
        for i, (p, t) in enumerate(zip(m.params, m.param_types)):
            if not known(t):
                self.note(m.node, f"{c.name}.{m.name}의 매개변수 {p}의 타입을 알 수 없어서 int로 두었어요")
                t = INT
                m.param_types[i] = t
            self.env[p] = t
            pt = self.param_cpp_type(m, p, t)
            default = ""
            di = i - (len(m.params) - len(m.defaults))
            if di >= 0:
                default = " = " + self.expr(m.defaults[di], t)[0]
            params.append(f"{pt}{'' if pt.endswith(('&', '*')) else ' '}{cname(p)}{default}")
        ret = m.ret if known(m.ret) else NONE
        if not known(m.ret) and m.ret not in (None, NONE):
            self.note(m.node, f"{c.name}.{m.name}가 돌려주는 값의 타입을 알 수 없어서 int로 두었어요")
            ret = INT
        self.ret_type = ret
        declared = set(m.params)
        body_stmts = m.node.body
        if ast.get_docstring(m.node):
            body_stmts = body_stmts[1:]
        init_list = ""
        if m.name == "__init__":
            # super().__init__(…) 은 C++에서 : 부모(…) 로 써요
            rest = []
            inits = []
            leading = True
            for st in body_stmts:
                if (isinstance(st, ast.Expr) and isinstance(st.value, ast.Call) and isinstance(st.value.func, ast.Attribute)
                        and st.value.func.attr == "__init__" and self.is_super(st.value.func.value) and c.base):
                    base_ctor = self.ctor_of(c.base)
                    inits.insert(0, f"{c.base}({self.call_args(base_ctor, st.value)})")
                    continue
                if (leading and isinstance(st, ast.Assign) and len(st.targets) == 1 and isinstance(st.targets[0], ast.Attribute)
                        and self.is_self(st.targets[0].value) and st.targets[0].attr in c.fields
                        and m.self_name not in names_in(st.value)):
                    # self.name = name  →  : name(name)  (초기화 목록)
                    attr = st.targets[0].attr
                    ft = c.fields[attr]
                    if not ((isinstance(st.value, (ast.List, ast.Dict, ast.Set)) and not getattr(st.value, "elts", getattr(st.value, "keys", None)))):
                        inits.append(f"{cname(attr)}({self.expr(st.value, ft)[0]})")
                    continue
                leading = False
                rest.append(st)
            if inits:
                init_list = " : " + ", ".join(inits)
            body = self.block(rest, 2, declared, hoist=True)
            self.cur = None
            self.cur_class = None
            text = f"    {c.name}({', '.join(params)}){init_list} {{\n{body}    }}"
            return text if body.strip() else f"    {c.name}({', '.join(params)}){init_list} {{}}"
        const = " const" if m.is_const else ""
        pure = (len(body_stmts) == 1 and isinstance(body_stmts[0], ast.Raise) and body_stmts[0].exc is not None
                and "NotImplementedError" in names_in(body_stmts[0].exc))
        if pure or (len(body_stmts) == 1 and isinstance(body_stmts[0], ast.Pass) and ret != NONE):
            body = ""
        else:
            body = self.block(body_stmts, 2, declared, hoist=True)
        base_m = self.find_method(c.base, m.name) if c.base else None
        overridden = any(self.find_method(sc, m.name) is not None and self.classes[sc].methods.get(m.name)
                         for sc in self.all_subclasses(c.name))
        doc = ast.get_docstring(m.node)
        comment = f"    // {doc.splitlines()[0]}\n" if doc else ""
        if m.name in ("__str__", "__repr__"):
            if m.name == "__repr__" and "__str__" in c.methods:
                return ""
            sig = f"string str(){const}"
        elif m.name == "__len__":
            sig = f"int size(){const}"
        elif m.name in self.OPERATORS:
            sig = f"{cpp_type(ret)} operator{self.OPERATORS[m.name]}({', '.join(params)}){const}"
        else:
            rt = cpp_type(ret)
            if is_obj(ret) and not is_ptr_obj(ret) and any(
                    isinstance(n, ast.Return) and n.value is not None and isinstance(n.value, ast.Name) and n.value.id == m.self_name
                    for n in ast.walk(m.node)):
                # return self: 복사하지 않고 자기 자신을 돌려줘요 (p.move(1, 2).move(3, 4) 가 되게)
                rt = f"{'const ' if m.is_const else ''}{rt} &"
            sig = f"{rt}{'' if rt.endswith(('&', '*')) else ' '}{cname(m.name)}({', '.join(params)}){const}"
            if m.static:
                sig = "static " + sig
        if base_m is not None:
            sig += " override"
        elif overridden or pure or (c.subclasses and m.name in ("__str__", "__repr__")):
            sig = "virtual " + sig
        self.cur = None
        self.cur_class = None
        if pure:
            # 자식 클래스가 꼭 만들어야 하는 메서드 (순수 가상 함수)
            return f"{comment}    {sig.replace(' override', '')} = 0;"
        if not body:
            return f"{comment}    {sig} {{ return {{}}; }}"
        return f"{comment}    {sig} {{\n{body}    }}"

    def method_cpp_name(self, meth):
        if meth.name in ("__str__", "__repr__"):
            return "str"
        if meth.name == "__len__":
            return "size"
        if meth.name in self.OPERATORS:
            return f"operator{self.OPERATORS[meth.name]}"
        return cname(meth.name)

    def all_subclasses(self, name):
        out = []
        for sc in self.classes[name].subclasses:
            out.append(sc)
            out.extend(self.all_subclasses(sc))
        return out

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
                if is_obj(t) and not is_ptr_obj(t):
                    ctor = self.ctor_of(t[1])
                    if ctor is not None and len(ctor.params) > len(ctor.defaults):
                        self.note(None, f"객체 변수 '{name}'는 블록 안에서 처음 만들어져서 미리 만들 수 없어요. 블록 밖에서 먼저 만들어 주세요")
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
            self.unsupported(s, "함수 안의 클래스")
        if isinstance(s, ast.Raise):
            return ind + self.raise_stmt(s) + ";"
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
                if known(t) and known(vt) and t != vt and not (is_num(t) and is_num(vt)) and not (t[0] == vt[0] == "list") and not (is_obj(t) and is_obj(vt)):
                    self.note(s, f"변수 '{tg.id}'에 다른 종류의 값을 넣어요. C++에서는 변수의 타입이 바뀌지 않아요")
                if (is_obj(t) and not is_ptr_obj(t) and isinstance(s.value, ast.Call) and isinstance(s.value.func, ast.Name)
                        and s.value.func.id == t[1] and tg.id not in declared and tg.id not in self.global_names_for_scope()):
                    # d = Dog("바둑이")  →  Dog d("바둑이");
                    declared.add(tg.id)
                    self.env[tg.id] = t
                    args = self.call_args(self.ctor_of(t[1]), s.value)
                    out.append(f"{ind}{t[1]} {cname(tg.id)}{'(' + args + ')' if args else ''};")
                    continue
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
            elif isinstance(tg, ast.Attribute):
                ft = self.type_of(tg, self.env)
                out.append(f"{ind}{self.expr(tg)[0]} = {self.expr(s.value, ft)[0]};")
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
        elif isinstance(tg, ast.Attribute):
            name = self.expr(tg)[0]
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
        vt = cpp_type(et)
        if is_obj(et) and not is_ptr_obj(et):
            # 객체는 복사하지 않고 그대로 써요 (파이썬처럼 고치면 원래 객체가 바뀌어요)
            const = isinstance(it, ast.Name) and self.cur is not None and it.id in self.cur.params and \
                self.param_cpp_type(self.cur, it.id, self.env.get(it.id)).startswith("const")
            vt = f"{'const ' if const else ''}{vt} &"
        return f"{ind}for ({vt}{'' if vt.endswith(('&', '*')) else ' '}{name} : {self.expr(it)[0]}) {{\n{body}{ind}}}"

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
            if h.name:
                self.env[h.name] = EXC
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
            if h.name and catch == "...":
                catch = "const exception &" + cname(h.name)
            elif h.name:
                catch = catch[:-1] + cname(h.name)
            out += f" catch ({catch}) {{\n{hb}{ind}}}"
        if s.orelse or s.finalbody:
            self.unsupported(s, "try의 else/finally")
        return out

    def raise_stmt(self, s):
        """raise ValueError("…")  →  throw invalid_argument("…")"""
        self.includes.add("stdexcept")
        exc = s.exc
        if exc is None:
            return "throw"
        name = exc.func.id if isinstance(exc, ast.Call) and isinstance(exc.func, ast.Name) else exc.id if isinstance(exc, ast.Name) else None
        cpp = {"ValueError": "invalid_argument", "IndexError": "out_of_range", "KeyError": "out_of_range",
               "Exception": "runtime_error", "RuntimeError": "runtime_error", "ZeroDivisionError": "runtime_error",
               "NotImplementedError": "logic_error", "TypeError": "invalid_argument"}.get(name)
        if cpp is None:
            self.unsupported(s, f"raise {name}")
        msg = self.to_str(exc.args[0]) if isinstance(exc, ast.Call) and exc.args else '""'
        return f"throw {cpp}({msg})"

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
        if is_obj(t):
            return self.obj_str(e, t)
        if t == EXC:
            return f"{self.expr_paren(e, 16)}.what()"
        if t in (FLOAT, BOOL) or (t and t[0] in ("list", "dict", "set")):
            if t[0] in ("list", "set", "dict") and any(is_obj(x) for x in t[1:]):
                self.unsupported(e, "객체가 든 리스트 출력")
            self.need("py_str")
            return f"py_str({self.expr(e, t)[0]})"
        return self.expr_paren(e, 11)

    def obj_str(self, e, t):
        """print(객체), str(객체): __str__ 이 바뀐 str() 메서드를 불러요."""
        if self.find_method(t[1], "__str__") is None and self.find_method(t[1], "__repr__") is None:
            self.unsupported(e, f"__str__이 없는 {t[1]} 객체 출력")
        return f"{self.expr_paren(e, 16)}{'->' if is_ptr_obj(t) else '.'}str()"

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
        if is_obj(t):
            return self.obj_str(e, t)
        if t == EXC:
            return f"string({self.expr_paren(e, 16)}.what())"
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
            if self.is_self(e):
                return ("this", 17) if self.cur.cls.name in _ptr_classes else ("*this", 15)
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
            return self.attribute(e), 16
        if isinstance(e, ast.Tuple):
            self.unsupported(e, "튜플")
        self.unsupported(e, type(e).__name__)

    def attribute(self, e):
        """self.x → x (또는 this->x), 객체.x → 객체.x / 객체->x, 클래스.x → 클래스::x"""
        if isinstance(e.value, ast.Name) and e.value.id in self.classes:
            owner, _ = self.class_attr(e.value.id, e.attr)
            if owner is None:
                self.unsupported(e, f"{e.value.id}.{e.attr}")
            return f"{owner.name}::{cname(e.attr)}"
        t = self.type_of(e.value, self.env)
        if not is_obj(t):
            self.unsupported(e, f".{e.attr}")
        ft, owner = self.find_field(t[1], e.attr)
        meth = self.find_method(t[1], e.attr) if ft is None else None
        if meth is not None and meth.prop:
            # @property: 괄호 없이 읽지만 C++에서는 메서드를 불러요
            call = f"{cname(e.attr)}()"
            return call if self.is_self(e.value) else f"{self.expr_paren(e.value, 16)}{'->' if is_ptr_obj(t) else '.'}{call}"
        if ft is None:
            owner, _ = self.class_attr(t[1], e.attr)
            if owner is None:
                self.unsupported(e, f"{t[1]}에 없는 속성 .{e.attr}")
            if self.is_self(e.value):
                return f"{owner.name}::{cname(e.attr)}"
        if self.is_self(e.value):
            return f"this->{cname(e.attr)}" if e.attr in self.env else cname(e.attr)
        return f"{self.expr_paren(e.value, 16)}{'->' if is_ptr_obj(t) else '.'}{cname(e.attr)}"

    def is_simple(self, e):
        """두 번 써도 되는 식 (이름, 속성, 상수)."""
        while isinstance(e, ast.Attribute):
            e = e.value
        return isinstance(e, (ast.Name, ast.Constant))

    def call_args(self, fi, call):
        """사용자 함수/메서드에 넘길 값들 (매개변수 타입에 맞춰서)."""
        if call.keywords:
            if fi is None:
                self.unsupported(call, "이름을 붙여 넘기는 값(a=1)")
            # 이름 붙인 값은 순서대로 늘어놓아요: f(a, b=2) → f(a, 2)
            by_name = {kw.arg: kw.value for kw in call.keywords}
            if None in by_name or any(k not in fi.params for k in by_name):
                self.unsupported(call, "이런 이름 붙인 값")
            vals = list(call.args)
            for p_i in range(len(call.args), len(fi.params)):
                p = fi.params[p_i]
                if p in by_name:
                    vals.append(by_name.pop(p))
                elif by_name:
                    di = p_i - (len(fi.params) - len(fi.defaults))
                    if di < 0:
                        self.unsupported(call, "이런 이름 붙인 값")
                    vals.append(fi.defaults[di])
                else:
                    break
            args = vals
        else:
            args = call.args
        out = []
        for i, a in enumerate(args):
            out.append(self.expr(a, fi.param_types[i] if fi is not None and i < len(fi.param_types) else None)[0])
        return ", ".join(out)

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
        if is_obj(a):
            sym, prec = {ast.Add: ("+", 12), ast.Sub: ("-", 12), ast.Mult: ("*", 13)}.get(type(op), (None, 0))
            if sym is None or self.find_method(a[1], {"+": "__add__", "-": "__sub__", "*": "__mul__"}[sym]) is None:
                self.unsupported(e, f"{a[1]} 객체의 이 계산 (__add__ 같은 메서드가 필요해요)")
            left = f"*{self.expr_paren(e.left, 15)}" if is_ptr_obj(a) else self.expr_paren(e.left, prec)
            return f"{left} {sym} {self.expr_paren(e.right, prec + 1, a)}", prec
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
        if is_obj(ta):
            dunder = {v: k for k, v in self.OPERATORS.items()}[sym]
            has = lambda d: self.find_method(ta[1], d) is not None
            star = "*" if is_ptr_obj(ta) else ""
            if not has(dunder):
                if sym == "!=" and has("__eq__"):
                    # 파이썬은 __eq__ 의 반대로 != 를 해요
                    return f"!({star}{self.expr_paren(a, 15)} == {self.expr_paren(b, 10)})", 15
                if sym in (">", "<") and has({">": "__lt__", "<": "__gt__"}[sym]) and is_obj(tb):
                    # a > b  →  b < a  (파이썬도 이렇게 해요)
                    other = "*" if is_ptr_obj(tb) else ""
                    return f"{other}{self.expr_paren(b, 15)} {'<' if sym == '>' else '>'} {self.expr_paren(a, prec + 1)}", prec
                if sym in ("==", "!=") and is_ptr_obj(ta):
                    pass  # 같은 객체인지 비교 (파이썬의 기본 == 과 같아요)
                else:
                    self.unsupported(a, f"{ta[1]} 객체의 {sym} 비교 ({dunder} 메서드가 필요해요)")
            elif star:
                return f"*{self.expr_paren(a, 15)} {sym} {self.expr_paren(b, prec + 1)}", prec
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
                return f"{cname(n)}({self.call_args(self.funcs[n], e)})", 16
            if n in self.classes:
                ctor = self.ctor_of(n)
                if ctor is None and args:
                    self.unsupported(e, f"__init__이 없는 {n}에 값 넘기기")
                code = f"{n}({self.call_args(ctor, e)})"
                return (f"new {code}", 15) if n in _ptr_classes else (code, 16)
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
            if is_obj(t0):
                if self.find_method(t0[1], "__len__") is None:
                    self.unsupported(e, f"__len__이 없는 {t0[1]}의 len()")
                return f"{self.expr_paren(args[0], 16)}{'->' if is_ptr_obj(t0) else '.'}size()", 16
            return f"(int){self.expr_paren(args[0], 15)}.size()", 15
        if n == "isinstance":
            self.unsupported(e, "isinstance")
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
                if not self.is_simple(args[0]) and t0[0] == "list":
                    self.need("py_sum")
                    return f"py_{n}({self.expr(args[0])[0]})", 16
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
        if n == "sum" and not self.is_simple(args[0]) and t0 and t0[0] == "list":
            self.need("py_sum")
            return f"py_sum({self.expr(args[0])[0]})", 16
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
        if isinstance(obj, ast.Name) and obj.id in self.classes and obj.id not in self.env:
            meth = self.find_method(obj.id, m)
            if meth is None or not meth.static:
                self.unsupported(e, f"{obj.id}.{m}() (@staticmethod 가 아닌 메서드)")
            return f"{obj.id}::{cname(m)}({self.call_args(meth, e)})", 16
        if self.is_super(obj):
            c = self.cur_class
            meth = self.find_method(c.base, m) if c and c.base else None
            if meth is None:
                self.unsupported(e, f"super().{m}()")
            owner = next(x for x in ancestors(c.base) if m in self.classes[x].methods)
            return f"{owner}::{self.method_cpp_name(meth)}({self.call_args(meth, e)})", 16
        t = self.type_of(obj, self.env)
        if is_obj(t):
            meth = self.find_method(t[1], m)
            if meth is None:
                self.unsupported(e, f"{t[1]}에 없는 메서드 .{m}()")
            call = f"{self.method_cpp_name(meth)}({self.call_args(meth, e)})"
            if self.is_self(obj):
                return call, 16
            return f"{self.expr_paren(obj, 16)}{'->' if is_ptr_obj(t) else '.'}{call}", 16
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
