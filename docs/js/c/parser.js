// 토큰을 읽어서 C 프로그램의 구조(구문 트리, AST)를 만들어요.

import { compileError, T, ptr, func } from "./types.js";

const BASE_WORDS = new Set(["void", "char", "short", "int", "long", "float", "double", "signed", "unsigned", "_Bool", "bool", "size_t"]);
const QUALIFIERS = new Set(["const", "volatile", "register", "auto", "inline", "restrict", "_Noreturn", "noreturn",
  "_Thread_local", "__inline", "__restrict", "__inline__", "__restrict__", "__extension__"]);
const STORAGE = new Set(["static", "extern", "typedef"]);
const TAG_WORDS = new Set(["struct", "union", "enum"]);
export const KEYWORDS = new Set([
  ...BASE_WORDS, ...QUALIFIERS, ...STORAGE, ...TAG_WORDS,
  "if", "else", "while", "do", "for", "switch", "case", "default", "break", "continue", "return", "goto", "sizeof",
  "_Static_assert", "_Alignof", "alignof", "_Alignas", "_Generic", "__attribute__",
]);

const STD_TYPE_NAMES = new Set(["string", "vector", "ostream", "istream", "pair", "map", "unordered_map", "set", "unordered_set",
  "stack", "queue", "priority_queue", "deque"]);

const BINARY = {
  "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6,
  "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10,
};
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="]);

function show(tok) {
  if (tok.k === "eof") return "코드 끝";
  if (tok.k === "str") return "문자열";
  if (tok.k === "num") return tok.text;
  return tok.v;
}

class Parser {
  constructor(tokens, includes, { dialect = "c" } = {}) {
    this.t = tokens;
    this.i = 0;
    this.includes = includes;
    this.cpp = dialect === "cpp";
    this.ns = []; // 지금 들어가 있는 이름공간들
    this.usingStd = false; // using namespace std; 뒤인가요?
    this.classes = []; // C++ 클래스들 (멤버 함수가 있는 구조체)
    this.templates = new Map(); // 템플릿 이름 → 템플릿
    this.templateProtos = []; // 몸통 없이 미리 알린 함수 템플릿
    this.usingNames = new Set();
    this.tags = new Map(); // struct 이름들
    this.typedefs = [new Map()]; // typedef 이름들 (블록마다 한 층)
    // 헤더가 미리 만들어 둔 타입 이름들
    if (includes.has("stdio.h")) this.typedefs[0].set("FILE", { k: "file", name: "FILE", size: 1 });
    if (includes.has("stdarg.h")) this.typedefs[0].set("va_list", { k: "valist", name: "va_list", size: 8 });
    if (includes.has("stdint.h")) {
      const ints = {
        int8_t: T.schar, uint8_t: T.uchar, int16_t: T.short, uint16_t: T.ushort, int32_t: T.int, uint32_t: T.uint,
        int64_t: T.llong, uint64_t: T.ullong, intmax_t: T.llong, uintmax_t: T.ullong,
        int_least32_t: T.int, int_fast32_t: T.int, uint_least32_t: T.uint, uint_fast32_t: T.uint,
      };
      for (const [name, t] of Object.entries(ints)) this.typedefs[0].set(name, t);
    }
    if (includes.has("stddef.h") || includes.has("stdlib.h") || includes.has("stdio.h")) this.typedefs[0].set("ptrdiff_t", T.long);
    const field = (name, type) => ({ name, type, line: 0 });
    // 표준 헤더가 만들어 둔 구조체들: 컴파일러와 실행기가 표준 함수(div, gmtime 등)에서 같이 써요
    this.builtinTypes = {};
    const builtinStruct = (alias, fields) => ({ k: "struct", tag: null, alias, fields, complete: true, line: 0 });
    if (includes.has("stdlib.h")) {
      for (const [name, t] of [["div_t", T.int], ["ldiv_t", T.long], ["lldiv_t", T.llong]]) {
        const st = builtinStruct(name, [field("quot", t), field("rem", t)]);
        this.typedefs[0].set(name, st);
        this.builtinTypes[name] = st;
      }
    }
    if (includes.has("time.h")) {
      const tm = builtinStruct(null, ["tm_sec", "tm_min", "tm_hour", "tm_mday", "tm_mon", "tm_year", "tm_wday", "tm_yday", "tm_isdst"].map((n) => field(n, T.int)));
      tm.tag = "tm";
      this.tags.set("struct tm", tm);
      this.builtinTypes.tm = tm;
    }
    if (includes.has("setjmp.h")) {
      // jmp_buf는 배열 타입이라 함수에 넘기면 주소가 돼요
      const tag = { k: "jmpbuf", name: "jmp_buf", size: 200 };
      this.typedefs[0].set("jmp_buf", { k: "array", of: tag, len: 1, size: 200 });
      this.builtinTypes.jmpbuf = tag;
    }
    if (includes.has("time.h")) {
      this.typedefs[0].set("time_t", T.long);
      this.typedefs[0].set("clock_t", T.long);
    }
  }

  get cur() { return this.t[this.i]; }
  peek(n = 1) { return this.t[Math.min(this.i + n, this.t.length - 1)]; }
  is(v, tok = this.cur) { return (tok.k === "op" || tok.k === "id") && tok.v === v; }
  next() { return this.t[this.i++]; }
  prev() { return this.t[this.i - 1]; }
  accept(v) { return this.is(v) ? this.next() : null; }

  expect(v, hint = "") {
    if (this.is(v)) return this.next();
    if (v === ";") {
      const line = this.prev() ? this.prev().line : this.cur.line;
      throw compileError(line, `${line}번째 줄 끝에 세미콜론(;)이 빠졌어요`, "C에서는 문장이 끝날 때마다 ; 를 붙여야 해요.");
    }
    throw compileError(this.cur.line, `'${v}'가 와야 하는데 '${show(this.cur)}'가 나왔어요`, hint);
  }

  isTypedefName(name) {
    for (let i = this.typedefs.length - 1; i >= 0; i--) if (this.typedefs[i].has(name)) return true;
    return false;
  }

  typedefType(name) {
    for (let i = this.typedefs.length - 1; i >= 0; i--) if (this.typedefs[i].has(name)) return this.typedefs[i].get(name);
    return null;
  }

  isTypeStart(tok = this.cur) {
    if (tok.k !== "id") return false;
    return BASE_WORDS.has(tok.v) || QUALIFIERS.has(tok.v) || STORAGE.has(tok.v) || TAG_WORDS.has(tok.v) || this.isTypedefName(tok.v) ||
      (this.cpp && (["auto", "constexpr", "class", "explicit", "mutable"].includes(tok.v) || this.stdTypeName(tok) !== null));
  }

  /** std::string, std::vector (using namespace std; 뒤라면 string, vector) */
  stdTypeName(tok = this.cur) {
    if (!this.cpp || tok.k !== "id") return null;
    const base = tok.v.startsWith("std::") ? tok.v.slice(5) : (this.usingStd || this.usingNames.has(tok.v)) ? tok.v : null;
    return STD_TYPE_NAMES.has(base) ? base : null;
  }

  /** string / vector<타입> */
  objType() {
    const tok = this.next();
    const kind = this.stdTypeName(tok);
    if (kind === "string") return { k: "string", line: tok.line };
    if (kind === "ostream" || kind === "istream") return { k: "streamtype", dir: kind === "ostream" ? "out" : "in", line: tok.line };
    if (kind === "map" || kind === "unordered_map") {
      this.expect("<", `예: ${kind}<string, int> m;`);
      const key = this.typeName();
      this.expect(",", `${kind}<키 타입, 값 타입> 처럼 타입 두 개를 넣어요`);
      const val = this.typeName();
      this.closeAngle();
      return { k: "map", key, val, unordered: kind === "unordered_map", line: tok.line };
    }
    if (["set", "unordered_set", "stack", "queue", "deque", "priority_queue"].includes(kind)) {
      this.expect("<", `예: ${kind}<int> s;`);
      const of = this.typeName();
      let greater = false;
      if (this.accept(",")) {
        this.typeName(); // 속에 쓰는 컨테이너 (vector<int>)
        if (this.accept(",")) {
          // 비교: greater<int> / less<int>
          const cmp = this.next();
          const base = cmp.v.startsWith("std::") ? cmp.v.slice(5) : cmp.v;
          if (base !== "greater" && base !== "less") throw compileError(cmp.line, "priority_queue의 세 번째 자리에는 greater<타입> 이나 less<타입> 을 써요");
          this.expect("<");
          this.typeName();
          this.closeAngle();
          greater = base === "greater";
        }
      }
      this.closeAngle();
      const k = kind === "unordered_set" ? "set" : kind === "priority_queue" ? "pq" : kind === "deque" ? "vector" : kind;
      return { k, of, unordered: kind === "unordered_set", deque: kind === "deque", greater, line: tok.line };
    }
    if (kind === "pair") {
      this.expect("<", "예: pair<int, string> p;");
      const a = this.typeName();
      this.expect(",", "pair<첫째 타입, 둘째 타입> 처럼 타입 두 개를 넣어요");
      const b = this.typeName();
      this.closeAngle();
      return { k: "pair", a, b, line: tok.line };
    }
    this.expect("<", "예: vector<int> v;");
    const of = this.typeName();
    this.closeAngle();
    return { k: "vector", of, line: tok.line };
  }

