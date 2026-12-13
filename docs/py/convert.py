"""파이썬 코드를 C++ 코드로 바꿔요 (불씨 변환기).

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
    if t[0] == "tuple":
        return all(known(x) for x in t[1:])
    return True


def is_tuple(t):
    return bool(t) and t[0] == "tuple"


def merge(a, b):
    """두 타입 중 더 많이 아는 쪽 (int와 float가 섞이면 float)."""
    if a is None or a == UNKNOWN:
        return b
    if b is None or b == UNKNOWN:
        return a
    if a == b:
        return a
    if _game_mode[0] and NONE in (a, b) and (a[0] == "list" or b[0] == "list"):
        return a if a[0] == "list" else b  # 게임: None 은 빈 목록 (game.tapped() 가 없을 때)
    if {a, b} <= {INT, FLOAT, BOOL}:
        return FLOAT if FLOAT in (a, b) else INT
    if a[0] == b[0] == "list" or a[0] == b[0] == "set":
        return (a[0], merge(a[1], b[1]))
    if a[0] == b[0] == "dict":
        return dict_of(merge(a[1], b[1]), merge(a[2], b[2]))
    if a[0] == b[0] == "tuple" and len(a) == len(b):
        return ("tuple",) + tuple(merge(x, y) for x, y in zip(a[1:], b[1:]))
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
    if t[0] == "tuple":
        return f"{'pair' if len(t) == 3 else 'tuple'}<{', '.join(cpp_type(x) for x in t[1:])}>"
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
    "stack", "queue", "deque", "list", "pair", "array", "tuple", "priority_queue", "unordered_map", "unordered_set",
    "accumulate", "begin", "end", "size", "distance", "next", "prev", "copy", "fill", "remove", "unique", "transform",
    "exit", "system", "getline", "to_string", "stoi", "stod", "isdigit", "isalpha", "toupper", "tolower", "strlen",
    "y0", "y1", "j0", "j1", "yn", "jn", "gamma", "signal", "errno", "assert", "NULL", "EOF", "INT_MAX",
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
// 컨테이너 안에 컨테이너가 들어 있어도 되게 먼저 알려 둬요
template <typename T> string py_str(const vector<T> &v);
template <typename K, typename V> string py_str(const map<K, V> &m);
template <typename T> string py_str(const set<T> &s);
template <typename A, typename B> string py_str(const pair<A, B> &p);
template <typename T> string py_repr(const vector<T> &v) { return py_str(v); }
template <typename K, typename V> string py_repr(const map<K, V> &m) { return py_str(m); }
template <typename T> string py_repr(const set<T> &s) { return py_str(s); }
template <typename A, typename B> string py_repr(const pair<A, B> &p) { return py_str(p); }
template <typename A, typename B> string py_str(const pair<A, B> &p) {
    return "(" + py_repr(p.first) + ", " + py_repr(p.second) + ")";
}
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
    "py_items": ("py_str", """// print(*리스트): 원소들을 sep로 이어요. 앞에 다른 값이 있으면 sep를 먼저 붙여요
template <typename C> string py_items(const C &v, const string &sep, bool lead) {
    string out = "";
    bool first = !lead;
    for (const auto &x : v) {
        if (!first) out += sep;
        first = false;
        out += py_str(x);
    }
    return out;
}"""),
    "py_floordiv": ("", """// 파이썬의 //: 음수일 때도 '더 작은 쪽'으로 내려요 (C++의 /는 0 쪽으로 버려요)
int py_floordiv(int a, int b) {
    if (b == 0) throw domain_error("integer division or modulo by zero");
    int q = a / b;
    if ((a % b != 0) && ((a < 0) != (b < 0))) q--;
    return q;
}"""),
    "py_mod": ("", """// 파이썬의 %: 나머지의 부호가 나누는 수를 따라가요 (C++의 %와 음수에서 달라요)
int py_mod(int a, int b) {
    if (b == 0) throw domain_error("integer modulo by zero");
    int r = a % b;
    if (r != 0 && ((r < 0) != (b < 0))) r += b;
    return r;
}"""),
    "py_fmod": ("", """double py_fmod(double a, double b) {
    if (b == 0) throw domain_error("float modulo");
    double r = fmod(a, b);
    if (r != 0 && ((r < 0) != (b < 0))) r += b;
    return r;
}"""),
    "py_div": ("", """// 파이썬의 /: 0으로 나누면 ZeroDivisionError (C++의 /는 inf가 돼요)