  /** 템플릿의 닫는 > (vector<vector<int>> 의 >> 는 > 두 개로 나눠요) */
  closeAngle() {
    if (this.accept(">")) return;
    if (this.is(">>")) {
      this.t[this.i] = { ...this.cur, v: ">", raw: ">" };
      return;
    }
    throw compileError(this.cur.line, "< 를 > 로 닫아 주세요", "예: vector<int>");
  }

  // ---------- 타입 ----------
  declSpecs() {
    const line = this.cur.line;
    const words = [];
    let storage = null;
    let named = null; // struct, enum, typedef 이름으로 정한 타입
    const enums = [];
    let isConst = false;
    let sawAuto = false;
    while (this.cur.k === "id") {
      if (this.cur.v === "__attribute__" || this.cur.v === "_Alignas") { this.skipAttribute(); continue; }
      const v = this.cur.v;
      if (this.cpp && v === "constexpr") {
        isConst = true;
      } else if (this.cpp && v === "auto") {
        sawAuto = true;
      } else if (STORAGE.has(v)) {
        if (storage) throw compileError(this.cur.line, `${storage}와 ${v}를 함께 쓸 수 없어요`);
        storage = v;
      } else if (QUALIFIERS.has(v)) {
        if (v === "const") isConst = true;
      } else if (BASE_WORDS.has(v) && !named) {
        words.push(v);
      } else if (this.cpp && (v === "explicit" || v === "mutable" || v === "inline")) {
        // C++ 낱말 중 실행에는 영향이 없는 것들
      } else if (v === "struct" || v === "union" || (this.cpp && v === "class")) {
        if (named || words.length) throw compileError(this.cur.line, "타입이 두 번 적혀 있어요");
        named = this.structSpec();
        continue;
      } else if (v === "enum") {
        if (named || words.length) throw compileError(this.cur.line, "타입이 두 번 적혀 있어요");
        const def = this.enumSpec();
        if (def) enums.push(def);
        named = T.int;
        continue;
      } else if (!named && words.length === 0 && this.stdTypeName(this.cur) !== null) {
        named = this.objType();
        continue;
      } else if (!named && words.length === 0 && this.isTypedefName(v)) {
        named = this.typedefType(v);
        if (named.k === "tmplref") {
          // 클래스 템플릿: Box<int>
          this.next();
          named = this.templateArgs(named.tmpl, this.cur.line);
          continue;
        }
      } else break;
      this.next();
    }
    if (!named && words.length === 0 && sawAuto) named = { k: "auto", name: "auto", size: 0 }; // C++: 처음 값으로 타입을 정해요
    if (!named && words.length === 0) {
      if (storage) throw compileError(line, `${storage} 뒤에 타입(int 등)이 필요해요`);
      return null;
    }
    return { type: named || this.combine(words, line), storage, enums, line, isConst };
  }

  structSpec() {
    const kw = this.next();
    const isUnion = kw.v === "union";
    let tag = null;
    if (this.cur.k === "id" && !KEYWORDS.has(this.cur.v)) tag = this.next().v;
    const key = `${kw.v === "class" ? "struct" : kw.v} ${tag}`; // class A 와 struct A 는 같은 것
    let t = tag ? this.tags.get(key) : null;
    const fresh = () => ({ k: "struct", tag, isUnion, fields: [], complete: false, line: kw.line });
    let bases = [];
    if (this.cpp && !isUnion && this.is(":")) {
      // 상속: class Dog : public Animal
      this.next();
      do {
        let access = kw.v === "class" ? "private" : "public";
        while (["public", "protected", "private", "virtual"].includes(this.cur.v)) {
          const w = this.next().v;
          if (w !== "virtual") access = w;
        }
        const nameTok = this.next();
        if (nameTok.k !== "id" || !this.isTypedefName(nameTok.v)) {
          throw compileError(nameTok.line, `부모 클래스 '${show(nameTok)}'를 찾을 수 없어요`, "부모 클래스는 자식 클래스보다 먼저(위에) 만들어요.");
        }
        let type = this.typedefType(nameTok.v);
        if (type.k === "tmplref") type = this.templateArgs(type.tmpl, nameTok.line);
        bases.push({ type, access, line: nameTok.line });
      } while (this.accept(","));
      if (!this.is("{")) throw compileError(this.cur.line, "부모 클래스 다음에는 { 가 와요");
    }
    if (!this.is("{")) {
      if (!tag) throw compileError(kw.line, `${kw.v} 뒤에 이름이나 { 가 필요해요`);
      if (!t) {
        t = fresh();
        this.tags.set(key, t);
        this.cppTagName(tag, t);
      }
      return t;
    }
    if (t && t.complete) throw compileError(kw.line, `${kw.v} ${tag}를 두 번 정의했어요`, `${t.line}번째 줄에 이미 있어요.`);
    if (!t) {
      t = fresh();
      if (tag) {
        this.tags.set(key, t);
        this.cppTagName(tag, t);
      }
    }
    this.next();
    if (this.cpp && !isUnion) {
      t.bases = bases;
      return this.classBody(t, kw);
    }
    const fields = [];
    while (!this.is("}")) {
      if (this.cur.k === "eof") throw compileError(kw.line, `${kw.line}번째 줄의 struct { 가 닫히지 않았어요`);
      const specs = this.declSpecs();
      if (!specs || specs.storage) throw compileError(this.cur.line, "구조체 안에는 타입과 이름으로 된 멤버만 쓸 수 있어요", "예: struct Point { int x; int y; };");
      do {
        if (this.is(":")) {
          // 이름 없는 비트 필드 (자리 채우기)
          this.next();
          fields.push({ name: null, type: specs.type, line: this.cur.line, bits: this.conditional() });
          continue;
        }
        const d = this.declarator(specs.type, false, specs.isConst);
        if (this.accept(":")) d.bits = this.conditional();
        if (fields.some((f) => f.name === d.name)) throw compileError(d.line, `구조체에 '${d.name}' 멤버가 두 개 있어요`);
        fields.push(d);
      } while (this.accept(","));
      this.expect(";");
    }
    this.next();
    if (fields.filter((f) => f.name).length === 0) throw compileError(kw.line, `빈 ${isUnion ? "공용체" : "구조체"}는 만들 수 없어요`);
    t.fields = fields;
    t.complete = true;
    return t;
  }

  /**
   * C++ 클래스(구조체)의 몸통: 멤버 변수, 멤버 함수, 생성자, 소멸자, public:/private:, static 멤버.
   * 멤버 함수의 몸통은 여기서 읽어 두고, 컴파일러가 나중에 클래스 안의 함수로 만들어요.
   */
  classBody(t, kw) {
    const tag = t.tag;
    let access = kw.v === "class" ? "private" : "public";
    const fields = [];
    const methods = [];
    const statics = [];
    const enums = [];
    const friends = [];
    t.isClass = kw.v === "class";
    t.qname = tag ? this.nsName(tag) : null;
    let override = false;
    const qualifiers = () => {
      // 매개변수 뒤의 const, noexcept, override …
      let isConst = false;
      override = false;
      for (;;) {
        if (this.accept("const")) isConst = true;
        else if (this.accept("override")) override = true;
        else if (this.is("noexcept") || this.is("final")) this.next();
        else return isConst;
      }
    };
    const body = (m) => {
      if (this.accept(";")) return m;
      if (this.accept("=")) {
        const what = this.next();
        if (what.v === "default") m.defaulted = true;
        else if (what.v === "delete") m.deleted = true;
        else if (what.k === "num" && what.value === 0) {
          if (!m.isVirtual) throw compileError(what.line, "= 0 은 virtual 함수에만 붙여요", `예: virtual double area() const = 0;`);
          m.pure = true; // 순수 가상 함수: 자식 클래스가 꼭 만들어야 해요
        } else throw compileError(what.line, "함수 뒤의 = 에는 0, default, delete 만 올 수 있어요");
        this.expect(";");
        return m;
      }
      if (m.kind === "ctor" && this.accept(":")) m.inits = this.ctorInits();
      if (!this.is("{")) throw compileError(this.cur.line, `${m.name}의 몸통 { } 이나 ; 가 와야 해요`);
      m.body = this.block();
      return m;
    };
    while (!this.is("}")) {
      const line = this.cur.line;
      if (this.cur.k === "eof") throw compileError(kw.line, `${kw.line}번째 줄의 ${kw.v} { 가 닫히지 않았어요`);
      if (["public", "private", "protected"].includes(this.cur.v) && this.is(":", this.peek())) {
        access = this.next().v;
        this.next();
        continue;
      }
      if (this.accept(";")) continue;
      if (this.accept("friend")) {
        // friend 함수: 클래스 밖의 함수지만 private 멤버를 쓸 수 있어요
        const fs = this.declSpecs();
        if (!fs) throw compileError(line, "friend 뒤에는 함수 선언이 와요", "예: friend ostream &operator<<(ostream &os, const Point &p);");
        if (this.accept(";")) continue; // friend class X;
        const d = this.declarator(fs.type, false, fs.isConst);
        if (d.type.k !== "func") throw compileError(line, "friend 뒤에는 함수가 와요");
        const fr = { name: this.nsName(d.name), type: d.type, line: d.line, body: null };
        if (this.is("{")) fr.body = this.block();
        else this.expect(";");
        friends.push(fr);
        continue;
      }
      let isVirtual = false;
      while (this.is("explicit") || this.is("inline") || this.is("virtual")) {
        if (this.next().v === "virtual") isVirtual = true;
      }
      if (this.is("~")) {
        this.next();
        const name = this.next();
        if (name.v !== tag) throw compileError(line, `소멸자 이름은 ~${tag} 이어야 해요`);
        const ps = this.params();
        qualifiers();
        methods.push(body({ kind: "dtor", name: `~${tag}`, params: ps, access, line, isVirtual, override }));
        continue;
      }
      if (tag && this.cur.k === "id" && this.cur.v === tag && this.is("(", this.peek())) {
        this.next();
        const ps = this.params();
        qualifiers();
        methods.push(body({ kind: "ctor", name: tag, params: ps, access, line }));
        continue;
      }
      const specs = this.declSpecs();
      if (!specs) throw compileError(line, `'${show(this.cur)}'는 ${kw.v} 안에 올 수 없어요`, "멤버 변수나 멤버 함수, public: 같은 것이 와요.");
      enums.push(...specs.enums);
      if (this.accept(";")) continue;
      let ended = false; // 멤버 함수가 스스로 ; 나 } 까지 읽었나요?
      do {
        if (this.is(":")) {
          this.next();
          fields.push({ name: null, type: specs.type, line: this.cur.line, bits: this.conditional(), access });
          continue;
        }
        const d = this.declarator(specs.type, false, specs.isConst);
        if (d.type.k === "func") {
          const isConst = qualifiers();
          const m = { kind: "method", name: d.name, type: d.type, isConst, isStatic: specs.storage === "static", access, line: d.line, isVirtual, override };
          if (isVirtual && m.isStatic) throw compileError(d.line, "static 함수는 virtual로 만들 수 없어요");
          methods.push(body(m));
          ended = true;
          break;
        }
        if (specs.storage === "static") {
          const init = this.accept("=") ? this.initializer() : this.is("{") ? this.initializer() : null;
          statics.push({ name: d.name, type: d.type, init, isConst: d.isConst, access, line: d.line });
          continue;
        }
        if (specs.storage) throw compileError(d.line, `${kw.v} 멤버에는 ${specs.storage}를 쓸 수 없어요`);
        if (this.accept(":")) d.bits = this.conditional();
        if (this.accept("=")) d.dflt = this.initializer(); // 기본 멤버 값: int count = 0;
        else if (this.is("{")) d.dflt = this.initializer();
        if (fields.some((f) => f.name === d.name)) throw compileError(d.line, `${kw.v}에 '${d.name}' 멤버가 두 개 있어요`);
        fields.push({ ...d, access });
      } while (this.accept(","));
      if (!ended) this.expect(";");
    }
    this.next();
    if (fields.filter((f) => f.name).length === 0 && methods.length === 0 && statics.length === 0 && !t.isClass) {
      throw compileError(kw.line, "빈 구조체는 만들 수 없어요");
    }
    t.fields = fields;
    t.methods = methods;
    t.statics = statics;
    t.classEnums = enums;
    t.friends = friends;
    t.complete = true;
    t.isCppClass = true;
    this.classes.push(t);
    return t;
  }

  /** template <typename T> 함수 또는 클래스 */
  templateDecl() {
    const line = this.next().line;
    this.expect("<", "예: template <typename T>");
    const params = [];
    if (!this.is(">")) {
      do {
        if (!this.accept("typename") && !this.accept("class")) {
          throw compileError(this.cur.line, "템플릿 매개변수는 typename T 처럼 써요", "숫자를 받는 template <int N> 은 아직 지원하지 않아요.");
        }
        const n = this.next();
        if (n.k !== "id") throw compileError(n.line, "typename 뒤에는 이름이 와요", "예: template <typename T>");
        params.push({ name: n.v });
      } while (this.accept(","));
    }
    this.closeAngle();
    this.typedefs.push(new Map(params.map((p) => [p.name, { k: "tparam", name: p.name }])));
    let tmpl;
    if ((this.is("class") || this.is("struct")) && this.peek().k === "id" && (this.is("{", this.t[this.i + 2]) || this.is(":", this.t[this.i + 2]))) {
      const name = this.peek().v;
      tmpl = { k: "template", kind: "class", name: this.nsName(name), params, line, insts: new Map() };
      this.typedefs[0].set(name, { k: "tmplref", tmpl });
      if (this.ns.length) this.typedefs[0].set(this.nsName(name), { k: "tmplref", tmpl });
      const before = this.classes.length;
      const specs = this.declSpecs();
      this.classes.length = before; // 템플릿 자체는 클래스가 아니에요: 쓸 때 타입마다 만들어요
      tmpl.cls = specs.type;
      specs.type.tmplPattern = tmpl;
      this.expect(";", "클래스 템플릿은 }; 로 끝나요");
    } else {
      const specs = this.declSpecs();
      if (!specs) throw compileError(line, "template 뒤에는 함수나 클래스가 와요");
      const d = this.declarator(specs.type, false, specs.isConst);
      if (d.type.k === "func" && this.accept(";")) {
        // template <typename T> string f(const T &x); : 미리 알려 두기만 해요 (몸통은 아래에서)
        this.typedefs.pop();
        this.templateProtos.push({ name: this.nsName(d.name), line });
        return { k: "template", tmpl: null, line };
      }
      if (d.type.k !== "func" || !this.is("{")) {
        if (d.name && d.name.includes("::")) throw compileError(line, "클래스 템플릿의 멤버 함수는 클래스 안에서 만들어 주세요");
        throw compileError(line, "template 뒤에는 몸통 { } 이 있는 함수나 클래스가 와요");
      }
      tmpl = { k: "template", kind: "func", name: this.nsName(d.name), params, type: d.type, body: this.block(), line: d.line, ns: this.nsPath(), insts: new Map() };
      const list = this.templates.get(tmpl.name) || [];
      list.push(tmpl);
      this.templates.set(tmpl.name, list);
    }
    this.typedefs.pop();
    if (tmpl.kind === "class") this.templates.set(tmpl.name, [tmpl]);
    return { k: "template", tmpl, line };
  }