double py_div(double a, double b) {
    if (b == 0) throw domain_error("division by zero");
    return a / b;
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
    "py_format": ("py_str", """// f"{x:>8.2f}" 같은 형식: [채움][정렬 < > ^ =][부호 + - 공백][0][너비][, _][.자릿수][종류 d f e % x o b s]
struct PySpec {
    char fill = ' ';
    char align = 0;
    char sign = '-';
    bool alt = false;
    bool zero = false;
    int width = 0;
    char group = 0;
    int prec = -1;
    char type = 0;
};
PySpec py_parse_spec(const string &s) {
    PySpec p;
    int i = 0, n = s.size();
    string aligns = "<>^=";
    if (n >= 2 && aligns.find(s[1]) != string::npos) {
        p.fill = s[0];
        p.align = s[1];
        i = 2;
    } else if (n >= 1 && aligns.find(s[0]) != string::npos) {
        p.align = s[0];
        i = 1;
    }
    if (i < n && (s[i] == '+' || s[i] == '-' || s[i] == ' ')) p.sign = s[i++];
    if (i < n && s[i] == '#') {
        p.alt = true;
        i++;
    }
    if (i < n && s[i] == '0') {
        p.zero = true;
        i++;
    }
    while (i < n && isdigit((unsigned char)s[i])) p.width = p.width * 10 + (s[i++] - '0');
    if (i < n && (s[i] == ',' || s[i] == '_')) p.group = s[i++];
    if (i < n && s[i] == '.') {
        i++;
        p.prec = 0;
        while (i < n && isdigit((unsigned char)s[i])) p.prec = p.prec * 10 + (s[i++] - '0');
    }
    if (i < n) p.type = s[i];
    return p;
}
// 글자 수 (한글 한 글자도 1개로 세요)
int py_ulen(const string &s) {
    int k = 0;
    for (char c : s) if ((c & 0xC0) != 0x80) k++;
    return k;
}
string py_pad(const string &body, const string &sign, const PySpec &p, char dflt) {
    char align = p.align ? p.align : (p.zero ? '=' : dflt);
    char fill = p.align ? p.fill : (p.zero ? '0' : ' ');
    int gap = p.width - py_ulen(sign + body);
    if (gap <= 0) return sign + body;
    if (align == '<') return sign + body + string(gap, fill);
    if (align == '^') return string(gap / 2, fill) + sign + body + string(gap - gap / 2, fill);
    if (align == '=') return sign + string(gap, fill) + body;
    return string(gap, fill) + sign + body;
}
// 1234567 → 1,234,567
string py_group(const string &digits, char g) {
    string out = "";
    int n = digits.size();
    for (int i = 0; i < n; i++) {
        if (i > 0 && (n - i) % 3 == 0) out += g;
        out += digits[i];
    }
    return out;
}
string py_format(double x, const string &spec);
string py_format(long long x, const string &spec) {
    PySpec p = py_parse_spec(spec);
    if (p.type == 'f' || p.type == 'F' || p.type == 'e' || p.type == 'E' || p.type == 'g' || p.type == '%') return py_format((double)x, spec);
    string sign = x < 0 ? "-" : p.sign == '+' ? "+" : p.sign == ' ' ? " " : "";
    unsigned long long u = x < 0 ? 0ULL - (unsigned long long)x : (unsigned long long)x;
    string body = "";
    if (p.type == 'x' || p.type == 'X' || p.type == 'o' || p.type == 'b') {
        int base = p.type == 'o' ? 8 : p.type == 'b' ? 2 : 16;
        string digits = p.type == 'X' ? "0123456789ABCDEF" : "0123456789abcdef";
        do {
            body = digits[u % base] + body;
            u /= base;
        } while (u > 0);
        if (p.alt) sign += p.type == 'o' ? "0o" : p.type == 'b' ? "0b" : p.type == 'X' ? "0X" : "0x";
    } else {
        body = to_string(u);
        if (p.type == 'c') body = string(1, (char)x);
    }
    if (p.group) body = py_group(body, p.group);
    return py_pad(body, sign, p, '>');
}
string py_format(int x, const string &spec) { return py_format((long long)x, spec); }
string py_format(double x, const string &spec) {
    PySpec p = py_parse_spec(spec);
    bool neg = x < 0 || (x == 0 && 1 / x < 0);
    string sign = neg ? "-" : p.sign == '+' ? "+" : p.sign == ' ' ? " " : "";
    double a = neg ? -x : x;
    char t = p.type;
    if (t == '%') a *= 100;
    int prec = p.prec >= 0 ? p.prec : 6;
    string body;
    if (t == 0 && p.prec < 0) {
        body = py_str(a);
    } else {
        string f = "%." + to_string(t == 'g' || t == 0 ? (prec == 0 ? 1 : prec) : prec) +
                   (t == 'e' ? "e" : t == 'E' ? "E" : t == 'g' || t == 0 ? "g" : "f");
        char buf[512];
        snprintf(buf, sizeof buf, f.c_str(), a);
        body = buf;
        if (t == 0 && body.find('.') == string::npos && body.find('e') == string::npos && body != "inf" && body != "nan") body += ".0";
    }
    if (p.group) {
        size_t cut = body.find_first_not_of("0123456789");
        if (cut == string::npos) cut = body.size();
        body = py_group(body.substr(0, cut), p.group) + body.substr(cut);
    }
    if (t == '%') body += "%";
    return py_pad(body, sign, p, '>');
}
string py_format(const string &s, const string &spec) {
    PySpec p = py_parse_spec(spec);
    string body = s;
    if (p.prec >= 0) {
        // 앞에서 prec 글자만
        int k = 0;
        size_t i = 0;
        while (i < s.size() && k < p.prec) {
            i++;
            while (i < s.size() && (s[i] & 0xC0) == 0x80) i++;
            k++;
        }
        body = s.substr(0, i);
    }
    return py_pad(body, "", p, '<');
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
    "py_slice_step": ("py_slice", """// 간격이 있는 슬라이스 a[start:stop:step] (a[::-1]은 거꾸로). 시작/끝을 비우면 has_a/has_b가 false
template <typename S> S py_slice_step(const S &v, int step, bool has_a = false, int a = 0, bool has_b = false, int b = 0) {
    int n = v.size();
    if (step == 0) throw invalid_argument("slice step cannot be zero");
    if (step > 0) {
        a = has_a ? py_index_fix(a, n) : 0;
        b = has_b ? py_index_fix(b, n) : n;
    } else {
        if (!has_a) a = n - 1;
        else if (a < 0) a = a + n < 0 ? -1 : a + n;
        else if (a >= n) a = n - 1;
        if (!has_b) b = -1;
        else if (b < 0) b = b + n < 0 ? -1 : b + n;
        else if (b >= n) b = n - 1;
    }
    S out;
    for (int i = a; step > 0 ? i < b : i > b; i += step) out.push_back(v[i]);
    return out;
}"""),
    "py_sorted_by": ("", """// sorted(리스트, key=…, reverse=…): 열쇠(key) 값으로 정렬해요. 열쇠가 같으면 원래 순서를 지켜요
template <typename T, typename F> vector<T> py_sorted_by(vector<T> v, F key, bool rev = false) {
    stable_sort(v.begin(), v.end(), [&](const T &a, const T &b) { return rev ? key(b) < key(a) : key(a) < key(b); });
    return v;
}"""),
    "py_sort_by": ("", """// 리스트.sort(key=…, reverse=…): 그 자리에서 열쇠(key) 값으로 정렬해요
template <typename T, typename F> void py_sort_by(vector<T> &v, F key, bool rev = false) {
    stable_sort(v.begin(), v.end(), [&](const T &a, const T &b) { return rev ? key(b) < key(a) : key(a) < key(b); });
}"""),
    "py_max_by": ("", """// max(…, key=…), min(…, key=…): 열쇠 값이 가장 큰/작은 첫 원소
template <typename T, typename F> T py_max_by(const vector<T> &v, F key) {
    if (v.empty()) throw invalid_argument("max() arg is an empty sequence");
    T best = v[0];
    for (const T &x : v) if (key(best) < key(x)) best = x;
    return best;
}
template <typename T, typename F> T py_min_by(const vector<T> &v, F key) {
    if (v.empty()) throw invalid_argument("min() arg is an empty sequence");
    T best = v[0];
    for (const T &x : v) if (key(x) < key(best)) best = x;
    return best;
}"""),
    "py_keys": ("", """// 딕셔너리.keys(), 딕셔너리.values(): 리스트로
template <typename K, typename V> vector<K> py_keys(const map<K, V> &m) {
    vector<K> out;
    for (const auto &[k, v] : m) out.push_back(k);
    return out;
}
template <typename K, typename V> vector<V> py_values(const map<K, V> &m) {
    vector<V> out;
    for (const auto &[k, v] : m) out.push_back(v);
    return out;
}"""),
    "py_dict_pop": ("", """// 딕셔너리.pop(열쇠): 값을 꺼내고 지워요 (없으면 KeyError)
template <typename K, typename V> V py_dict_pop(map<K, V> &m, const K &k) {
    auto it = m.find(k);
    if (it == m.end()) throw out_of_range("KeyError");
    V v = it->second;
    m.erase(it);
    return v;
}
template <typename K, typename V> V py_dict_pop(map<K, V> &m, const K &k, const V &dflt) {
    auto it = m.find(k);
    if (it == m.end()) return dflt;
    V v = it->second;
    m.erase(it);
    return v;
}"""),
    "py_concat": ("", """// 리스트 + 리스트: 이어 붙인 새 리스트
template <typename T> vector<T> py_concat(vector<T> a, const vector<T> &b) {
    a.insert(a.end(), b.begin(), b.end());
    return a;
}
// 리스트.extend(다른 리스트)
template <typename T> void py_extend(vector<T> &a, vector<T> b) {
    a.insert(a.end(), b.begin(), b.end());
}"""),
    "py_capitalize": ("", """// 글자.capitalize(): 첫 글자만 대문자, 나머지는 소문자
string py_capitalize(string s) {
    for (int i = 0; i < (int)s.size(); i++) s[i] = i == 0 ? toupper((unsigned char)s[i]) : tolower((unsigned char)s[i]);
    return s;
}"""),
    "py_map": ("", """// list(map(함수, 리스트)), list(filter(함수, 리스트))
template <typename R, typename T, typename F> vector<R> py_map(const vector<T> &v, F f) {
    vector<R> out;
    for (const T &x : v) out.push_back(f(x));
    return out;
}
template <typename T, typename F> vector<T> py_filter(const vector<T> &v, F f) {
    vector<T> out;
    for (const T &x : v) if (f(x)) out.push_back(x);
    return out;
}"""),
    "py_divmod": ("py_floordiv,py_mod", """// divmod(a, b): (몫, 나머지)
pair<int, int> py_divmod(int a, int b) { return {py_floordiv(a, b), py_mod(a, b)}; }"""),
    "py_set_ops": ("", """// 집합 계산: a & b (둘 다), a | b (하나라도), a - b (a에만), a ^ b (한쪽에만)
template <typename T> set<T> py_set_and(const set<T> &a, const set<T> &b) {
    set<T> out;
    for (const T &x : a) if (b.count(x)) out.insert(x);
    return out;
}
template <typename T> set<T> py_set_or(set<T> a, const set<T> &b) {
    a.insert(b.begin(), b.end());
    return a;
}
template <typename T> set<T> py_set_sub(const set<T> &a, const set<T> &b) {
    set<T> out;
    for (const T &x : a) if (!b.count(x)) out.insert(x);
    return out;
}
template <typename T> set<T> py_set_xor(const set<T> &a, const set<T> &b) {
    set<T> out = py_set_sub(a, b);
    for (const T &x : b) if (!a.count(x)) out.insert(x);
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
    "py_str_more": ("", """// 글자.index(x): 없으면 ValueError
int py_str_index(const string &s, const string &x) {
    size_t p = s.find(x);
    if (p == string::npos) throw invalid_argument("substring not found");
    return (int)p;
}
// isupper/islower: 글자(알파벳)가 하나는 있고, 모두 대문자/소문자
bool py_isupper(const string &s) {
    bool any = false;
    for (char c : s) {
        if (islower((unsigned char)c)) return false;
        if (isupper((unsigned char)c)) any = true;
    }
    return any;
}
bool py_islower(const string &s) {
    bool any = false;
    for (char c : s) {
        if (isupper((unsigned char)c)) return false;
        if (islower((unsigned char)c)) any = true;
    }
    return any;
}
bool py_isalnum(const string &s) {
    if (s == "") return false;
    for (char c : s) if (!isalnum((unsigned char)c)) return false;
    return true;
}
bool py_isspace(const string &s) {
    if (s == "") return false;
    for (char c : s) if (!isspace((unsigned char)c)) return false;
    return true;
}
// title: 단어마다 첫 글자 대문자, swapcase: 대소문자 바꾸기
string py_title(string s) {
    bool start = true;
    for (char &c : s) {
        if (isalpha((unsigned char)c)) {
            c = start ? toupper((unsigned char)c) : tolower((unsigned char)c);
            start = false;
        } else {
            start = true;
        }
    }
    return s;
}
string py_swapcase(string s) {
    for (char &c : s) c = isupper((unsigned char)c) ? tolower((unsigned char)c) : toupper((unsigned char)c);
    return s;
}
string py_lstrip(const string &s) {
    size_t a = 0;
    while (a < s.size() && isspace((unsigned char)s[a])) a++;
    return s.substr(a);
}
string py_rstrip(const string &s) {
    size_t b = s.size();
    while (b > 0 && isspace((unsigned char)s[b - 1])) b--;
    return s.substr(0, b);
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
    "py_randint": ("", """// random 모듈: 파이썬과 같은 수가 나오지는 않아요
bool py_random_ready = false;
void py_seed(int n) { srand(n); py_random_ready = true; }
// random.randint(a, b): a부터 b까지
int py_randint(int a, int b) {
    if (!py_random_ready) { srand(time(nullptr)); py_random_ready = true; }
    return a + rand() % (b - a + 1);
}
// random.random(): 0 이상 1 미만 실수, random.uniform(a, b): a ~ b 실수
double py_random() {
    if (!py_random_ready) { srand(time(nullptr)); py_random_ready = true; }
    return rand() / (RAND_MAX + 1.0);
}
double py_uniform(double a, double b) { return a + (b - a) * py_random(); }"""),
    "py_gcd": ("", """int py_gcd(int a, int b) {
    if (a < 0) a = -a;
    if (b < 0) b = -b;
    while (b != 0) { int t = a % b; a = b; b = t; }
    return a;
}"""),
}
HELPER_ORDER = list(HELPERS)

BUILTIN_RESULT = {
    "input": STR, "len": INT, "str": STR, "format": STR, "int": INT, "float": FLOAT, "bool": BOOL, "abs": None, "round": INT,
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
        self.vararg = node.args.vararg.arg if node.args.vararg else None  # def f(*nums): nums는 리스트
        self.vararg_type = None  # 원소 타입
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


def flat_targets(targets):
    """a, (b[i], c.x) = … 의 안쪽 대상들을 하나씩 꺼내요"""
    out = []
    for t in targets:
        if isinstance(t, (ast.Tuple, ast.List)):
            out += flat_targets(t.elts)
        elif isinstance(t, ast.Starred):
            out += flat_targets([t.value])
        else:
            out.append(t)
    return out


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


# ---------- import game → #include "game.h" (N3) ----------
# 파이썬 game 명령 → C++ game:: 명령. 매개변수는 (파이썬 이름, 종류, C++ 기본값) 차례예요.
# 종류: n 수, i 정수, b 참거짓, t 글자, s 무엇이든 글자로(str), c 색 ("red" 나 (r, g, b) / (r, g, b, a))
_N = lambda name, d=None: (name, "n", d)  # noqa: E731
GAME_FUNCS = {
    "screen": ([("width", "i", "960"), ("height", "i", "540")], NONE),
    "clear": ([("color", "c", '"black"')], NONE),
    "rect": ([_N("x"), _N("y"), _N("w"), _N("h"), ("color", "c", '"white"'), _N("line", "0"), _N("round", "0")], NONE),
    "circle": ([_N("x"), _N("y"), _N("r"), ("color", "c", '"white"'), _N("line", "0")], NONE),
    "ellipse": ([_N("x"), _N("y"), _N("rx"), _N("ry"), ("color", "c", '"white"'), _N("line", "0")], NONE),
    "line": ([_N("x1"), _N("y1"), _N("x2"), _N("y2"), ("color", "c", '"white"'), _N("width", "2")], NONE),
    "text": ([("s", "s", None), _N("x"), _N("y"), _N("size", "24"), ("color", "c", '"white"'), ("align", "t", '"left"'),
              ("bold", "b", "false"), _N("width", "0")], NONE),
    "push": ([], NONE), "pop": ([], NONE), "quit": ([], NONE),
    "translate": ([_N("x"), _N("y")], NONE),
    "rotate": ([_N("degrees")], NONE),
    "scale": ([_N("sx"), _N("sy", "")], NONE),
    "opacity": ([_N("alpha")], NONE),
    "blend": ([("mode", "t", '"normal"')], NONE),
    "load_image": ([("name", "t", None), ("url", "t", None)], NONE),
    "load_sheet": ([("name", "t", None), ("url", "t", None), ("frame_w", "i", None), ("frame_h", "i", None)], NONE),
    "key": ([("name", "t", None)], BOOL),
    "key_pressed": ([("name", "t", None)], BOOL),
    "key_released": ([("name", "t", None)], BOOL),
    "pointer_down": ([], BOOL),
    "sound": ([("name", "t", None), _N("volume", "1.0")], NONE),
    "tone": ([_N("freq"), _N("seconds", "0.15"), ("wave", "t", '"square"'), _N("volume", "0.3")], NONE),
    "time": ([], FLOAT), "fps": ([], FLOAT), "frame": ([], INT),
    "circles_touch": ([_N("x1"), _N("y1"), _N("r1"), _N("x2"), _N("y2"), _N("r2")], BOOL),
    "distance": ([_N("x1"), _N("y1"), _N("x2"), _N("y2")], FLOAT),
    "clamp": ([_N("v"), _N("lo"), _N("hi")], FLOAT),
    "lerp": ([_N("a"), _N("b"), _N("t")], FLOAT),
    # 아래는 모양이 달라서 game_call 이 따로 바꿔요
    "image": ([("name", "t", None), _N("x"), _N("y"), _N("w", "0"), _N("h", "0"), _N("angle", "0"), _N("alpha", "1"),
               ("flip", "b", "false"), ("center", "b", "true")], NONE),
    "touch_controls": ([("on", "b", "true"), ("buttons", "t", '"AB"')], NONE),
    "darkness": ([_N("amount", "0.85"), ("lights", "x", None), ("color", "c", '"#03020a"')], NONE),
    "polygon": ([("points", "x", None), ("color", "c", '"white"'), _N("line", "0")], NONE),
    "pixel_art": ([("name", "t", None), ("rows", "x", None), ("colors", "x", None), ("pixel", "i", "1")], NONE),
    "overlaps": ([("a", "x", None), ("b", "x", None)], BOOL),
    "pointer": ([], list_of(FLOAT)),
    "tapped": ([], list_of(FLOAT)),
    "image_size": ([("name", "t", None)], ("tuple", FLOAT, FLOAT)),
}
GAME_ATTRS = {"WIDTH": ("game::width()", INT), "HEIGHT": ("game::height()", INT)}

HELPERS.update({
    "py_game_point": ("", """// game.pointer() / game.tapped(): 자리가 있으면 {x, y}, 없으면 빈 목록 (파이썬의 None)
vector<double> py_game_pointer() {
    double x, y;
    if (game::pointer(&x, &y)) return {x, y};
    return {};
}
vector<double> py_game_tapped() {
    double x, y;
    if (game::tapped(&x, &y)) return {x, y};
    return {};
}"""),
    "py_game_polygon": ("", """// game.polygon([(x, y), ...]): 점 목록을 game::polygon 이 받는 숫자 배열로
template <typename P>
void py_game_polygon(const vector<P> &points, const string &color = "white", double line = 0) {
    vector<double> xy;
    for (const P &p : points) {
        xy.push_back(p.first);
        xy.push_back(p.second);
    }
    game::polygon(xy.data(), (int)points.size(), color, line);
}"""),
    "py_game_pixel_art": ("", """// game.pixel_art(이름, 줄들, {글자: 색}, pixel): 팔레트를 "Y=#ffd685 O=#8cdcff" 글자로
void py_game_pixel_art(const string &name, const vector<string> &rows, const map<string, string> &colors, int pixel = 1) {
    string palette;
    for (const auto &kv : colors) palette += kv.first + "=" + kv.second + " ";
    vector<const char *> lines;
    for (const string &r : rows) lines.push_back(r.c_str());
    game::pixel_art(name, lines.data(), (int)lines.size(), palette, pixel);
}"""),
})
HELPER_ORDER = list(HELPERS)

# 게임 코드에서는 None 을 '없음' 으로 쓰는 목록(game.tapped() 같은)에 넣을 수 있어요
_game_mode = [False]


class GameMixin:
    """import game 을 쓰는 코드 바꾸기 (Converter 가 물려받아요)."""

    def game_attr(self, e):
        if e.attr in GAME_ATTRS:
            return GAME_ATTRS[e.attr]
        self.unsupported(e, f"game.{e.attr}")

    def game_type(self, f):
        spec = GAME_FUNCS.get(f.attr)
        return spec[1] if spec else UNKNOWN

    def game_args(self, e, name, params):
        """위치·이름으로 준 값을 C++ 의 차례대로 (빠진 가운데 값은 기본값으로 채워요)."""
        got = [None] * len(params)
        if len(e.args) > len(params):
            self.unsupported(e, f"game.{name}() 에 값 {len(e.args)}개")
        for i, a in enumerate(e.args):
            if isinstance(a, ast.Starred):
                self.unsupported(e, f"game.{name}(*…)")
            got[i] = a
        names = [p[0] for p in params]
        for kw in e.keywords:
            if kw.arg not in names:
                self.unsupported(e, f"game.{name}() 의 {kw.arg}=")
            got[names.index(kw.arg)] = kw.value
        last = max((i for i, g in enumerate(got) if g is not None), default=-1)
        for i, (pname, kind, default) in enumerate(params):
            if got[i] is None and i < last and default is None:
                self.unsupported(e, f"game.{name}() 에 {pname} 값이 없어요")
        return got[:last + 1]

    def game_value(self, a, kind, default, e):
        if a is None:
            return default
        if isinstance(a, ast.Constant) and a.value is None:
            return default if default not in (None, "") else self.unsupported(e, "None")
        if kind == "n":
            return self.expr(a, FLOAT)[0]
        if kind == "i":
            return self.expr(a, INT)[0]
        if kind == "b":
            return self.cond(a)
        if kind == "s":
            return self.to_str(a)
        if kind == "c":
            return self.game_color(a)
        if kind == "t":
            if self.type_of(a, self.env) != STR:
                self.unsupported(a, "game 명령의 글자 자리에 글자가 아닌 값")
            return self.expr(a, STR)[0]
        self.unsupported(a, "이런 game 값")

    def game_color(self, a):
        """색: "red" → "red", (255, 0, 0) → game::rgb(255, 0, 0), (r, g, b, 0.5) → game::rgba(…)"""
        if isinstance(a, (ast.Tuple, ast.List)) and len(a.elts) in (3, 4):
            rgb = ", ".join(self.expr(x, INT)[0] for x in a.elts[:3])
            if len(a.elts) == 3:
                return f"game::rgb({rgb})"
            return f"game::rgba({rgb}, {self.expr(a.elts[3], FLOAT)[0]})"
        if self.type_of(a, self.env) == STR:
            return self.expr(a, STR)[0]
        self.unsupported(a, "색 자리에는 \"red\" 같은 글자나 (r, g, b) 를 써 주세요. 이런 색 값")

    def game_items(self, a, n, e):
        """(x, y, w, h) 같은 값 n 개를 하나씩: 묶음 글자면 그대로, 변수면 get<i> 나 [i]"""
        if isinstance(a, (ast.Tuple, ast.List)) and len(a.elts) == n:
            return [self.expr(x, FLOAT)[0] for x in a.elts]
        t = self.type_of(a, self.env)
        code = self.expr_paren(a, 16)
        if is_tuple(t) and len(t) == n + 1:
            if n == 2:
                return [f"{code}.first", f"{code}.second"]
            return [f"get<{i}>({code})" for i in range(n)]
        if t and t[0] == "list":
            return [f"{code}[{i}]" for i in range(n)]
        self.unsupported(e, f"값 {n}개 묶음이 아닌 값")

    def game_call(self, e, m):
        if m not in GAME_FUNCS:
            self.unsupported(e, f"game.{m}()")
        params, ret = GAME_FUNCS[m]
        got = self.game_args(e, m, params)
        vals = lambda: [self.game_value(a, k, d, e) for a, (_, k, d) in zip(got, params)]  # noqa: E731
        if m == "pointer" or m == "tapped":
            self.need("py_game_point")
            return f"py_game_{m}()", 16
        if m == "image_size":
            n = vals()[0]
            return f"make_pair(game::image_width({n}), game::image_height({n}))", 16
        if m == "overlaps":
            a = self.game_items(got[0], 4, e) + self.game_items(got[1], 4, e)
            return f"game::overlaps({', '.join(a)})", 16
        if m == "polygon":
            self.need("py_game_polygon")
            pts = got[0]
            want = list_of(("tuple", FLOAT, FLOAT))
            code = self.expr(pts, want)[0] if isinstance(pts, ast.List) else self.expr(pts)[0]
            rest = [self.game_value(a, k, d, e) for a, (_, k, d) in zip(got[1:], params[1:])]
            return f"py_game_polygon({', '.join([code] + rest)})", 16
        if m == "pixel_art":
            self.need("py_game_pixel_art")
            self.includes.add("map")
            name = self.game_value(got[0], "t", None, e)
            rows = self.expr(got[1], list_of(STR))[0]
            colors = "{}" if len(got) < 3 or got[2] is None else self.expr(got[2], dict_of(STR, STR))[0]
            if isinstance(got[1], ast.List):
                rows = f"vector<string>{rows}" if rows.startswith("{") else rows
            if colors.startswith("{"):
                colors = f"map<string, string>{colors}"
            pixel = [self.game_value(got[3], "i", "1", e)] if len(got) > 3 else []
            return f"py_game_pixel_art({', '.join([name, rows, colors] + pixel)})", 16
        if m == "touch_controls":
            out = [self.game_value(got[0], "b", "true", e)] if got else []
            if len(got) > 1:
                b = got[1]
                if not (isinstance(b, (ast.Tuple, ast.List)) and all(isinstance(x, ast.Constant) and isinstance(x.value, str) for x in b.elts)):
                    self.unsupported(e, "game.touch_controls 의 buttons (('A', 'B') 처럼 써 주세요)")
                out.append(self.strlit("".join(x.value for x in b.elts)))
            return f"game::touch_controls({', '.join(out)})", 16
        if m == "darkness":
            lights = []
            if len(got) > 1 and got[1] is not None:
                ls = got[1]
                if not isinstance(ls, (ast.List, ast.Tuple)):
                    self.unsupported(e, "game.darkness 의 lights (빛 목록을 [(x, y, 반지름), …] 로 바로 써 주세요)")
                for one in ls.elts:
                    if not isinstance(one, ast.Tuple) or len(one.elts) not in (3, 4):
                        self.unsupported(one, "빛은 (x, y, 반지름) 이나 (x, y, 반지름, 부드러움) 이에요. 이런 빛")
                    lights.append(f"game::light({', '.join(self.expr(x, FLOAT)[0] for x in one.elts)})")
            args = []
            if got:
                args.append(self.game_value(got[0], "n", "0.85", e))
            if len(got) > 2:
                args.append(self.game_value(got[2], "c", '"#03020a"', e))
            call = f"game::darkness({', '.join(args)})"
            return (f"({', '.join(lights + [call])})", 1) if lights else (call, 16)
        if m == "image":
            names = [p[0] for p in params]
            for kw in e.keywords:
                if kw.arg in ("part",):
                    self.unsupported(e, "game.image 의 part=")
            frame = next((kw.value for kw in e.keywords if kw.arg == "frame"), None)
            if frame is not None:
                e2 = ast.Call(func=e.func, args=e.args, keywords=[k for k in e.keywords if k.arg != "frame"])
                got = self.game_args(e2, m, params)
                v = [self.game_value(a, k, d, e) for a, (_, k, d) in zip(got, params)]
                v += [d for (_, _, d) in params[len(v):]]
                # game::image_frame(이름, x, y, 칸, w, h, angle, flip) — 가운데 기준만 돼요
                return f"game::image_frame({v[0]}, {v[1]}, {v[2]}, {self.expr(frame, INT)[0]}, {v[3]}, {v[4]}, {v[5]}, {v[7]})", 16
            del names
        if m == "scale" and len(got) > 1 and got[1] is None:
            got = got[:1]
        return f"game::{m}({', '.join(vals())})", 16


class Converter(GameMixin):
    def __init__(self, source):
        self.source = source
        self.lines = source.splitlines()
        self.notes = []
        self.helpers = set()
        self.includes = {"iostream", "string", "vector"}
        self.funcs = {}
        self.globals = {}  # 함수 안에서도 쓰는 모듈 변수: 이름 → 타입
        self.tmp = 0
        self.arg_temps = []  # user_call이 모으는 (타입, 이름, 값)
        self.dict_order_lines = []  # 딕셔너리를 순서대로 도는 줄들
        self.loop_flags = []  # 반복문마다: else가 있으면 break 표시 변수 이름
        self.repr_needed = set()  # 리스트 안에서 출력하는 객체의 클래스들
        self.classes = {}
        self.cur_class = None
        self.cur = None
        self.env = {}
        self.ret_type = NONE
        self.game = False  # import game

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
        for dep in filter(None, HELPERS[helper][0].split(",")):  # 이 도우미가 쓰는 다른 도우미
            if dep.strip() not in self.helpers:
                self.need(dep.strip())
        if helper in ("py_str", "py_round", "py_fmod", "py_fixed"):
            self.includes.add("cmath")
            self.includes.add("cstdio")
            self.includes.add("cstdlib")
        if helper in ("py_contains", "py_remove", "py_index", "py_sorted", "py_sum"):
            self.includes.add("algorithm")
        if helper == "py_str":
            self.includes.update({"map", "set"})
        if helper in ("py_floordiv", "py_mod", "py_fmod", "py_div"):
            self.includes.add("stdexcept")
        if helper == "py_randint":
            self.includes.update({"cstdlib", "ctime"})
        if helper in ("py_upper", "py_strip", "py_split", "py_isdigit", "py_str_more", "py_capitalize", "py_format"):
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
            if isinstance(e.op, ast.Mod) and a == STR:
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
        if isinstance(e, ast.Tuple):
            return ("tuple",) + tuple(self.type_of(x, env) for x in e.elts)
        if isinstance(e, (ast.ListComp, ast.GeneratorExp)):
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
            if is_tuple(base):
                i = self.const_int(e.slice)
                return base[1:][i] if i is not None and -len(base) < i < len(base) - 1 else UNKNOWN
            return UNKNOWN
        if isinstance(e, ast.Call):
            return self.call_type(e, env)
        if isinstance(e, ast.Attribute):
            if isinstance(e.value, ast.Name) and e.value.id == "math":
                return FLOAT
            if self.game and isinstance(e.value, ast.Name) and e.value.id == "game" and e.attr in GAME_ATTRS:
                return GAME_ATTRS[e.attr][1]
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
                    return t[1] if t and t[0] in ("list", "set", "dict") else UNKNOWN
                t = UNKNOWN
                for a in e.args:
                    t = merge(t, self.type_of(a, env))
                return t
            if n == "sum" and e.args:
                t = self.type_of(e.args[0], env)
                return t[1] if t and t[0] == "list" else INT
            if n == "sorted" and e.args:
                t = self.type_of(e.args[0], env)
                return list_of(t[1]) if t and t[0] in ("list", "set", "dict") else list_of(STR) if t == STR else t
            if n == "divmod":
                return ("tuple", INT, INT)
            if n == "pow" and len(e.args) == 2:
                return merge(self.type_of(e.args[0], env), self.type_of(e.args[1], env))
            if n in ("any", "all"):
                return BOOL
            if n in ("map", "filter") and len(e.args) == 2:
                # map(…)도 리스트로 다뤄요
                return self.call_type(ast.Call(func=ast.Name(id="list", ctx=ast.Load()), args=[e], keywords=[]), env)
            if n == "list" and e.args and isinstance(e.args[0], ast.Call) and isinstance(e.args[0].func, ast.Name) \
                    and e.args[0].func.id in ("map", "filter") and len(e.args[0].args) == 2:
                inner = e.args[0]
                seq_t = self.type_of(inner.args[1], env)
                et = seq_t[1] if seq_t and seq_t[0] == "list" else UNKNOWN
                if inner.func.id == "filter":
                    return list_of(et)
                return list_of(self.key_type(inner.args[0], et, env))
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
                if m == "choice" and f"{e.args and 1}" == "1":
                    st = self.type_of(e.args[0], env)
                    return st[1] if st and st[0] == "list" else UNKNOWN
                return {"randint": INT, "uniform": FLOAT, "random": FLOAT, "seed": NONE}.get(m, UNKNOWN)
            if self.game and isinstance(f.value, ast.Name) and f.value.id == "game" and "game" not in env:
                return self.game_type(f)
            if obj == STR:
                if m in ("upper", "lower", "strip", "replace", "lstrip", "rstrip", "capitalize", "title", "join", "format", "swapcase"):
                    return STR
                if m == "split":
                    return list_of(STR)
                if m in ("find", "count", "index"):
                    return INT
                if m in ("startswith", "endswith", "isdigit", "isalpha", "isupper", "islower", "isalnum", "isspace"):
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
                if m == "keys":
                    return list_of(obj[1])
                if m == "values":
                    return list_of(obj[2])
                if m == "items":
                    return list_of(("tuple", obj[1], obj[2]))
        return UNKNOWN

    def key_type(self, k, et, env):
        """key=로 준 함수가 돌려주는 값의 타입"""
        if isinstance(k, ast.Lambda) and len(k.args.args) == 1:
            inner = dict(env)
            inner[k.args.args[0].arg] = et
            return self.type_of(k.body, inner)
        if isinstance(k, ast.Name):
            if k.id in self.funcs:
                return self.funcs[k.id].ret or UNKNOWN
            return {"len": INT, "str": STR, "int": INT, "float": FLOAT, "abs": et, "bool": BOOL}.get(k.id, UNKNOWN)
        if isinstance(k, ast.Attribute):
            if isinstance(k.value, ast.Name) and k.value.id == "str" and k.attr in ("lower", "upper"):
                return STR
            t = self.type_of(k.value, env)
            if t and t[0] == "dict" and k.attr == "get":
                return t[2]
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
        elif isinstance(target, (ast.Tuple, ast.List)) and t and t[0] == "list":
            for x in target.elts:   # for x, y, r in [[1, 2, 3], …]: 안쪽 목록을 풀어요
                self.bind_for_target(x, t[1], env)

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
                if getattr(target, "vararg", None):
                    for a in node.args[len(target.params):]:
                        target.vararg_type = merge(target.vararg_type, self.type_of(a, env))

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
        elif isinstance(tg, (ast.Tuple, ast.List)):
            # a, b = f() (튜플), a, b = map(int, …) (리스트)
            parts = list(t[1:]) if is_tuple(t) and len(t) == len(tg.elts) + 1 else \
                [t[1]] * len(tg.elts) if t and t[0] == "list" else [UNKNOWN] * len(tg.elts)
            for x, xt in zip(tg.elts, parts):
                self.infer_target(x, None, xt, env)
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
        if self.game:
            # 게임 반복이 부르는 함수: update(dt) 의 dt 는 실수, update/draw 는 값을 돌려주지 않아요
            for name in ("update", "draw"):
                f = self.funcs.get(name)
                if f is None:
                    continue
                if name == "update" and len(f.params) == 1 and f.param_types[0] is None:
                    f.param_types[0] = FLOAT
                if len(f.params) > (1 if name == "update" else 0):
                    self.note(f.node, f"게임 반복은 {name}({'dt' if name == 'update' else ''}) 모양으로 불러요")
        # 0으로 나누기를 except로 받는 프로그램이면 / 도 검사해요 (아니면 그냥 / 로 둬요)
        self.check_div = any(isinstance(n, ast.ExceptHandler) and (
            n.type is None or (isinstance(n.type, ast.Name) and n.type.id in ("ZeroDivisionError", "ArithmeticError", "Exception", "BaseException")))
            for n in ast.walk(tree))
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
                if f.vararg:
                    env[f.vararg] = list_of(f.vararg_type or UNKNOWN)
                for i, d in enumerate(f.defaults):
                    idx = len(f.params) - len(f.defaults) + i
                    f.param_types[idx] = merge(f.param_types[idx], self.type_of(d, {}))
                    env[f.params[idx]] = f.param_types[idx]
                self.infer_block(f.node.body, env, f)
                f.locals = env
                # global 로 바꾸는 변수: 함수 안에서 넣은 값의 타입도 전역 변수의 타입에 보태요 (x = 0 → x += 0.5 면 실수)
                for n in {n for st in ast.walk(f.node) if isinstance(st, ast.Global) for n in st.names}:
                    if n in self.global_names and n in env:
                        self.globals[n] = merge(self.globals.get(n), env[n])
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
        func_code = class_code + self.repr_functions() + func_code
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
        if self.game:
            head += '\n#include "game.h"   // 불씨 게임 엔진 (파이썬 import game 과 같은 명령)'
        helper_code = [HELPERS[h][1] for h in HELPER_ORDER if h in self.helpers]
        banner = "// 불씨가 파이썬 코드를 C++로 바꿨어요."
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
        if self.dict_order_lines:
            lines = ", ".join(str(n) for n in sorted(self.dict_order_lines))
            self.notes.append(f"{lines}번째 줄: 파이썬 딕셔너리는 넣은 순서대로 돌지만, C++의 map은 열쇠 순서"
                              "(작은 수부터, 글자는 사전 순)로 돌아요. 출력 순서가 다를 수 있어요")
        return {"ok": True, "code": code, "notes": self.notes}

    def handle_import(self, s):
        names = [a.name for a in s.names] if isinstance(s, ast.Import) else [s.module]
        for n in names:
            if n == "math":
                self.includes.add("cmath")
            elif n == "game" and isinstance(s, ast.Import) and not s.names[names.index(n)].asname:
                self.game = True
                _game_mode[0] = True
            elif n == "random":
                self.need("py_randint")
                self.note(s, "random은 C++의 rand()로 바꿨어요. 파이썬과 같은 수가 나오지는 않아요")
            else:
                self.note(s, f"모듈 {n}은(는) 아직 C++로 바꾸지 못해요")

    # ---------- 함수 ----------
    def emit_function(self, f):
        self.cur = f
        self.env = dict(f.locals)
        if f.node.args.kwarg or f.node.args.kwonlyargs:
            self.unsupported(f.node, "**kwargs나 * 뒤의 이름 매개변수")
        if f.vararg and f.defaults:
            self.unsupported(f.node, "기본값이 있는 매개변수와 *매개변수를 함께 쓰기")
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
        if f.vararg:
            et = f.vararg_type if known(f.vararg_type) else INT
            if not known(f.vararg_type):
                self.note(f.node, f"함수 {f.name}의 *{f.vararg}에 들어오는 값의 타입을 알 수 없어서 int로 두었어요")
            t = list_of(et)
            self.env[f.vararg] = t
            # def f(*nums) → f(const vector<int> &nums): 부르는 곳에서 f({1, 2, 3})처럼 묶어서 넘겨요
            params.append((f"{self.param_cpp_type(f, f.vararg, t)}{cname(f.vararg)}", ""))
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
                for tg in flat_targets(targets):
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
                for tg in flat_targets(targets):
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
            sig = f"string {self.method_cpp_name(m)}(){const}"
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
        if meth.name == "__repr__" and meth.cls is not None and self.find_method(meth.cls.name, "__str__") is not None:
            return "repr"  # __str__도 있으면 따로: str()은 print용, repr()은 리스트 안에서 보일 때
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
        def root_of(e):
            while isinstance(e, ast.Subscript):
                e = e.value
            return e
        for node in ast.walk(f.node):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                r = root_of(node.func.value)
                if isinstance(r, ast.Name) and r.id == name and node.func.attr in (
                        "append", "insert", "pop", "remove", "sort", "reverse", "clear", "extend", "add", "update",
                        "discard", "setdefault", "popitem"):
                    return True
            if isinstance(node, (ast.Assign, ast.AugAssign, ast.Delete)):
                targets = node.targets if isinstance(node, (ast.Assign, ast.Delete)) else [node.target]
                for t in flat_targets(targets):
                    if isinstance(t, ast.Subscript) and isinstance(root_of(t), ast.Name) and root_of(t).id == name:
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
                return ind + self.print_stmt(s.value, ind)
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
        if isinstance(s, (ast.While, ast.For)):
            # for/while … else: break 없이 끝까지 돌았을 때만 else를 해요 → break할 때 표시해 두는 변수
            flag = None
            if s.orelse:
                self.tmp += 1
                flag = f"broke{self.tmp}"
            self.loop_flags.append(flag)
            try:
                if isinstance(s, ast.While):
                    cond = self.cond(s.test)
                    body = self.block(s.body, depth + 1, set(declared))
                    code = f"{ind}while ({cond}) {{\n{body}{ind}}}"
                else:
                    code = self.for_stmt(s, depth, declared)
            finally:
                self.loop_flags.pop()
            if not flag:
                return code
            orelse = self.block(s.orelse, depth + 1, set(declared))
            return f"{ind}bool {flag} = false;\n{code}\n{ind}if (!{flag}) {{\n{orelse}{ind}}}"
        if isinstance(s, ast.Delete):
            return "\n".join(self.del_stmt(t, ind) for t in s.targets)
        if isinstance(s, ast.Break):
            if self.loop_flags and self.loop_flags[-1]:
                return f"{ind}{self.loop_flags[-1]} = true;\n{ind}break;"
            return f"{ind}break;"
        if isinstance(s, ast.Continue):
            return f"{ind}continue;"
        if isinstance(s, ast.Pass):
            return f"{ind}// (pass: 아무것도 하지 않아요)"
        if isinstance(s, ast.Return):
            if s.value is None:
                return f"{ind}return;" if self.cur is not None else f"{ind}return 0;"
            if self.ret_type == FLOAT and self.type_of(s.value, self.env) in (INT, BOOL) and self.cur is not None:
                self.note(s, f"함수 {self.cur.name}는 실수도 정수도 돌려줘서 C++에서는 모두 실수(double)로 돌려줘요. "
                             f"정수로 돌려주는 {ast.unparse(s.value)}도 {ast.unparse(s.value)}.0처럼 출력돼요")
            if isinstance(s.value, ast.Tuple) and is_tuple(self.ret_type) and len(self.ret_type) == len(s.value.elts) + 1:
                return f"{ind}return {self.elem_code(s.value, self.ret_type)};"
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
            if (isinstance(tg, ast.Subscript) and isinstance(tg.slice, ast.Slice) and tg.slice.lower is None
                    and tg.slice.upper is None and tg.slice.step is None and isinstance(tg.value, (ast.Name, ast.Attribute))):
                # a[:] = […] : 같은 리스트의 내용을 통째로 바꿔요 → a = […];
                vt = self.type_of(tg.value, self.env)
                out.append(f"{ind}{self.expr(tg.value)[0]} = {self.expr(s.value, vt)[0]};")
                continue
            if isinstance(tg, ast.Name):
                t = self.env.get(tg.id) or self.globals.get(tg.id) or self.type_of(s.value, self.env)
                vt = self.type_of(s.value, self.env)
                if known(t) and known(vt) and t != vt and not (is_num(t) and is_num(vt)) and not (t[0] == vt[0] == "list") and not (is_obj(t) and is_obj(vt)) \
                        and not (_game_mode[0] and NONE in (t, vt) and "list" in (t[0], vt[0])):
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
            elif isinstance(tg, (ast.Tuple, ast.List)) and not isinstance(s.value, (ast.Tuple, ast.List)):
                vt = self.type_of(s.value, self.env)
                if vt and vt[0] == "list" and known(vt) and all(isinstance(x, (ast.Name, ast.Subscript, ast.Attribute)) for x in tg.elts):
                    # a, b = map(int, input().split()) : 리스트를 받아 두고 하나씩 꺼내요
                    self.tmp += 1
                    tn = f"tmp{self.tmp}"
                    out.append(f"{ind}{cpp_type(vt)} {tn} = {self.expr(s.value, vt)[0]};")
                    for i, x in enumerate(tg.elts):
                        if isinstance(x, ast.Name):
                            out.append(self.declare(x.id, self.env.get(x.id) or vt[1], f"{tn}[{i}]", declared, ind))
                        else:
                            out.append(f"{ind}{self.expr(x)[0]} = {tn}[{i}];")
                    continue
                if not (is_tuple(vt) and len(vt) == len(tg.elts) + 1 and known(vt)):
                    self.unsupported(s, "이런 모양의 나눠 넣기(a, b = …)")
                code = self.expr(s.value, vt)[0]
                names = [x.id if isinstance(x, ast.Name) else None for x in tg.elts]
                if all(n and n not in declared and n not in self.global_names_for_scope()
                       for n in names) and len(set(names)) == len(names):
                    # lo, hi = min_max(…)  →  auto [lo, hi] = min_max(…);
                    for n, xt in zip(names, vt[1:]):
                        declared.add(n)
                        self.env[n] = xt
                    out.append(f"{ind}auto [{', '.join(cname(n) for n in names)}] = {code};")
                    continue
                self.tmp += 1
                tn = f"tmp{self.tmp}"
                out.append(f"{ind}{cpp_type(vt)} {tn} = {code};")
                for i, (x, xt) in enumerate(zip(tg.elts, vt[1:])):
                    part = f"{tn}.{'first' if i == 0 else 'second'}" if len(vt) == 3 else f"get<{i}>({tn})"
                    if isinstance(x, ast.Name):
                        out.append(self.declare(x.id, self.env.get(x.id) or xt, part, declared, ind))
                    else:
                        out.append(f"{ind}{self.expr(x)[0]} = {part};")
            elif isinstance(tg, (ast.Tuple, ast.List)):
                if len(s.value.elts) != len(tg.elts):
                    self.unsupported(s, "이런 모양의 나눠 넣기(a, b = …)")
                pairs = list(zip(tg.elts, s.value.elts))
                if (len(pairs) == 2 and all(isinstance(x, ast.Name) for x, _ in pairs)
                        and isinstance(pairs[0][1], ast.Name) and isinstance(pairs[1][1], ast.Name)
                        and pairs[0][0].id == pairs[1][1].id and pairs[1][0].id == pairs[0][1].id):
                    out.append(f"{ind}swap({cname(pairs[0][0].id)}, {cname(pairs[1][0].id)});")
                    continue
                if all(isinstance(x, ast.Name) for x, _ in pairs) and \
                        not ({x.id for x, _ in pairs} & {n.id for _, v in pairs for n in ast.walk(v) if isinstance(n, ast.Name)}):
                    # x, y = 480, 270 : 오른쪽에 왼쪽 이름이 없으면 차례대로 넣어도 같아요
                    for x, v in pairs:
                        t = self.env.get(x.id) or self.globals.get(x.id) or self.type_of(v, self.env)
                        out.append(self.declare(x.id, t, self.expr(v, t)[0], declared, ind))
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
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "enumerate" \
                and isinstance(s.target, ast.Tuple) and len(s.target.elts) == 2 and isinstance(s.target.elts[0], ast.Name) \
                and (isinstance(s.target.elts[1], ast.Tuple) or not isinstance(self.type_of(it.args[0], self.env), tuple)
                     or self.type_of(it.args[0], self.env)[0] not in ("list", "str")):
            # for i, (a, b) in enumerate(…), enumerate(딕셔너리.items()) : 번호는 따로 세요
            src = it.args[0]
            et = self.iter_elem_type(src, self.env)
            start = self.expr(it.args[1], INT)[0] if len(it.args) > 1 else "0"
            i_name, _ = loop_var(s.target.elts[0].id, INT)
            second = s.target.elts[1]
            seq_node = src.func.value if isinstance(src, ast.Call) and isinstance(src.func, ast.Attribute) and src.func.attr == "items" else src
            st = self.type_of(seq_node, self.env)
            if st and st[0] == "dict" and seq_node is src:
                et = st[1]
            if st and st[0] == "dict":
                self.dict_order_note(s)
            if not known(et):
                self.unsupported(s, "무엇을 돌지 알 수 없는 enumerate")
            if isinstance(second, ast.Tuple):
                if not (is_tuple(et) and len(et) == len(second.elts) + 1 and all(isinstance(x, ast.Name) for x in second.elts)):
                    self.unsupported(s, "이런 enumerate")
                names = [loop_var(x.id, xt)[0] for x, xt in zip(second.elts, et[1:])]
                head_var = f"[{', '.join(names)}]"
                vt = "const auto &"
            elif st and st[0] == "dict" and seq_node is src:
                self.tmp += 1
                head_var = f"[{loop_var(second.id, et)[0]}, v{self.tmp}]"
                vt = "const auto &"
            else:
                head_var = loop_var(second.id, et)[0]
                vt = "const auto &" if seq_node is not src else cpp_type(et) + " "
            seq = self.expr(seq_node)[0]
            if st == STR:
                self.need("py_chars")
                seq = f"py_chars({seq})"
            self.tmp += 1
            k = f"k{self.tmp}"
            body = self.block(s.body, depth + 1, inner)
            return (f"{ind}int {k} = 0;\n{ind}for ({vt}{head_var} : {seq}) {{\n"
                    f"{ind}    int {i_name} = {start} + {k}++;\n{body}{ind}}}")
        if isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == "enumerate":
            if not (isinstance(s.target, ast.Tuple) and len(s.target.elts) == 2 and all(isinstance(e, ast.Name) for e in s.target.elts)):
                self.unsupported(s, "이런 enumerate")
            seq_t = self.type_of(it.args[0], self.env)
            seq = f"string({self.expr(it.args[0])[0]})" if isinstance(it.args[0], ast.Constant) else self.expr_paren(it.args[0], 15)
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
            if dt and dt[0] == "dict":
                self.dict_order_note(s)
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
        if isinstance(s.target, ast.Tuple) and all(isinstance(x, ast.Name) for x in s.target.elts):
            et = self.iter_elem_type(it, self.env)
            if is_tuple(et) and len(et) == len(s.target.elts) + 1 and known(et) and not isinstance(it, ast.Call):
                self.tuple_type(it, et)
                vs = [loop_var(x.id, xt) for x, xt in zip(s.target.elts, et[1:])]
                body = self.block(s.body, depth + 1, inner)
                if all(fresh for _, fresh in vs):
                    return f"{ind}for (const auto &[{', '.join(n for n, _ in vs)}] : {self.expr(it)[0]}) {{\n{body}{ind}}}"
                # 반복이 끝난 뒤에도 쓰는 변수: 하나씩 꺼내서 넣어요
                self.tmp += 1
                item = f"item{self.tmp}"
                sets = "".join(f"{ind}    {n} = {item}.{'first' if i == 0 else 'second'};\n" for i, (n, _) in enumerate(vs))
                return f"{ind}for ({cpp_type(et)} {item} : {self.expr(it)[0]}) {{\n{sets}{body}{ind}}}"
        if isinstance(s.target, ast.Tuple) and all(isinstance(x, ast.Name) for x in s.target.elts):
            et = self.iter_elem_type(it, self.env)
            if et and et[0] == "list" and known(et):
                # for x, y, r in stars (stars 는 [[x, y, r], …]): 안쪽 목록에서 하나씩 꺼내요
                self.tmp += 1
                item = f"item{self.tmp}"
                lines = [f"{ind}for (const {cpp_type(et)} &{item} : {self.expr(it)[0]}) {{"]
                used = {n.id for st in s.body for n in ast.walk(st) if isinstance(n, ast.Name)}
                for i, x in enumerate(s.target.elts):
                    if x.id not in used:
                        continue  # 쓰지 않는 값은 꺼내지 않아요
                    n, fresh = loop_var(x.id, et[1])
                    lines.append(f"{ind}    {cpp_type(et[1]) + ' ' if fresh else ''}{n} = {item}[{i}];")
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
            self.dict_order_note(s)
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
        if et[0] in ("list", "dict", "set") and s.target.id not in assigned_names(s.body):
            # 리스트 안의 리스트: 복사하지 않고 그대로 (파이썬처럼 s[1] += … 하면 원래 것이 바뀌어요)
            vt = "auto &"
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

    def del_stmt(self, tg, ind):
        """del 리스트[i], del 리스트[a:b], del 딕셔너리[열쇠]"""
        if not isinstance(tg, ast.Subscript):
            self.unsupported(tg, "변수 지우기 (del 이름)")
        t = self.type_of(tg.value, self.env)
        o = self.expr_paren(tg.value, 16)
        if t and t[0] == "dict":
            return f"{ind}{o}.erase({self.expr(tg.slice, t[1])[0]});"
        if not (t and t[0] == "list"):
            self.unsupported(tg, "이런 del")
        if isinstance(tg.slice, ast.Slice):
            if tg.slice.step is not None:
                self.unsupported(tg, "간격이 있는 슬라이스 지우기")
            self.need("py_slice")
            lo = self.expr(tg.slice.lower, INT)[0] if tg.slice.lower is not None else "0"
            hi = self.expr(tg.slice.upper, INT)[0] if tg.slice.upper is not None else f"(int){o}.size()"
            self.tmp += 1
            n = f"n{self.tmp}"
            # 음수 번호도 파이썬처럼
            return (f"{ind}int {n} = {o}.size();\n"
                    f"{ind}{o}.erase({o}.begin() + py_index_fix({lo}, {n}), {o}.begin() + max(py_index_fix({lo}, {n}), py_index_fix({hi}, {n})));")
        k = self.const_int(tg.slice)
        idx = f"{o}.size() - {-k}" if k is not None and k < 0 else self.expr(tg.slice, INT)[0]
        return f"{ind}{o}.erase({o}.begin() + {idx});"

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
            elif name in ("ZeroDivisionError", "ArithmeticError"):
                catch = "const domain_error &e"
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
               "Exception": "runtime_error", "RuntimeError": "runtime_error", "ZeroDivisionError": "domain_error",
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

    def prints_inside(self, e):
        """이 식이 부르는 사용자 함수/메서드가 (안에서 또 불러서라도) 화면에 출력하나요?"""
        if not hasattr(self, "_printers"):
            bodies = {n: f.node for n, f in self.funcs.items()}
            for c in self.classes.values():
                for m, f in c.methods.items():
                    bodies.setdefault(m, f.node)
                    bodies[c.name + "." + m] = f.node
            def called(node):
                out = set()
                for n in ast.walk(node):
                    if isinstance(n, ast.Call):
                        if isinstance(n.func, ast.Name):
                            out.add(n.func.id)
                        elif isinstance(n.func, ast.Attribute):
                            out.add(n.func.attr)
                return out
            calls = {n: called(b) for n, b in bodies.items()}
            pr = {n for n, cs in calls.items() if cs & {"print", "input"}}
            changed = True
            while changed:
                changed = False
                for n, cs in calls.items():
                    if n not in pr and cs & pr:
                        pr.add(n)
                        changed = True
            for c in self.classes.values():  # 객체를 만들 때 __init__이 출력하면
                if "__init__" in pr and c.methods.get("__init__") is not None and calls.get(c.name + ".__init__", set()) & (pr | {"print", "input"}):
                    pr.add(c.name)
            self._printers = pr
        for n in ast.walk(e):
            if isinstance(n, ast.Call):
                name = n.func.id if isinstance(n.func, ast.Name) else n.func.attr if isinstance(n.func, ast.Attribute) else None
                if name in self._printers or name == "input":
                    return True
        return False

    def print_stmt(self, call, ind=""):
        sep = " "
        end = "\\n"
        for kw in call.keywords:
            if kw.arg == "sep" and isinstance(kw.value, ast.Constant):
                sep = self.cstr_body(kw.value.value)
            elif kw.arg == "end" and isinstance(kw.value, ast.Constant):
                end = self.cstr_body(kw.value.value)
            else:
                self.unsupported(call, f"print의 {kw.arg}=")
        # 파이썬은 값을 모두 계산한 뒤 출력해요. 뒤쪽 값의 함수가 출력하면 앞에서 미리 계산해 둬요
        pre = []
        args = list(call.args)
        last = max((i for i, a in enumerate(args) if i > 0 and self.prints_inside(a)), default=0)
        for i in range(last + 1 if last else 0):
            a = args[i]
            if isinstance(a, (ast.Constant, ast.Name)) or isinstance(a, ast.Starred):
                continue
            t = self.type_of(a, self.env)
            if not known(t):
                continue
            self.tmp += 1
            name = f"tmp{self.tmp}"
            pre.append(f"{cpp_type(t)} {name} = {self.expr(a, t)[0]};")
            self.env[name] = t
            args[i] = ast.copy_location(ast.Name(id=name, ctx=ast.Load()), a)
        pieces = []
        for i, a in enumerate(args):
            if isinstance(a, ast.Starred):
                t = self.type_of(a.value, self.env)
                if not (t and t[0] in ("list", "set")) or not known(t[1]) or is_obj(t[1]):
                    self.unsupported(call, "print(*이런 값)")
                # print(*리스트): 원소들을 sep로 이어서 (빈 리스트면 아무것도 안 나와요)
                self.need("py_items")
                pieces.append(f'py_items({self.expr(a.value, t)[0]}, "{sep}", {"true" if i > 0 else "false"})')
                continue
            if i > 0 and sep:
                pieces.append(f'"{sep}"')
            pieces.append(self.out_expr(a))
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
        return "".join(p + "\n" + ind for p in pre) + "cout << " + " << ".join(merged) + ";"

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
        if t in (FLOAT, BOOL) or (t and t[0] in ("list", "dict", "set", "tuple")):
            if t[0] == "dict":
                self.dict_order_note(e)
            self.need_repr(e, t)
            self.need("py_str")
            return f"py_str({self.expr(e, t)[0]})"
        return self.expr_paren(e, 11)

    def need_repr(self, e, t):
        """리스트 안의 객체는 파이썬처럼 __repr__ 로 보여요 → py_repr(객체) 함수를 만들어 둬요"""
        if is_obj(t):
            meth = self.find_method(t[1], "__repr__")
            if meth is None:
                self.unsupported(e, f"__repr__이 없는 {t[1]} 객체가 든 것 출력 (파이썬도 <… object at 0x…> 처럼 나와요)")
            self.repr_needed.add(t[1])
            return
        if t and t[0] in ("list", "set", "dict", "tuple"):
            for x in t[1:]:
                self.need_repr(e, x)

    def repr_functions(self):
        out = []
        for name in [c.name for c in self.class_order() if c.name in self.repr_needed]:
            meth = self.find_method(name, "__repr__")
            if name in _ptr_classes:
                out.append(f"string py_repr(const {name} *x) {{ return x->{self.method_cpp_name(meth)}(); }}")
            else:
                out.append(f"string py_repr(const {name} &x) {{ return x.{self.method_cpp_name(meth)}(); }}")
        if not out:
            return []
        return ["// 리스트 안의 객체를 보여 주는 모양 (__repr__)\n" + "\n".join(out)]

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

    def bool_code(self, e):
        """참/거짓 값 (bool 타입). bool(0)처럼 숫자면 (bool)로 바꿔요"""
        if self.type_of(e, self.env) == BOOL:
            return self.cond(e)
        return f"(bool)({self.cond(e)})"

    def to_str(self, e):
        """값을 글자(string)로 (f-string, str())."""
        t = self.type_of(e, self.env)
        if t == STR:
            return self.expr(e, STR)[0]
        if t == INT:
            return f"to_string({self.expr(e)[0]})"
        if t == BOOL:
            self.need("py_str")
            return f"py_str({self.bool_code(e)})"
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
                if _game_mode[0] and want and want[0] == "list":
                    return f"{cpp_type(want)}()", 16  # 없음 = 빈 목록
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
            kinds = [self.type_of(x, self.env) for x in e.elts]
            kinds = [k for k in kinds if known(k)]
            if any(not (a == b or (is_num(a) and is_num(b)) or a[0] == b[0] == "list" or (is_obj(a) and is_obj(b)))
                   for a in kinds for b in kinds):
                self.unsupported(e, "여러 종류의 값이 섞인 리스트 (C++의 vector에는 한 종류만 넣어요. 튜플 (3, \"c\")로 바꿔 보세요)")
            t = self.type_of(e, self.env)
            if want and want[0] == "list" and known(want):
                t = want
            if not known(t):
                if not e.elts:
                    return "{}", 17
                self.unsupported(e, "원소 타입을 알 수 없는 리스트")
            return f"{cpp_type(t)}{{{', '.join(self.elem_code(x, t[1]) for x in e.elts)}}}", 16
        if isinstance(e, ast.Set):
            t = want if want and want[0] == "set" and known(want) else self.type_of(e, self.env)
            self.includes.add("set")
            return f"{cpp_type(t)}{{{', '.join(self.elem_code(x, t[1]) for x in e.elts)}}}", 16
        if isinstance(e, ast.Dict):
            t = want if want and want[0] == "dict" and known(want) else self.type_of(e, self.env)
            self.includes.add("map")
            if not e.keys:
                return "{}", 17
            items = ", ".join(f"{{{self.expr(k, t[1])[0]}, {self.expr(v, t[2])[0]}}}" for k, v in zip(e.keys, e.values))
            return f"{cpp_type(t)}{{{items}}}", 16
        if isinstance(e, (ast.ListComp, ast.GeneratorExp)):
            # (x for x in …)는 리스트로 만들어서 써요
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
            t = want if is_tuple(want) and len(want) == len(e.elts) + 1 and known(want) else self.type_of(e, self.env)
            return f"{self.tuple_type(e, t)}({self.tuple_items(e, t)})", 16
        self.unsupported(e, type(e).__name__)

    def tuple_type(self, e, t):
        if not known(t):
            self.unsupported(e, "원소 타입을 알 수 없는 튜플")
        if len(t) != 3:
            self.unsupported(e, "세 개 이상을 묶은 튜플 (두 개는 pair로 바꿔요)")
        self.includes.add("utility")
        return cpp_type(t)

    def tuple_items(self, e, t):
        return ", ".join(self.expr(x, xt)[0] for x, xt in zip(e.elts, t[1:]))

    def elem_code(self, x, t):
        """컨테이너 { … } 안의 원소: 튜플은 {a, b}로 짧게 써요"""
        if isinstance(x, ast.Tuple) and is_tuple(t) and len(t) == len(x.elts) + 1:
            self.tuple_type(x, t)
            return f"{{{self.tuple_items(x, t)}}}"
        return self.expr(x, t)[0]

    def attribute(self, e):
        """self.x → x (또는 this->x), 객체.x → 객체.x / 객체->x, 클래스.x → 클래스::x"""
        if self.game and isinstance(e.value, ast.Name) and e.value.id == "game" and "game" not in self.env:
            return self.game_attr(e)[0]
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
        extra = []
        if fi is not None and getattr(fi, "vararg", None):
            args, extra = list(args[:len(fi.params)]), list(args[len(fi.params):])
            if any(isinstance(a, ast.Starred) for a in extra):
                self.unsupported(call, "f(*리스트)처럼 풀어서 넘기기")
        for i, a in enumerate(args):
            pt = fi.param_types[i] if fi is not None and i < len(fi.param_types) else None
            code = self.expr(a, pt)[0]
            if self.arg_temps and pt is not None and known(pt) and not isinstance(a, (ast.Name, ast.Attribute, ast.Subscript)):
                decl = self.param_cpp_type(fi, fi.params[i], pt)
                if decl.endswith("&") and not decl.startswith("const"):
                    # 바꾸는 매개변수(참조)에 계산 결과를 넘기면: 이름 있는 복사본을 만들어 넘겨요
                    self.tmp += 1
                    name = f"tmp_arg{self.tmp}"
                    self.arg_temps[-1].append((cpp_type(pt), name, code))
                    code = name
            out.append(code)
        if fi is not None and getattr(fi, "vararg", None):
            vt = list_of(fi.vararg_type if known(fi.vararg_type) else INT)
            out.append(f"{cpp_type(vt)}{{{', '.join(self.expr(a, vt[1])[0] for a in extra)}}}")
        return ", ".join(out)

    def user_call(self, fi, e, make):
        """사용자 함수 부르기. 참조 매개변수에 계산 결과를 넘기면 [&](T tmp_arg1) { return f(tmp_arg1); }(값) 으로 감싸요."""
        self.arg_temps.append([])
        try:
            code = make(self.call_args(fi, e))
        finally:
            temps = self.arg_temps.pop()
        if not temps:
            return code
        ps = ", ".join(f"{ty} {nm}" for ty, nm, _ in temps)
        vs = ", ".join(c for _, _, c in temps)
        return f"[&]({ps}) {{ return {code}; }}({vs})"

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
                if v.conversion == ord("r") and spec is None:
                    # {x!r}: 글자는 '따옴표'까지 (repr)
                    t = self.type_of(v.value, self.env)
                    if is_obj(t):
                        self.need_repr(e, t)
                    elif not known(t):
                        self.unsupported(e, "타입을 알 수 없는 값의 !r")
                    self.need("py_str")
                    parts.append(f"py_repr({self.expr(v.value, t)[0]})")
                    continue
                if v.conversion not in (-1, ord("s")):
                    self.unsupported(e, "f-string의 !a 같은 변환")
                if spec is not None:
                    if any(not isinstance(x, ast.Constant) for x in spec.values):
                        self.unsupported(e, "f-string 형식 안의 {값}")
                    fmt = "".join(x.value for x in spec.values)
                    parts.append(self.format_code(v.value, fmt, e))
                    continue
                parts.append(self.to_str(v.value))
        if not parts:
            return 'string("")'
        if parts[0].startswith('"'):
            parts[0] = f"string({parts[0]})"
        return " + ".join(parts)

    def format_to_fstring(self, text, call):
        """"{} 님은 {:>3}살".format(a, b) → f"{a} 님은 {b:>3}살" 로 바꿔서 같은 방법으로 만들어요"""
        import string as _string
        if call.keywords:
            self.unsupported(call, "이름을 붙인 .format(이름=값)")
        values = []
        auto = 0
        try:
            pieces = list(_string.Formatter().parse(text))
        except ValueError:
            self.unsupported(call, "형식이 맞지 않는 .format()")
        for lit, field, spec, conv in pieces:
            if lit:
                values.append(ast.Constant(value=lit))
            if field is None:
                continue
            if conv:
                self.unsupported(call, ".format()의 !r 같은 변환")
            if field == "":
                idx = auto
                auto += 1
            elif field.isdigit():
                idx = int(field)
            else:
                self.unsupported(call, f".format()의 {{{field}}}")
            if idx >= len(call.args):
                self.unsupported(call, ".format()에 넣은 값이 모자라요")
            fs = ast.JoinedStr(values=[ast.Constant(value=spec)]) if spec else None
            values.append(ast.FormattedValue(value=call.args[idx], conversion=-1, format_spec=fs))
        node = ast.JoinedStr(values=values)
        return ast.copy_location(node, call)

    def percent_to_fstring(self, text, right, node):
        """"%s는 %5.1f" % (a, b) → f"{a}는 {b:5.1f}" 로 바꿔서 같은 방법으로 만들어요"""
        import re
        vals = list(right.elts) if isinstance(right, ast.Tuple) else [right]
        values = []
        pos = 0
        k = 0
        pat = re.compile(r"%([-+ #0]*)(\d+)?(?:\.(\d+))?([diouxXeEfFgGcs%])")
        for m in pat.finditer(text):
            if m.start() > pos:
                values.append(ast.Constant(value=text[pos:m.start()]))
            pos = m.end()
            flags, width, prec, conv = m.groups()
            if conv == "%":
                values.append(ast.Constant(value="%"))
                continue
            if k >= len(vals):
                self.unsupported(node, "% 형식에 넣은 값이 모자라요")
            v = vals[k]
            k += 1
            t = self.type_of(v, self.env)
            if conv in "diu" and t == FLOAT:
                v = ast.Call(func=ast.Name(id="int", ctx=ast.Load()), args=[v], keywords=[])
            spec = ""
            if "-" in flags:
                spec += "<"
            elif conv == "s" and width:
                spec += ">"  # %5s는 오른쪽에 붙어요
            spec += "+" if "+" in flags else " " if " " in flags else ""
            spec += "#" if "#" in flags else ""
            spec += "0" if "0" in flags and "-" not in flags and conv != "s" else ""
            spec += width or ""
            spec += "." + prec if prec is not None and conv != "s" else ""
            spec += {"i": "d", "u": "d", "s": ""}.get(conv, conv)
            if conv == "s" and prec is not None:
                spec += "." + prec
            if conv == "d" and spec == "d":
                spec = ""
            if conv in "fF" and prec is None:
                spec = spec[:-1] + ".6f"
            fs = ast.JoinedStr(values=[ast.Constant(value=spec)]) if spec else None
            values.append(ast.FormattedValue(value=v, conversion=-1, format_spec=fs))
        if pos < len(text):
            values.append(ast.Constant(value=text[pos:]))
        if k != len(vals):
            self.unsupported(node, "% 형식과 넣은 값의 수가 달라요")
        return ast.copy_location(ast.JoinedStr(values=values), node)

    def format_code(self, value, fmt, node):
        """값 하나를 형식 fmt로 글자로 (f"{x:>5}", format(x, ">5"))"""
        if fmt == "":
            return self.to_str(value)
        t = self.type_of(value, self.env)
        if fmt.startswith(".") and fmt.endswith("f") and fmt[1:-1].isdigit() and t in (INT, FLOAT):
            self.need("py_fixed")
            return f"py_fixed({self.expr(value)[0]}, {fmt[1:-1]})"
        if t not in (INT, FLOAT, STR, BOOL):
            self.unsupported(node, f"이런 값의 형식 {{:{fmt}}}")
        self.need("py_format")
        self.includes.add("cctype")
        code = self.expr(value, t)[0]
        if t == BOOL:
            code = f"(int)({code})"
        return f"py_format({code}, {self.strlit(fmt)})"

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
        if a and a[0] == "set" and b and b[0] == "set" and type(op) in (ast.BitAnd, ast.BitOr, ast.Sub, ast.BitXor):
            t = merge(a, b)
            name = {ast.BitAnd: "and", ast.BitOr: "or", ast.Sub: "sub", ast.BitXor: "xor"}[type(op)]
            self.need("py_set_ops")
            return f"py_set_{name}({self.expr(e.left, t)[0]}, {self.expr(e.right, t)[0]})", 16
        if isinstance(op, ast.Add):
            if a == STR or b == STR:
                left = self.expr_paren(e.left, 12, STR)
                if isinstance(e.left, ast.Constant) and isinstance(e.right, ast.Constant):
                    left = f"string({left})"
                return f"{left} + {self.expr_paren(e.right, 13, STR)}", 12
            if a and a[0] == "list":
                t = self.type_of(e, self.env)
                if not known(t):
                    self.unsupported(e, "원소 타입을 알 수 없는 리스트 + 리스트")
                self.need("py_concat")
                return f"py_concat({self.expr(e.left, t)[0]}, {self.expr(e.right, t)[0]})", 16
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
            if self.check_div and self.const_int(e.right) in (None, 0) and not (isinstance(e.right, ast.Constant) and e.right.value):
                self.need("py_div")
                return f"py_div({self.expr(e.left)[0]}, {self.expr(e.right)[0]})", 16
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
                if not isinstance(e.left, ast.Constant):
                    self.unsupported(e, "글자가 그대로 적히지 않은 % 형식")
                return self.fstring(self.percent_to_fstring(e.left.value, e.right, e)), 12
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
                hay = f"string({self.expr(b)[0]})" if isinstance(b, ast.Constant) else self.expr_paren(b, 15)
                code = f"{hay}.find({self.expr(a, STR)[0]}) {'==' if neg else '!='} string::npos"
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
        if isinstance(e.slice, ast.Slice) and e.slice.step is not None:
            if store:
                self.unsupported(e, "간격이 있는 슬라이스에 값 넣기")
            self.need("py_slice_step")
            self.includes.add("stdexcept")
            args = [self.expr(e.slice.step, INT)[0]]
            if e.slice.lower is not None or e.slice.upper is not None:
                for part in (e.slice.lower, e.slice.upper):
                    args += ["false", "0"] if part is None else ["true", self.expr(part, INT)[0]]
                if e.slice.upper is None:
                    args = args[:3]
            return f"py_slice_step({self.expr(e.value)[0]}, {', '.join(args)})"
        if isinstance(e.slice, ast.Slice):
            self.need("py_slice")
            lo = self.expr(e.slice.lower, INT)[0] if e.slice.lower is not None else "0"
            hi = self.expr(e.slice.upper, INT)[0] if e.slice.upper is not None else f"(int){base}.size()"
            return f"py_slice({self.expr(e.value)[0]}, {lo}, {hi})"
        if base_t and base_t[0] == "dict":
            return f"{base}[{self.expr(e.slice, base_t[1])[0]}]"
        if is_tuple(base_t):
            k = self.const_int(e.slice)
            n = len(base_t) - 1
            if k is None or not -n <= k < n:
                self.unsupported(e, "튜플[숫자가 아닌 번호]")
            k %= n
            return f"{base}.{'first' if k == 0 else 'second'}" if n == 2 else f"get<{k}>({base})"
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
        loops = self.comp_loops(e)
        used = {cname(n) for n in names_in(e)}
        acc = next(n for n in ["r", "out", "res", "out_list"] + [f"r{i}" for i in range(2, 99)] if n not in used)
        body = f"{acc}.push_back({self.expr(e.elt, t[1])[0]});"
        for head, conds in reversed(loops):
            if conds:
                body = f"if ({' && '.join(conds)}) {body}"
            body = f"{head} {body}"
        self.env = saved
        return f"[&]() {{ {cpp_type(t)} {acc}; {body} return {acc}; }}()"

    def comp_loops(self, e):
        """[… for x in … if …] 의 for/if 부분 (self.env에 반복 변수를 넣어 둬요)"""
        loops = []
        for g in e.generators:
            et = self.iter_elem_type(g.iter, self.env)
            it = g.iter
            if isinstance(g.target, ast.Tuple) and all(isinstance(x, ast.Name) for x in g.target.elts) and is_tuple(et) \
                    and len(et) == len(g.target.elts) + 1 and known(et) and not isinstance(it, ast.Call):
                for x, xt in zip(g.target.elts, et[1:]):
                    self.env[x.id] = xt
                head = f"for (const auto &[{', '.join(cname(x.id) for x in g.target.elts)}] : {self.expr(it)[0]})"
                loops.append((head, [self.cond(c) for c in g.ifs]))
                continue
            if isinstance(g.target, ast.Tuple) and isinstance(it, ast.Call) and isinstance(it.func, ast.Attribute) \
                    and it.func.attr == "items" and len(g.target.elts) == 2 and is_tuple(et):
                for x, xt in zip(g.target.elts, et[1:]):
                    self.env[x.id] = xt
                head = f"for (const auto &[{', '.join(cname(x.id) for x in g.target.elts)}] : {self.expr(it.func.value)[0]})"
                loops.append((head, [self.cond(c) for c in g.ifs]))
                continue
            if not isinstance(g.target, ast.Name):
                self.unsupported(e, "이런 리스트 만들기")
            self.env[g.target.id] = et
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
        return loops

    def call(self, e, want):
        f = e.func
        args = e.args
        if isinstance(f, ast.Name):
            n = f.id
            if n in self.funcs:
                return self.user_call(self.funcs[n], e, lambda a: f"{cname(n)}({a})"), 16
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

    def dict_order_note(self, node):
        """파이썬 딕셔너리는 넣은 순서대로, C++ map은 열쇠 순서대로 돌아요"""
        line = getattr(node, "lineno", None)
        if line and line not in self.dict_order_lines:
            self.dict_order_lines.append(line)

    def as_vector(self, e, ordered=True):
        """sorted/min/max/map에 넘길 리스트 모양 (집합, 딕셔너리의 열쇠, 글자도 리스트로)"""
        t = self.type_of(e, self.env)
        if t and t[0] == "list":
            if not known(t):
                self.unsupported(e, "원소 타입을 알 수 없는 리스트")
            return self.expr(e, t)[0], t[1]
        if t and t[0] == "set" and known(t):
            if isinstance(e, ast.Name):
                return f"vector<{cpp_type(t[1])}>({cname(e.id)}.begin(), {cname(e.id)}.end())", t[1]
            self.tmp += 1
            return f"[&]() {{ {cpp_type(t)} s = {self.expr(e, t)[0]}; return vector<{cpp_type(t[1])}>(s.begin(), s.end()); }}()", t[1]
        if t and t[0] == "dict" and known(t):
            if ordered:
                self.dict_order_note(e)
            self.need("py_keys")
            return f"py_keys({self.expr(e, t)[0]})", t[1]
        if t == STR:
            self.need("py_chars")
            return f"py_chars({self.expr(e, t)[0]})", STR
        self.unsupported(e, "무엇이 든 것인지 알 수 없는 값")

    def key_fn(self, k, et):
        """key=…, map(…)에 넘긴 함수를 C++ 함수 값(람다)으로"""
        ct = cpp_type(et)
        arg = f"const {ct} &" if et in (STR,) or (et and et[0] in ("list", "dict", "set", "tuple", "obj")) and not is_ptr_obj(et) else f"{ct} "
        if isinstance(k, ast.Lambda):
            if len(k.args.args) != 1 or k.args.defaults or k.args.vararg:
                self.unsupported(k, "매개변수가 하나가 아닌 lambda")
            name = k.args.args[0].arg
            saved = dict(self.env)
            self.env[name] = et
            try:
                body = self.expr(k.body)[0]
            finally:
                self.env = saved
            return f"[&]({arg}{cname(name)}) {{ return {body}; }}"
        if isinstance(k, ast.Name):
            if k.id in self.funcs:
                return cname(k.id)
            simple = {
                "len": "(int)x.size()", "str": None, "int": None, "float": None, "abs": None, "bool": None,
            }
            if k.id not in simple:
                self.unsupported(k, f"key={k.id}")
            fake = ast.Call(func=ast.Name(id=k.id, ctx=ast.Load()), args=[ast.Name(id="x", ctx=ast.Load())], keywords=[])
            ast.copy_location(fake, k)
            ast.fix_missing_locations(fake)
            saved = dict(self.env)
            self.env["x"] = et
            try:
                body = self.expr(fake)[0]
            finally:
                self.env = saved
            return f"[&]({arg}x) {{ return {body}; }}"
        if isinstance(k, ast.Attribute):
            if isinstance(k.value, ast.Name) and k.value.id == "str" and k.attr in ("lower", "upper"):
                self.need("py_upper")
                return f"[&](const string &x) {{ return py_{k.attr}(x); }}"
            t = self.type_of(k.value, self.env)
            if t and t[0] == "dict" and k.attr == "get":
                d = self.expr_paren(k.value, 16)
                return f"[&]({arg}k) {{ return {d}.at(k); }}"
        self.unsupported(k, "이런 key 함수")

    def any_all(self, e, n, arg):
        """any(조건 for x in …), all(…): 하나라도/모두 참인지 (찾으면 바로 멈춰요)"""
        if isinstance(arg, (ast.GeneratorExp, ast.ListComp)):
            saved = dict(self.env)
            try:
                loops = self.comp_loops(arg)
                test = self.cond(arg.elt)
            finally:
                self.env = saved
            hit = f"if ({test}) return true;" if n == "any" else f"if (!({test})) return false;"
            body = hit
            for head, conds in reversed(loops):
                if conds:
                    body = f"if ({' && '.join(conds)}) {body}"
                body = f"{head} {body}"
            return f"[&]() {{ {body} return {'false' if n == 'any' else 'true'}; }}()"
        seq, et = self.as_vector(arg)
        saved = dict(self.env)
        self.env["x"] = et
        try:
            test = self.cond(ast.Name(id="x", ctx=ast.Load()))
        finally:
            self.env = saved
        if n == "any":
            return f"[&]() {{ for (const auto &x : {seq}) if ({test}) return true; return false; }}()"
        return f"[&]() {{ for (const auto &x : {seq}) if (!({test})) return false; return true; }}()"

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
            return self.bool_code(args[0]), 15
        if n == "abs":
            if t0 == FLOAT:
                self.includes.add("cmath")
                return f"fabs({self.expr(args[0])[0]})", 16
            self.includes.add("cstdlib")
            return f"abs({self.expr(args[0])[0]})", 16
        if n in ("min", "max"):
            self.includes.add("algorithm")
            key = next((kw.value for kw in e.keywords if kw.arg == "key"), None)
            if any(kw.arg != "key" for kw in e.keywords):
                self.unsupported(e, f"{n}의 이런 이름 붙인 값")
            if key is not None:
                if len(args) == 1:
                    seq, et = self.as_vector(args[0])
                else:
                    et = self.type_of(e, self.env)
                    seq = f"{cpp_type(list_of(et))}{{{', '.join(self.expr(x, et)[0] for x in args)}}}"
                self.need("py_max_by")
                self.includes.add("stdexcept")
                return f"py_{n}_by({seq}, {self.key_fn(key, et)})", 16
            if len(args) == 1 and t0 and t0[0] == "dict":
                seq, _ = self.as_vector(args[0])
                self.need("py_sum")
                return f"py_{n}({seq})", 16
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
            rev = next((kw.value for kw in e.keywords if kw.arg == "reverse"), None)
            key = next((kw.value for kw in e.keywords if kw.arg == "key"), None)
            if any(kw.arg not in ("reverse", "key") for kw in e.keywords):
                self.unsupported(e, "sorted의 이런 이름 붙인 값")
            seq, et = self.as_vector(args[0], ordered=False)
            rev_code = ", " + self.cond(rev) if rev is not None else ""
            if key is not None:
                self.need("py_sorted_by")
                self.includes.add("algorithm")
                return f"py_sorted_by({seq}, {self.key_fn(key, et)}{rev_code})", 16
            self.need("py_sorted")
            return f"py_sorted({seq}{rev_code})", 16
        if n in ("map", "filter") and len(args) == 2:
            wrapped = ast.copy_location(ast.Call(func=ast.Name(id="list", ctx=ast.Load()), args=[e], keywords=[]), e)
            return self.builtin_call(wrapped, "list", [e], want)
        if n == "format" and len(args) in (1, 2):
            if len(args) == 2 and not (isinstance(args[1], ast.Constant) and isinstance(args[1].value, str)):
                self.unsupported(e, "형식이 글자 그대로가 아닌 format()")
            return self.format_code(args[0], args[1].value if len(args) == 2 else "", e), 16
        if n == "divmod":
            self.need("py_divmod")
            self.includes.add("utility")
            return f"py_divmod({self.expr(args[0], INT)[0]}, {self.expr(args[1], INT)[0]})", 16
        if n == "pow" and len(args) == 2:
            if self.type_of(e, self.env) == INT and not (self.const_int(args[1]) is not None and self.const_int(args[1]) < 0):
                self.need("py_pow")
                return f"py_pow({self.expr(args[0])[0]}, {self.expr(args[1])[0]})", 16
            self.includes.add("cmath")
            return f"pow({self.expr(args[0])[0]}, {self.expr(args[1])[0]})", 16
        if n in ("any", "all") and len(args) == 1:
            return self.any_all(e, n, args[0]), 16
        if n == "list" and args and isinstance(args[0], ast.Call) and isinstance(args[0].func, ast.Name) \
                and args[0].func.id in ("map", "filter") and len(args[0].args) == 2:
            inner = args[0]
            seq, et = self.as_vector(inner.args[1])
            fn = self.key_fn(inner.args[0], et)
            if inner.func.id == "filter":
                self.need("py_map")
                return f"py_filter({seq}, {fn})", 16
            rt = self.key_type(inner.args[0], et, self.env)
            if not known(rt):
                self.unsupported(e, "map이 만드는 값의 타입을 알 수 없는 map()")
            self.need("py_map")
            return f"py_map<{cpp_type(rt)}>({seq}, {fn})", 16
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
            if t0 and t0[0] == "list":
                # list(리스트): 복사본 (C++에서는 그냥 넘기면 복사돼요)
                return self.expr(args[0], t0)
            seq, _ = self.as_vector(args[0])
            return seq, 16
        if n == "set" and args:
            t = self.type_of(e, self.env)
            if not known(t):
                self.unsupported(e, "원소 타입을 알 수 없는 set()")
            self.includes.add("set")
            if isinstance(args[0], (ast.List, ast.Tuple, ast.Set)):
                # set([3, 1, 3]) → set<int>{3, 1, 3}
                return f"{cpp_type(t)}{{{', '.join(self.expr(x, t[1])[0] for x in args[0].elts)}}}", 16
            if t0 == STR:
                self.need("py_chars")
                seq = f"py_chars({self.expr(args[0])[0]})"
                return f"[&]() {{ vector<string> v = {seq}; return {cpp_type(t)}(v.begin(), v.end()); }}()", 16
            if isinstance(args[0], ast.Name):
                seq = cname(args[0].id)
                return f"{cpp_type(t)}({seq}.begin(), {seq}.end())", 16
            # 계산한 값은 한 번만 만들어 두고 처음과 끝을 써요
            return f"[&]() {{ auto v = {self.expr(args[0])[0]}; return {cpp_type(t)}(v.begin(), v.end()); }}()", 16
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
            if m == "radians":
                return f"{self.expr_paren(args[0], 13)} * M_PI / 180", 13
            if m == "degrees":
                return f"{self.expr_paren(args[0], 13)} * 180 / M_PI", 13
            if m == "pow":
                return f"pow({a[0]}, {a[1]})", 16
            if m == "gcd":
                self.need("py_gcd")
                return f"py_gcd({a[0]}, {a[1]})", 16
            self.unsupported(e, f"math.{m}")
        if self.game and isinstance(obj, ast.Name) and obj.id == "game" and "game" not in self.env:
            return self.game_call(e, m)
        if isinstance(obj, ast.Name) and obj.id == "random":
            if m == "randint":
                self.need("py_randint")
                return f"py_randint({self.expr(args[0])[0]}, {self.expr(args[1])[0]})", 16
            if m in ("uniform", "random"):
                self.need("py_randint")
                if m == "random":
                    return "py_random()", 16
                return f"py_uniform({self.expr(args[0], FLOAT)[0]}, {self.expr(args[1], FLOAT)[0]})", 16
            if m == "seed" and len(args) == 1:
                self.need("py_randint")
                return f"py_seed({self.expr(args[0], INT)[0]})", 16
            if m == "choice" and len(args) == 1:
                self.need("py_randint")
                seq = self.expr_paren(args[0], 16)
                return f"{seq}[py_randint(0, (int){seq}.size() - 1)]", 16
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
            prefix = "" if self.is_self(obj) else f"{self.expr_paren(obj, 16)}{'->' if is_ptr_obj(t) else '.'}"
            return self.user_call(meth, e, lambda a: f"{prefix}{self.method_cpp_name(meth)}({a})"), 16
        o = self.expr_paren(obj, 16)
        a = [self.expr(x)[0] if not isinstance(x, ast.Lambda) else None for x in args]
        if isinstance(obj, ast.Constant) and isinstance(obj.value, str) and m == "format":
            return self.fstring(self.format_to_fstring(obj.value, e)), 12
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
            more = {"index": "py_str_index", "isupper": "py_isupper", "islower": "py_islower", "isalnum": "py_isalnum",
                    "isspace": "py_isspace", "title": "py_title", "swapcase": "py_swapcase", "lstrip": "py_lstrip",
                    "rstrip": "py_rstrip"}
            if m in more and (not args or m == "index") and len(args) <= 1:
                self.need("py_str_more")
                if m == "index":
                    self.includes.add("stdexcept")
                    return f"py_str_index({o}, {self.expr(args[0], STR)[0]})", 16
                return f"{more[m]}({o})", 16
            if m == "capitalize" and not args:
                self.need("py_capitalize")
                self.includes.add("cctype")
                return f"py_capitalize({o})", 16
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
                key = next((kw.value for kw in e.keywords if kw.arg == "key"), None)
                if any(kw.arg not in ("reverse", "key") for kw in e.keywords):
                    self.unsupported(e, "sort의 이런 이름 붙인 값")
                if key is not None:
                    self.need("py_sort_by")
                    return f"py_sort_by({o}, {self.key_fn(key, et)}{', ' + self.cond(rev) if rev is not None else ''})", 16
                if rev is not None and isinstance(rev, ast.Constant) and rev.value:
                    return f"sort({o}.begin(), {o}.end(), greater<{cpp_type(et)}>())", 16
                return f"sort({o}.begin(), {o}.end())", 16
            if m == "reverse":
                self.includes.add("algorithm")
                return f"reverse({o}.begin(), {o}.end())", 16
            if m == "clear":
                return f"{o}.clear()", 16
            if m == "extend":
                if isinstance(args[0], ast.Name) and args[0].id != getattr(obj, "id", None):
                    return f"{o}.insert({o}.end(), {a[0]}.begin(), {a[0]}.end())", 16
                self.need("py_concat")
                return f"py_extend({o}, {self.expr(args[0], t)[0]})", 16
            if m == "copy":
                return o, 16
            self.unsupported(e, f"리스트.{m}()")
        if t and t[0] == "dict":
            if m == "get":
                k = self.expr(args[0], t[1])[0]
                d = self.expr(args[1], t[2])[0] if len(args) > 1 else default_value(t[2]) or "{}"
                return f"({o}.count({k}) ? {o}.at({k}) : {d})", 16
            if m == "pop":
                self.need("py_dict_pop")
                self.includes.add("stdexcept")
                k = self.expr(args[0], t[1])[0]
                if not isinstance(args[0], ast.Name):
                    k = f"{cpp_type(t[1])}({k})"
                return f"py_dict_pop({o}, {k}{', ' + cpp_type(t[2]) + '(' + self.expr(args[1], t[2])[0] + ')' if len(args) > 1 else ''})", 16
            if m in ("keys", "values"):
                self.dict_order_note(e)
                self.need("py_keys")
                return f"py_{m}({o})", 16
            if m == "items":
                self.dict_order_note(e)
                return f"{cpp_type(list_of(('tuple', t[1], t[2])))}({o}.begin(), {o}.end())", 16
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
    _game_mode[0] = False
    return Converter(source).run()


def convert_json(source):
    return json.dumps(convert(source), ensure_ascii=False)