  /** Box<int, string> 의 <…> 부분 */
  templateArgs(tmpl, line) {
    this.expect("<", `${tmpl.name}<타입> 처럼 써요`);
    const args = [];
    if (!this.is(">")) {
      do args.push(this.typeName()); while (this.accept(","));
    }
    this.closeAngle();
    return { k: "tinst", tmpl, args, line };
  }

  /** biggest<double>(…) 처럼 함수 템플릿에 타입을 직접 주는 것인지 살펴서, 맞으면 타입들을 돌려줘요 */
  tryTemplateCallArgs() {
    const save = this.i;
    try {
      this.expect("<");
      const args = [];
      do args.push(this.typeName()); while (this.accept(","));
      this.closeAngle();
      if (this.is("(")) return args;
    } catch (e) {
      if (!(e instanceof Error)) throw e;
    }
    this.i = save;
    return null;
  }

  /** [캡처](매개변수) -> 타입 { 몸통 } */
  lambda() {
    const line = this.next().line;
    let capture = "";
    while (!this.is("]")) {
      if (this.cur.k === "eof") throw compileError(line, "람다의 [ 를 ] 로 닫아 주세요");
      capture += this.next().v || "";
    }
    this.next();
    let ps = { params: [] };
    if (this.is("(")) ps = this.params();
    while (this.is("mutable") || this.is("noexcept")) this.next();
    let ret = null;
    if (this.accept("->")) ret = this.typeName();
    if (!this.is("{")) throw compileError(this.cur.line, "람다에는 몸통 { } 이 필요해요", "예: [](int a, int b) { return a < b; }");
    const body = this.block();
    return { k: "lambda", params: ps.params, ret, body, capture, line };
  }

  /** operator+, operator<<, operator[], operator() … */
  operatorName() {
    const base = this.next();
    if (this.accept("(")) { this.expect(")", "operator() 처럼 써요"); return `${base.v}()`; }
    if (this.accept("[")) { this.expect("]", "operator[] 처럼 써요"); return `${base.v}[]`; }
    const tok = this.next();
    const ok = ["+", "-", "*", "/", "%", "==", "!=", "<", ">", "<=", ">=", "<<", ">>", "+=", "-=", "*=", "/=", "%=",
      "++", "--", "!", "=", "&&", "||", "~", "&", "|", "^", "<<=", ">>=", "&=", "|=", "^="];
    if (tok.k !== "op" || !ok.includes(tok.v)) {
      throw compileError(tok.line, `operator 뒤의 '${show(tok)}'는 지원하지 않는 연산자예요`, "예: operator+, operator==, operator<<, operator[]");
    }
    return `${base.v}${tok.v}`;
  }

  /** 생성자의 초기화 목록: Counter() : count(0), name("x") { } */
  ctorInits() {
    const inits = [];
    do {
      const tok = this.next();
      if (tok.k !== "id") throw compileError(tok.line, "초기화 목록에는 멤버 이름이 와요", "예: Point(int a) : x(a), y(0) { }");
      let args;
      if (this.is("{")) args = this.initializer().items;
      else {
        this.expect("(", `예: ${tok.v}(값)`);
        args = [];
        if (!this.is(")")) {
          do args.push(this.is("{") ? this.initializer() : this.assignment()); while (this.accept(","));
        }
        this.expect(")");
      }
      inits.push({ name: tok.v, args, line: tok.line });
    } while (this.accept(","));
    return inits;
  }

  /** 지금 이름공간 안이면 geo::area 처럼 앞에 붙여요 */
  nsPath() { return this.ns.join("::"); }

  nsName(name) { return this.ns.length && name && !name.includes("::") ? `${this.nsPath()}::${name}` : name; }

  /** namespace geo { … } : 안의 함수와 변수 이름 앞에 geo:: 가 붙어요 */
  namespaceBlock(items) {
    const line = this.next().line;
    const tok = this.next();
    if (tok.k !== "id" || KEYWORDS.has(tok.v)) throw compileError(line, "namespace 뒤에는 이름이 와요", "예: namespace geo { … }");
    this.expect("{", "예: namespace geo { … }");
    this.ns.push(tok.v);
    const inner = this.program();
    this.expect("}", "namespace의 { 를 } 로 닫아 주세요.");
    this.ns.pop();
    items.push(...inner.items);
  }

  /** C++: using namespace std;  또는  using std::cout; */
  usingDecl() {
    const line = this.next().line;
    if (this.accept("namespace")) {
      const tok = this.next();
      if (tok.k !== "id") throw compileError(line, "using namespace 뒤에는 이름공간 이름이 와요", "예: using namespace std;");
      this.expect(";");
      if (tok.v === "std") this.usingStd = true;
      return { k: "using", ns: tok.v, line };
    }
    if (this.cur.k === "id" && this.cur.v.startsWith("std::")) {
      const name = this.next().v.slice(5);
      this.usingNames.add(name);
      this.expect(";");
      return { k: "using", name, line };
    }
    throw compileError(line, "using은 지금 using namespace std; 와 using std::cout; 처럼만 쓸 수 있어요", "다른 쓰임(using 별명 = 타입;)은 C++ 2단계에서 지원해요.");
  }

  /** C++에서는 struct P { … }; 다음에 P를 바로 타입 이름으로 쓸 수 있어요 */
  cppTagName(tag, t) {
    if (!this.cpp) return;
    this.typedefs[this.typedefs.length - 1].set(tag, t);
    if (this.ns.length) this.typedefs[0].set(this.nsName(tag), t);
    if (!t.alias) t.alias = tag;
  }

  enumSpec() {
    const kw = this.next();
    let tag = null;
    if (this.cur.k === "id" && !KEYWORDS.has(this.cur.v)) tag = this.next().v;
    if (!this.accept("{")) {
      if (!tag) throw compileError(kw.line, "enum 뒤에 이름이나 { 가 필요해요");
      return null;
    }
    const items = [];
    while (!this.is("}")) {
      const tok = this.cur;
      if (tok.k !== "id" || KEYWORDS.has(tok.v)) throw compileError(tok.line, `enum 안에는 이름이 와야 하는데 '${show(tok)}'가 나왔어요`);
      this.next();
      const expr = this.accept("=") ? this.conditional() : null;
      items.push({ name: tok.v, expr, line: tok.line });
      if (!this.accept(",")) break;
    }
    this.expect("}", "enum 목록은 } 로 닫아요.");
    if (this.cpp && tag) this.typedefs[this.typedefs.length - 1].set(tag, T.int);
    return { k: "enumdef", tag, items, line: kw.line };
  }

  combine(words, line) {
    const count = (w) => words.filter((x) => x === w).length;
    const longs = count("long");
    const unsigned = count("unsigned") > 0;
    const signed = count("signed") > 0;
    const bad = () => compileError(line, `'${words.join(" ")}'는 올바른 타입이 아니에요`);
    if (unsigned && signed) throw bad();
    if (words.includes("bool")) {
      if (!this.includes.has("stdbool.h")) {
        throw compileError(line, "bool을 쓰려면 #include <stdbool.h>가 필요해요", "맨 위에 #include <stdbool.h> 를 넣어 주세요.");
      }
      if (words.length > 1) throw bad();
      return T.bool;
    }
    const only = (...allowed) => words.every((w) => allowed.includes(w));
    if (words.includes("void")) { if (words.length > 1) throw bad(); return T.void; }
    if (words.includes("_Bool")) { if (words.length > 1) throw bad(); return T.bool; }
    if (words.includes("size_t")) { if (words.length > 1) throw bad(); return T.ulong; }
    if (words.includes("float")) { if (words.length > 1) throw bad(); return T.float; }
    if (words.includes("double")) { if (!only("double", "long") || longs > 1) throw bad(); return T.double; }
    if (words.includes("char")) {
      if (!only("char", "signed", "unsigned") || count("char") > 1) throw bad();
      return unsigned ? T.uchar : signed ? T.schar : T.char;
    }
    if (count("int") > 1 || longs > 2) throw bad();
    if (words.includes("short")) { if (longs || count("short") > 1) throw bad(); return unsigned ? T.ushort : T.short; }
    if (longs === 2) return unsigned ? T.ullong : T.llong;
    if (longs === 1) return unsigned ? T.ulong : T.long;
    return unsigned ? T.uint : T.int;
  }

  /**
   * 선언자: 별(*), 이름, [배열 크기], (매개변수), 그리고 (*f)(int) 같은 괄호 묶음.
   * C의 선언은 "안쪽에서 바깥쪽으로" 읽어요. 이름 없는 형태(캐스트, 매개변수)도 읽어요.
   */
  declarator(base, abstract = false, baseConst = false) {
    const d = this.declaratorParts(abstract);
    // 변수 자체가 const인지: const int x / int *const p
    const isConst = !d.inner && !d.hasFunc && !d.ref && (d.ptrs === 0 ? baseConst : d.ptrConst[d.ptrs - 1]);
    return { name: d.name, type: d.apply(base, baseConst), line: d.line, isConst };
  }

  declaratorParts(abstract) {
    let ptrs = 0;
    const ptrConst = [];
    while (this.accept("*")) {
      ptrs++;
      ptrConst.push(false);
      while (this.cur.k === "id" && QUALIFIERS.has(this.cur.v)) {
        if (this.cur.v === "const") ptrConst[ptrs - 1] = true;
        this.next();
      }
    }
    // C++ 참조: int &r, const string &s, int *&p
    let ref = false;
    if (this.cpp && this.is("&&")) {
      throw compileError(this.cur.line, "&& (rvalue 참조)는 아직 지원하지 않아요", "보통 참조 & 나 값으로 받아 주세요.");
    }
    if (this.cpp && this.accept("&")) ref = true;
    const line = this.cur.line;
    let inner = null;
    let name = null;
    const next = this.peek();
    const grouping = this.is("(") && (this.is("*", next) || this.is("(", next) || (!abstract && next.k === "id" && !this.isTypeStart(next)));
    if (grouping) {
      this.next();
      inner = this.declaratorParts(abstract);
      this.expect(")");
    } else if (this.cpp && this.cur.k === "id" && (this.cur.v === "operator" || this.cur.v.endsWith("::operator"))) {
      name = this.operatorName();
    } else if (this.cur.k === "id" && !KEYWORDS.has(this.cur.v) && !(abstract && this.isTypedefName(this.cur.v))) {
      name = this.next().v;
    } else if (!abstract) {
      if (this.cur.k === "id") {
        throw compileError(line, `'${this.cur.v}'는 C가 쓰는 낱말이라 이름으로 쓸 수 없어요`, "다른 이름을 써 주세요.");
      }
      throw compileError(line, `이름이 와야 하는데 '${show(this.cur)}'가 나왔어요`);
    }
    const suffixes = [];
    for (;;) {
      if (this.accept("[")) {
        // int a[static 10], int a[const] 같은 말은 의미만 있어요
        while (this.cur.k === "id" && (this.cur.v === "static" || QUALIFIERS.has(this.cur.v))) this.next();
        if (this.accept("]")) suffixes.push({ array: true, lenExpr: null });
        else {
          suffixes.push({ array: true, lenExpr: this.conditional() });
          this.expect("]");
        }
      } else if (this.is("(") && (name !== null || inner !== null || abstract)) {
        // C++: vector<int> v(5); int x(3); 처럼 괄호 안이 타입이 아니면 처음 값이에요
        const after = this.peek();
        if (this.cpp && !abstract && name !== null && !this.is(")", after) && !this.isTypeStart(after) && !this.is("...", after)) break;
        suffixes.push({ func: this.params() });
      } else break;
    }
    const apply = (t, baseConst = false) => {
      let pointeeConst = baseConst;
      for (let k = 0; k < ptrs; k++) {
        t = ptr(t);
        if (pointeeConst) t.toConst = true; // const int *p: 가리키는 값을 바꿀 수 없어요
        pointeeConst = ptrConst[k];
      }
      if (ref) {
        t = { k: "ref", to: t, size: 8 };
        if (pointeeConst) t.toConst = true; // const int &r: 참조로 값을 바꿀 수 없어요
      }
      for (let k = suffixes.length - 1; k >= 0; k--) {
        const sfx = suffixes[k];
        if (sfx.array) t = { k: "array", of: t, lenExpr: sfx.lenExpr, line };
        else t = { ...func(t, sfx.func.params, sfx.func.variadic), noProto: sfx.func.noProto };
      }
      return inner ? inner.apply(t) : t;
    };
    return { name: name ?? (inner ? inner.name : null), line, apply, ptrs, ptrConst, inner, ref, hasFunc: suffixes.some((x) => x.func) };
  }

  params() {
    this.expect("(");
    const params = [];
    let variadic = false;
    if (this.accept(")")) return { params, noProto: true };
    if (this.is("void") && this.is(")", this.peek())) {
      this.next();
      this.next();
      return { params };
    }
    do {
      if (this.accept("...")) { variadic = true; break; }
      const specs = this.declSpecs();
      if (!specs) {
        if (this.cur.k === "id" && (this.is(",", this.peek()) || this.is(")", this.peek()))) {
          throw compileError(this.cur.line, "옛날(K&R) 방식의 함수 정의는 지원하지 않아요", "매개변수마다 타입을 함께 써 주세요. 예: int f(int x)");
        }
        throw compileError(this.cur.line, `매개변수 '${show(this.cur)}' 앞에 타입이 필요해요`, "예: int add(int a, int b)");
      }
      const p = this.declarator(specs.type, true, specs.isConst);
      if (this.cpp && this.accept("=")) p.dflt = this.assignment(); // 기본 인자: int f(int a, int b = 1)
      params.push(p);
    } while (this.accept(","));
    this.expect(")", "매개변수 목록은 ) 로 닫아요.");
    return { params, variadic };
  }

  typeName() {
    const specs = this.declSpecs();
    if (!specs) throw compileError(this.cur.line, "타입 이름이 필요해요");
    const d = this.declarator(specs.type, true, specs.isConst);
    if (d.name) throw compileError(d.line, "타입 이름 안에 변수 이름이 들어 있어요");
    return d.type;
  }

  // ---------- 프로그램 ----------
  program() {
    const items = [];
    while (this.cur.k !== "eof") {
      const line = this.cur.line;
      if (this.is("_Static_assert")) { items.push(this.staticAssert()); continue; }
      if (this.cpp && this.is("using")) { items.push(this.usingDecl()); continue; }
      if (this.cpp && this.is("namespace")) { this.namespaceBlock(items); continue; }
      if (this.cpp && this.is("template")) { items.push(this.templateDecl()); continue; }
      if (this.cpp && this.cur.k === "id" && /::~?\w+$/.test(this.cur.v) && this.is("(", this.peek())) {
        const parts = this.cur.v.split("::");
        const last = parts[parts.length - 1];
        const owner = parts[parts.length - 2];
        if (last === owner || last === `~${owner}`) {
          // 클래스 밖에서 만드는 생성자/소멸자: Counter::Counter(int c) : count(c) { }
          const tok = this.next();
          const ps = this.params();
          let inits = null;
          if (last === owner && this.accept(":")) inits = this.ctorInits();
          if (!this.is("{")) throw compileError(tok.line, `${tok.v}의 몸통 { } 이 필요해요`);
          items.push({ k: "func", name: this.nsName(tok.v), type: func(T.void, ps.params, ps.variadic), body: this.block(), line: tok.line, inits, ns: this.nsPath(), special: last === owner ? "ctor" : "dtor" });
          continue;
        }
      }
      if (this.ns.length && this.is("}")) return { items, builtinTypes: this.builtinTypes };
      const classesBefore = this.classes.length;
      const specs = this.declSpecs();
      const newClasses = () => this.classes.slice(classesBefore);
      if (!specs) {
        if (this.cur.k === "id" && this.is("(", this.peek())) {
          throw compileError(line, `함수 ${this.cur.v} 앞에 돌려줄 값의 타입이 필요해요`, `예: int ${this.cur.v}(void) { ... }`);
        }
        throw compileError(line, `'${show(this.cur)}'는 여기에 올 수 없어요`, "함수나 변수 선언은 int, double 같은 타입으로 시작해요.");
      }
      if (this.accept(";")) {
        if (specs.enums.length || newClasses().length) items.push({ k: "decl", items: [], enums: specs.enums, line, classes: newClasses() });
        continue;
      }
      const d = this.declarator(specs.type, false, specs.isConst);
      while (this.is("__attribute__")) this.skipAttribute();
      let constMethod = false;
      if (this.cpp && d.type.k === "func" && d.name && d.name.includes("::")) {
        // 클래스 밖의 멤버 함수: int Counter::get() const { … }
        while (this.is("const") || this.is("noexcept") || this.is("override")) {
          if (this.cur.v === "const") constMethod = true;
          this.next();
        }
      }
      if (d.type.k === "func" && this.is("{")) {
        items.push({ k: "func", name: this.nsName(d.name), type: d.type, body: this.block(), line: d.line, storage: specs.storage, ns: this.nsPath(), constMethod });
      } else {
        const decl = this.declRest(specs, d);
        decl.classes = newClasses();
        if (this.ns.length) {
          decl.ns = this.nsPath();
          for (const it of decl.items) it.name = this.nsName(it.name);
        }
        items.push(decl);
      }
    }
    const missing = this.templateProtos.find((p) => !this.templates.has(p.name));
    if (missing) throw compileError(missing.line, `함수 템플릿 '${missing.name}'의 몸통이 없어요`, "미리 알린 뒤에는 아래쪽에 { } 몸통까지 있는 정의를 넣어 주세요.");
    return { items, builtinTypes: this.builtinTypes, classes: this.classes, templates: this.templates };
  }

  declRest(specs, first) {
    const items = [];
    let d = first;
    for (;;) {
      if (specs.storage === "typedef") {
        if (this.is("=")) throw compileError(this.cur.line, "typedef에는 = 로 값을 넣을 수 없어요");
        this.typedefs[this.typedefs.length - 1].set(d.name, d.type);
        if (d.type.k === "struct" && !d.type.alias) d.type.alias = d.name;
      } else {
        let init = null;
        if (this.accept("=")) init = this.initializer();
        else if (this.cpp && this.is("(")) {
          const line = this.next().line;
          const args = [];
          if (!this.is(")")) {
            do args.push(this.is("{") ? this.initializer() : this.assignment()); while (this.accept(","));
          }
          this.expect(")");
          init = { k: "ctor", args, line };
        } else if (this.cpp && this.is("{")) init = this.initializer();
        items.push({ ...d, init, storage: specs.storage });
      }
      if (!this.accept(",")) break;
      d = this.declarator(specs.type, false, specs.isConst);
    }
    this.expect(";");
    return { k: "decl", items, enums: specs.enums, line: first.line };
  }

  /** 문장 자리의 선언 (int x; / struct P p; / enum {...}; 처럼 이름 없는 것도) */
  localDeclaration() {
    const before = this.classes.length;
    const specs = this.declSpecs();
    if (this.classes.length > before && this.classes.slice(before).some((c) => c.methods.length || c.statics.length)) {
      throw compileError(specs.line, "함수 안에서는 멤버 함수가 있는 클래스를 만들 수 없어요", "클래스는 main 위쪽(함수 밖)에 만들어 주세요.");
    }
    if (this.accept(";")) return { k: "decl", items: [], enums: specs.enums, line: specs.line };
    if (this.cpp && (this.is("[") || ((this.is("&") || this.is("&&")) && this.is("[", this.peek())))) {
      // auto [a, b] = p;
      const bind = this.bindingNames(specs);
      this.expect("=", "auto [a, b] = 값; 처럼 써요");
      const e = this.assignment();
      this.expect(";");
      return { k: "bind", bind, e, line: specs.line };
    }
    return this.declRest(specs, this.declarator(specs.type, false, specs.isConst));
  }

  /** 구조화된 바인딩 [a, b] (auto 뒤) */
  bindingNames(specs) {
    if (specs.type.k !== "auto") throw compileError(specs.line, "[a, b] 로 나눠 받을 때는 auto를 써요", "예: auto [이름, 점수] = p;");
    const ref = Boolean(this.accept("&") || this.accept("&&"));
    this.expect("[");
    const names = [];
    do {
      const t = this.next();
      if (t.k !== "id") throw compileError(t.line, "[ ] 안에는 이름을 써요");
      names.push(t.v);
    } while (this.accept(","));
    this.expect("]");
    return { names, ref, isConst: specs.isConst };
  }

  initializer() {
    if (this.is("{")) {
      const line = this.next().line;
      const items = [];
      while (!this.is("}")) {
        if (this.is(".") && this.peek().k === "id") {
          const line2 = this.next().line;
          const field = this.next().v;
          this.expect("=", "예: .x = 1");
          items.push({ k: "desig", field, init: this.initializer(), line: line2 });
        } else if (this.is("[")) {
          const line2 = this.next().line;
          const index = this.conditional();
          this.expect("]");
          this.expect("=", "예: [2] = 5");
          items.push({ k: "desig", index, init: this.initializer(), line: line2 });
        } else {
          items.push(this.initializer());
        }
        if (!this.accept(",")) break;
      }
      this.expect("}", "중괄호 초기화 목록은 } 로 닫아요.");
      return { k: "initlist", items, line };
    }
    return this.assignment();
  }

  // ---------- 문장 ----------
  block() {
    const open = this.expect("{");
    this.typedefs.push(new Map());
    const body = [];
    while (!this.is("}")) {
      if (this.cur.k === "eof") {
        throw compileError(open.line, `${open.line}번째 줄의 { 가 닫히지 않았어요`, "여는 중괄호 { 와 닫는 중괄호 } 의 짝을 맞춰 주세요.");
      }
      body.push(this.statement());
    }
    this.next();
    this.typedefs.pop();
    return { k: "block", body, line: open.line };
  }

  statement() {
    const tok = this.cur;
    const line = tok.line;
    if (this.is("{")) return this.block();
    if (this.cpp && this.is("using")) return this.usingDecl();
    if (tok.k === "id") {
      switch (tok.v) {
        case "if": {
          this.next();
          this.expect("(", "if 뒤의 조건은 괄호로 감싸요. 예: if (x > 0)");
          const cond = this.expression();
          this.expect(")");
          const then = this.statement();
          const otherwise = this.accept("else") ? this.statement() : null;
          return { k: "if", cond, then, otherwise, line };
        }
        case "else":
          throw compileError(line, "else 앞에 짝이 되는 if가 없어요", "if 문장 바로 뒤에 else가 와야 해요. 중간에 ; 가 들어갔는지 확인해 보세요.");
        case "while": {
          this.next();
          this.expect("(", "while 뒤의 조건은 괄호로 감싸요.");
          const cond = this.expression();
          this.expect(")");
          return { k: "while", cond, body: this.statement(), line };
        }
        case "do": {
          this.next();
          const body = this.statement();
          if (!this.accept("while")) throw compileError(this.cur.line, "do { … } 뒤에 while (조건); 이 필요해요");
          this.expect("(");
          const cond = this.expression();
          this.expect(")");
          this.expect(";");
          return { k: "dowhile", cond, body, line };
        }
        case "for": {
          this.next();
          this.expect("(", "for 뒤에는 ( 초기값; 조건; 증가 ) 가 와요.");
          let init = null;
          if (this.isTypeStart()) {
            const specs = this.declSpecs();
            if (this.cpp && (this.is("[") || ((this.is("&") || this.is("&&")) && this.is("[", this.peek())))) {
              // for (auto &[키, 값] : m)
              const bind = this.bindingNames(specs);
              this.expect(":", "for (auto &[키, 값] : m) 처럼 써요");
              const range = this.expression();
              this.expect(")");
              return { k: "rangefor", decl: { bind, name: null, type: specs.type, line }, range, body: this.statement(), line };
            }
            const d = this.declarator(specs.type, false, specs.isConst);
            if (this.cpp && this.accept(":")) {
              // 범위 기반 for: for (int x : 배열)
              const range = this.is("{") ? this.initializer() : this.expression();
              this.expect(")");
              return { k: "rangefor", decl: { ...d, storage: specs.storage }, range, body: this.statement(), line };
            }
            init = this.declRest(specs, d);
          } else {
            if (!this.is(";")) init = { k: "expr", e: this.expression(), line };
            this.expect(";");
          }
          const cond = this.is(";") ? null : this.expression();
          this.expect(";");
          const step = this.is(")") ? null : this.expression();
          this.expect(")", "for 의 괄호 안에는 ; 가 두 개 있어야 해요.");
          return { k: "for", init, cond, step, body: this.statement(), line };
        }
        case "switch": {
          this.next();
          this.expect("(");
          const e = this.expression();
          this.expect(")");
          if (!this.is("{")) throw compileError(this.cur.line, "switch 다음에는 { 로 시작하는 묶음이 와야 해요");
          return { k: "switch", e, body: this.block(), line };
        }
        case "case": {
          this.next();
          const e = this.conditional();
          this.expect(":", "case 값 뒤에는 : 를 붙여요. 예: case 1:");
          return { k: "case", e, line };
        }
        case "default":
          this.next();
          this.expect(":", "default 뒤에는 : 를 붙여요.");
          return { k: "default", line };
        case "break":
          this.next();
          this.expect(";");
          return { k: "break", line };
        case "continue":
          this.next();
          this.expect(";");
          return { k: "continue", line };
        case "try": {
          // try { … } catch (타입 이름) { … } catch (...) { … }
          this.next();
          if (!this.is("{")) throw compileError(this.cur.line, "try 다음에는 { 가 와요");
          const body = this.block();
          const handlers = [];
          while (this.accept("catch")) {
            const hline = this.prev().line;
            this.expect("(", "catch (const exception &e) 처럼 써요");
            let decl = null;
            if (this.accept("...")) decl = null;
            else {
              const specs = this.declSpecs();
              if (!specs) throw compileError(hline, "catch의 괄호 안에는 받을 예외의 타입이 와요", "예: catch (const exception &e), catch (int code), catch (...)");
              decl = this.declarator(specs.type, true, specs.isConst);
            }
            this.expect(")");
            if (!this.is("{")) throw compileError(this.cur.line, "catch (…) 다음에는 { 가 와요");
            handlers.push({ decl, body: this.block(), line: hline });
          }
          if (!handlers.length) throw compileError(line, "try 뒤에는 catch가 적어도 하나 있어야 해요", "예: catch (const exception &e) { … }");
          return { k: "try", body, handlers, line };
        }
        case "throw": {
          this.next();
          const e = this.is(";") ? null : this.expression();
          this.expect(";");
          return { k: "throw", e, line };
        }
        case "return": {
          this.next();
          const e = this.is(";") ? null : this.cpp && this.is("{") ? this.initializer() : this.expression();
          this.expect(";");
          return { k: "return", e, line };
        }
        case "_Static_assert":
          return this.staticAssert();
        case "goto": {
          this.next();
          if (this.cur.k !== "id" || KEYWORDS.has(this.cur.v)) throw compileError(line, "goto 뒤에는 이름표가 와야 해요", "예: goto end;");
          const name = this.next().v;
          this.expect(";");
          return { k: "goto", name, line };
        }
        default:
          break;
      }
      if (this.isTypeStart()) return this.localDeclaration();
      if (this.is(":", this.peek()) && !KEYWORDS.has(tok.v)) {
        this.next();
        this.next();
        if (this.is("}")) return { k: "label", name: tok.v, stmt: { k: "empty", line }, line };
        return { k: "label", name: tok.v, stmt: this.statement(), line };
      }
    }
    if (this.accept(";")) return { k: "empty", line };
    const e = this.expression();
    this.expect(";");
    return { k: "expr", e, line };
  }

  // ---------- 식 ----------
  expression() {
    let e = this.assignment();
    while (this.is(",")) {
      const line = this.next().line;
      e = { k: "comma", l: e, r: this.assignment(), line };
    }
    return e;
  }

  assignment() {
    const l = this.conditional();
    if (this.cur.k === "op" && ASSIGN.has(this.cur.v)) {
      const op = this.next();
      return { k: "assign", op: op.v, l, r: this.assignment(), line: op.line };
    }
    return l;
  }

  conditional() {
    const c = this.binary(1);
    if (this.is("?")) {
      const line = this.next().line;
      const a = this.expression();
      this.expect(":", "조건 ? 값1 : 값2 형태로 써요.");
      return { k: "cond", c, a, b: this.conditional(), line };
    }
    return c;
  }

  binary(min) {
    let l = this.unary();
    for (;;) {
      const tok = this.cur;
      const prec = tok.k === "op" ? BINARY[tok.v] : undefined;
      if (prec === undefined || prec < min) return l;
      this.next();
      l = { k: "bin", op: tok.v, l, r: this.binary(prec + 1), line: tok.line };
    }
  }

  unary() {
    const tok = this.cur;
    const line = tok.line;
    if (this.cpp && tok.k === "id" && tok.v === "new") return this.newExpr();
    if (this.cpp && tok.k === "id" && tok.v === "delete") {
      this.next();
      let array = false;
      if (this.accept("[")) {
        this.expect("]", "delete[] p 처럼 써요.");
        array = true;
      }
      return { k: "delete", e: this.unary(), array, line };
    }
    if (tok.k === "op") {
      if (tok.v === "++" || tok.v === "--") {
        this.next();
        return { k: "pre", op: tok.v, e: this.unary(), line };
      }
      if (["+", "-", "!", "~", "*", "&"].includes(tok.v)) {
        this.next();
        return { k: "unary", op: tok.v, e: this.unary(), line };
      }
      const third = this.t[this.i + 2];
      // C++: (Fraction(2, 4) == x) 의 Fraction(…)은 형 변환이 아니라 객체 만들기예요
      const functional = this.cpp && this.isTypedefName(this.peek().v) && third && (this.is("(", third) || this.is("{", third));
      if (tok.v === "(" && this.isTypeStart(this.peek()) && !functional) {
        this.next();
        const type = this.typeName();
        this.expect(")");
        if (this.is("{")) {
          // 복합 리터럴: (int[]){1, 2, 3}, (struct Point){1, 2}
          const init = this.initializer();
          return this.postfixFrom({ k: "compound", type, init, line });
        }
        return { k: "cast", type, e: this.unary(), line };
      }
    }
    if (this.is("_Alignof") || this.is("alignof")) {
      this.next();
      this.expect("(");
      const type = this.typeName();
      this.expect(")");
      return { k: "alignof", type, line };
    }
    if (this.is("sizeof")) {
      this.next();
      if (this.is("(") && this.isTypeStart(this.peek())) {
        this.next();
        const type = this.typeName();
        this.expect(")");
        return { k: "sizeof", type, line };
      }
      return { k: "sizeof", e: this.unary(), line };
    }
    return this.postfix();
  }

  postfix() {
    return this.postfixFrom(this.primary());
  }

  postfixFrom(e) {
    for (;;) {
      const tok = this.cur;
      if (this.accept("[")) {
        const i = this.expression();
        this.expect("]");
        e = { k: "index", e, i, line: tok.line };
      } else if (this.accept("(")) {
        const args = [];
        if (!this.is(")")) {
          do args.push(this.cpp && this.is("{") ? this.initializer() : this.assignment()); while (this.accept(","));
        }
        this.expect(")", "함수 호출의 괄호를 닫아 주세요.");
        e = { k: "call", callee: e, args, line: tok.line };
      } else if (this.is("++") || this.is("--")) {
        this.next();
        e = { k: "post", op: tok.v, e, line: tok.line };
      } else if (this.is(".") || this.is("->")) {
        this.next();
        if (this.cur.k !== "id" || KEYWORDS.has(this.cur.v)) {
          throw compileError(tok.line, `${tok.v} 뒤에는 멤버 이름이 와야 해요`, "예: p.x 또는 ptr->x");
        }
        e = { k: "member", e, name: this.next().v, arrow: tok.v === "->", line: tok.line };
      } else {
        return e;
      }
    }
  }

  skipAttribute() {
    // __attribute__((...)), _Alignas(...) : 컴파일러에게 주는 힌트라서 건너뛰어요
    this.next();
    this.expect("(");
    let depth = 1;
    while (depth > 0) {
      if (this.cur.k === "eof") throw compileError(this.cur.line, "괄호가 닫히지 않았어요");
      if (this.is("(")) depth++;
      if (this.is(")")) depth--;
      this.next();
    }
  }

  staticAssert() {
    const line = this.next().line;
    this.expect("(");
    const e = this.conditional();
    let msg = null;
    if (this.accept(",")) {
      if (this.cur.k !== "str") throw compileError(this.cur.line, "_Static_assert의 두 번째 값은 문자열이에요");
      msg = new TextDecoder().decode(Uint8Array.from(this.next().bytes));
    }
    this.expect(")");
    this.expect(";");
    return { k: "staticassert", e, msg, line };
  }

  /** new int, new int(7), new int[n], new Point{1, 2} */
  newExpr() {
    const line = this.next().line;
    const specs = this.declSpecs();
    if (!specs) throw compileError(line, "new 뒤에는 타입이 와요", "예: new int, new int[10]");
    let type = specs.type;
    while (this.accept("*")) type = ptr(type);
    let count = null;
    let args = null;
    let list = null;
    if (this.accept("[")) {
      count = this.expression();
      this.expect("]");
      if (this.is("[")) throw compileError(line, "new로 2차원 배열은 한 번에 만들 수 없어요", "new int*[n] 을 만든 뒤 줄마다 new int[m] 을 해 주세요.");
    }
    if (this.is("(")) {
      this.next();
      args = [];
      if (!this.is(")")) {
        do args.push(this.assignment()); while (this.accept(","));
      }
      this.expect(")");
    } else if (this.is("{")) {
      list = this.initializer();
    }
    return { k: "new", type, count, args, list, line };
  }

  primary() {
    const tok = this.cur;
    if (this.cpp && this.is("[")) return this.lambda();
    if (this.cpp && ["int", "double", "float", "char", "bool", "long", "short", "unsigned"].includes(tok.v) && tok.k === "id" &&
        (this.is("(", this.peek()) || this.is("{", this.peek()))) {
      // int(3.7), double(n), int() : 함수 모양 형 변환 (값이 없으면 0)
      const specs = this.declSpecs();
      if (this.is("{")) return { k: "construct", type: specs.type, list: this.initializer(), line: tok.line };
      this.expect("(");
      const args = [];
      if (!this.is(")")) {
        do args.push(this.assignment()); while (this.accept(","));
      }
      this.expect(")");
      return { k: "construct", type: specs.type, args, line: tok.line };
    }
    if (this.cpp && tok.k === "id" && this.is("<", this.peek())) {
      const base = tok.v.startsWith("std::") ? tok.v.slice(5) : tok.v;
      if ((base === "greater" || base === "less") && (tok.v.startsWith("std::") || this.usingStd)) {
        // greater<int>() : 큰 것부터 정렬하는 비교
        this.next();
        this.expect("<");
        const type = this.typeName();
        this.closeAngle();
        this.expect("(");
        this.expect(")");
        return { k: "cmpobj", dir: base, type, line: tok.line };
      }
      const tl = this.templates.get(tok.v);
      if (tl && tl[0].kind === "func") {
        this.next();
        const targs = this.tryTemplateCallArgs();
        if (targs) return { k: "id", name: tok.v, targs, line: tok.line };
        return { k: "id", name: tok.v, line: tok.line };
      }
      const td = this.isTypedefName(tok.v) ? this.typedefType(tok.v) : null;
      if (td && td.k === "tmplref") {
        // Box<int>(3), Box<int>{3}
        this.next();
        const type = this.templateArgs(td.tmpl, tok.line);
        if (this.is("{")) return { k: "construct", type, list: this.initializer(), line: tok.line };
        this.expect("(", `${tok.v}<…>(값) 처럼 써요`);
        const args = [];
        if (!this.is(")")) {
          do args.push(this.is("{") ? this.initializer() : this.assignment()); while (this.accept(","));
        }
        this.expect(")");
        return { k: "construct", type, args, line: tok.line };
      }
    }
    if (this.cpp && ["string", "vector", "pair", "map", "unordered_map", "set", "unordered_set"].includes(this.stdTypeName(tok)) && !this.is("::", this.peek())) {
      // string("abc"), vector<int>(3, 0), vector<int>{1, 2}
      const type = this.objType();
      if (this.is("{")) return { k: "construct", type, list: this.initializer(), line: tok.line };
      this.expect("(", `예: ${type.k === "string" ? "string(\"abc\")" : "vector<int>(3, 0)"}`);
      const args = [];
      if (!this.is(")")) {
        do args.push(this.is("{") ? this.initializer() : this.assignment()); while (this.accept(","));
      }
      this.expect(")");
      return { k: "construct", type, args, line: tok.line };
    }
    if (this.cpp && tok.k === "id" && this.isTypedefName(tok.v) && this.is("(", this.peek())) {
      // Counter(5): 이름 없는 객체를 만들어요 (int8_t(x) 같은 타입 이름이면 형 변환)
      this.next();
      const type = this.typedefType(tok.v);
      this.next();
      const args = [];
      if (!this.is(")")) {
        do args.push(this.is("{") ? this.initializer() : this.assignment()); while (this.accept(","));
      }
      this.expect(")");
      return { k: "construct", type, args, line: tok.line };
    }
    if (this.cpp && tok.k === "id" && this.isTypedefName(tok.v) && this.is("{", this.peek())) {
      // Point{1, 2}: 이름 없는 구조체 값
      this.next();
      const type = this.typedefType(tok.v);
      return { k: "compound", type, init: this.initializer(), line: tok.line };
    }
    if (this.cpp && tok.k === "id" && ["static_cast", "const_cast", "reinterpret_cast"].includes(tok.v)) {
      // static_cast<double>(x) 는 (double)(x) 와 같아요
      this.next();
      this.expect("<", `예: ${tok.v}<double>(x)`);
      const type = this.typeName();
      this.expect(">");
      this.expect("(");
      const e = this.expression();
      this.expect(")");
      return { k: "cast", type, e, line: tok.line, named: tok.v };
    }
    if (tok.k === "id" && tok.v === "_Generic" && this.is("(", this.peek())) {
      // _Generic(식, 타입: 값, ..., default: 값)
      this.next();
      this.next();
      const e = this.assignment();
      const assoc = [];
      while (this.accept(",")) {
        const at = this.cur.line;
        const type = this.accept("default") ? null : this.typeName();
        this.expect(":", "예: _Generic(x, int: \"정수\", default: \"기타\")");
        assoc.push({ type, value: this.assignment(), line: at });
      }
      this.expect(")");
      return { k: "generic", e, assoc, line: tok.line };
    }
    if (tok.k === "id" && tok.v === "offsetof" && this.is("(", this.peek()) && this.includes.has("stddef.h")) {
      this.next();
      this.next();
      const type = this.typeName();
      this.expect(",");
      const path = [];
      if (this.cur.k !== "id") throw compileError(this.cur.line, "offsetof의 두 번째 값은 멤버 이름이에요");
      path.push(this.next().v);
      while (this.accept(".")) path.push(this.next().v);
      this.expect(")");
      return { k: "offsetof", type, path, line: tok.line };
    }
    if (tok.k === "id" && tok.v === "va_arg" && this.is("(", this.peek()) && this.includes.has("stdarg.h")) {
      // va_arg(목록, 타입): 두 번째 자리에 타입이 와서 따로 읽어요
      this.next();
      this.next();
      const e = this.assignment();
      this.expect(",", "예: va_arg(args, int)");
      const type = this.typeName();
      this.expect(")");
      return { k: "vaarg", e, type, line: tok.line };
    }
    if (tok.k === "num") {
      this.next();
      return { k: "num", value: tok.value, type: tok.type, isChar: tok.isChar, text: tok.text, line: tok.line };
    }
    if (tok.k === "str") {
      const bytes = [];
      while (this.cur.k === "str") bytes.push(...this.next().bytes);
      return { k: "str", bytes, line: tok.line };
    }
    if (tok.k === "id" && !KEYWORDS.has(tok.v)) {
      this.next();
      return { k: "id", name: tok.v, line: tok.line };
    }
    if (this.accept("(")) {
      const e = this.expression();
      this.expect(")", "괄호의 짝이 맞는지 확인해 보세요.");
      e.paren = true;
      return e;
    }
    if (tok.k === "id") {
      throw compileError(tok.line, `'${tok.v}'는 여기에 올 수 없어요`, "식(값)이 와야 하는 자리예요.");
    }
    throw compileError(tok.line, `여기에 값(식)이 와야 하는데 '${show(tok)}'가 나왔어요`);
  }
}

export function parse(tokens, includes, opts = {}) {
  return new Parser(tokens, includes, opts).program();
}
