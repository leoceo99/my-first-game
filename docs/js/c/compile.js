// 구문 트리를 검사하고(타입, 선언), 바로 실행할 수 있는 JS 함수(클로저)로 바꿔요.

import {
  T, Ptr, Store, FnRef, CError, ptr, arr, func, compileError, runtimeError, convert, zeroOf, zerosOf, truthy, cells, baseOf,
  alignOf, utf8, isInt, isFloat, isArith, isPtr, isArr, isScalar, is64, isVoid, isCharLike, isStruct, isFunc, isFuncPtr,
  sameType, common, promote, typeName, friendlyType, STRING_T, vectorOf, mapOf, setOf, adaptorOf, isObj, hasObj,
} from "./types.js";
import {
  BUILTINS, FILE_T, STDIN, STDOUT, STDERR, JumpSignal, parseFormat, retypeHeap,
  MANIP, STD_STREAMS, MANIPULATORS, MANIP_MAKERS, OSTREAM, ISTREAM, CppThrow, streamPut, streamGet, streamGetChar, streamIgnore,
  NPOS, newString, strBytes, strLen, setStr, newVector, vecLen, vecResized, cloneValue, cloneCells, strCompare, copyHooks,
  streamGetWord, streamGetLine, toStringBytes, parseNumber,
} from "./runtime.js";
import { CPP_C_HEADERS, STD_LATER } from "./lexer.js";
import { TEXT } from "./game.js";

/** 가상 함수 표를 가리키는 숨은 칸 (객체가 실제로 어떤 클래스인지 적어 둬요) */
const VPTR_T = { k: "vptr", name: "vptr", size: 8, align: 8 };
const hiddenField = (f) => f.isBase || f.isVptr;

const NORMAL = 0;
const BREAK = 1;
const CONTINUE = 2;
const RETURN = 3;
const GOTO = 4;
const MAX_DEPTH = 2500;
const NULL_HEADERS = ["stdio.h", "stdlib.h", "string.h", "stddef.h", "time.h"];
/** string과 함께 쓰는 std 함수들 */
const STR_FUNCS = new Set(["getline", "to_string", "stoi", "stol", "stoll", "stod", "stof"]);
/** <algorithm>, <numeric>, <utility> 함수들 */
/** 이름 없는 임시 객체가 생길 수 있는 식 */
const TEMP_KINDS = new Set(["call", "construct", "bin", "unary", "cond", "compound"]);
const ALGOS = new Set(["sort", "stable_sort", "reverse", "find", "find_if", "count", "count_if", "accumulate", "max_element",
  "min_element", "fill", "binary_search", "make_pair", "iota"]);

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

function suggest(name, candidates) {
  let best = null;
  let bestScore = Infinity;
  for (const c of candidates) {
    const score = editDistance(name.toLowerCase(), c.toLowerCase());
    if (score < bestScore && score <= Math.max(1, Math.floor(name.length / 3))) {
      best = c;
      bestScore = score;
    }
  }
  return best ? ` 혹시 '${best}'를 쓰려던 건가요?` : "";
}

// ---------- 계산 함수 ----------
function divZero(line) {
  return runtimeError(line, "0으로 나눴어요", "정수를 0으로 나누면 프로그램이 멈춰요. 나누기 전에 나누는 수가 0인지 확인해 보세요.");
}

function arithFn(op, t, line) {
  if (isFloat(t)) {
    const f32 = t.bits === 32;
    const r = f32 ? Math.fround : (x) => x;
    switch (op) {
      case "+": return (a, b) => r(a + b);
      case "-": return (a, b) => r(a - b);
      case "*": return (a, b) => r(a * b);
      case "/": return (a, b) => r(a / b);
      default: break;
    }
  } else if (is64(t)) {
    const w = t.unsigned ? (x) => BigInt.asUintN(64, x) : (x) => BigInt.asIntN(64, x);
    switch (op) {
      case "+": return (a, b) => w(a + b);
      case "-": return (a, b) => w(a - b);
      case "*": return (a, b) => w(a * b);
      case "/": return (a, b) => { if (b === 0n) throw divZero(line); return w(a / b); };
      case "%": return (a, b) => { if (b === 0n) throw divZero(line); return w(a % b); };
      case "&": return (a, b) => w(a & b);
      case "|": return (a, b) => w(a | b);
      case "^": return (a, b) => w(a ^ b);
      case "<<": return (a, b) => w(a << (BigInt(b) & 63n));
      case ">>": return (a, b) => w(a >> (BigInt(b) & 63n));
      default: break;
    }
  } else if (t.unsigned) {
    switch (op) {
      case "+": return (a, b) => (a + b) >>> 0;
      case "-": return (a, b) => (a - b) >>> 0;
      case "*": return (a, b) => Math.imul(a, b) >>> 0;
      case "/": return (a, b) => { if (b === 0) throw divZero(line); return Math.trunc(a / b) >>> 0; };
      case "%": return (a, b) => { if (b === 0) throw divZero(line); return (a % b) >>> 0; };
      case "&": return (a, b) => (a & b) >>> 0;
      case "|": return (a, b) => (a | b) >>> 0;
      case "^": return (a, b) => (a ^ b) >>> 0;
      case "<<": return (a, b) => (a << (Number(b) & 31)) >>> 0;
      case ">>": return (a, b) => a >>> (Number(b) & 31);
      default: break;
    }
  } else {
    switch (op) {
      case "+": return (a, b) => (a + b) | 0;
      case "-": return (a, b) => (a - b) | 0;
      case "*": return (a, b) => Math.imul(a, b);
      case "/": return (a, b) => { if (b === 0) throw divZero(line); return Math.trunc(a / b) | 0; };
      case "%": return (a, b) => { if (b === 0) throw divZero(line); return (a % b) | 0; };
      case "&": return (a, b) => a & b;
      case "|": return (a, b) => a | b;
      case "^": return (a, b) => a ^ b;
      case "<<": return (a, b) => a << (Number(b) & 31);
      case ">>": return (a, b) => a >> (Number(b) & 31);
      default: break;
    }
  }
  throw compileError(line, `'${op}' 계산을 이 타입(${typeName(t)})에는 쓸 수 없어요`);
}

const COMPARE = {
  "<": (a, b) => (a < b ? 1 : 0),
  ">": (a, b) => (a > b ? 1 : 0),
  "<=": (a, b) => (a <= b ? 1 : 0),
  ">=": (a, b) => (a >= b ? 1 : 0),
  "==": (a, b) => (a === b ? 1 : 0),
  "!=": (a, b) => (a !== b ? 1 : 0),
};

const ptrEq = (a, b) => {
  if (a === b) return true;
  if (a === null || b === null || a instanceof FnRef || b instanceof FnRef) return false;
  return a.store === b.store && a.off === b.off;
};

function ptrCompare(op, line) {
  if (op === "==") return (a, b) => (ptrEq(a, b) ? 1 : 0);
  if (op === "!=") return (a, b) => (ptrEq(a, b) ? 0 : 1);
  const cmp = COMPARE[op];
  return (a, b) => {
    if (a === null || b === null || a.store !== b.store) {
      throw runtimeError(line, "서로 다른 배열의 주소는 크기를 비교할 수 없어요");
    }
    return cmp(a.off, b.off);
  };
}

// ---------- 크기가 실행 중에 정해지는 배열 (VLA) ----------
// VLA의 길이는 함수 칸(frame)의 한 자리(vla.slot)에 실행할 때 넣어 두고, 칸 수·크기는 그 값으로 계산해요.
function isDyn(t) {
  return isArr(t) && (Boolean(t.vla) || isDyn(t.of));
}

/** 칸 수: 정해져 있으면 숫자, VLA면 (frame) => 숫자 */
function cellsDyn(t) {
  if (!isDyn(t)) return cells(t);
  const inner = cellsDyn(t.of);
  const slot = t.vla ? t.vla.slot : -1;
  const fixed = t.len;
  const len = slot >= 0 ? (f) => f[slot] : () => fixed;
  return typeof inner === "number" ? (f) => len(f) * inner : (f) => len(f) * inner(f);
}

/** 바이트 크기: 정해져 있으면 숫자, VLA면 (frame) => 숫자 */
function sizeDyn(t) {
  if (!isDyn(t)) return t.size;
  const inner = sizeDyn(t.of);
  const slot = t.vla ? t.vla.slot : -1;
  const fixed = t.len;
  const len = slot >= 0 ? (f) => f[slot] : () => fixed;
  return typeof inner === "number" ? (f) => len(f) * inner : (f) => len(f) * inner(f);
}

/** 실행 중의 길이를 넣은 진짜 배열 타입 (화면 표시와 범위 검사용) */
function concrete(t, f) {
  if (!isDyn(t)) return t;
  return arr(concrete(t.of, f), t.vla ? f[t.vla.slot] : t.len);
}

/** 타입 안의 VLA 길이들 (바깥부터) */
function vlaDims(t, out = []) {
  if (isArr(t)) {
    if (t.vla) out.push(t.vla);
    vlaDims(t.of, out);
  } else if (isPtr(t)) vlaDims(t.to, out);
  return out;
}

function hasAnyLen(t) {
  if (isArr(t)) return Boolean(t.anyLen) || hasAnyLen(t.of);
  if (isPtr(t)) return hasAnyLen(t.to);
  return false;
}

/** VLA 길이를 계산해서 칸에 넣어요 */
function fillDims(dims, f, rt) {
  for (const d of dims) {
    const n = Number(d.ev(f));
    if (!(n > 0)) throw runtimeError(d.line, `배열 크기가 ${n}이에요`, "배열 크기는 1 이상이어야 해요.");
    if (n > 10_000_000) throw runtimeError(d.line, "배열이 너무 커요", "1000만 칸 이하로 만들어 주세요.");
    f[d.slot] = n;
  }
}

/** 이 식이 값을 쓰는 방식 (C의 rvalue): 배열은 첫 원소 주소가 돼요. */
function rv(E) {
  if (isArr(E.t)) {
    const t = ptr(E.t.of);
    if (E.isConst) t.toConst = true;
    return { t, ev: E.lv, from: E };
  }
  return E;
}

const lambdaIds = new WeakMap(); // 람다 자리 → 번호 (템플릿을 람다마다 따로 만들 때)
let lambdaCount = 0;

export class Compiler {
  constructor(rt, includes, { dialect = "c" } = {}) {
    this.rt = rt;
    rt.temps = []; // C++: 문장이 끝나면 없앨 이름 없는 임시 객체들
    this.includes = includes;
    this.cpp = dialect === "cpp";
    this.boolT = this.cpp ? T.bool : T.int; // 비교 결과: C는 int, C++는 bool
    this.usingStd = false; // using namespace std;
    this.usingNames = new Set(); // using std::cout;
    this.usingNs = new Set(); // using namespace geo;
    this.ns = ""; // 지금 컴파일하는 코드가 들어 있는 이름공간
    this.classMap = new Map(); // 클래스 이름 → 클래스 타입
    this.templates = new Map(); // 템플릿 이름 → [템플릿]
    this.tsubst = null; // 템플릿을 만드는 중이면 T → 실제 타입
    this.lambda = null; // 람다 몸통을 컴파일하는 중이면 그 정보
    this.pairTypes = new Map();
    this.funcs = new Map();
    this.globalScope = { vars: new Map(), parent: null };
    this.scope = this.globalScope;
    this.fn = null;
    this.loops = 0;
    this.switches = 0;
    this.globalInits = [];
    this.labelScopes = [];
    this.fnLabels = new Set();
    this.globals = [];
    this.strings = new Map();
    this.builtinTypes = {};
    this.errnoInfo = null;
  }

  /** 표준 함수 목록의 "div_t", "tm*" 같은 이름을 실제 타입으로 바꿔요 */
  btype(x, line) {
    if (typeof x !== "string") return x;
    const star = x.endsWith("*");
    const base = this.builtinTypes[star ? x.slice(0, -1) : x];
    if (!base) throw compileError(line, `표준 타입 ${x}를 찾을 수 없어요`);
    if (isStruct(base)) this.layout(base, line);
    return star ? ptr(base) : base;
  }

  // ---------- 범위 ----------
  push() { this.scope = { vars: new Map(), parent: this.scope }; }
  pop() { this.scope = this.scope.parent; }

  lookup(name) {
    for (let s = this.scope; s; s = s.parent) if (s.vars.has(name)) return s.vars.get(name);
    return null;
  }

  visibleNames() {
    const names = new Set();
    for (let s = this.scope; s; s = s.parent) for (const n of s.vars.keys()) names.add(n);
    return names;
  }

  declare(info) {
    if (this.scope.vars.has(info.name)) {
      throw compileError(info.line, `'${info.name}'를 이미 선언했어요`, "같은 범위 안에서 같은 이름의 변수를 두 번 만들 수 없어요. 이름을 바꾸거나 앞의 선언을 지워 주세요.");
    }
    if (this.scope === this.globalScope && this.funcs.has(info.name)) {
      throw compileError(info.line, `'${info.name}'는 이미 함수 이름이에요`);
    }
    this.scope.vars.set(info.name, info);
  }

  hasHeader(h) {
    if (this.includes.has(h)) return true;
    // g++처럼: <iostream>을 넣으면 stdlib.h, stdio.h, ctype.h, time.h 의 함수도 함께 쓸 수 있어요 (cmath, cstring은 따로 넣어야 해요)
    return this.cpp && this.includes.has("iostream") && ["stdlib.h", "stdio.h", "ctype.h", "time.h"].includes(h);
  }

  needHeader(h, what, line) {
    if (!this.hasHeader(h)) {
      // C++에서는 <stdio.h> 대신 <cstdio> 처럼 써요
      const cppName = this.cpp ? Object.keys(CPP_C_HEADERS).find((k) => CPP_C_HEADERS[k] === h) : null;
      const shown = cppName || h;
      throw compileError(line, `${what}를 쓰려면 #include <${shown}>가 필요해요`, `맨 위에 #include <${shown}> 를 넣어 주세요.`);
    }
  }

  // ---------- C++: std 이름 ----------
  /** std::cout → "cout". using namespace std; 뒤라면 cout → "cout". std 이름이 아니면 null */
  stdName(name) {
    if (!this.cpp) return null;
    if (name.startsWith("std::")) return name.slice(5);
    if (this.usingStd || this.usingNames.has(name)) return name;
    return null;
  }

  /** cout, cin, endl, fixed … 같은 std 이름을 식으로 만들어요. 해당하지 않으면 null */
  stdIdentifier(name, line) {
    const base = name.startsWith("std::") ? name.slice(5) : name;
    if (base === "string::npos") return { t: T.ulong, ev: () => NPOS, cv: NPOS };
    const known = STD_STREAMS[base] || MANIPULATORS[base] || MANIP_MAKERS[base];
    if (!known) {
      if (name.startsWith("std::") && !BUILTINS[base]) {
        throw compileError(line, `std::${base}는 아직 없어요`, Object.hasOwn(STD_LATER, base) ? `C++ ${STD_LATER[base]}단계에서 만들 예정이에요.` : "이름에 오타가 있는지 확인해 보세요.");
      }
      return null;
    }
    if (this.stdName(name) === null) {
      throw compileError(line, `'${name}'는 std::${name}이에요`, `맨 위(#include 아래)에 using namespace std; 를 넣거나 std::${name} 처럼 써요.`);
    }
    this.needHeader(MANIP_MAKERS[base] ? "iomanip" : "iostream", `std::${base}`, line);
    if (STD_STREAMS[base]) {
      const { stream, type } = STD_STREAMS[base];
      return { t: type, ev: () => stream, varName: base };
    }
    if (MANIP_MAKERS[base]) throw compileError(line, `${base}는 ${base}(값) 처럼 괄호와 함께 써요`, `예: cout << ${base}(2) << x;`);
    const m = MANIPULATORS[base];
    return { t: MANIP, ev: () => m };
  }

  // ---------- C++ 2단계: 참조, auto, 오버로딩, new/delete, 범위 for, 이름공간 ----------
  /** 참조를 묶어요: 이름 있는 값(lvalue)이면 그 주소, const 참조면 임시 값의 주소도 돼요. 주소를 돌려주는 ev */
  bindRef(ref, E, line, what = "참조") {
    const rt = this.rt;
    const to = this.need(ref.to, line);
    if (this.cpp && E.lv && isStruct(E.t) && isStruct(to) && E.t !== to && this.baseOff(E.t, to) !== null) {
      if (E.isConst && !ref.toConst) throw compileError(line, `const인 값을 ${typeName(ref)}로 받을 수 없어요`);
      const off = this.baseOff(E.t, to);
      const lv = E.lv;
      return (f) => { const p = lv(f); return new Ptr(p.store, p.off + off); };
    }
    if (E.lv && !E.bitfield && (sameType(E.t, to) || (isCharLike(E.t) && isCharLike(to) && E.t.bits === to.bits))) {
      if (E.isConst && !ref.toConst) {
        throw compileError(line, `const인 값을 ${typeName(ref)}로 받을 수 없어요`, `const ${typeName(to)} & 로 받으면 돼요.`);
      }
      return E.lv;
    }
    if (ref.toConst && !isArr(to)) {
      // const T& 에는 계산 결과도 넣을 수 있어요: 임시 칸을 만들어 가리켜요
      const V = this.conv(this.value(E, line), to, line, what);
      const n = cells(to);
      const multi = isStruct(to);
      return (f) => {
        const st = new Store(n, "임시 값", to);
        const v = V.ev(f);
        if (multi) st.cells = v.slice();
        else st.cells[0] = v;
        return new Ptr(st, 0);
      };
    }
    if (E.lv && !E.bitfield) {
      throw compileError(line, `${what}의 타입이 맞지 않아요`, `${typeName(ref)}에는 ${typeName(to)} 변수가 와야 하는데 ${typeName(E.t)}를 넣었어요.`);
    }
    throw compileError(line, `${what}에는 변수처럼 이름이 있는 값을 넣어야 해요`,
      `계산 결과나 숫자는 ${typeName(ref)}로 받을 수 없어요. const ${typeName(to)} & 로 받거나 값으로 받아 주세요.`);
  }

  /** auto가 들어 있는 타입이면 처음 값의 타입으로 바꿔요 */
  deduceAuto(type, initNode, line, name) {
    const hasAuto = (t) => t && (t.k === "auto" || ((t.k === "ref" || t.k === "ptr") && hasAuto(t.to)));
    if (!hasAuto(type)) return type;
    if (!initNode || initNode.k === "initlist") {
      throw compileError(line, `auto 변수 '${name}'에는 = 처음 값이 필요해요`, `처음 값을 보고 타입을 정해요. 예: auto ${name} = 0;`);
    }
    const E = this.expr(initNode);
    if (E.builtinName || E.fnName) throw compileError(line, "함수 이름으로는 auto 타입을 정할 수 없어요");
    const subst = (t, actual) => {
      if (t.k === "auto") return actual;
      if (t.k === "ref") return { ...t, to: subst(t.to, actual) };
      // auto *p = &x;
      if (!isPtr(actual)) throw compileError(line, `auto *${name} 에는 주소가 와야 해요`);
      return ptr(subst(t.to, actual.to));
    };
    if (type.k === "ref") return { ...type, to: subst(type.to, E.t) };
    const V = this.value(E, line);
    if (isVoid(V.t)) throw compileError(line, "void 값으로는 auto 변수를 만들 수 없어요");
    return subst(type, V.t);
  }

  /** 같은 이름의 함수(오버로딩) 중에서 넣은 값에 가장 잘 맞는 것을 골라요 */
  pickOverload(group, args, node, name) {
    const { line } = node;
    const rank = (E, to) => {
      if (E.initlist) {
        const target = to.k === "ref" ? to.to : to;
        return isStruct(target) || isObj(target) ? 2 : Infinity;
      }
      if (to.k === "ref") {
        if (E.lv && !E.bitfield && sameType(E.t, to.to) && !(E.isConst && !to.toConst)) return 0;
        if (E.lv && isStruct(E.t) && isStruct(to.to) && this.baseOff(E.t, to.to) !== null && !(E.isConst && !to.toConst)) return 2;
        if (!to.toConst) return Infinity;
        return rank({ ...E, lv: null }, to.to);
      }
      let V;
      try { V = this.value(E, line); } catch { return Infinity; }
      const from = V.t;
      if (sameType(from, to) && Boolean(from.isBool) === Boolean(to.isBool)) return 0;
      if (isArith(from) && isArith(to)) {
        const promo = (isInt(from) && isInt(to) && from.rank < T.int.rank && to === T.int) || (isFloat(from) && from.bits === 32 && to.bits === 64);
        return promo ? 1 : 2;
      }
      if (isPtr(to) && (V.isNull || (isPtr(from) && (sameType(from.to, to.to) || isVoid(to.to))))) return 2;
      if (isPtr(to) && isPtr(from) && isStruct(from.to) && isStruct(to.to) && this.baseOff(from.to, to.to) !== null) return 2;
      if (isStruct(from) && isStruct(to) && this.baseOff(from, to) !== null) return 2;
      if (to.k === "string" && isPtr(from) && isCharLike(from.to)) return 3; // "글자" → string (사용자 정의 변환)
      return Infinity;
    };
    const viable = [];
    for (const fi of group) {
      const ps = fi.type.params;
      const need = ps.filter((p) => !p.dflt).length;
      if (args.length < need || (args.length > ps.length && !fi.type.variadic)) continue;
      const ranks = args.map((E, i) => (ps[i] ? rank(E, ps[i].type) : 3));
      if (ranks.some((r) => r === Infinity)) continue;
      viable.push({ fi, ranks });
    }
    const better = (a, b) => a.ranks.every((r, i) => r <= b.ranks[i]) && a.ranks.some((r, i) => r < b.ranks[i]);
    const best = viable.filter((c) => !viable.some((d) => d !== c && better(d, c)));
    const sig = (fi) => `${fi.name}(${fi.type.params.map((p) => typeName(p.type)).join(", ")})`;
    if (best.length === 1) return best[0].fi;
    if (best.length === 0) {
      throw compileError(line, `넣은 값에 맞는 '${name}' 함수가 없어요`, `있는 함수: ${group.map(sig).join(", ")}`);
    }
    throw compileError(line, `'${name}' 함수 중 어느 것을 부를지 정할 수 없어요`,
      `${best.map((c) => sig(c.fi)).join("와 ")}가 똑같이 잘 맞아요. 값의 타입을 (double)x 처럼 밝혀 주세요.`);
  }

  /** new int, new int[n], new Point{1, 2} */
  newExpr(node) {
    const { line } = node;
    const rt = this.rt;
    const type = this.need(this.resolveType(node.type, { line }), line);
    if (isVoid(type) || isFunc(type) || type.k === "ref") throw compileError(line, `new ${typeName(type)}는 만들 수 없어요`);
    const unit = cells(type);
    if (node.count) {
      const N = this.value(this.expr(node.count), line);
      if (!isInt(N.t)) throw compileError(line, "new T[개수]의 개수는 정수여야 해요");
      const zero = Boolean(node.args) || Boolean(node.list);
      if (node.args && node.args.length) throw compileError(line, "new T[n]( ) 의 괄호 안에는 아무것도 넣지 않아요");
      if (node.list && this.needsConstruct(type)) throw compileError(line, "new로 만든 객체 배열에는 { } 처음 값을 쓸 수 없어요");
      const items = node.list ? node.list.items.map((x) => this.conv(this.value(this.expr(x), line), type, line, "new 배열의 처음 값")) : [];
      const zeros = zerosOf(type);
      const make = this.needsConstruct(type) ? this.constructInit(type, null, line, "new") : null;
      return {
        t: ptr(type),
        ev: (f) => {
          const n = Number(N.ev(f));
          if (!(n >= 0) || n * unit > 50_000_000) throw runtimeError(line, `new로 ${n}칸을 만들 수 없어요`, "개수가 음수이거나 너무 커요.");
          if (items.length > n) throw runtimeError(line, `new 배열(${n}칸)에 처음 값이 너무 많아요`);
          const st = new Store(n * unit, "new 메모리", arr(type, n));
          if (zero || zeros.some((z) => z === null)) for (let i = 0; i < n * unit; i++) st.cells[i] = zeros[i % unit];
          items.forEach((E, i) => { st.cells[i * unit] = E.ev(f); });
          if (make) {
            for (let i = 0; i < n * unit; i++) st.cells[i] = zeros[i % unit];
            for (let i = 0; i < n; i++) make(f, new Ptr(st, i * unit));
          }
          st.heap = true;
          st.newKind = "array";
          st.elemSize = type.size;
          return new Ptr(st, 0);
        },
      };
    }
    let init = null;
    if (isStruct(type) && type.isCppClass) init = this.makeInit(type, node.list || { k: "ctor", args: node.args || [], line }, line, "new");
    else if (node.list) init = this.initializer(type, node.list, line, "new");
    else if (node.args && node.args.length > 1) throw compileError(line, `new ${typeName(type)}(…)에 값이 너무 많아요`);
    else if (node.args && node.args.length === 1) init = this.initializer(type, node.args[0], line, "new");
    const zeros = node.args ? zerosOf(type) : null;
    return {
      t: ptr(type),
      ev: (f) => {
        const st = new Store(unit, "new 메모리", type);
        if (zeros || hasObj(type)) st.cells = zerosOf(type).slice();
        if (init) init(f, st);
        st.heap = true;
        st.newKind = "single";
        st.elemSize = type.size;
        return new Ptr(st, 0);
      },
    };
  }

  deleteExpr(node) {
    const { line } = node;
    const P = this.value(this.expr(node.e), line);
    if (!isPtr(P.t)) throw compileError(line, "delete 뒤에는 new로 만든 주소(포인터)가 와야 해요");
    const want = node.array ? "array" : "single";
    const elem = P.t.to;
    const destroy = this.cpp && this.hasDtor(elem) ? this.destroyFn(elem, line) : null;
    const unit = destroy ? cells(elem) : 1;
    const poly = this.cpp && isStruct(elem) && elem.polymorphic && elem.virtualDtor;
    return {
      t: T.void,
      ev: (f) => {
        let p = P.ev(f);
        if (p === null) return; // delete nullptr 은 아무 일도 하지 않아요
        const st = p.store;
        let dyn = null;
        if (poly && !node.array && !st.freed) {
          // 가상 소멸자: 실제 클래스(자식)의 소멸자부터 불러요
          const D = st.cells[p.off + elem.vptrOff];
          if (D && D !== elem && this.baseOff(D, elem) !== null) {
            p = new Ptr(st, p.off - this.baseOff(D, elem));
            if (!D.destroyCache) D.destroyCache = this.hasDtor(D) ? this.destroyFn(D, line) : () => {};
            dyn = D.destroyCache;
          }
        }
        if (!st.heap) throw runtimeError(line, "new로 만들지 않은 메모리를 delete했어요", "delete는 new로 만든 주소에만 써요.");
        if (!st.newKind) throw runtimeError(line, "malloc으로 받은 메모리를 delete했어요", "malloc은 free로, new는 delete로 돌려줘요.");
        if (st.freed) throw runtimeError(line, "이미 delete한 메모리를 또 delete했어요");
        if (p.off !== 0) throw runtimeError(line, "new로 받은 주소의 중간을 delete했어요", "new가 돌려준 주소 그대로 delete해 주세요.");
        if (st.newKind !== want) {
          throw runtimeError(line, want === "array" ? "new로 만든 하나짜리를 delete[]로 지웠어요" : "new[]로 만든 배열을 delete로 지웠어요",
            want === "array" ? "new T 는 delete p; 로 지워요." : "new T[n] 은 delete[] p; 로 지워요.");
        }
        if (dyn) dyn(p);
        else if (destroy) {
          // delete: 소멸자를 부르고 나서 메모리를 돌려줘요 (배열은 뒤에서부터)
          const count = st.newKind === "array" ? st.cells.length / unit : 1;
          for (let i = count - 1; i >= 0; i--) destroy(new Ptr(st, i * unit));
        }
        st.freed = true;
      },
    };
  }

  /** for (int x : 배열) / for (auto &x : 배열) */
  rangeFor(node) {
    const { line } = node;
    const rt = this.rt;
    this.push();
    let rangeNode = node.range;
    if (rangeNode.k === "initlist") {
      // for (int x : {3, 1, 2})
      if (!rangeNode.items.length) throw compileError(line, "빈 { } 는 for로 돌 수 없어요");
      const et = this.value(this.expr(rangeNode.items[0]), line).t;
      rangeNode = { k: "compound", type: arr(et, rangeNode.items.length), init: rangeNode, line };
    }
    const R = this.expr(rangeNode);
    let elem;
    let stride;
    let count;
    let baseOf;
    if (this.cpp && isObj(R.t)) {
      // string은 글자 하나씩, vector는 원소 하나씩
      if (["stack", "queue", "pq"].includes(R.t.k)) {
        throw compileError(line, `${R.t.name}는 for로 하나씩 꺼낼 수 없어요`, "while (!s.empty()) { … s.top() … s.pop(); } 처럼 꺼내요.");
      }
      const S = this.objRef(R, line);
      elem = R.t.k === "string" ? T.char : R.t.of;
      stride = cells(elem);
      let obj = null;
      baseOf = (f) => { obj = S(f); return new Ptr(obj, 0); };
      count = () => (R.t.k === "string" ? strLen(obj) : vecLen(obj));
    } else {
      if (!isArr(R.t) || !R.lv) {
        throw compileError(line, "범위 기반 for의 : 뒤에는 배열, string, vector가 와야 해요", `${friendlyType(R.t)}는 하나씩 꺼낼 수 없어요.`);
      }
      elem = this.need(R.t.of, line);
      stride = cellsDyn(elem);
      if (typeof stride === "function") throw compileError(line, "크기가 실행 중에 정해지는 2차원 배열은 범위 기반 for로 돌 수 없어요");
      const total = cellsDyn(R.t);
      count = typeof total === "function" ? (f) => total(f) / stride : () => R.t.len;
      baseOf = R.lv;
    }
    const d = node.decl;
    let cur = null;
    const fake = this.withLoad({ t: elem, lv: () => cur, varName: `${d.name}의 원소`, isConst: Boolean(R.isConst) }, line);
    if (d.bind) {
      // for (auto &[키, 값] : m)
      const binder = this.bindNames(d.bind, elem, () => cur, line, R.isConst);
      this.loops++;
      const body = this.statement(node.body);
      this.loops--;
      this.pop();
      return (f) => {
        rt.line = line;
        const base = baseOf(f);
        const len = count(f);
        for (let i = 0; i < len; i++) {
          cur = new Ptr(base.store, base.off + i * stride);
          binder(f);
          const r = body(f);
          if (r === BREAK) return NORMAL;
          if (r === RETURN || r === GOTO) return r;
        }
        return NORMAL;
      };
    }
    let type = d.type;
    if (type.k === "auto") type = isArr(elem) ? ptr(elem.of) : elem;
    else if (type.k === "ref" && type.to.k === "auto") type = { ...type, to: elem };
    type = this.resolveType(type, { line });
    const slot = this.fn.slotCount++;
    const info = { name: d.name, type, slot, line: d.line, isConst: d.isConst };
    this.declare(info);
    this.fn.locals.push(info);
    let bind;
    if (type.k === "ref") {
      bind = this.bindRef(type, fake, line, `'${d.name}'`);
    } else {
      const V = this.conv(this.value(fake, line), type, line, `'${d.name}'`);
      bind = V.ev;
    }
    const isRef = type.k === "ref";
    const n = cells(type);
    const multi = isStruct(type);
    // for (T x : v): 원소마다 x를 복사 생성자로 만들고, 한 바퀴가 끝나면 x의 소멸자를 불러요
    const life = !isRef && multi && sameType(type, elem) ? this.elemLife(type, line) : null;
    let dtor = null;
    this.loops++;
    const body = this.statement(node.body);
    this.loops--;
    this.pop();
    const name = d.name;
    return (f) => {
      rt.line = line;
      const base = baseOf(f);
      const len = count(f);
      for (let i = 0; i < len; i++) {
        cur = new Ptr(base.store, base.off + i * stride);
        const st = new Store(isRef ? 1 : n, name, type);
        if (life) st.cells = life.cc ? life.copy(cur) : bind(f).slice();
        else {
          const v = bind(f);
          if (multi && !isRef) st.cells = v.slice();
          else st.cells[0] = v;
        }
        f[slot] = st;
        let r;
        try {
          r = body(f);
        } finally {
          if (life && this.hasDtor(type) && !st.destroyed) {
            st.destroyed = true;
            if (!dtor) dtor = this.destroyFn(type, line);
            dtor(new Ptr(st, 0));
          }
        }
        if (r === BREAK) return NORMAL;
        if (r === RETURN || r === GOTO) return r;
      }
      return NORMAL;
    };
  }

  /** 이름공간 안이나 using namespace 뒤에서 짧은 이름을 긴 이름(geo::area)으로 찾아요 */
  resolveName(name) {
    if (!this.cpp || this.lookup(name) || this.funcs.has(name) || this.templates.has(name)) return name;
    const has = (n) => this.globalScope.vars.has(n) || this.funcs.has(n) || this.templates.has(n);
    const parts = this.ns ? this.ns.split("::") : [];
    for (let k = parts.length; k > 0; k--) {
      const full = `${parts.slice(0, k).join("::")}::${name}`;
      if (has(full)) return full;
    }
    for (const ns of this.usingNs) if (has(`${ns}::${name}`)) return `${ns}::${name}`;
    // 게임 명령: game::circle → game_circle, using namespace game; 뒤라면 circle → game_circle
    if (name.startsWith("game::") && BUILTINS[`game_${name.slice(6)}`]) return `game_${name.slice(6)}`;
    if (this.usingNs.has("game") && BUILTINS[`game_${name}`]) return `game_${name}`;
    return name;
  }

  /** std::swap(a, b) */
  stdSwap(node) {
    const { line } = node;
    const rt = this.rt;
    if (node.args.length !== 2) throw compileError(line, "swap에는 변수 두 개를 넣어요", "예: swap(a, b);");
    const A = this.lvalue(node.args[0], "swap");
    const B = this.lvalue(node.args[1], "swap");
    if (!sameType(A.t, B.t)) throw compileError(line, `swap의 두 변수는 타입이 같아야 해요 (${typeName(A.t)}와 ${typeName(B.t)})`);
    if (isArr(A.t)) throw compileError(line, "배열은 swap으로 바꿀 수 없어요");
    const n = isStruct(A.t) ? cells(A.t) : 1;
    return {
      t: T.void,
      ev: (f) => {
        const p = A.lv(f);
        const q = B.lv(f);
        const a = rt.loadStruct(p, n, line);
        const b = rt.loadStruct(q, n, line);
        rt.storeStruct(p, b, line);
        rt.storeStruct(q, a, line);
      },
    };
  }

  // ---------- C++ 3단계: 클래스 ----------
  sameParams(a, b) {
    return a.params.length === b.params.length &&
      a.params.every((p, i) => sameType(p.type, b.params[i].type) && (p.type.k === "ref") === (b.params[i].type.k === "ref"));
  }

  /** 함수 밖이 아닌 블록 안(지역)에서만 이름을 찾아요 */
  lookupLocal(name) {
    for (let s = this.scope; s && s !== this.globalScope; s = s.parent) if (s.vars.has(name)) return s.vars.get(name);
    return null;
  }

  /** 이 타입의 값을 만들 때 생성자를 불러야 하나요? */
  needsConstruct(t) {
    if (isArr(t)) return this.needsConstruct(t.of);
    return Boolean(isStruct(t) && t.ctors && t.ctors.length);
  }

  /** 이 타입의 값이 없어질 때 소멸자를 불러야 하나요? */
  hasDtor(t) {
    if (isArr(t)) return this.hasDtor(t.of);
    if (isObj(t) && t.k !== "string") return Boolean(t.of) && this.hasDtor(t.of); // vector<T>: 원소의 소멸자
    if (!isStruct(t) || (!t.isCppClass && !t.isPair)) return false;
    if (t.dtorMemo === undefined) {
      t.dtorMemo = false;
      t.dtorMemo = Boolean(t.dtorFi) || t.fields.some((f) => this.hasDtor(f.type));
    }
    return t.dtorMemo;
  }

  /** 값을 없애는 함수: 소멸자를 부르고, 멤버도 거꾸로 없애요 */
  destroyFn(t, line) {
    if (isObj(t)) {
      // 컨테이너가 없어지면 원소도 없어져요: vector, deque는 앞에서부터, map, set은 큰 키부터 (g++과 같게)
      const inner = this.destroyFn(t.of, line);
      const unit = cells(t.of);
      const backward = t.k === "map" || t.k === "set";
      return (p) => {
        const v = p.store.cells[p.off];
        if (!v || !v.cells) return;
        const n = v.cells.length / unit;
        if (backward) for (let i = n - 1; i >= 0; i--) inner(new Ptr(v, i * unit));
        else for (let i = 0; i < n; i++) inner(new Ptr(v, i * unit));
      };
    }
    if (isArr(t)) {
      const inner = this.destroyFn(t.of, line);
      const unit = cells(t.of);
      return (p) => { for (let i = t.len - 1; i >= 0; i--) inner(new Ptr(p.store, p.off + i * unit)); };
    }
    const members = t.fields.filter((f) => this.hasDtor(f.type)).map((f) => [f.off, this.destroyFn(f.type, line)]).reverse();
    const d = t.dtorFi;
    const rt = this.rt;
    return (p) => {
      if (d) {
        const ret = rt.ret;
        this.invoke(d, [p], line, false);
        rt.ret = ret;
      }
      for (const [off, fn] of members) fn(new Ptr(p.store, p.off + off));
    };
  }

  /** 파서가 찾은 클래스들의 멤버 함수, 생성자, 소멸자, static 멤버를 등록해요 */
  registerClasses(classes) {
    for (const cls of classes) {
      const line = cls.line;
      if (cls.bases && cls.bases.length && !cls.basesDone) {
        // 상속: 부모 클래스 부분을 객체 앞쪽에 둬요
        cls.basesDone = true;
        const bfs = cls.bases.map((b) => {
          const bt = this.resolveType(b.type, { line: b.line });
          if (!isStruct(bt) || !bt.isCppClass) throw compileError(b.line, `${typeName(bt)}는 부모 클래스가 될 수 없어요`);
          if (bt === cls) throw compileError(b.line, "자기 자신을 부모로 할 수 없어요");
          this.layout(bt, b.line);
          return { name: `[${bt.alias || bt.tag}]`, type: bt, line: b.line, isBase: true, baseAccess: b.access, access: "public" };
        });
        cls.fields = [...bfs, ...cls.fields];
      }
      const basePoly = cls.fields.filter((f) => f.isBase && f.type.polymorphic);
      cls.polymorphic = basePoly.length > 0 || (cls.methods || []).some((m) => m.isVirtual);
      if (cls.polymorphic && !basePoly.length && !cls.fields.some((f) => f.isVptr)) {
        cls.fields = [{ name: " vptr", type: VPTR_T, line, isVptr: true, access: "private" }, ...cls.fields];
      }
      this.layout(cls, line);
      // 부모 클래스가 객체 안 어디(칸 번호)에 있는지, 가상 함수 표 칸이 어디 있는지
      cls.baseOffs = new Map();
      cls.vptrOffs = [];
      for (const f of cls.fields) {
        if (f.isVptr) cls.vptrOffs.push(f.off);
        if (!f.isBase) continue;
        if (!cls.baseOffs.has(f.type)) cls.baseOffs.set(f.type, f.off);
        for (const [bb, o] of f.type.baseOffs || []) if (!cls.baseOffs.has(bb)) cls.baseOffs.set(bb, f.off + o);
        for (const o of f.type.vptrOffs || []) cls.vptrOffs.push(f.off + o);
      }
      cls.vptrOff = cls.vptrOffs.length ? cls.vptrOffs[0] : null;
      const q = cls.qname || cls.tag;
      if (q) this.classMap.set(q, cls);
      cls.methodMap = new Map();
      cls.ctors = [];
      cls.dtorFi = null;
      cls.staticFns = new Set();
      cls.staticNames = new Set();
      cls.allFis = [];
      cls.friendNames = new Set((cls.friends || []).map((fr) => fr.name));
      const ns = q && q.includes("::") ? q.slice(0, q.lastIndexOf("::")) : "";
      this.declareEnums(cls.classEnums);
      for (const m of cls.methods) {
        if (m.deleted) continue;
        if (m.kind === "method" && m.isStatic) {
          const def = m.body ? { type: m.type, body: m.body, line: m.line, ns } : null;
          const fi = this.declareFunction({ name: `${q}::${m.name}`, type: m.type, line: m.line, ns }, def);
          Object.assign(fi, { cls, isStatic: true, access: m.access, kind: "method" });
          cls.staticFns.add(m.name);
          cls.allFis.push(fi);
          continue;
        }
        const raw = m.kind === "method" ? m.type : func(T.void, m.params.params, m.params.variadic);
        const type = this.resolveType(raw, { line: m.line });
        const name = m.kind === "method" ? `${q}::${m.name}` : m.kind === "ctor" ? `${q}::${cls.tag}` : `${q}::~${cls.tag}`;
        const thisType = ptr(cls);
        if (m.isConst) thisType.toConst = true;
        const fi = {
          name, type, def: null, line: m.line, body: null, slotCount: 0, locals: [], params: [],
          cls, kind: m.kind, access: m.access, isConstMethod: Boolean(m.isConst), thisType, ns,
        };
        fi.ref = new FnRef(fi);
        if (m.body || m.defaulted) fi.def = { type: raw, body: m.body || { k: "block", body: [], line: m.line }, line: m.line, ns, inits: m.inits || [] };
        let group;
        if (m.kind === "ctor") group = cls.ctors;
        else if (m.kind === "dtor") {
          if (cls.dtorFi) throw compileError(m.line, `소멸자 ~${cls.tag}는 하나만 만들 수 있어요`);
          if (type.params.length) throw compileError(m.line, "소멸자에는 매개변수를 쓸 수 없어요");
          cls.dtorFi = fi;
          group = [];
        } else {
          if (!cls.methodMap.has(m.name)) cls.methodMap.set(m.name, []);
          group = cls.methodMap.get(m.name);
          if (cls.fields.some((f) => f.name === m.name && !hiddenField(f))) throw compileError(m.line, `'${m.name}'는 이미 멤버 변수 이름이에요`);
        }
        if (group.some((o) => this.sameParams(o.type, type) && o.isConstMethod === fi.isConstMethod)) {
          throw compileError(m.line, `${name}(…)를 두 번 선언했어요`, "매개변수 타입이 달라야 같은 이름으로 여러 개 만들 수 있어요.");
        }
        group.push(fi);
        cls.allFis.push(fi);
      }
      // 가상 함수 표: 부모의 것을 물려받고, 같은 모양의 함수를 다시 만들면 바꿔 끼워요
      cls.vtable = new Map();
      for (const f of cls.fields) {
        if (f.isBase) for (const [k, e] of f.type.vtable || []) if (!cls.vtable.has(k)) cls.vtable.set(k, e);
      }
      for (const m of cls.methods) {
        if (m.kind !== "method" || m.isStatic || m.deleted) continue;
        const fi = (cls.methodMap.get(m.name) || []).find((x) => x.line === m.line && x.vkey === undefined);
        if (!fi) continue;
        fi.vkey = `${m.name}(${fi.type.params.map((x) => typeName(x.type)).join(",")})${fi.isConstMethod ? " const" : ""}`;
        if (cls.vtable.has(fi.vkey) || m.isVirtual) {
          fi.isVirtual = true;
          cls.vtable.set(fi.vkey, { fi, owner: cls });
        } else if (m.override) {
          throw compileError(m.line, `${m.name}에 override를 붙였는데 부모 클래스에 같은 모양의 virtual 함수가 없어요`,
            "부모 클래스의 함수 이름, 매개변수 타입, const가 똑같은지 확인해 보세요.");
        }
        if (m.pure) fi.pure = true;
      }
      const pure = [...cls.vtable.values()].find((e) => e.fi.pure);
      cls.abstract = pure ? pure.fi.vkey : null;
      cls.virtualDtor = Boolean(cls.methods.some((m) => m.kind === "dtor" && m.isVirtual) || cls.fields.some((f) => f.isBase && f.type.virtualDtor));
      // 생성자가 없어도 기본 멤버 값이나 생성자가 있는 멤버가 있으면, 보이지 않는 기본 생성자를 만들어요
      if (!cls.ctors.length && (cls.polymorphic || cls.fields.some((f) => f.dflt || this.needsConstruct(f.type) || f.type.k === "ref"))) {
        const fi = {
          name: `${q}::${cls.tag}`, type: func(T.void, []), line, body: null, slotCount: 0, locals: [], params: [],
          cls, kind: "ctor", access: "public", implicit: true, thisType: ptr(cls), ns,
          def: { type: func(T.void, []), body: { k: "block", body: [], line }, line, ns, inits: [] },
        };
        fi.ref = new FnRef(fi);
        cls.ctors.push(fi);
        cls.allFis.push(fi);
      }
      for (const fr of cls.friends || []) {
        if (!fr.body) continue;
        const fi = this.declareFunction({ name: fr.name, type: fr.type, line: fr.line, ns }, { type: fr.type, body: fr.body, line: fr.line, ns });
        cls.allFis.push(fi);
      }
      for (const sm of cls.statics) {
        const gname = `${q}::${sm.name}`;
        cls.staticNames.add(sm.name);
        if (sm.init) {
          this.declaration({ k: "decl", items: [{ name: gname, type: sm.type, init: sm.init, line: sm.line, isConst: sm.isConst, storage: null }], enums: [], line: sm.line }, true);
        } else {
          const t = this.resolveType(sm.type, { line: sm.line });
          const st = new Store(cells(t), gname, t);
          st.cells = zerosOf(t).slice();
          const info = { name: gname, type: t, store: st, line: sm.line, global: true, externDecl: true, staticMember: true, isConst: sm.isConst };
          this.globalScope.vars.set(gname, info);
          this.globals.push(info);
        }
      }
    }
  }

  /** 클래스 밖에서 만든 멤버 함수(Counter::add)를 클래스 안의 선언과 이어 줘요. 클래스 함수가 아니면 null */
  attachClassMethod(item) {
    const at = item.name.lastIndexOf("::");
    if (at < 0) return null;
    const owner = item.name.slice(0, at);
    const member = item.name.slice(at + 2);
    const cls = this.classMap.get(owner) || (item.ns ? this.classMap.get(`${item.ns}::${owner}`) : null);
    if (!cls) return null;
    if (cls.staticFns.has(member)) return null; // static 함수는 보통 함수처럼 이어져요
    const type = this.resolveType(item.type, { line: item.line });
    let group;
    let what;
    if (member === cls.tag) { group = cls.ctors.filter((c) => !c.implicit); what = "생성자"; }
    else if (member === `~${cls.tag}`) { group = cls.dtorFi ? [cls.dtorFi] : []; what = "소멸자"; }
    else { group = cls.methodMap.get(member) || []; what = "멤버 함수"; }
    const fi = group.find((c) => this.sameParams(c.type, type) && (c.kind !== "method" || c.isConstMethod === Boolean(item.constMethod)));
    if (!fi) {
      throw compileError(item.line, `클래스 ${owner} 안에 이 ${what} ${member}(…)의 선언이 없어요`,
        `클래스 안에 먼저 선언해 주세요. (매개변수 타입과 const가 같아야 해요)`);
    }
    if (fi.kind === "method" && !sameType(fi.type.ret, type.ret)) throw compileError(item.line, `${item.name}의 돌려주는 타입이 클래스 안의 선언과 달라요`);
    if (fi.def) throw compileError(item.line, `${item.name}를 두 번 만들었어요`, `${fi.def.line}번째 줄에 이미 있어요.`);
    fi.def = { type: item.type, body: item.body, line: item.line, ns: item.ns, inits: item.inits || [] };
    fi.defItem = item;
    return fi;
  }

  /** 생성자 몸통 앞에서 멤버들을 차례대로 준비해요: 초기화 목록 → 기본 멤버 값 → 기본 생성자 */
  ctorPrologue(fi, inits, line) {
    const cls = fi.cls;
    const rt = this.rt;
    const byName = new Map();
    const baseNamed = (f, n) => f.isBase && [f.type.tag, f.type.qname, f.type.alias].includes(n);
    for (const it of inits || []) {
      const target = cls.fields.find((f) => (f.name === it.name && !hiddenField(f)) || baseNamed(f, it.name));
      if (!target) {
        throw compileError(it.line, `초기화 목록의 '${it.name}'는 ${typeName(cls)}의 멤버나 부모 클래스가 아니에요`,
          `있는 멤버: ${cls.fields.filter((f) => !hiddenField(f)).map((f) => f.name).join(", ")}`);
      }
      if (byName.has(target.name)) throw compileError(it.line, `초기화 목록에 '${it.name}'가 두 번 나왔어요`);
      byName.set(target.name, it);
    }
    const steps = [];
    const vptrs = cls.vptrOffs || [];
    let vptrSet = false;
    const setVptrs = (f, self) => { for (const o of vptrs) self.store.cells[self.off + o] = cls; };
    for (const field of cls.fields) {
      if (!vptrSet && !field.isBase && !field.isVptr && vptrs.length) {
        // 부모 부분을 다 만든 다음: 이제 이 객체는 이 클래스예요 (가상 함수가 이 클래스의 것을 불러요)
        steps.push(setVptrs);
        vptrSet = true;
      }
      if (field.isVptr) continue;
      const it = byName.get(field.name);
      let node = null;
      if (it) node = { k: "ctor", args: it.args, line: it.line };
      else if (field.dflt) node = field.dflt;
      else if (!this.needsConstruct(field.type)) {
        if (field.type.k === "ref") throw compileError(line, `참조 멤버 '${field.name}'는 초기화 목록에서 정해야 해요`, `예: ${cls.tag}(int &x) : ${field.name}(x) { }`);
        continue;
      }
      const step = this.fieldInit(field, node, it ? it.line : line);
      if (step) steps.push(step);
    }
    if (!vptrSet && vptrs.length) steps.push(setVptrs);
    return (f) => {
      const self = f[0].cells[0];
      for (const step of steps) step(f, self);
    };
  }

  /** 멤버 하나를 처음 값으로 채우는 함수 (f, 객체 주소) */
  fieldInit(field, node, line) {
    const rt = this.rt;
    const type = field.type;
    const what = `멤버 '${field.name}'`;
    const at = (self) => new Ptr(self.store, self.off + field.off);
    if (type.k === "ref") {
      const args = node && node.k === "ctor" ? node.args : node ? [node] : [];
      if (args.length !== 1) throw compileError(line, `${what}(참조)에는 값 하나를 넣어요`);
      const bind = this.bindRef(type, this.expr(args[0]), line, what);
      return (f, self) => { self.store.cells[self.off + field.off] = bind(f); };
    }
    if (field.isBase) {
      const c = this.classInit(type, node, line, field.name, true);
      return c ? (f, self) => c(f, at(self)) : null;
    }
    if ((isStruct(type) && type.isCppClass) || (isArr(type) && this.needsConstruct(type))) {
      const c = this.constructInit(type, node, line, field.name);
      return c ? (f, self) => c(f, at(self)) : null;
    }
    if (isObj(type)) {
      const ev = this.objectValue(type, node, line, field.name);
      return (f, self) => { self.store.cells[self.off + field.off] = ev(f); };
    }
    if (node && node.k === "ctor") {
      if (node.args.length === 0) {
        const zeros = zerosOf(type);
        return (f, self) => { for (let i = 0; i < zeros.length; i++) self.store.cells[self.off + field.off + i] = zeros[i]; };
      }
      if (node.args.length !== 1 || isStruct(type) || isArr(type)) throw compileError(line, `${what}의 처음 값이 맞지 않아요`);
      node = node.args[0];
    }
    const init = this.initializer(type, node, line, field.name);
    const n = cells(type);
    return (f, self) => {
      const tmp = new Store(n, field.name, type);
      init(f, tmp);
      for (let i = 0; i < n; i++) self.store.cells[self.off + field.off + i] = tmp.cells[i];
    };
  }

  /** 클래스(또는 클래스 배열)를 처음 값으로 만드는 함수 (f, 주소). 할 일이 없으면 null */
  constructInit(type, init, line, name) {
    if (isArr(type)) {
      const items = init ? (init.k === "initlist" ? init.items : null) : [];
      if (!items) throw compileError(line, `배열 '${name}'의 처음 값은 { }로 감싸야 해요`);
      if (items.length > type.len) throw compileError(line, `배열 '${name}'에 처음 값이 너무 많아요`);
      const unit = cells(type.of);
      const per = [];
      for (let i = 0; i < type.len; i++) per.push(this.constructInit(type.of, items[i] || null, line, `${name}[${i}]`));
      if (per.every((x) => !x)) return null;
      return (f, p) => { for (let i = 0; i < per.length; i++) if (per[i]) per[i](f, new Ptr(p.store, p.off + i * unit)); };
    }
    if (isStruct(type) && type.isCppClass) return this.classInit(type, init, line, name);
    const plain = this.initializer(type, init, line, name);
    if (!plain) return null;
    const n = cells(type);
    const rt = this.rt;
    return (f, p) => { const tmp = new Store(n, name, type); plain(f, tmp); rt.storeStruct(p, tmp.cells, line); };
  }

  /** 클래스 객체 하나 만들기: 생성자 고르기, { } 로 바로 넣기, 같은 타입 값 복사 */
  classInit(cls, init, line, name, asBase = false) {
    this.layout(cls, line);
    if (cls.abstract && !asBase) {
      throw compileError(line, `${typeName(cls)}는 추상 클래스라서 객체를 만들 수 없어요`,
        `순수 가상 함수 ${cls.abstract}가 아직 '= 0' 상태예요. 자식 클래스에서 이 함수를 만들고, 자식 클래스로 객체를 만들어요.`);
    }
    if (cls.isPair && init && init.k === "ctor" && init.args.length === 2) init = { k: "initlist", items: init.args, line }; // pair<int, int> p(1, 2)
    const rt = this.rt;
    const user = (cls.ctors || []).filter((c) => !c.implicit);
    const implicit = (cls.ctors || []).find((c) => c.implicit);
    if (init && init.k !== "initlist" && init.k !== "ctor") {
      const raw = this.expr(init);
      const V = this.value(raw, line);
      // T c = make(); T d = T(1); : 방금 만든 값(임시 값)은 복사하지 않고 그대로 써요 (C++17 복사 생략)
      const fresh = this.cpp && !raw.lv && sameType(V.t, cls);
      if (fresh) this.elide(raw);
      if (((sameType(V.t, cls) || (isStruct(V.t) && this.baseOff(V.t, cls) !== null)) && !this.copyCtor(cls)) || fresh) {
        // 같은 클래스(또는 자식 클래스의 부모 부분)를 그대로 복사해요
        const ev = this.conv(V, cls, line).ev;
        return (f, p) => rt.storeStruct(p, ev(f), line);
      }
      if (!user.length) throw compileError(line, `${typeName(cls)}에 ${friendlyType(V.t)}를 넣을 수 없어요`);
      init = { k: "ctor", args: [init], line };
    }
    if (init && init.k === "initlist" && !user.length) {
      const priv = cls.fields.find((f) => f.access && f.access !== "public");
      if (priv) {
        throw compileError(line, `${typeName(cls)}에는 private 멤버('${priv.name}')가 있어서 { }로 바로 값을 넣을 수 없어요`,
          `생성자를 만들어서 값을 받아요. 예: ${cls.tag}(int a) : ${priv.name}(a) { }`);
      }
      const agg = this.initializer(cls, init, line, name);
      const listed = init.items.length;
      const later = cls.fields.slice(listed).filter((fl) => fl.dflt || this.needsConstruct(fl.type)).map((fl) => this.fieldInit(fl, fl.dflt || null, line)).filter(Boolean);
      const n = cells(cls);
      return (f, p) => {
        const tmp = new Store(n, name, cls);
        agg(f, tmp);
        rt.storeStruct(p, tmp.cells, line);
        for (const step of later) step(f, p);
      };
    }
    const args = !init ? [] : init.k === "ctor" ? init.args : init.items;
    if (!user.length) {
      if (args.length) throw compileError(line, `${typeName(cls)}에는 생성자가 없어서 (값)으로 만들 수 없어요`, "생성자를 만들거나 { } 로 값을 넣어요.");
      if (!implicit) return null;
      return (f, p) => { this.invoke(implicit, [p], line, false); };
    }
    const pre = args.map((a) => (a.k === "initlist" ? { t: { k: "initlist" }, initlist: true } : this.expr(a)));
    if (args.length === 1 && !pre[0].initlist && sameType(pre[0].t, cls) && (!this.copyCtor(cls) || (this.cpp && !pre[0].lv))) {
      if (!pre[0].lv) this.elide(pre[0]);
      // T b(a): 복사 생성자를 만들지 않았으면 멤버를 그대로 복사해요
      const ev = this.value(pre[0], line).ev;
      return (f, p) => rt.storeStruct(p, ev(f), line);
    }
    if (args.length === 0 && !user.some((c) => c.type.params.every((q) => q.dflt))) {
      throw compileError(line, `${typeName(cls)}에는 값 없이 부를 수 있는 기본 생성자 ${cls.tag}()가 없어요`,
        `${name ? `'${name}'를 만들 때 ` : ""}괄호 안에 값을 넣거나, 클래스에 ${cls.tag}() { } 를 만들어 주세요.`);
    }
    const fi = this.pickOverload(user, pre, { line, args }, `${cls.tag} 생성자`);
    if (!this.canAccess(cls, fi.access)) {
      throw compileError(line, `${cls.tag}의 이 생성자는 ${fi.access}라서 클래스 밖에서 쓸 수 없어요`);
    }
    const stack = [];
    const call = this.callWith(fi.type, { line, args, unused: true }, `${cls.tag} 생성자`,
      (f, vals, used, types) => this.invoke(fi, [stack[stack.length - 1], ...vals], line, false, types), fi, pre);
    return (f, p) => {
      stack.push(p);
      try { call.ev(f); } finally { stack.pop(); }
    };
  }

  /** 기본값(생성자 포함)으로 만든 객체의 칸들을 돌려주는 함수 */
  defaultCells(type, line) {
    const c = this.constructInit(type, null, line, typeName(type));
    const zeros = zerosOf(type);
    const n = cells(type);
    return (f) => {
      const st = new Store(n, "임시 객체", type);
      st.cells = zeros.slice();
      if (c) c(f, new Ptr(st, 0));
      return st.cells;
    };
  }

  /** obj.method(…) / ptr->method(…) / 멤버 함수 안의 method(…) */
  methodCall(cls, selfEv, isConstObj, name, node) {
    const { line } = node;
    const rt = this.rt;
    const found = this.findMethod(cls, name);
    if (found && found.owner !== cls) {
      // 부모 클래스에서 물려받은 함수: 객체 안의 부모 부분을 this로 넘겨요
      const off = found.off;
      const inner = selfEv;
      selfEv = off ? (f) => { const p = inner(f); return p === null ? null : new Ptr(p.store, p.off + off); } : inner;
      cls = found.owner;
    }
    const group = found ? found.group : null;
    if (!group) {
      if (cls.staticFns.has(name)) return this.callUser(this.funcs.get(`${cls.qname || cls.tag}::${name}`), node);
      const names = [...cls.methodMap.keys(), ...cls.staticFns];
      const field = this.findField(cls, name);
      throw compileError(line, field ? `'${name}'는 멤버 변수라서 ( )를 붙일 수 없어요` : `${typeName(cls)}에는 ${name}() 함수가 없어요`,
        names.length ? `있는 멤버 함수: ${names.join(", ")}.${suggest(name, names)}` : "클래스 안에 멤버 함수를 만들어 주세요.");
    }
    const pre = node.args.map((a) => (a.k === "initlist" ? { t: { k: "initlist" }, initlist: true } : this.expr(a)));
    const fi = group.length > 1 ? this.pickOverload(group, pre, node, name) : group[0];
    return this.invokeMember(cls, fi, selfEv, isConstObj, pre, node, name);
  }

  /** 고른 멤버 함수를 객체(self)와 함께 불러요 */
  invokeMember(cls, fi, selfEv, isConstObj, pre, node, name, qualified = false) {
    const { line } = node;
    if (!this.canAccess(cls, fi.access)) {
      throw compileError(line, `'${name}'는 ${fi.access} 함수라 클래스 밖에서 부를 수 없어요`, "클래스 안에서 public: 아래로 옮기면 밖에서도 부를 수 있어요.");
    }
    if (isConstObj && !fi.isConstMethod) {
      throw compileError(line, `const인 객체로는 const 함수만 부를 수 있어요`, `${name}가 객체를 바꾸지 않는다면 선언 뒤에 const를 붙여요. 예: int ${name}() const { … }`);
    }
    const virtual = fi.isVirtual && !qualified;
    const owner = cls;
    return this.callWith(fi.type, node, `${cls.tag}::${name}`, (f, vals, used, types) => {
      let self = selfEv(f);
      if (self === null) throw runtimeError(line, `NULL 포인터로 멤버 함수 ${name}()를 불렀어요`, "객체를 가리키는지 먼저 확인해 주세요.");
      let target = fi;
      if (virtual && owner.vptrOff !== null) {
        // 가상 함수: 객체가 실제로 어떤 클래스인지 보고 그 클래스의 함수를 불러요
        const D = self.store.cells[self.off + owner.vptrOff];
        if (D && D !== owner && D.vtable) {
          const e = D.vtable.get(fi.vkey);
          if (e && e.fi !== fi) {
            const start = self.off - this.baseOff(D, owner);
            self = new Ptr(self.store, start + this.baseOff(D, e.owner));
            target = e.fi;
          }
        }
      }
      if (target.pure) throw runtimeError(line, `순수 가상 함수 ${name}()를 불렀어요`, "부모 클래스의 생성자나 소멸자 안에서는 자식 클래스의 함수가 아직(이미) 없어요.");
      return this.invoke(target, [self, ...vals], line, used, types);
    }, fi, pre);
  }

  /** 지금 컴파일하는 함수가 owner의 이 멤버를 쓸 수 있나요? private: 같은 클래스·friend, protected: + 자식 클래스 */
  canAccess(owner, access = "private") {
    if (access === "public") return true;
    const fn = this.fn;
    if (!fn) return false;
    if (fn.cls === owner || (owner.friendNames && owner.friendNames.has(fn.name))) return true;
    return access === "protected" && Boolean(fn.cls) && this.baseOff(fn.cls, owner) !== null;
  }

  /** derived 객체 안에서 base 부분이 시작하는 칸 번호 (부모가 아니면 null) */
  baseOff(derived, base) {
    if (derived === base) return 0;
    if (!derived || !derived.baseOffs) return null;
    return derived.baseOffs.has(base) ? derived.baseOffs.get(base) : null;
  }

  /** 멤버 변수 찾기 (부모 클래스까지): { field, off, owner } */
  findField(cls, name) {
    const own = cls.fields.find((f) => f.name === name && !hiddenField(f));
    if (own) return { field: own, off: own.off, owner: cls };
    for (const f of cls.fields) {
      if (!f.isBase) continue;
      const r = this.findField(f.type, name);
      if (r) return { ...r, off: r.off + f.off };
    }
    return null;
  }

  /** 멤버 함수 찾기 (부모 클래스까지): { group, owner, off } */
  findMethod(cls, name) {
    if (cls.methodMap && cls.methodMap.has(name)) return { group: cls.methodMap.get(name), owner: cls, off: 0 };
    for (const f of cls.fields || []) {
      if (!f.isBase) continue;
      const r = this.findMethod(f.type, name);
      if (r) return { ...r, off: r.off + f.off };
    }
    return null;
  }

  /** 사용자가 만든 복사 생성자 T(const T &) */
  copyCtor(cls) {
    return (cls.ctors || []).find((c) => !c.implicit && c.type.params.length === 1 && c.type.params[0].type.k === "ref" && sameType(c.type.params[0].type.to, cls)) || null;
  }

  /** 오버로딩 고르기, 맞는 것이 없으면 null */
  tryPick(group, args, line, name) {
    try {
      return this.pickOverload(group, args, { line, args }, name);
    } catch (e) {
      if (e instanceof CError) return null;
      throw e;
    }
  }

  /**
   * 연산자 오버로딩: a + b, -a, ++a, a[i], a(x), cout << a …
   * raws: 이미 컴파일한 피연산자들, nodes: 그 구문 트리 (기본 인자 계산용). 맞는 연산자 함수가 없으면 null
   */
  userOp(op, raws, nodes, line) {
    const name = `operator${op}`;
    const self = raws[0];
    const fm = isStruct(self.t) && self.t.methodMap ? this.findMethod(self.t, name) : null;
    if (fm) {
      const fi = this.tryPick(fm.group, raws.slice(1), line, name);
      const base = this.selfOf(self, line);
      const selfEv = fm.off ? (f) => { const p = base(f); return new Ptr(p.store, p.off + fm.off); } : base;
      if (fi) return this.invokeMember(fm.owner, fi, selfEv, Boolean(self.isConst), raws.slice(1), { line, args: nodes.slice(1) }, name);
    }
    const free = this.funcs.get(this.resolveName(name));
    if (free) {
      const fi = this.tryPick(free.overloads, raws, line, name);
      if (fi) return this.callWith(fi.type, { line, args: nodes }, name, (f, vals, used, types) => this.invoke(fi, vals, line, used, types), fi, raws);
    }
    return null;
  }

  /** 맞는 연산자가 없을 때의 안내 */
  noOpError(op, raws, line) {
    const cls = raws.find((E) => isStruct(E.t)).t;
    const T0 = typeName(cls);
    let hint;
    if (op === "<<") hint = `ostream &operator<<(ostream &os, const ${T0} &x) { os << …; return os; } 를 만들면 cout으로 출력할 수 있어요.`;
    else if (op === ">>") hint = `istream &operator>>(istream &is, ${T0} &x) { is >> …; return is; } 를 만들면 cin으로 읽을 수 있어요.`;
    else if (raws.length === 1) hint = `클래스 안에 ${T0} operator${op}() const { … } 를 만들어요.`;
    else if (op === "[]") hint = `클래스 안에 int &operator[](int i) { … } 를 만들어요.`;
    else hint = `클래스 안에 ${["==", "!=", "<", ">", "<=", ">="].includes(op) ? "bool" : T0} operator${op}(const ${T0} &other) const { … } 를 만들어요.`;
    return compileError(line, `${T0}에는 맞는 '${op}' 연산자가 없어요`, hint);
  }

  /** 객체 식에서 그 주소를 꺼내는 함수 (이름 없는 값이면 임시 칸을 만들어요) */
  selfOf(B, line) {
    if (B.lv) return B.lv;
    const ev = B.ev;
    const n = cells(B.t);
    const t = B.t;
    return (f) => { const st = new Store(n, "임시 객체", t); st.cells = ev(f); return new Ptr(st, 0); };
  }

  // ---------- C++ 5단계: 템플릿, 람다, pair, 알고리즘 ----------
  /** 다른 함수를 컴파일하는 도중에 새 함수를 컴파일할 수 있게, 지금 상태를 잠깐 치워 둬요 */
  inContext(opts, work) {
    const keys = ["fn", "scope", "loops", "switches", "labelScopes", "fnLabels", "ns", "tsubst", "lambda"];
    const saved = keys.map((k) => this[k]);
    Object.assign(this, { fn: null, scope: this.globalScope, loops: 0, switches: 0, labelScopes: [], fnLabels: new Set(), ns: opts.ns || "", tsubst: opts.tsubst || null, lambda: null });
    try {
      return work();
    } finally {
      keys.forEach((k, i) => { this[k] = saved[i]; });
    }
  }

  /** pair<A, B>: first, second 멤버가 있는 구조체 */
  pairOf(A, B) {
    const key = `${typeName(A)}, ${typeName(B)}`;
    let t = this.pairTypes.get(key);
    if (t) return t;
    t = {
      k: "struct", tag: null, alias: `pair<${key}>`, isUnion: false, complete: true, isCppClass: true, isPair: true, line: 0,
      fields: [{ name: "first", type: A, line: 0, access: "public" }, { name: "second", type: B, line: 0, access: "public" }],
      methods: [], statics: [], friends: [], classEnums: [],
    };
    this.pairTypes.set(key, t);
    this.inContext({}, () => this.registerClasses([t]));
    return t;
  }

  /** 클래스 템플릿 Box<int> 를 실제 클래스로 만들어요 (같은 타입이면 한 번만) */
  instantiateClass(tmpl, args, line) {
    if (args.length !== tmpl.params.length) throw compileError(line, `${tmpl.name}에는 타입 ${tmpl.params.length}개를 넣어요`);
    const key = args.map(typeName).join(", ");
    if (tmpl.insts.has(key)) return tmpl.insts.get(key);
    const pat = tmpl.cls;
    const name = `${tmpl.name}<${key}>`;
    const inst = {
      k: "struct", tag: pat.tag, alias: name, qname: name, isUnion: false, complete: true, isCppClass: true, isClass: pat.isClass, line: pat.line,
      fields: pat.fields.map((f) => ({ ...f })), methods: pat.methods, statics: pat.statics, friends: pat.friends || [], classEnums: [],
      tmplInst: { tmpl, args }, bases: pat.bases || [],
    };
    tmpl.insts.set(key, inst);
    const tsubst = new Map(tmpl.params.map((q, i) => [q.name, args[i]]));
    this.inContext({ tsubst }, () => {
      this.registerClasses([inst]);
      for (const fi of inst.allFis) {
        if (!fi.def || fi.compiled) continue;
        fi.compiled = true;
        this.inContext({ tsubst, ns: fi.ns }, () => this.compileFunction(fi));
      }
    });
    return inst;
  }

  /** 템플릿 매개변수 모양이 실제 타입과 맞나요? (맞으면 T도 정해 둬요) */
  shapeFits(p, a, map) {
    if (!p || !a) return true;
    if (p.k === "tparam") {
      if (!map.has(p.name)) map.set(p.name, a);
      return true;
    }
    if (p.k === "ref") return this.shapeFits(p.to, a, map);
    if (p.k === "vector" || p.k === "set") return a.k === p.k && this.shapeFits(p.of, a.of, map);
    if (p.k === "map") return a.k === "map" && this.shapeFits(p.key, a.key, map) && this.shapeFits(p.val, a.val, map);
    if (p.k === "pair") return Boolean(a.isPair) && this.shapeFits(p.a, a.fields[0].type, map) && this.shapeFits(p.b, a.fields[1].type, map);
    if (p.k === "ptr") return (isPtr(a) || isArr(a)) && this.shapeFits(p.to, isPtr(a) ? a.to : a.of, map);
    if (p.k === "tinst") return Boolean(a.tmplInst) && a.tmplInst.tmpl === p.tmpl;
    return true;
  }

  /** 템플릿 매개변수 모양(p)과 실제 타입(a)을 맞춰 보며 T를 정해요 */
  unify(p, a, map, line, who) {
    if (!p || !a) return;
    if (p.k === "tparam") {
      if (map.fixed && map.fixed.has(p.name)) return; // half<double>(7): 직접 적은 타입이 이겨요
      const prev = map.get(p.name);
      if (!prev) { map.set(p.name, a); return; }
      if (!sameType(prev, a) || Boolean(prev.isBool) !== Boolean(a.isBool)) {
        throw compileError(line, `${who}의 ${p.name}를 ${typeName(prev)}와 ${typeName(a)} 중 무엇으로 할지 정할 수 없어요`,
          `두 값의 타입을 같게 하거나 ${who}<${typeName(prev)}>(…) 처럼 직접 적어 주세요.`);
      }
      return;
    }
    if (p.k === "ref") return this.unify(p.to, a, map, line, who);
    if (p.k === "ptr") {
      if (isPtr(a)) this.unify(p.to, a.to, map, line, who);
      else if (isArr(a)) this.unify(p.to, a.of, map, line, who);
      return;
    }
    if (p.k === "array") {
      if (isArr(a)) this.unify(p.of, a.of, map, line, who);
      else if (isPtr(a)) this.unify(p.of, a.to, map, line, who);
      return;
    }
    if (p.k === "vector" && a.k === "vector") return this.unify(p.of, a.of, map, line, who);
    if (p.k === "map" && a.k === "map") {
      this.unify(p.key, a.key, map, line, who);
      this.unify(p.val, a.val, map, line, who);
      return;
    }
    if (p.k === a.k && ["set", "stack", "queue", "pq"].includes(p.k)) return this.unify(p.of, a.of, map, line, who);
    if (p.k === "pair" && a.isPair) {
      this.unify(p.a, a.fields[0].type, map, line, who);
      this.unify(p.b, a.fields[1].type, map, line, who);
      return;
    }
    if (p.k === "tinst" && a.tmplInst && a.tmplInst.tmpl === p.tmpl) p.args.forEach((x, i) => this.unify(x, a.tmplInst.args[i], map, line, who));
  }

  /** 함수 템플릿 biggest<double> 을 실제 함수로 만들어요 (같은 타입이면 한 번만) */
  instantiateFunc(tmpl, args, line) {
    // 람다는 모두 이름이 "람다"라서, 만든 자리마다 다른 열쇠를 붙여요 (다른 람다면 따로 만들어요)
    const keyOf = (t) => {
      if (!t || t.k !== "lambda") return typeName(t);
      if (!lambdaIds.has(t.node)) lambdaIds.set(t.node, ++lambdaCount);
      return `람다#${lambdaIds.get(t.node)}`;
    };
    const instKey = args.map(keyOf).join(", ");
    const key = args.map(typeName).join(", ");
    if (tmpl.insts.has(instKey)) return tmpl.insts.get(instKey);
    const tsubst = new Map(tmpl.params.map((q, i) => [q.name, args[i]]));
    return this.inContext({ tsubst, ns: tmpl.ns }, () => {
      const type = this.resolveType(tmpl.type, { line });
      const fi = {
        name: `${tmpl.name}<${key}>`, type, line: tmpl.line, body: null, slotCount: 0, locals: [], params: [],
        def: { type: tmpl.type, body: tmpl.body, line: tmpl.line, ns: tmpl.ns },
      };
      fi.ref = new FnRef(fi);
      fi.overloads = [fi];
      tmpl.insts.set(instKey, fi);
      this.compileFunction(fi);
      return fi;
    });
  }

  /** biggest(2.5, 1.5): 넣은 값의 타입으로 T를 정하고 그 함수를 불러요 */
  callTemplate(list, node, targs) {
    const { line } = node;
    const raws = node.args.map((a) => (a.k === "initlist" ? null : this.expr(a)));
    // 같은 이름의 템플릿이 여럿이면, 넣은 값의 모양(vector, map …)에 맞는 것을 골라요
    const fits = (t) => {
      if (t.type.params.length < node.args.length) return false;
      const m = new Map();
      try {
        return t.type.params.every((p, i) => !raws[i] || this.shapeFits(p.type, p.type.k === "ref" ? raws[i].t : this.value(raws[i], line).t, m)) &&
          t.params.every((q) => m.has(q.name) || targs);
      } catch (e) {
        if (e instanceof CError) return false;
        throw e;
      }
    };
    // 여럿이 맞으면 더 구체적인 것(vector<T>가 T보다)을 골라요 (C++의 부분 순서와 비슷하게)
    const shape = (t) => {
      if (!t || typeof t !== "object") return 0;
      if (t.k === "tparam") return 0;
      let n = 1;
      for (const v of [t.to, t.of, t.key, t.val, ...(t.args || []), ...(t.targs || [])]) n += shape(v);
      return n;
    };
    const specific = (t) => t.type.params.slice(0, node.args.length).reduce((n, p) => n + shape(p.type.k === "ref" ? p.type.to : p.type), 0);
    const exact = (t) => (t.type.params.length === node.args.length ? 1 : 0);
    const fitting = list.filter(fits).sort((a, b) => exact(b) - exact(a) || specific(b) - specific(a));
    const tmpl = fitting[0] || list.find((t) => t.type.params.length >= node.args.length) || list[0];
    const map = new Map();
    if (targs) {
      if (targs.length > tmpl.params.length) throw compileError(line, `${tmpl.name}에는 타입을 ${tmpl.params.length}개까지 넣어요`);
      targs.forEach((t, i) => map.set(tmpl.params[i].name, this.resolveType(t, { line })));
      map.fixed = new Set(map.keys());
    }
    tmpl.type.params.forEach((p, i) => {
      if (!raws[i]) return;
      const a = p.type.k === "ref" ? raws[i].t : this.value(raws[i], line).t;
      this.unify(p.type, a, map, line, tmpl.name);
    });
    for (const q of tmpl.params) {
      if (!map.has(q.name)) {
        throw compileError(line, `${tmpl.name}의 타입 ${q.name}를 넣은 값으로 알 수 없어요`, `${tmpl.name}<int>(…) 처럼 직접 적어 주세요.`);
      }
    }
    const fi = this.instantiateFunc(tmpl, tmpl.params.map((q) => map.get(q.name)), line);
    return this.callWith(fi.type, node, fi.name, (f, vals, used, types) => this.invoke(fi, vals, line, used, types), fi, raws);
  }

  /** [&](int a, int b) { return a < b; } : 만든 자리의 변수를 그대로 쓰는 함수 값 */
  lambdaExpr(node) {
    const { line } = node;
    const rt = this.rt;
    if (!this.fn) throw compileError(line, "람다는 함수 안에서 만들어요");
    // 캡처: [=] [&] [x] [&x] [=, &x] [this]
    let defaultMode = null;
    const explicit = new Map();
    for (const item of (node.capture || "").split(",").map((x) => x.trim()).filter(Boolean)) {
      if (item === "=") defaultMode = "val";
      else if (item === "&") defaultMode = "ref";
      else if (item === "this" || item === "*this") continue;
      else if (/^&?[A-Za-z_]\w*$/.test(item)) explicit.set(item.replace("&", ""), item.startsWith("&") ? "ref" : "val");
      else throw compileError(line, `람다의 캡처 [${item}]는 아직 지원하지 않아요`, "[=], [&], [x], [&x] 처럼 써 주세요.");
    }
    const boundary = this.scope;
    this.push();
    const params = node.params.map((p, i) => {
      if (!p.name) p = { ...p, name: ` 람다값${i}` };
      if (p.type.k === "auto" || (p.type.k === "ref" && p.type.to.k === "auto")) {
        throw compileError(line, "람다 매개변수의 auto는 아직 지원하지 않아요", "int, const string & 처럼 타입을 적어 주세요.");
      }
      const type = this.resolveType(p.type, { param: true, line });
      const t = isArr(type) ? ptr(type.of) : type;
      const info = { name: p.name, type: t, slot: this.fn.slotCount++, line, cells: cells(this.need(t, line)), isConst: p.isConst };
      this.declare(info);
      return info;
    });
    const ftype = { k: "func", ret: node.ret ? this.resolveType(node.ret, { line }) : { k: "autoRet" }, params: params.map((i) => ({ name: i.name, type: i.type })) };
    const saved = [this.lambda, this.loops, this.switches];
    this.lambda = { ftype, boundary, used: new Map(), parent: saved[0] };
    const lam = this.lambda;
    this.loops = 0;
    this.switches = 0;
    let body;
    try {
      body = this.block(node.body, false);
    } finally {
      [this.lambda, this.loops, this.switches] = saved;
      this.pop();
    }
    if (ftype.ret.k === "autoRet") ftype.ret = T.void;
    // 바깥 변수: 값으로 캡처하면 람다를 만드는 순간의 값을 복사해 둬요
    const copies = [];
    for (const [name, { info, line: useLine }] of lam.used) {
      if (name === "this") continue;
      const mode = explicit.get(name) || defaultMode;
      if (!mode) {
        throw compileError(useLine, `람다 안에서 바깥 변수 '${name}'를 쓰려면 캡처해야 해요`,
          `[${name}] (값 복사), [&${name}] (그대로 쓰기), 또는 [=], [&] 처럼 써 주세요.`);
      }
      if (mode === "val") copies.push(info);
    }
    for (const name of explicit.keys()) {
      if (!this.lookup(name)) throw compileError(line, `캡처한 '${name}'라는 변수가 없어요`);
    }
    const snapshot = (f) => copies.map((info) => {
      const old = f[info.slot];
      if (info.type.k === "ref") {
        const p = old.cells[0];
        const to = info.type.to;
        const n = cells(to);
        const val = new Store(n, info.name, to);
        val.cells = cloneCells(to, p.store.cells.slice(p.off, p.off + n));
        const r = new Store(1, info.name, info.type);
        r.cells[0] = new Ptr(val, 0);
        return r;
      }
      const st = new Store(old.cells.length, info.name, info.type);
      st.cells = cloneCells(info.type, old.cells);
      return st;
    });
    const type = { k: "lambda", name: "람다", ftype, size: 8, node };
    return {
      t: type,
      ev: (f) => {
        const mine = copies.length ? snapshot(f) : null;
        return {
        lambda: true,
        ftype,
        call: (vals) => {
          let outer = null;
          if (mine) {
            outer = copies.map((info) => f[info.slot]);
            copies.forEach((info, i) => { f[info.slot] = mine[i]; });
          }
          try {
          for (let i = 0; i < params.length; i++) {
            const p = params[i];
            const st = new Store(p.cells, p.name, p.type);
            if (p.cells === 1 && !isStruct(p.type)) st.cells[0] = vals[i];
            else st.cells = vals[i].slice();
            f[p.slot] = st;
          }
          const c = body(f);
          if (c === RETURN) {
            const v = rt.ret;
            rt.ret = undefined;
            return v;
          }
          return undefined;
          } finally {
            if (outer) copies.forEach((info, i) => { f[info.slot] = outer[i]; });
          }
        },
        };
      },
    };
  }

  /** 람다 안에서 바깥 지역 변수를 쓰면 적어 둬요 (캡처 확인과 값 복사에 써요). */
  noteLambdaUse(name, info, line) {
    for (let L = this.lambda; L; L = L.parent) {
      let inside = false;
      for (let s = this.scope; s && s !== L.boundary; s = s.parent) {
        if (s.vars.get(name) === info) { inside = true; break; }
      }
      if (inside) break;
      if (!L.used.has(name)) L.used.set(name, { info, line });
    }
  }

  /** a < b 를 계산하는 함수 (원소 값 두 개) */
  defaultLess(elem, line) {
    if (isArith(elem)) return () => (a, b) => a < b;
    if (elem.k === "string") return () => (a, b) => strCompare(a, b) < 0;
    if (isStruct(elem) && elem.isPair) {
      const [A, B] = elem.fields.map((x) => x.type);
      const ua = cells(A);
      const la = this.defaultLess(A, line);
      const lb = this.defaultLess(B, line);
      const part = (v, t, from, n) => (n === 1 && !isStruct(t) ? v[from] : v.slice(from, from + n));
      return (f) => {
        const x = la(f);
        const y = lb(f);
        return (a, b) => {
          const a1 = part(a, A, 0, ua);
          const b1 = part(b, A, 0, ua);
          if (x(a1, b1)) return true;
          if (x(b1, a1)) return false;
          return y(part(a, B, ua, cells(B)), part(b, B, ua, cells(B)));
        };
      };
    }
    if (isStruct(elem)) return this.binaryFn(elem, "<", line, `${typeName(elem)}에는 < 연산자가 없어서 크기를 비교할 수 없어요`,
      `bool operator<(const ${typeName(elem)} &o) const { … } 를 만들거나, 비교 함수(람다)를 넣어 주세요.`);
    throw compileError(line, `${friendlyType(elem)}는 크기를 비교할 수 없어요`);
  }

  /** a == b 를 계산하는 함수 */
  defaultEq(elem, line) {
    if (isArith(elem)) return () => (a, b) => a === b;
    if (elem.k === "string") return () => (a, b) => strCompare(a, b) === 0;
    if (isStruct(elem) && elem.isPair) {
      const less = this.defaultLess(elem, line);
      return (f) => { const l = less(f); return (a, b) => !l(a, b) && !l(b, a); };
    }
    if (isStruct(elem)) return this.binaryFn(elem, "==", line, `${typeName(elem)}에는 == 연산자가 없어서 같은지 비교할 수 없어요`,
      `bool operator==(const ${typeName(elem)} &o) const { … } 를 만들어 주세요.`);
    throw compileError(line, `${friendlyType(elem)}는 같은지 비교할 수 없어요`);
  }

  /** 사용자 연산자로 두 원소 값을 계산하는 함수 */
  binaryFn(elem, op, line, title, detail) {
    const n = cells(elem);
    const holders = [null, null];
    const fakes = holders.map((_, k) => this.withLoad({ t: elem, lv: () => holders[k], isConst: true }, line));
    const U = this.userOp(op, fakes, [{ k: "fake", line }, { k: "fake", line }], line);
    if (!U) throw compileError(line, title, detail);
    const box = (v) => { const st = new Store(n, "원소", elem); st.cells = n === 1 && !isStruct(elem) ? [v] : v.slice(); return new Ptr(st, 0); };
    return (f) => (a, b) => { holders[0] = box(a); holders[1] = box(b); return truthy(U.ev(f)); };
  }

  /** 사용자가 넣은 함수(람다, 함수 이름)를 원소 값들로 부르는 함수. count개의 원소를 받아요 */
  userFn(elem, node, count, line, what) {
    const rt = this.rt;
    const C = this.value(this.expr(node), line);
    let ftype;
    if (C.t.k === "lambda") ftype = C.t.ftype;
    else if (isFuncPtr(C.t)) ftype = C.t.to;
    else throw compileError(line, `${what} 자리에는 함수나 람다가 와야 해요`, "예: [](int a, int b) { return a > b; }");
    const n = cells(elem);
    const holders = new Array(count).fill(null);
    const fakes = holders.map((_, k) => this.withLoad({ t: elem, lv: () => holders[k] }, line));
    let cur = null;
    const call = this.callWith(ftype, { line, args: holders.map(() => ({ k: "fake", line })) }, what,
      (f, vals, used, types) => (cur && cur.lambda ? cur.call(vals) : rt.callFn(cur, vals, line, used, types)), null, fakes);
    const box = (v) => { const st = new Store(n, "원소", elem); st.cells = n === 1 && !isStruct(elem) ? [v] : v.slice(); return new Ptr(st, 0); };
    return (f) => {
      const fn = C.ev(f);
      return (...vs) => {
        cur = fn;
        vs.forEach((v, k) => { holders[k] = box(v); });
        return truthy(call.ev(f));
      };
    };
  }

  /** pair 비교: first 먼저, 같으면 second */
  pairCompare(op, L, R, line) {
    const less = this.defaultLess(L.t, line);
    return {
      t: T.bool,
      ev: (f) => {
        const lt = less(f);
        const a = L.ev(f);
        const b = R.ev(f);
        const r = { "<": lt(a, b), ">": lt(b, a), "<=": !lt(b, a), ">=": !lt(a, b), "==": !lt(a, b) && !lt(b, a), "!=": lt(a, b) || lt(b, a) }[op];
        return r ? 1 : 0;
      },
    };
  }

  /** sort, reverse, find, count, accumulate, max_element … */
  stdAlgo(name, node) {
    const { line } = node;
    const rt = this.rt;
    const args = node.args;
    if (name === "make_pair") {
      if (args.length !== 2) throw compileError(line, "make_pair에는 값 두 개를 넣어요");
      const [A, B] = args.map((a) => this.value(this.expr(a), line));
      const decay = (t) => (isPtr(t) && isCharLike(t.to) ? t : t);
      const type = this.pairOf(decay(A.t), decay(B.t));
      const flat = (V, v) => (isStruct(V.t) ? v : [v]);
      return { t: type, ev: (f) => [...flat(A, A.ev(f)), ...flat(B, B.ev(f))] };
    }
    if (!this.hasHeader("algorithm") && !this.hasHeader("numeric")) this.needHeader(name === "accumulate" || name === "iota" ? "numeric" : "algorithm", `std::${name}`, line);
    const want = (min, max) => {
      if (args.length < min || args.length > max) throw compileError(line, `${name}에는 값 ${min === max ? min : `${min}~${max}`}개를 넣어요`, `예: ${name}(v.begin(), v.end()${min > 2 ? ", …" : ""})`);
    };
    const iter = (i) => {
      const P = this.value(this.expr(args[i]), line);
      if (!isPtr(P.t)) throw compileError(line, `${name}의 ${i + 1}번째 값은 위치(반복자)예요`, "예: v.begin(), v.end(), 또는 배열 a, a + n");
      return P;
    };
    want(2, 4);
    const First = iter(0);
    const Last = iter(1);
    const elem = this.need(First.t.to, line);
    if (!sameType(elem, Last.t.to)) throw compileError(line, `${name}의 처음과 끝 위치의 타입이 달라요`);
    const unit = cells(elem);
    const multi = unit > 1 || isStruct(elem);
    const range = (f) => {
      const p = First.ev(f);
      const q = Last.ev(f);
      if (p === null || q === null) throw runtimeError(line, `${name}에 NULL 위치를 넣었어요`);
      if (p.store !== q.store) throw runtimeError(line, `${name}의 처음과 끝이 서로 다른 배열(vector)을 가리켜요`, "v.begin(), v.end() 처럼 같은 것의 위치를 넣어요.");
      const n = (q.off - p.off) / unit;
      if (n < 0) throw runtimeError(line, `${name}의 처음 위치가 끝 위치보다 뒤에 있어요`);
      if (n > 0) { rt.check(p, line, false); rt.check(new Ptr(p.store, q.off - 1), line, false); }
      return { st: p.store, off: p.off, n, end: q };
    };
    const get = (r, i) => (multi ? r.st.cells.slice(r.off + i * unit, r.off + (i + 1) * unit) : r.st.cells[r.off + i]);
    const put = (r, i, v) => { if (multi) for (let k = 0; k < unit; k++) r.st.cells[r.off + i * unit + k] = v[k]; else r.st.cells[r.off + i] = v; };
    const at = (r, i) => new Ptr(r.st, r.off + i * unit);
    const valueArg = (i) => {
      const V = this.conv(this.value(this.expr(args[i]), line), elem, line, `${name}의 값`);
      return V.ev;
    };
    switch (name) {
      case "sort": case "stable_sort": {
        want(2, 3);
        const less = !args[2] ? this.defaultLess(elem, line)
          : args[2].k === "cmpobj" ? ((l) => (args[2].dir === "greater" ? (f) => { const g = l(f); return (a, b) => g(b, a); } : l))(this.defaultLess(elem, line))
            : this.userFn(elem, args[2], 2, line, "sort의 비교 함수");
        return {
          t: T.void,
          ev: (f) => {
            const r = range(f);
            const lt = less(f);
            const vals = [];
            for (let i = 0; i < r.n; i++) vals.push(get(r, i));
            vals.sort((a, b) => (lt(a, b) ? -1 : lt(b, a) ? 1 : 0));
            vals.forEach((v, i) => put(r, i, v));
          },
        };
      }
      case "reverse":
        want(2, 2);
        return { t: T.void, ev: (f) => { const r = range(f); const vals = []; for (let i = 0; i < r.n; i++) vals.push(get(r, i)); vals.reverse().forEach((v, i) => put(r, i, v)); } };
      case "fill": {
        want(3, 3);
        const V = valueArg(2);
        return { t: T.void, ev: (f) => { const r = range(f); const v = V(f); for (let i = 0; i < r.n; i++) put(r, i, multi ? cloneCells(elem, v) : cloneValue(elem, v)); } };
      }
      case "iota": {
        // iota(v.begin(), v.end(), 1): 1, 2, 3, … 차례로 넣어요
        want(3, 3);
        if (!isArith(elem)) throw compileError(line, "iota는 숫자 원소에 써요");
        const V = this.conv(this.value(this.expr(args[2]), line), elem, line, "iota의 처음 값").ev;
        return { t: T.void, ev: (f) => { const r = range(f); let v = V(f); for (let i = 0; i < r.n; i++) { put(r, i, v); v = typeof v === "bigint" ? v + 1n : v + 1; } } };
      }
      case "find": case "count": case "binary_search": {
        want(3, 3);
        const V = valueArg(2);
        const eq = this.defaultEq(elem, line);
        return {
          t: name === "find" ? ptr(elem) : name === "count" ? T.long : T.bool,
          ev: (f) => {
            const r = range(f);
            const v = V(f);
            const same = eq(f);
            let c = 0;
            for (let i = 0; i < r.n; i++) {
              if (same(get(r, i), v)) {
                if (name === "find") return at(r, i);
                if (name === "binary_search") return 1;
                c++;
              }
            }
            return name === "find" ? r.end : name === "count" ? BigInt(c) : 0;
          },
        };
      }
      case "find_if": case "count_if": {
        want(3, 3);
        const pred = this.userFn(elem, args[2], 1, line, `${name}의 조건 함수`);
        return {
          t: name === "find_if" ? ptr(elem) : T.long,
          ev: (f) => {
            const r = range(f);
            const ok = pred(f);
            let c = 0;
            for (let i = 0; i < r.n; i++) {
              if (ok(get(r, i))) {
                if (name === "find_if") return at(r, i);
                c++;
              }
            }
            return name === "find_if" ? r.end : BigInt(c);
          },
        };
      }
      case "max_element": case "min_element": {
        want(2, 3);
        const less = args[2] ? this.userFn(elem, args[2], 2, line, `${name}의 비교 함수`) : this.defaultLess(elem, line);
        return {
          t: ptr(elem),
          ev: (f) => {
            const r = range(f);
            if (r.n === 0) return r.end;
            const lt = less(f);
            let best = 0;
            for (let i = 1; i < r.n; i++) {
              if (name === "max_element" ? lt(get(r, best), get(r, i)) : lt(get(r, i), get(r, best))) best = i;
            }
            return at(r, best);
          },
        };
      }
      case "accumulate": {
        want(3, 3);
        const Init = this.value(this.expr(args[2]), line);
        let accV;
        let elemV;
        const accE = { t: Init.t, ev: () => accV };
        const elemE = { t: elem, ev: () => elemV };
        if (!isArith(Init.t) && Init.t.k !== "string") throw compileError(line, "accumulate의 처음 값은 숫자나 string이에요");
        const S = this.conv(this.binaryValues("+", accE, elemE, line), Init.t, line, "accumulate의 합");
        return {
          t: Init.t,
          ev: (f) => {
            const r = range(f);
            accV = Init.ev(f);
            for (let i = 0; i < r.n; i++) { elemV = get(r, i); accV = S.ev(f); }
            return accV;
          },
        };
      }
      default:
        throw compileError(line, `std::${name}는 아직 없어요`);
    }
  }

  // ---------- C++ 6단계: 예외 ----------
  /** throw 값; / throw; */
  throwStatement(node) {
    const { line } = node;
    const rt = this.rt;
    if (!node.e) {
      return () => {
        const cur = rt.exceptions && rt.exceptions[rt.exceptions.length - 1];
        if (!cur) throw runtimeError(line, "다시 던질 예외가 없어요", "throw; 는 catch { … } 안에서만 써요.");
        throw cur;
      };
    }
    const E = this.value(this.expr(node.e), line);
    const t = E.t;
    if (isVoid(t)) throw compileError(line, "void 값은 throw 할 수 없어요");
    const n = cells(t);
    const multi = isStruct(t);
    const ev = E.ev;
    return (f) => {
      rt.line = line;
      const st = new Store(n, "예외", t);
      const v = ev(f);
      if (multi) st.cells = v.slice();
      else st.cells[0] = v;
      throw new CppThrow(t, st);
    };
  }

  /** try { … } catch (타입 e) { … } */
  tryStatement(node) {
    const rt = this.rt;
    const body = this.block(node.body);
    const handlers = node.handlers.map((h) => {
      this.push();
      let type = null;
      let info = null;
      if (h.decl) {
        type = this.resolveType(h.decl.type, { line: h.line });
        if (h.decl.name) {
          info = { name: h.decl.name, type: type.k === "ref" ? type : type, slot: this.fn.slotCount++, line: h.line, isConst: false };
          this.declare(info);
          this.fn.locals.push(info);
        }
      }
      const hb = this.block(h.body, false);
      this.pop();
      const H = type && type.k === "ref" ? type.to : type;
      const matches = (e) => {
        if (!H) return true; // catch (...)
        const t = e.type;
        if (isStruct(H) && isStruct(t)) return t === H || this.baseOff(t, H) !== null;
        if (isPtr(H) && (isPtr(t) || isArr(t))) {
          const to = isArr(t) ? t.of : t.to;
          return sameType(H.to, to) || isVoid(H.to) || (isCharLike(H.to) && isCharLike(to)) ||
            (isStruct(H.to) && isStruct(to) && this.baseOff(to, H.to) !== null);
        }
        return sameType(H, t) && Boolean(H.isBool) === Boolean(t.isBool);
      };
      const bind = (f, e) => {
        if (!info) return;
        const off = isStruct(H) && isStruct(e.type) ? this.baseOff(e.type, H) : 0;
        const st = new Store(type.k === "ref" ? 1 : cells(H), info.name, type);
        if (type.k === "ref") st.cells[0] = new Ptr(e.store, off);
        else if (isStruct(H)) {
          // 값으로 받으면 부모 부분만 복사해요
          st.cells = cloneCells(H, e.store.cells.slice(off, off + cells(H)));
          for (const o of H.vptrOffs || []) st.cells[o] = H;
        } else {
          const v = e.store.cells[0];
          st.cells[0] = isArr(e.type) ? new Ptr(e.store, 0) : v;
        }
        f[info.slot] = st;
      };
      return { matches, bind, body: hb };
    });
    return (f) => {
      const depth = rt.depth;
      const stackLen = rt.stack.length;
      const jmp = rt.jmpCtx;
      try {
        return body(f);
      } catch (e) {
        if (!(e instanceof CppThrow)) throw e;
        rt.depth = depth;
        rt.stack.length = stackLen;
        rt.jmpCtx = jmp;
        for (const h of handlers) {
          if (!h.matches(e)) continue;
          h.bind(f, e);
          if (!rt.exceptions) rt.exceptions = [];
          rt.exceptions.push(e);
          try {
            return h.body(f);
          } finally {
            rt.exceptions.pop();
          }
        }
        throw e;
      }
    };
  }

  /** 받지 않은 예외를 설명하는 글 (what()이 있으면 그 내용) */
  describeThrow(e) {
    const t = e.type;
    const rt = this.rt;
    try {
      if (isStruct(t)) {
        const name = typeName(t);
        const found = t.vtable ? [...t.vtable.values()].find((x) => x.fi.vkey === "what() const") : null;
        const direct = !found && t.methodMap && t.methodMap.has("what") ? { fi: t.methodMap.get("what")[0], owner: t } : null;
        const w = found || direct;
        if (w && w.fi.body) {
          const p = this.invoke(w.fi, [new Ptr(e.store, this.baseOff(t, w.owner) || 0)], 0, true);
          if (p instanceof Ptr) return `${name}: ${new TextDecoder().decode(Uint8Array.from(rt.readCString(p, 0)))}`;
        }
        return name;
      }
      const v = e.store.cells[0];
      if (isPtr(t) && isCharLike(t.to) && v instanceof Ptr) return `"${new TextDecoder().decode(Uint8Array.from(rt.readCString(v, 0)))}"`;
      if (isArr(t) && isCharLike(t.of)) return `"${new TextDecoder().decode(Uint8Array.from(rt.readCString(new Ptr(e.store, 0), 0)))}"`;
      return `${typeName(t)} ${String(v)}`;
    } catch {
      return typeName(t);
    }
  }

  /** at()이 범위를 벗어날 때처럼, 실행기가 진짜 C++ 예외(std::out_of_range 등)를 던질 수 있게 해요 */
  makeStdThrower() {
    const makers = new Map();
    this.rt.throwStd = (kind, text) => {
      if (!makers.has(kind)) {
        const cls = this.classMap.get(`std::${kind}`);
        let maker = null;
        if (cls) {
          let cur = null;
          const node = { k: "host", t: STRING_T, get: () => cur, line: 0 };
          const c = this.inContext({}, () => this.classInit(cls, { k: "ctor", args: [node], line: 0 }, 0, kind));
          maker = (msg) => {
            cur = newString(utf8(msg));
            const st = new Store(cells(cls), "예외", cls);
            st.cells = zerosOf(cls).slice();
            c(null, new Ptr(st, 0));
            return new CppThrow(cls, st);
          };
        }
        makers.set(kind, maker);
      }
      const m = makers.get(kind);
      if (m) throw m(text);
    };
  }

  // ---------- C++ 5단계: map, set, stack, queue, priority_queue ----------
  /** [a, b] 로 나눠 받기: 구조체(pair)의 멤버마다 이름을 붙여요. 실행할 때 부르는 함수 (f) */
  bindNames(bind, t, holderOf, line, isConst) {
    if (!isStruct(t)) throw compileError(line, `${friendlyType(t)}는 [a, b] 로 나눠 받을 수 없어요`, "pair나 구조체를 나눠 받을 수 있어요.");
    this.layout(t, line);
    if (bind.names.length !== t.fields.length) {
      throw compileError(line, `${typeName(t)}의 멤버는 ${t.fields.length}개인데 이름을 ${bind.names.length}개 썼어요`);
    }
    const infos = bind.names.map((name, i) => {
      const ft = t.fields[i].type;
      const type = { k: "ref", to: ft, size: 8, toConst: Boolean(isConst || bind.isConst) };
      const info = { name, type, slot: this.fn.slotCount++, line, isConst: false };
      this.declare(info);
      this.fn.locals.push(info);
      return { info, off: t.fields[i].off, ft };
    });
    const copy = !bind.ref;
    return (f) => {
      const p = holderOf();
      for (const { info, off, ft } of infos) {
        let target = new Ptr(p.store, p.off + off);
        if (copy) {
          // 값으로 받을 때는 복사본을 가리켜요
          const n = cells(ft);
          const st = new Store(n, info.name, ft);
          st.cells = cloneCells(ft, p.store.cells.slice(p.off + off, p.off + off + n));
          target = new Ptr(st, 0);
        }
        const st = new Store(1, info.name, info.type);
        st.cells[0] = target;
        f[info.slot] = st;
      }
    };
  }

  /** map/set의 키 순서 도우미: (f) => { keyAt, find, less } */
  keyTools(type, line) {
    const elem = type.of;
    const unit = cells(elem);
    const K = type.k === "map" ? type.key : elem;
    const ku = cells(K);
    const scalar = ku === 1 && !isStruct(K);
    const lessOf = this.defaultLess(K, line);
    const keyAt = (st, i) => (scalar ? st.cells[i * unit] : st.cells.slice(i * unit, i * unit + ku));
    return (f) => {
      const lt = lessOf(f);
      const lower = (st, key) => {
        let lo = 0;
        let hi = vecLen(st);
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (lt(keyAt(st, mid), key)) lo = mid + 1;
          else hi = mid;
        }
        return lo;
      };
      const find = (st, key) => {
        const i = lower(st, key);
        return i < vecLen(st) && !lt(key, keyAt(st, i)) ? i : -1;
      };
      return { lt, lower, find, keyAt, unit, ku, scalar };
    };
  }

  /** 키 하나를 받는 함수 (값 또는 칸 목록) */
  keyArg(type, node, line, what) {
    const K = type.k === "map" ? type.key : type.of;
    const V = this.conv(this.value(this.expr(node), line), K, line, what);
    return V.ev;
  }

  /** 정렬된 자리에 원소 하나(칸 목록)를 넣어요. 이미 있으면 넣지 않아요 (map, set) */
  insertSorted(st, tools, cellsArr, unique) {
    const k = tools.scalar ? cellsArr[0] : cellsArr.slice(0, tools.ku);
    const i = tools.lower(st, k);
    if (unique && i < vecLen(st) && !tools.lt(k, tools.keyAt(st, i))) return [i, false];
    st.cells.splice(i * tools.unit, 0, ...cellsArr);
    vecResized(st);
    return [i, true];
  }

  /** m[키]: 없으면 기본값으로 만들어 넣어요 / m.at(키): 없으면 오류 */
  mapLookup(B, keyNode, line, create) {
    const type = B.t;
    if (create && B.isConst) throw compileError(line, "const map에는 [ ]를 쓸 수 없어요", "없는 키를 넣어 버릴 수 있어서예요. m.at(키)나 m.find(키)를 써요.");
    const S = this.objRef(B, line);
    const tools = this.keyTools(type, line);
    const K = this.keyArg(type, keyNode, line, "map의 키");
    const vf = type.of.fields[1];
    const V = type.val;
    const fresh = this.needsConstruct(V) ? this.defaultCells(V, line) : (() => { const z = zerosOf(V); return () => z.slice(); })();
    const who = B.varName || "map";
    const rt = this.rt;
    const show = (k) => (typeof k === "number" || typeof k === "bigint" ? String(k) : k && k.cells ? JSON.stringify(new TextDecoder().decode(Uint8Array.from(strBytes(k)))) : "그 키");
    const lv = (f) => {
      const st = S(f);
      const tl = tools(f);
      const key = K(f);
      let i = tl.find(st, key);
      if (i < 0) {
        if (!create && rt.throwStd) rt.throwStd("out_of_range", `map::at: 키 ${show(key)}가 없어요`);
        if (!create) throw runtimeError(line, `${who}에 키 ${show(key)}가 없어요`, "at()은 없는 키면 out_of_range 예외가 나요. count(키)나 find(키)로 먼저 확인해 보세요.");
        const kc = tl.scalar ? [key] : key;
        [i] = this.insertSorted(st, tl, [...kc, ...fresh(f)], true);
      }
      void rt;
      return new Ptr(st, i * tl.unit + vf.off);
    };
    return this.withLoad({ t: V, lv, isConst: Boolean(B.isConst), varName: `${who}[…]` }, line);
  }

  /** (처음 위치, 끝 위치) 로 받은 원소들의 칸 목록을 차례대로 꺼내는 함수 */
  rangeCells(of, args, line, name) {
    const [A, Z] = args.map((a) => this.value(this.expr(a), line));
    if (!isPtr(A.t) || !isPtr(Z.t)) return null;
    const src = this.need(A.t.to, line);
    const unit = cells(src);
    const conv = sameType(src, of) ? null : this.conv({ t: src, ev: () => null }, of, line, `'${name}'의 원소`);
    if (conv && !isArith(src)) throw compileError(line, `${typeName(src)} 원소로 ${typeName(of)}를 만들 수 없어요`);
    return (f) => {
      const p = A.ev(f);
      const q = Z.ev(f);
      if (!p || !q || p.store !== q.store || q.off < p.off) throw runtimeError(line, `'${name}'를 만드는 처음과 끝 위치가 맞지 않아요`);
      const out = [];
      for (let off = p.off; off < q.off; off += unit) {
        const v = unit === 1 && !isStruct(src) ? p.store.cells[off] : p.store.cells.slice(off, off + unit);
        const c = conv ? convert(v, src, of) : cloneValue(src, v);
        out.push(unit === 1 && !isStruct(of) ? [c] : cloneCells(of, c));
      }
      return out;
    };
  }

  /** map, set, stack, queue, priority_queue 의 처음 값 */
  containerValue(type, init, line, name) {
    const of = type.of;
    let items = null;
    if (init.k === "initlist") items = init.items;
    else if (init.k === "fromRange") items = [];
    else if (init.k === "ctor") {
      if (init.args.length === 0) return () => null;
      if (init.args.length === 2) {
        // set<int> s(v.begin(), v.end())
        const range = this.rangeCells(of, init.args, line, name);
        if (range) return this.containerValue(type, { k: "fromRange", range }, line, name);
      }
      if (init.args.length === 1 && init.args[0].k === "initlist") items = init.args[0].items;
      else if (init.args.length === 1) return this.conv(this.value(this.expr(init.args[0]), line), type, line, `'${name}'의 처음 값`).ev;
      else throw compileError(line, `'${name}'의 처음 값 모양이 맞지 않아요`);
    } else return this.conv(this.value(this.expr(init), line), type, line, `'${name}'의 처음 값`).ev;
    const fromRange = init.k === "fromRange" ? init.range : null;
    const evs = fromRange ? [] : items.map((x, i) => this.elemValue(of, x, line, `${name}의 ${i + 1}번째 값`));
    const sorted = type.k === "map" || type.k === "set" || type.k === "pq";
    const tools = sorted ? (type.k === "pq" ? this.pqTools(type, line) : this.keyTools(type, line)) : null;
    return (f) => {
      const st = newVector(of, []);
      const tl = tools ? tools(f) : null;
      const all = fromRange ? fromRange(f) : evs.map((ev) => ev(f));
      for (const v of all) {
        if (!tl) st.cells.push(...v);
        else if (type.k === "pq") this.pqPush(st, tl, v);
        else this.insertSorted(st, tl, v, true);
      }
      vecResized(st);
      return st;
    };
  }

  /** priority_queue: 오름차순(greater면 내림차순)으로 두고, 맨 뒤가 top이에요 */
  pqTools(type, line) {
    const less = this.defaultLess(type.of, line);
    const unit = cells(type.of);
    const one = unit === 1 && !isStruct(type.of);
    return (f) => {
      const l = less(f);
      return { lt: type.greater ? (a, b) => l(b, a) : l, unit, one, at: (st, i) => (one ? st.cells[i] : st.cells.slice(i * unit, (i + 1) * unit)) };
    };
  }

  pqPush(st, tl, v) {
    const x = tl.one && Array.isArray(v) ? v[0] : v;
    let lo = 0;
    let hi = vecLen(st);
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tl.lt(x, tl.at(st, mid))) hi = mid;
      else lo = mid + 1;
    }
    st.cells.splice(lo * tl.unit, 0, ...v);
    vecResized(st);
  }

  /** map, set, stack, queue, priority_queue 의 함수들 */
  containerMethod(B, name, node, S) {
    const { line } = node;
    const rt = this.rt;
    const type = B.t;
    const k = type.k;
    const elem = type.of;
    const unit = cells(elem);
    const who = B.varName || type.name;
    const args = node.args;
    const want = (min, max = min) => {
      if (args.length < min || args.length > max) throw compileError(line, `${who}.${name}()에는 값 ${min === max ? min : `${min}~${max}`}개를 넣어요`);
    };
    const mutating = () => { if (B.isConst) throw compileError(line, `const인 ${who}는 ${name}()으로 바꿀 수 없어요`); };
    const notEmpty = (st, what) => {
      if (!vecLen(st)) throw runtimeError(line, `비어 있는 ${who}에서 ${what}()를 불렀어요`, `${what}() 전에 empty()로 비어 있는지 확인해 보세요.`);
    };
    const elemLv = (lv) => this.withLoad({ t: elem, lv, isConst: Boolean(B.isConst) || k === "set" || k === "pq" }, line);
    // 원소의 소멸자 (빼거나 지울 때), 복사 생성자 (넣을 때)
    const L = this.elemLife(elem, line);
    let killFn = null;
    const kill = (st, i) => {
      if (!this.hasDtor(elem)) return;
      if (!killFn) killFn = this.destroyFn(elem, line);
      killFn(new Ptr(st, i * unit));
    };
    const killAll = (st) => {
      const n = vecLen(st);
      if (k === "map" || k === "set") for (let i = n - 1; i >= 0; i--) kill(st, i);
      else for (let i = 0; i < n; i++) kill(st, i);
    };
    switch (name) {
      case "size": want(0); return { t: T.ulong, ev: (f) => BigInt(vecLen(S(f))) };
      case "empty": want(0); return { t: T.bool, ev: (f) => (vecLen(S(f)) === 0 ? 1 : 0) };
      case "clear": want(0); mutating(); return { t: T.void, ev: (f) => { const st = S(f); killAll(st); st.cells.length = 0; vecResized(st); } };
      default: break;
    }
    if (k === "stack" || k === "queue" || k === "pq") {
      const top = k === "queue" ? "front" : "top";
      switch (name) {
        case "push": case "emplace": {
          mutating();
          let item;
          if (name === "emplace" && isStruct(elem) && elem.isCppClass) {
            // emplace(값들): 그 자리에서 바로 만들어요
            const make = this.classInit(elem, { k: "ctor", args, line }, line, `${who}.emplace`);
            const zeros = zerosOf(elem);
            item = (f) => { const tmp = new Store(unit, "원소", elem); tmp.cells = zeros.slice(); if (make) make(f, new Ptr(tmp, 0)); return tmp.cells; };
          } else {
            want(1);
            const raw = this.elemValue(elem, args[0], line, `${who}.${name}의 값`);
            item = L && L.cc ? (f) => L.copyCells(raw(f)) : raw;
          }
          const tools = k === "pq" ? this.pqTools(type, line) : null;
          return { t: T.void, ev: (f) => { const v = item(f); const st = S(f); if (tools) this.pqPush(st, tools(f), v); else { st.cells.push(...v); vecResized(st); } } };
        }
        case "pop":
          want(0); mutating();
          return {
            t: T.void,
            ev: (f) => {
              const st = S(f);
              notEmpty(st, "pop");
              if (k === "queue") { kill(st, 0); st.cells.splice(0, unit); } else { kill(st, vecLen(st) - 1); st.cells.length -= unit; }
              vecResized(st);
            },
          };
        case "top": case "front": case "back": {
          if (name !== top && !(k === "queue" && name === "back")) break;
          want(0);
          const first = name === "front";
          return elemLv((f) => { const st = S(f); notEmpty(st, name); return new Ptr(st, first ? 0 : (vecLen(st) - 1) * unit); });
        }
        default: break;
      }
      const names = k === "queue" ? "push, pop, front, back, empty, size" : "push, pop, top, empty, size";
      throw compileError(line, `${type.name}에는 ${name}() 함수가 없어요`, `쓸 수 있는 것: ${names}`);
    }
    // map, set
    const tools = this.keyTools(type, line);
    switch (name) {
      case "begin": want(0); return { t: ptr(elem), ev: (f) => new Ptr(S(f), 0) };
      case "end": want(0); return { t: ptr(elem), ev: (f) => { const st = S(f); return new Ptr(st, vecLen(st) * unit); } };
      case "count": case "contains": case "find": {
        want(1);
        const K = this.keyArg(type, args[0], line, `${name}의 키`);
        return {
          t: name === "find" ? ptr(elem) : name === "count" ? T.ulong : T.bool,
          ev: (f) => {
            const st = S(f);
            const i = tools(f).find(st, K(f));
            if (name === "find") return new Ptr(st, (i < 0 ? vecLen(st) : i) * unit);
            return name === "count" ? BigInt(i < 0 ? 0 : 1) : i < 0 ? 0 : 1;
          },
        };
      }
      case "at":
        if (k !== "map") break;
        want(1);
        return this.mapLookup(B, args[0], line, false);
      case "insert": case "emplace": {
        mutating();
        let item;
        if (name === "emplace" && k === "map") {
          if (args.length < 2) want(2);
          const K = this.conv(this.value(this.expr(args[0]), line), type.key, line, "키");
          const vt = type.val;
          let V;
          if (isStruct(vt) && vt.isCppClass && !(args.length === 2 && sameType(this.expr(args[1]).t, vt))) {
            // m.emplace(키, 값을 만들 재료들): 값을 그 자리에서 만들어요
            const make = this.classInit(vt, { k: "ctor", args: args.slice(1), line }, line, "값");
            const zeros = zerosOf(vt);
            V = (f) => { const tmp = new Store(cells(vt), "값", vt); tmp.cells = zeros.slice(); if (make) make(f, new Ptr(tmp, 0)); return tmp.cells; };
          } else {
            want(2);
            V = this.elemValue(vt, args[1], line, "값");
          }
          const kOne = cells(type.key) === 1 && !isStruct(type.key);
          item = (f) => [...(kOne ? [K.ev(f)] : K.ev(f)), ...V(f)];
        } else if (name === "insert" && args.length === 2) {
          // s.insert(다른것.begin(), 다른것.end()) : 범위의 원소를 모두 넣어요
          const A = this.value(this.expr(args[0]), line);
          const Z = this.value(this.expr(args[1]), line);
          if (!isPtr(A.t) || !isPtr(Z.t)) throw compileError(line, `${who}.insert(처음, 끝)에는 위치(반복자) 두 개를 넣어요`);
          return {
            t: T.void,
            ev: (f) => {
              const st = S(f);
              const a = A.ev(f);
              const z = Z.ev(f);
              if (!a || !z || a.store !== z.store || z.off < a.off) throw runtimeError(line, `${who}.insert(): 넣을 범위의 처음과 끝이 맞지 않아요`);
              const src = a.store.cells.slice(a.off, z.off);
              for (let j = 0; j < src.length; j += unit) this.insertSorted(st, tools(f), cloneCells(elem, src.slice(j, j + unit)), true);
            },
          };
        } else {
          want(1);
          item = this.elemValue(elem, args[0], line, `${who}.${name}의 값`);
        }
        return {
          t: T.bool,
          ev: (f) => {
            const st = S(f);
            const v = item(f);
            const added = this.insertSorted(st, tools(f), v, true)[1];
            if (!added && this.hasDtor(elem)) {
              // 같은 키가 이미 있으면 새로 만든 것은 버려요 (소멸자)
              const tmp = new Store(unit, "버린 원소", elem);
              tmp.cells = v;
              kill(tmp, 0);
            }
            return added ? 1 : 0;
          },
        };
      }
      case "erase": {
        want(1); mutating();
        const A = this.value(this.expr(args[0]), line);
        if (isPtr(A.t) && sameType(A.t.to, elem)) {
          return {
            t: ptr(elem),
            ev: (f) => {
              const st = S(f);
              const p = A.ev(f);
              if (!p || p.store !== st || p.off >= st.cells.length) throw runtimeError(line, `${who}.erase()에 잘못된 위치를 넣었어요`, "end()는 지울 수 없어요. find로 찾은 위치가 end()가 아닌지 확인해 보세요.");
              kill(st, p.off / unit);
              st.cells.splice(p.off, unit);
              vecResized(st);
              return new Ptr(st, p.off);
            },
          };
        }
        const K = this.conv(A, type.k === "map" ? type.key : elem, line, "erase의 키").ev;
        return {
          t: T.ulong,
          ev: (f) => {
            const st = S(f);
            const i = tools(f).find(st, K(f));
            if (i < 0) return 0n;
            kill(st, i);
            st.cells.splice(i * unit, unit);
            vecResized(st);
            return 1n;
          },
        };
      }
      default: break;
    }
    throw compileError(line, `${type.name}에는 ${name}() 함수가 없어요`,
      `쓸 수 있는 것: ${k === "map" ? "[키], at, " : ""}insert, ${k === "map" ? "emplace, " : ""}find, count, contains, erase, size, empty, clear, begin, end`);
  }

  // ---------- C++ 2단계: std::string, std::vector ----------
  /** 비어 있는(null) string/vector를 처음 쓸 때 만들어요 */
  freshObj(type) {
    return type.k === "string" ? newString([]) : newVector(type.of);
  }

  /** 식이 가리키는 string/vector 물건(Store)을 꺼내는 함수. 변수면 복사하지 않고 그 자리의 것을 써요. */
  objRef(E, line) {
    const rt = this.rt;
    const type = E.t;
    if (E.lv) {
      const lv = E.lv;
      return (f) => {
        const p = lv(f);
        rt.check(p, line, false);
        let st = p.store.cells[p.off];
        if (st == null) {
          st = this.freshObj(type);
          p.store.cells[p.off] = st;
        }
        return st;
      };
    }
    const ev = E.ev;
    return (f) => ev(f) || this.freshObj(type);
  }

  /** string에 이어 붙일 수 있는 값(string, 문자열, 글자)의 바이트들을 꺼내는 함수. 안 되면 null */
  bytesOf(V, line, what) {
    const rt = this.rt;
    if (V.t.k === "string") { const ev = V.ev; return (f) => strBytes(ev(f)); }
    if (isPtr(V.t) && isCharLike(V.t.to)) {
      const ev = V.ev;
      return (f) => {
        const p = ev(f);
        if (p === null) throw runtimeError(line, `NULL 문자열을 string에 쓰려고 했어요`);
        return rt.readCString(p, line);
      };
    }
    if (isInt(V.t) && V.t.bits === 8 && !V.t.isBool) { const ev = V.ev; return (f) => [ev(f) & 255]; }
    if (what === null) return null;
    throw compileError(line, `${friendlyType(V.t)}는 string에 ${what}할 수 없어요`,
      isArith(V.t) ? "숫자를 글자로 바꾸려면 to_string(x)를 써요." : "string, \"문자열\", 'c' 글자만 쓸 수 있어요.");
  }

  /** E를 string/vector로 바꿔요 */
  convObj(E, to, line, what) {
    const rt = this.rt;
    if (to.k === "string") {
      if (isPtr(E.t) && isCharLike(E.t.to)) {
        const ev = E.ev;
        return {
          t: to,
          ev: (f) => {
            const p = ev(f);
            if (p === null) throw runtimeError(line, "NULL 문자열로 string을 만들려고 했어요");
            return newString(rt.readCString(p, line));
          },
        };
      }
      throw compileError(line, `${what}에 ${friendlyType(E.t)}를 넣을 수 없어요`, isArith(E.t) ? "숫자를 글자로 바꾸려면 to_string(x)를 써요." : "string이 필요해요.");
    }
    if (E.t.k === "string" && isPtr(to) && isCharLike(to.to)) {
      throw compileError(line, `string을 ${typeName(to)}로 바로 쓸 수 없어요`, "s.c_str() 처럼 c_str()을 붙이면 char * 문자열이 돼요.");
    }
    if (to.k === "vector" && E.t.k === "vector") {
      throw compileError(line, `${typeName(E.t)}를 ${typeName(to)}에 넣을 수 없어요`, "원소의 타입이 같아야 해요.");
    }
    throw compileError(line, `${what}의 타입이 맞지 않아요`, `${typeName(to)}가 필요한데 ${friendlyType(E.t)}를 넣었어요.`);
  }

  /** vector의 원소 하나를 만드는 함수: 원소 칸들의 목록을 돌려줘요 */
  elemValue(of, node, line, what) {
    const unit = cells(of);
    if (isStruct(of) && of.isCppClass && node && node.k === "initlist") {
      const c = this.classInit(of, node, line, what);
      const zeros = zerosOf(of);
      return (f) => { const st = new Store(unit, what, of); st.cells = zeros.slice(); if (c) c(f, new Ptr(st, 0)); return st.cells; };
    }
    if (node && node.k === "initlist" && isStruct(of)) {
      const init = this.initializer(of, node, line, what);
      const empty = zerosOf(of);
      return (f) => { const st = new Store(unit, what, of); st.cells = empty.slice(); init(f, st); return st.cells; };
    }
    if (isObj(of)) { const ev = this.objectValue(of, node, line, what); return (f) => [ev(f)]; }
    if (node && node.k === "initlist") {
      if (node.items.length !== 1) throw compileError(line, `${what}에는 값 하나를 넣어요`);
      node = node.items[0];
    }
    const V = this.conv(this.value(this.expr(node), line), of, line, what);
    const ev = V.ev;
    return unit === 1 && !isStruct(of) ? (f) => [ev(f)] : (f) => ev(f).slice();
  }

  /** string/vector의 처음 값: = 값, (괄호 값들), {목록} */
  objectValue(type, init, line, name) {
    const what = `'${name}'의 처음 값`;
    if (!init) return () => null;
    const rt = this.rt;
    if (type.k === "string") {
      let args = null;
      if (init.k === "ctor") args = init.args;
      else if (init.k === "initlist") args = init.items;
      if (!args) return this.conv(this.value(this.expr(init), line), type, line, what).ev;
      if (args.length === 0) return () => null;
      if (args.length === 1) return this.conv(this.value(this.expr(args[0]), line), type, line, what).ev;
      if (args.length === 2 && init.k === "ctor") {
        // string(3, 'x') → "xxx"
        const N = this.conv(this.value(this.expr(args[0]), line), T.long, line, what);
        const C = this.conv(this.value(this.expr(args[1]), line), T.char, line, what);
        return (f) => {
          const n = Number(N.ev(f));
          if (n < 0 || n > 10_000_000) throw runtimeError(line, `string(${n}, …)은 만들 수 없어요`);
          return newString(new Array(n).fill(C.ev(f) & 255));
        };
      }
      throw compileError(line, `${what}의 모양이 맞지 않아요`, "예: string s = \"안녕\"; string s(3, 'x');");
    }
    if (type.k !== "vector") return this.containerValue(type, init, line, name);
    // vector
    const of = type.of;
    const unit = cells(of);
    const L = this.elemLife(of, line);
    const fromList = (items) => {
      const evs = items.map((x, i) => this.elemValue(of, x, line, `${name}[${i}]`));
      // { a, b }: 목록의 값을 원소로 복사해요 (복사 생성자)
      if (L && L.cc) return (f) => { const vals = evs.map((ev) => ev(f)); const out = []; for (const v of vals) out.push(...L.copyCells(v)); return newVector(of, out); };
      return (f) => { const out = []; for (const ev of evs) out.push(...ev(f)); return newVector(of, out); };
    };
    if (init.k === "initlist") return fromList(init.items);
    if (init.k !== "ctor") return this.conv(this.value(this.expr(init), line), type, line, what).ev;
    const args = init.args;
    if (args.length === 0) return () => null;
    if (args.length === 1 && args[0].k === "initlist") return fromList(args[0].items);
    const first = args.length <= 2 ? this.value(this.expr(args[0]), line) : null;
    if (args.length === 1 && first.t.k === "vector") return this.conv(first, type, line, what).ev;
    if (args.length === 2 && isPtr(first.t)) {
      // vector<int> v(a, a + n), vector<int> w(v.begin(), v.end())
      const range = this.rangeCells(of, args, line, name);
      return (f) => newVector(of, range(f).flat());
    }
    if (first && isInt(first.t)) {
      // vector<int> v(5); vector<int> v(5, 1);
      const N = this.conv(first, T.long, line, what);
      const zeros = zerosOf(of);
      const item = args[1] ? this.elemValue(of, args[1], line, `${name}의 원소`) : this.needsConstruct(of) ? this.defaultCells(of, line) : null;
      const eachFresh = !args[1] && item; // vector<T> v(3): 기본 생성자를 원소마다 불러요
      return (f) => {
        const n = Number(N.ev(f));
        if (n < 0 || n * unit > 10_000_000) throw runtimeError(line, `vector를 ${n}칸으로 만들 수 없어요`, "개수가 음수이거나 너무 커요.");
        const out = new Array(n * unit);
        if (item) {
          const v = eachFresh ? null : item(f);
          for (let i = 0; i < n; i++) {
            const copy = eachFresh ? item(f) : L && L.cc ? L.copyCells(v) : cloneCells(arr(of, 1), v);
            for (let k = 0; k < unit; k++) out[i * unit + k] = copy[k];
          }
        } else for (let i = 0; i < n * unit; i++) out[i] = zeros[i % unit];
        return newVector(of, out);
      };
    }
    void rt;
    throw compileError(line, `${what}의 모양이 맞지 않아요`, "예: vector<int> v(5); vector<int> v(5, 0); vector<int> v = {1, 2, 3};");
  }

  /** s[i], v[i]: 범위를 벗어나면 친절하게 알려 줘요 */
  objIndex(B, iNode, line, checked) {
    const rt = this.rt;
    const I = this.value(this.expr(iNode), line);
    if (!isInt(I.t)) throw compileError(line, "[ ] 안의 번호는 정수여야 해요");
    const S = this.objRef(B, line);
    const isStr = B.t.k === "string";
    const elem = isStr ? T.char : B.t.of;
    const unit = cells(elem);
    const who = B.varName || (isStr ? "string" : "vector");
    const iev = I.ev;
    const lv = (f) => {
      const st = S(f);
      const i = Number(iev(f));
      const n = isStr ? strLen(st) : vecLen(st);
      if (!(i >= 0 && i < n)) {
        if (checked && rt.throwStd) rt.throwStd("out_of_range", `${isStr ? "basic_string" : "vector"}::at: 번호 ${i}는 크기 ${n}보다 작아야 해요`);
        throw runtimeError(line, `${who}${checked ? ".at" : ""}[${i}]: ${isStr ? "글자" : "원소"}가 ${n}개라서 [0]~[${n - 1}]만 쓸 수 있어요`,
          n === 0 ? `${who}가 비어 있어요. ${isStr ? "글자를 먼저 넣어 주세요." : "push_back으로 먼저 원소를 넣어 주세요."}` : "번호가 0부터 (크기 - 1)까지인지 확인해 보세요.");
      }
      return new Ptr(st, i * unit);
    };
    return this.withLoad({ t: elem, lv, isConst: Boolean(B.isConst), varName: `${who}[…]` }, line);
  }

  /** s.size(), v.push_back(x) 같은 함수 */
  objMethod(B, name, node) {
    const { line } = node;
    const rt = this.rt;
    const type = B.t;
    const isStr = type.k === "string";
    const who = B.varName || (isStr ? "string" : "vector");
    const S = this.objRef(B, line);
    const args = node.args;
    if (!isStr && type.k !== "vector") return this.containerMethod(B, name, node, S);
    const want = (min, max = min) => {
      if (args.length < min || args.length > max) {
        throw compileError(line, `${who}.${name}()에는 값 ${min === max ? min : `${min}~${max}`}개를 넣어요 (${args.length}개를 넣었어요)`);
      }
    };
    const mutating = () => {
      if (B.isConst) throw compileError(line, `const인 ${who}는 ${name}()으로 바꿀 수 없어요`);
    };
    const num = (i) => this.conv(this.value(this.expr(args[i]), line), T.long, line, `${name}의 ${i + 1}번째 값`).ev;
    const len = (st) => (isStr ? strLen(st) : vecLen(st));
    const empty = (st, what) => {
      if (len(st) === 0) throw runtimeError(line, `비어 있는 ${who}에서 ${what}()을 불렀어요`, `${what}() 전에 ${isStr ? "글자가" : "원소가"} 있는지 empty()로 확인해 보세요.`);
    };
    const elem = isStr ? T.char : type.of;
    const unit = cells(elem);
    const ptrTo = (st, i) => new Ptr(st, i * unit);
    const elemLv = (lv) => this.withLoad({ t: elem, lv, isConst: Boolean(B.isConst) }, line);
    // vector의 용량(capacity)과 원소의 일생: 진짜 C++(g++)처럼 꽉 차면 두 배로 늘리면서 원소를 옮겨요
    const L = isStr ? null : this.elemLife(elem, line);
    const capOf = (st) => (st.cap ?? vecLen(st));
    const relocate = (st, newCap) => {
      if (L) {
        const n = vecLen(st);
        const moved = [];
        for (let i = 0; i < n; i++) moved.push(...L.copy(ptrTo(st, i)));
        for (let i = 0; i < n; i++) L.destroy(ptrTo(st, i));
        st.cells = moved;
      }
      st.cap = newCap;
    };
    const growFor = (st, add) => {
      const n = vecLen(st);
      if (n + add <= capOf(st)) return null;
      return n + Math.max(n, add);
    };
    const destroyRange = (st, from, to) => { if (L) for (let i = from; i < to; i++) L.destroy(ptrTo(st, i)); };
    switch (name) {
      case "size": case "length":
        if (name === "length" && !isStr) break;
        want(0);
        return { t: T.ulong, ev: (f) => BigInt(len(S(f))) };
      case "empty": want(0); return { t: T.bool, ev: (f) => (len(S(f)) === 0 ? 1 : 0) };
      case "clear":
        want(0); mutating();
        return { t: T.void, ev: (f) => { const st = S(f); if (isStr) setStr(st, []); else { st.cap = capOf(st); destroyRange(st, 0, vecLen(st)); st.cells.length = 0; vecResized(st); } } };
      case "capacity":
        if (isStr) break;
        want(0);
        return { t: T.ulong, ev: (f) => BigInt(capOf(S(f))) };
      case "begin": want(0); return { t: ptr(elem), ev: (f) => ptrTo(S(f), 0) };
      case "end": want(0); return { t: ptr(elem), ev: (f) => { const st = S(f); return ptrTo(st, len(st)); } };
      case "front": want(0); return elemLv((f) => { const st = S(f); empty(st, "front"); return ptrTo(st, 0); });
      case "back": want(0); return elemLv((f) => { const st = S(f); empty(st, "back"); return ptrTo(st, len(st) - 1); });
      case "at": want(1); return this.objIndex(B, args[0], line, true);
      case "pop_back":
        want(0); mutating();
        return { t: T.void, ev: (f) => { const st = S(f); empty(st, "pop_back"); if (isStr) setStr(st, strBytes(st).slice(0, -1)); else { st.cap = capOf(st); destroyRange(st, vecLen(st) - 1, vecLen(st)); st.cells.length -= unit; vecResized(st); } } };
      case "data": case "c_str":
        if (name === "c_str" && !isStr) break;
        want(0);
        return { t: isStr ? Object.assign(ptr(T.char), { toConst: true }) : ptr(elem), ev: (f) => new Ptr(S(f), 0) };
      case "push_back": case "emplace_back": {
        if (name === "emplace_back" && !isStr && isStruct(elem) && elem.isCppClass) {
          // emplace_back(값들): 원소를 그 자리에서 바로 만들어요 (복사하지 않아요)
          mutating();
          const make = this.classInit(elem, { k: "ctor", args, line }, line, `${who}.emplace_back`);
          const zeros = zerosOf(elem);
          return {
            t: T.void,
            ev: (f) => {
              const st = S(f);
              const tmp = new Store(unit, "원소", elem);
              tmp.cells = zeros.slice();
              if (make) make(f, new Ptr(tmp, 0));
              const cap = growFor(st, 1);
              if (cap !== null) relocate(st, cap);
              for (const x of tmp.cells) st.cells.push(x);
              vecResized(st);
            },
          };
        }
        want(1); mutating();
        if (isStr) {
          const C = this.conv(this.value(this.expr(args[0]), line), T.char, line, "push_back의 값");
          return { t: T.void, ev: (f) => { const st = S(f); const c = C.ev(f); st.cells.splice(st.cells.length - 1, 0, c); st.type = arr(T.char, st.cells.length); } };
        }
        const item = this.elemValue(elem, args[0], line, `${who}.push_back의 값`);
        return {
          t: T.void,
          ev: (f) => {
            let v = item(f);
            const st = S(f);
            if (st.cells.length + v.length > 10_000_000) throw runtimeError(line, `${who}가 너무 커졌어요`, "끝없이 push_back 하고 있지 않은지 확인해 보세요.");
            if (L && L.cc) v = L.copyCells(v); // 넣는 값을 복사 생성자로 복사해요 (새 원소를 먼저 만들고, 그다음 옛 원소를 옮겨요)
            const cap = growFor(st, 1);
            if (cap !== null) relocate(st, cap);
            for (const x of v) st.cells.push(x);
            vecResized(st);
          },
        };
      }
      case "reserve": case "shrink_to_fit": {
        if (isStr) {
          want(name === "reserve" ? 1 : 0, name === "reserve" ? 1 : 0);
          const N = name === "reserve" ? num(0) : null;
          return { t: T.void, ev: (f) => { if (N) N(f); } };
        }
        // 미리 자리 잡기: 용량이 바뀌면 원소를 새 자리로 옮겨요
        want(name === "reserve" ? 1 : 0, name === "reserve" ? 1 : 0); mutating();
        const N = name === "reserve" ? num(0) : null;
        return {
          t: T.void,
          ev: (f) => {
            const st = S(f);
            if (N) {
              const n = Number(N(f));
              if (n > 10_000_000) throw runtimeError(line, `vector.reserve(${n})는 너무 커요`);
              if (n > capOf(st)) relocate(st, n);
            } else if (capOf(st) > vecLen(st)) relocate(st, vecLen(st));
          },
        };
      }
      case "resize": {
        want(1, 2); mutating();
        const N = num(0);
        if (isStr) {
          const C = args[1] ? this.conv(this.value(this.expr(args[1]), line), T.char, line, "resize의 값").ev : () => 0;
          return { t: T.void, ev: (f) => { const st = S(f); const n = Number(N(f)); const b = strBytes(st); while (b.length < n) b.push(C(f) & 255); setStr(st, b.slice(0, n)); } };
        }
        const item = args[1] ? this.elemValue(elem, args[1], line, "resize의 값") : null;
        const zeros = zerosOf(elem);
        const fresh = !item && this.needsConstruct(elem) ? this.defaultCells(elem, line) : null;
        return {
          t: T.void,
          ev: (f) => {
            const st = S(f);
            const n = Number(N(f));
            if (n < 0 || n * unit > 10_000_000) throw runtimeError(line, `vector를 ${n}칸으로 바꿀 수 없어요`);
            const len = vecLen(st);
            if (n < len) {
              st.cap = capOf(st);
              destroyRange(st, n, len);
              st.cells.length = n * unit;
            } else if (n > len) {
              const v = item ? item(f) : null;
              // 새 원소를 먼저 만들고 (기본 생성자 또는 값의 복사본), 자리가 모자라면 옛 원소를 옮겨요
              const added = [];
              for (let i = len; i < n; i++) {
                if (fresh) added.push(...fresh(f));
                else if (v && L && L.cc) added.push(...L.copyCells(v));
                else added.push(...cloneCells(arr(elem, 1), v || zeros));
              }
              const cap = growFor(st, n - len);
              if (cap !== null) relocate(st, cap);
              for (const x of added) st.cells.push(x);
            }
            vecResized(st);
          },
        };
      }
      default: break;
    }
    if (isStr) return this.strMethod(B, name, node, S, want, mutating);
    return this.vecMethod(B, name, node, S, want, mutating);
  }

  strMethod(B, name, node, S, want, mutating) {
    const { line } = node;
    const args = node.args;
    const who = B.varName || "string";
    const num = (i, dflt) => (args[i] ? this.conv(this.value(this.expr(args[i]), line), T.ulong, line, `${name}의 ${i + 1}번째 값`).ev : () => dflt);
    const text = (i) => this.bytesOf(this.value(this.expr(args[i]), line), line, "쓸");
    const pos = (st, p, what) => {
      const n = strLen(st);
      const i = p >= NPOS ? Infinity : Number(p);
      if (i > n) throw runtimeError(line, `${who}.${what}(): 위치 ${i}는 문자열 길이(${n})보다 커요`, "진짜 C++에서는 out_of_range 예외가 나요.");
      return i;
    };
    const count = (p) => (p >= NPOS ? Infinity : Number(p));
    const find = (hay, needle, from, back) => {
      const n = hay.length;
      const m = needle.length;
      if (back) {
        for (let i = Math.min(from, n - m); i >= 0; i--) if (needle.every((b, k) => hay[i + k] === b)) return i;
        return -1;
      }
      for (let i = from; i + m <= n; i++) if (needle.every((b, k) => hay[i + k] === b)) return i;
      return -1;
    };
    switch (name) {
      case "substr": {
        want(0, 2);
        const P = num(0, 0n);
        const N = num(1, NPOS);
        return { t: STRING_T, ev: (f) => { const st = S(f); const i = pos(st, P(f), "substr"); return newString(strBytes(st).slice(i, i + count(N(f)))); } };
      }
      case "find": case "rfind": {
        want(1, 2);
        const X = text(0);
        const back = name === "rfind";
        const P = num(1, back ? NPOS : 0n);
        return {
          t: T.ulong,
          ev: (f) => {
            const hay = strBytes(S(f));
            const from = count(P(f));
            const i = find(hay, X(f), back ? Math.min(from, hay.length) : from, back);
            return i < 0 ? NPOS : BigInt(i);
          },
        };
      }
      case "find_first_of": case "find_first_not_of": case "find_last_of": case "find_last_not_of": {
        // 넣은 글자들 중 하나(또는 아닌 것)가 처음/마지막으로 나오는 위치
        want(1, 2);
        const X = text(0);
        const back = name.startsWith("find_last");
        const not = name.endsWith("not_of");
        const P = num(1, back ? NPOS : 0n);
        return {
          t: T.ulong,
          ev: (f) => {
            const hay = strBytes(S(f));
            const set = new Set(X(f));
            const from = count(P(f));
            const hit = (c) => set.has(c) !== not;
            if (back) {
              for (let i = Math.min(from, hay.length - 1); i >= 0; i--) if (hit(hay[i])) return BigInt(i);
            } else {
              for (let i = from; i < hay.length; i++) if (hit(hay[i])) return BigInt(i);
            }
            return NPOS;
          },
        };
      }
      case "append": {
        want(1); mutating();
        const X = text(0);
        return { t: T.void, ev: (f) => { const st = S(f); setStr(st, strBytes(st).concat(X(f))); } };
      }
      case "insert": {
        want(2); mutating();
        const P = num(0, 0n);
        const X = text(1);
        return { t: T.void, ev: (f) => { const st = S(f); const i = pos(st, P(f), "insert"); const b = strBytes(st); b.splice(i, 0, ...X(f)); setStr(st, b); } };
      }
      case "erase": {
        want(0, 2); mutating();
        const P = num(0, 0n);
        const N = num(1, NPOS);
        return { t: T.void, ev: (f) => { const st = S(f); const i = pos(st, P(f), "erase"); const b = strBytes(st); b.splice(i, Math.min(count(N(f)), b.length - i)); setStr(st, b); } };
      }
      case "replace": {
        want(3); mutating();
        const P = num(0, 0n);
        const N = num(1, NPOS);
        const X = text(2);
        return { t: T.void, ev: (f) => { const st = S(f); const i = pos(st, P(f), "replace"); const b = strBytes(st); b.splice(i, Math.min(count(N(f)), b.length - i), ...X(f)); setStr(st, b); } };
      }
      case "compare": {
        want(1);
        const X = text(0);
        return { t: T.int, ev: (f) => { const c = strCompare(S(f), newString(X(f))); return c < 0 ? -1 : c > 0 ? 1 : 0; } };
      }
      default:
        throw compileError(line, `string에는 ${name}() 함수가 없어요`,
          "쓸 수 있는 것: size, length, empty, push_back, pop_back, append, substr, find, rfind, find_first_of, find_first_not_of, find_last_of, find_last_not_of, insert, erase, replace, compare, c_str, at, front, back, clear, resize, begin, end");
    }
  }

  vecMethod(B, name, node, S, want, mutating) {
    const { line } = node;
    const rt = this.rt;
    const args = node.args;
    const elem = B.t.of;
    const unit = cells(elem);
    const who = B.varName || "vector";
    const iter = (i) => {
      const P = this.value(this.expr(args[i]), line);
      if (!isPtr(P.t)) throw compileError(line, `${name}의 ${i + 1}번째 값은 위치(반복자)예요`, `예: ${who}.${name}(${who}.begin() + 2, …)`);
      return P.ev;
    };
    const L = this.elemLife(elem, line);
    const indexOf = (st, p, allowEnd) => {
      if (p === null || p.store !== st) throw runtimeError(line, `${who}.${name}()에 다른 곳의 위치를 넣었어요`, `${who}.begin() + 번호 처럼 같은 vector의 위치를 넣어요.`);
      const i = p.off / unit;
      const n = vecLen(st);
      if (i < 0 || i > n || (!allowEnd && i === n)) throw runtimeError(line, `${who}.${name}(): 위치가 범위를 벗어났어요`);
      return i;
    };
    switch (name) {
      case "push_front": case "pop_front": {
        if (!B.t.deque) break;
        mutating();
        if (name === "pop_front") {
          want(0);
          return { t: T.void, ev: (f) => { const st = S(f); if (!vecLen(st)) throw runtimeError(line, `비어 있는 ${who}에서 pop_front()를 불렀어요`); st.cells.splice(0, unit); vecResized(st); } };
        }
        want(1);
        const item = this.elemValue(elem, args[0], line, `${who}.push_front의 값`);
        return { t: T.void, ev: (f) => { const st = S(f); st.cells.unshift(...item(f)); vecResized(st); } };
      }
      case "insert": {
        if (args.length === 3) {
          // v.insert(위치, 다른것.begin(), 다른것.end()) : 범위를 통째로 끼워 넣어요
          mutating();
          const It = iter(0);
          const A = iter(1);
          const Z = iter(2);
          const L = this.elemLife(elem, line);
          return {
            t: ptr(elem),
            ev: (f) => {
              const st = S(f);
              const i = indexOf(st, It(f), true);
              const a = A(f);
              const z = Z(f);
              if (!a || !z || a.store !== z.store || z.off < a.off) throw runtimeError(line, `${who}.insert(): 넣을 범위의 처음과 끝이 맞지 않아요`, "같은 것의 begin()과 end()처럼 넣어요.");
              const k = (z.off - a.off) / unit;
              let v = [];
              for (let j = 0; j < k; j++) {
                const p = new Ptr(a.store, a.off + j * unit);
                v.push(...(L && L.cc ? L.copy(p) : cloneCells(elem, a.store.cells.slice(p.off, p.off + unit))));
              }
              const n = vecLen(st);
              const cap = st.cap ?? n;
              if (n + k > cap && !B.t.deque) {
                if (L) {
                  const moved = [];
                  for (let q = 0; q < n; q++) moved.push(...L.copy(new Ptr(st, q * unit)));
                  for (let q = 0; q < n; q++) L.destroy(new Ptr(st, q * unit));
                  st.cells = moved;
                }
                st.cap = n + Math.max(n, k);
              }
              st.cells.splice(i * unit, 0, ...v);
              vecResized(st);
              return new Ptr(st, i * unit);
            },
          };
        }
        want(2); mutating();
        const It = iter(0);
        const item = this.elemValue(elem, args[1], line, `${who}.insert의 값`);
        const L = this.elemLife(elem, line);
        return {
          t: ptr(elem),
          ev: (f) => {
            const st = S(f);
            const i = indexOf(st, It(f), true);
            let v = item(f);
            if (L && L.cc) v = L.copyCells(v);
            const n = vecLen(st);
            const cap = st.cap ?? n;
            if (n + 1 > cap && !B.t.deque) {
              // 자리가 모자라면 새 자리로 옮겨요 (g++처럼 두 배)
              if (L) {
                const moved = [];
                for (let k = 0; k < n; k++) moved.push(...L.copy(new Ptr(st, k * unit)));
                for (let k = 0; k < n; k++) L.destroy(new Ptr(st, k * unit));
                st.cells = moved;
              }
              st.cap = n + Math.max(n, 1);
            }
            st.cells.splice(i * unit, 0, ...v);
            vecResized(st);
            return new Ptr(st, i * unit);
          },
        };
      }
      case "erase": {
        want(1, 2); mutating();
        const A = iter(0);
        const Z = args[1] ? iter(1) : null;
        return {
          t: ptr(elem),
          ev: (f) => {
            const st = S(f);
            const i = indexOf(st, A(f), false);
            const j = Z ? indexOf(st, Z(f), true) : i + 1;
            if (j < i) throw runtimeError(line, `${who}.erase(처음, 끝)의 순서가 바뀌었어요`);
            if (L) {
              // 뒤의 원소를 앞으로 당겨 쓰고(대입), 맨 뒤에 남은 칸들의 소멸자를 불러요
              const n = vecLen(st);
              st.cap = st.cap ?? n;
              for (let k = n - (j - i); k < n; k++) L.destroy(new Ptr(st, k * unit));
            }
            st.cells.splice(i * unit, (j - i) * unit);
            vecResized(st);
            return new Ptr(st, i * unit);
          },
        };
      }
      default:
        void rt;
        throw compileError(line, `vector에는 ${name}() 함수가 없어요`,
          "쓸 수 있는 것: size, empty, push_back, pop_back, front, back, at, clear, resize, reserve, insert, erase, begin, end, data");
    }
  }

  /** string + string, s == "abc", v1 == v2 */
  objBinary(op, L, R, line) {
    const boolT = T.bool;
    if (L.t.k === "string" || R.t.k === "string") {
      const A = this.bytesOf(L, line, null);
      const B = this.bytesOf(R, line, null);
      if (op === "+") {
        if (!A || !B || (L.t.k !== "string" && R.t.k !== "string")) {
          const other = A ? R : L;
          throw compileError(line, `string에 ${friendlyType(other.t)}를 + 할 수 없어요`, isArith(other.t) ? "숫자를 붙이려면 to_string(x)를 써요." : "string, \"문자열\", 'c' 글자만 붙일 수 있어요.");
        }
        return { t: STRING_T, ev: (f) => newString(A(f).concat(B(f))) };
      }
      if (op in COMPARE) {
        const isText = (V) => V.t.k === "string" || (isPtr(V.t) && isCharLike(V.t.to));
        if (!isText(L) || !isText(R)) throw compileError(line, `string과 ${friendlyType(L.t.k === "string" ? R.t : L.t)}는 ${op}로 비교할 수 없어요`);
        const cmp = COMPARE[op];
        return { t: boolT, ev: (f) => { const x = A(f); const y = B(f); const n = Math.min(x.length, y.length); let c = 0; for (let i = 0; i < n && c === 0; i++) c = x[i] - y[i]; if (c === 0) c = x.length - y.length; return cmp(c, 0); } };
      }
      throw compileError(line, `string에는 '${op}' 계산을 쓸 수 없어요`);
    }
    if (L.t.k === "vector" && R.t.k === "vector" && (op === "==" || op === "!=") && sameType(L.t, R.t) && isScalar(L.t.of)) {
      const eq = (a, b) => vecLen(a) === vecLen(b) && (a ? a.cells : []).every((x, i) => x === b.cells[i]);
      return { t: boolT, ev: (f) => ((eq(L.ev(f), R.ev(f)) ? 1 : 0) ^ (op === "!=" ? 1 : 0)) };
    }
    throw compileError(line, `${friendlyType(L.t)}와 ${friendlyType(R.t)}로는 '${op}' 계산을 할 수 없어요`);
  }

  /** getline(cin, s), to_string(x), stoi(s) … */
  stdStrFunc(name, node) {
    const { line } = node;
    const rt = this.rt;
    const args = node.args;
    if (name === "getline") {
      if (args.length < 2 || args.length > 3) throw compileError(line, "getline에는 (cin, 문자열변수) 를 넣어요", "예: getline(cin, line);");
      const In = this.value(this.expr(args[0]), line);
      if (In.t.k !== "stream" || In.t.dir !== "in") throw compileError(line, "getline의 첫 번째 값은 cin이에요", "예: getline(cin, line);");
      const Sx = this.expr(args[1]);
      if (Sx.t.k !== "string" || !Sx.lv) throw compileError(line, "getline의 두 번째 값은 string 변수예요", "char 배열이라면 cin.getline 대신 string을 써 보세요.");
      if (Sx.isConst) throw compileError(line, "const string에는 getline으로 읽을 수 없어요");
      const D = args[2] ? this.conv(this.value(this.expr(args[2]), line), T.char, line, "getline의 끝 글자").ev : () => 10;
      const S = this.objRef(Sx, line);
      return {
        t: In.t,
        ev: (f) => {
          const s = In.ev(f);
          const bytes = streamGetLine(rt, D(f) & 255, line);
          if (bytes) setStr(S(f), bytes);
          return s;
        },
      };
    }
    if (args.length !== 1) throw compileError(line, `${name}에는 값 하나를 넣어요`);
    const V = this.value(this.expr(args[0]), line);
    if (name === "to_string") {
      if (!isArith(V.t)) throw compileError(line, `to_string에는 숫자를 넣어요 (${friendlyType(V.t)}를 넣었어요)`);
      const t = V.t;
      return { t: STRING_T, ev: (f) => newString(toStringBytes(t, V.ev(f))) };
    }
    const B = this.bytesOf(V, line, null);
    if (!B || V.t.bits === 8) throw compileError(line, `${name}에는 string을 넣어요`, `예: ${name}("42")`);
    const kind = name === "stod" || name === "stof" ? "float" : "int";
    const ret = { stoi: T.int, stol: T.long, stoll: T.llong, stod: T.double, stof: T.float }[name];
    return {
      t: ret,
      ev: (f) => {
        let v;
        try {
          v = parseNumber(B(f), kind, name, line);
        } catch (e) {
          if (e instanceof CError && rt.throwStd) rt.throwStd("invalid_argument", name);
          throw e;
        }
        if (kind === "float") return ret.bits === 32 ? Math.fround(v) : v;
        if (ret === T.int && (v > 2147483647n || v < -2147483648n)) throw runtimeError(line, `${name}: 숫자가 int에 담기에는 너무 커요`, "진짜 C++에서는 out_of_range 예외가 나요. stoll을 써 보세요.");
        return convert(v, T.llong, ret);
      },
    };
  }

  /** cout << 값 / cin >> 변수 */
  streamOp(node, L) {
    const { op, line } = node;
    const rt = this.rt;
    const name = L.varName || (L.t.dir === "out" ? "cout" : "cin");
    if (L.t.dir === "out") {
      if (op !== "<<") throw compileError(line, `${name}에는 << 를 써요`, `예: ${name} << x;  (읽을 때는 cin >> x;)`);
      const R = this.value(this.expr(node.r), line);
      const t = R.t;
      if (isStruct(t)) {
        const U = this.userOp("<<", [L, R], [node.l, node.r], line);
        if (U) return U;
        throw compileError(line, `구조체(${typeName(t)})는 cout으로 바로 출력할 수 없어요`, `멤버를 하나씩 출력하거나, ostream &operator<<(ostream &os, const ${typeName(t)} &p) { … return os; } 를 만들어요.`);
      }
      if (t.k === "stream") throw compileError(line, `${name} << 뒤에 스트림이 또 왔어요`, "예: cout << a << b;");
      if (isObj(t) && t.k !== "string") throw compileError(line, `${t.name}는 cout으로 한 번에 출력할 수 없어요`, "for (auto &x : v) cout << x << ' '; 처럼 하나씩 출력해요.");
      if (!isArith(t) && !isPtr(t) && t.k !== "manip" && t.k !== "string") throw compileError(line, `${friendlyType(t)}는 cout으로 출력할 수 없어요`);
      const lev = L.ev;
      const rev = R.ev;
      return { t: L.t, varName: name, ev: (f) => { const s = lev(f); streamPut(rt, s, t, rev(f), line); return s; } };
    }
    if (op !== ">>") throw compileError(line, `${name}에는 >> 를 써요`, `예: ${name} >> x;  (출력할 때는 cout << x;)`);
    const R = this.expr(node.r);
    const t = R.t;
    const what = node.r.k === "id" ? `'${node.r.name}'` : "이 값";
    if (!R.lv) throw compileError(line, `cin >> 뒤에는 값을 넣을 변수가 와야 해요`, `${what}에는 값을 넣을 수 없어요.`);
    if (R.isConst) throw compileError(line, `const로 정한 ${what}에는 cin으로 값을 넣을 수 없어요`);
    if (R.bitfield) throw compileError(line, "비트 필드에는 cin으로 바로 읽을 수 없어요", "일반 변수에 읽은 뒤 옮겨 담아 주세요.");
    if (isArr(t) && !isCharLike(t.of)) throw compileError(line, "배열 전체는 cin으로 한 번에 읽을 수 없어요", "for 문으로 cin >> a[i]; 처럼 한 칸씩 읽어요.");
    if (isPtr(t)) throw compileError(line, "char * 에는 cin으로 글자를 읽을 수 없어요", "char 이름[크기]; 배열을 만들어서 cin >> 이름; 처럼 읽어요.");
    if (isStruct(t)) {
      const U = this.userOp(">>", [L, R], [node.l, node.r], line);
      if (U) return U;
      throw compileError(line, `구조체(${typeName(t)})는 cin으로 바로 읽을 수 없어요`, `멤버를 하나씩 읽거나(cin >> p.x >> p.y;), istream &operator>>(istream &is, ${typeName(t)} &p) 를 만들어요.`);
    }
    if (isObj(t) && t.k !== "string") throw compileError(line, `${t.name} 전체는 cin으로 한 번에 읽을 수 없어요`, "for 문으로 cin >> v[i]; 처럼 한 칸씩 읽거나, 읽은 값을 push_back 해요.");
    if (t.k === "string") {
      const lev0 = L.ev;
      const target0 = R.lv;
      return { t: L.t, varName: name, ev: (f) => { const s = lev0(f); const w = streamGetWord(rt, line); if (w) rt.storeAt(target0(f), newString(w), line); return s; } };
    }
    if (!isArith(t) && !isArr(t)) throw compileError(line, `${friendlyType(t)}에는 cin으로 읽을 수 없어요`);
    const lev = L.ev;
    const target = R.lv;
    return { t: L.t, varName: name, ev: (f) => { const s = lev(f); streamGet(rt, target(f), t, line); return s; } };
  }

  /** cin.get(), cin.fail(), cout.flush() 같은 스트림 함수 */
  streamMethod(B, name, node) {
    const { line } = node;
    const rt = this.rt;
    const S = B.ev;
    const who = B.varName || "스트림";
    const args = node.args.map((a) => this.value(this.expr(a), line));
    const intArg = (i, dflt) => (args[i] ? this.conv(args[i], T.int, line).ev : () => dflt);
    const st = (f) => rt.streamState(S(f));
    const want = (n) => {
      if (args.length > n) throw compileError(line, `${who}.${name}()에 값을 너무 많이 넣었어요`);
    };
    if (B.t.dir === "in") {
      switch (name) {
        case "get": want(0); return { t: T.int, ev: () => streamGetChar(rt, line) };
        case "peek": want(0); return { t: T.int, ev: (f) => { const s = st(f); if (s.fail) return -1; const b = rt.reader(STDIN, line).peek(); if (b < 0) s.eof = true; return b; } };
        case "eof": want(0); return { t: T.bool, ev: (f) => (st(f).eof ? 1 : 0) };
        case "fail": want(0); return { t: T.bool, ev: (f) => (st(f).fail ? 1 : 0) };
        case "good": want(0); return { t: T.bool, ev: (f) => (st(f).fail || st(f).eof ? 0 : 1) };
        case "bad": want(0); return { t: T.bool, ev: () => 0 };
        case "clear": want(0); return { t: T.void, ev: (f) => { const s = st(f); s.fail = false; s.eof = false; } };
        case "ignore": {
          want(2);
          const n = intArg(0, 1);
          const d = intArg(1, -1);
          return { t: T.void, ev: (f) => streamIgnore(rt, Number(n(f)), Number(d(f)), line) };
        }
        default: break;
      }
    } else {
      switch (name) {
        case "flush": want(0); return { t: B.t, ev: S };
        case "put": {
          want(1);
          const c = intArg(0, 0);
          return { t: B.t, ev: (f) => { const s = S(f); rt.writeTo(s, [Number(c(f)) & 255], line); return s; } };
        }
        case "precision": {
          want(1);
          const n = args[0] ? intArg(0, 6) : null;
          return { t: T.long, ev: (f) => { const s = st(f); const old = s.precision; if (n) s.precision = Number(n(f)); return BigInt(old); } };
        }
        case "width": {
          want(1);
          const n = args[0] ? intArg(0, 0) : null;
          return { t: T.long, ev: (f) => { const s = st(f); const old = s.width; if (n) s.width = Number(n(f)); return BigInt(old); } };
        }
        default: break;
      }
    }
    throw compileError(line, `${who}.${name}()는 아직 없어요`,
      B.t.dir === "in" ? "쓸 수 있는 것: get, peek, ignore, eof, fail, good, clear" : "쓸 수 있는 것: flush, put, precision, width");
  }

  /** std::min, std::max: 두 값의 타입이 같아야 해요 (진짜 C++처럼) */
  stdMinMax(name, node) {
    const { line } = node;
    if (node.args.length !== 2) throw compileError(line, `${name}에는 값 두 개를 넣어요`, `예: ${name}(a, b)`);
    const A = this.value(this.expr(node.args[0]), line);
    const B = this.value(this.expr(node.args[1]), line);
    if (!isArith(A.t) || !isArith(B.t)) throw compileError(line, `${name}에는 숫자만 넣을 수 있어요`);
    if (!sameType(A.t, B.t)) {
      throw compileError(line, `${name}의 두 값은 타입이 같아야 해요 (${typeName(A.t)}와 ${typeName(B.t)})`,
        "C++의 std::min/max는 같은 타입끼리만 비교해요. (double)x 처럼 한쪽을 바꿔 주세요.");
    }
    const a = A.ev;
    const b = B.ev;
    return name === "max"
      ? { t: A.t, ev: (f) => { const x = a(f); const y = b(f); return x < y ? y : x; } }
      : { t: A.t, ev: (f) => { const x = a(f); const y = b(f); return y < x ? y : x; } };
  }

  // ---------- 타입 ----------
  resolveType(t, opts = {}) {
    if (t.k === "array" && "lenExpr" in t) {
      const of = this.resolveType(t.of, { param: opts.param, allowVla: opts.allowVla, inner: true, line: opts.line });
      if (isVoid(of)) throw compileError(t.line, "void 배열은 만들 수 없어요");
      let len;
      if (t.lenExpr === null) {
        if (opts.initLen == null) {
          if (opts.param) return arr(of, null);
          throw compileError(t.line, "배열 크기가 필요해요", "예: int a[10]; 또는 int a[] = {1, 2, 3};");
        }
        len = opts.initLen;
      } else {
        let E = null;
        try {
          E = this.value(this.expr(t.lenExpr));
        } catch (e) {
          // 함수 선언의 int a[n][m] 처럼 앞 매개변수를 쓰는 크기는 함수를 만들 때 다시 봐요
          if (!(opts.param && e instanceof CError)) throw e;
        }
        if (E && !isInt(E.t)) throw compileError(t.line, "배열 크기는 정수여야 해요");
        if (!E || E.cv === undefined) {
          if (opts.param && !opts.inner) return arr(of, null); // 매개변수의 맨 바깥 크기는 어차피 포인터가 돼요
          if (E && opts.allowVla && this.fn) {
            return { k: "array", of, len: null, vla: { slot: this.fn.slotCount++, ev: E.ev, line: t.line }, size: 0 };
          }
          if (opts.param) return { k: "array", of, len: null, anyLen: true, size: 0 };
          throw compileError(t.line, "배열 크기는 상수여야 해요", "이 자리에서는 숫자나 #define 상수만 쓸 수 있어요.");
        }
        len = Number(E.cv);
        if (len <= 0) throw compileError(t.line, "배열 크기는 1 이상이어야 해요");
        if (len > 10_000_000) throw compileError(t.line, "배열이 너무 커요", "1000만 칸 이하로 만들어 주세요.");
      }
      return arr(of, len);
    }
    if (t.k === "streamtype") {
      this.needHeader("iostream", t.dir === "out" ? "ostream" : "istream", t.line ?? opts.line);
      return t.dir === "out" ? OSTREAM : ISTREAM;
    }
    if (t.k === "ref") {
      const to = this.resolveType(t.to, { line: opts.line });
      if (to.k === "stream") return to; // ostream& 는 스트림 그 자체로 다뤄요
      if (to.k === "ref") throw compileError(t.line ?? opts.line, "참조의 참조는 만들 수 없어요");
      return { k: "ref", to, size: 8, toConst: Boolean(t.toConst) };
    }
    if (t.k === "string") {
      if (!this.hasHeader("string") && !this.hasHeader("iostream")) this.needHeader("string", "string", t.line ?? opts.line);
      return STRING_T;
    }
    if (t.k === "vector") {
      this.needHeader(t.deque ? "deque" : "vector", t.deque ? "deque" : "vector", t.line ?? opts.line);
      const of = this.need(this.resolveType(t.of, { line: t.line ?? opts.line }), t.line ?? opts.line);
      if (of.k === "ref" || isVoid(of) || isFunc(of) || isArr(of)) throw compileError(t.line ?? opts.line, `vector<${typeName(of)}>는 만들 수 없어요`);
      return vectorOf(of, Boolean(t.deque));
    }
    if (t.k === "map" && !t.of) {
      const l = t.line ?? opts.line;
      this.needHeader(t.unordered ? "unordered_map" : "map", t.unordered ? "unordered_map" : "map", l);
      const key = this.need(this.resolveType(t.key, { line: l }), l);
      const val = this.need(this.resolveType(t.val, { line: l }), l);
      return mapOf(key, val, this.pairOf(key, val), Boolean(t.unordered));
    }
    if ((t.k === "set" || t.k === "stack" || t.k === "queue" || t.k === "pq") && !t.name) {
      const l = t.line ?? opts.line;
      const header = { set: t.unordered ? "unordered_set" : "set", stack: "stack", queue: "queue", pq: "queue" }[t.k];
      this.needHeader(header, header, l);
      const of = this.need(this.resolveType(t.of, { line: l }), l);
      if (of.k === "ref" || isVoid(of) || isArr(of)) throw compileError(l, `${header}<${typeName(of)}>는 만들 수 없어요`);
      return t.k === "set" ? setOf(of, Boolean(t.unordered)) : adaptorOf(t.k, of, Boolean(t.greater));
    }
    if (t.k === "auto") {
      throw compileError(opts.line ?? t.line, "auto는 처음 값이 있는 변수에만 쓸 수 있어요", "예: auto x = 3.5;");
    }
    if (t.k === "ptr") {
      const out = isStruct(t.to) && !t.to.tmplPattern ? ptr(t.to) : ptr(this.resolveType(t.to, { param: opts.param, allowVla: opts.allowVla, inner: true, line: opts.line }));
      if (t.toConst) out.toConst = true;
      return out;
    }
    if (t.k === "tparam") {
      const v = this.tsubst && this.tsubst.get(t.name);
      if (!v) throw compileError(opts.line ?? t.line, `템플릿 타입 ${t.name}가 아직 정해지지 않았어요`);
      return v;
    }
    if (t.k === "tinst") return this.instantiateClass(t.tmpl, t.args.map((a) => this.resolveType(a, { line: t.line ?? opts.line })), t.line ?? opts.line);
    if (t.k === "struct" && t.tmplPattern) {
      // 클래스 템플릿 안에서 쓴 자기 이름(Box)은 지금 만드는 Box<int>예요
      const tm = t.tmplPattern;
      if (!this.tsubst || tm.params.some((q) => !this.tsubst.has(q.name))) throw compileError(opts.line ?? t.line, `${tm.name}는 템플릿이라 ${tm.name}<타입> 처럼 써요`);
      return this.instantiateClass(tm, tm.params.map((q) => this.tsubst.get(q.name)), opts.line ?? t.line);
    }
    if (t.k === "pair") return this.pairOf(this.resolveType(t.a, { line: t.line }), this.resolveType(t.b, { line: t.line }));
    if (t.k === "struct") return this.layout(t, opts.line ?? t.line);
    if (t.k === "func") {
      const ret = this.resolveType(t.ret);
      if (isArr(ret)) throw compileError(t.line, "함수는 배열을 돌려줄 수 없어요", "배열 대신 포인터나 구조체를 돌려줘 보세요.");
      if (ret.k === "ref" && isVoid(ret.to)) throw compileError(t.line, "void의 참조는 돌려줄 수 없어요");
      return {
        ...t,
        noProto: this.cpp ? false : t.noProto, // C++의 f()는 f(void)와 같아요
        ret,
        params: t.params.map((p) => {
          const pt = this.resolveType(p.type, { param: true });
          return { ...p, type: isArr(pt) ? ptr(pt.of) : isFunc(pt) ? ptr(pt) : pt };
        }),
      };
    }
    return t;
  }

  /** 구조체(공용체)의 멤버 위치(칸 번호)와 크기를 정해요. */
  layout(t, line) {
    if (t.cellCount !== undefined || t.laying) return t;
    const what = t.isUnion ? "공용체" : "구조체";
    if (!t.complete) {
      throw compileError(line, `${typeName(t)}의 내용이 아직 정의되지 않았어요`, `${typeName(t)} { ... }; 로 멤버를 먼저 정해 주세요.`);
    }
    t.laying = true;
    let off = 0;
    let bytes = 0;
    let align = 1;
    let maxCells = 0;
    let maxBytes = 0;
    let unit = null; // 비트 필드를 채우는 중인 저장 단위 { size, used }
    for (const f of t.fields) {
      let ft = this.resolveType(f.type, { line: f.line });
      if (isVoid(ft) || isFunc(ft)) throw compileError(f.line, `${what} 멤버 '${f.name}'의 타입이 올바르지 않아요`);
      if (ft === t || (isArr(ft) && baseOf(ft) === t)) {
        throw compileError(f.line, `${what}가 자기 자신을 멤버로 가질 수 없어요`, `포인터로 써 주세요. 예: ${typeName(t)} *${f.name};`);
      }
      if (f.bits !== undefined) {
        // 비트 필드: int a : 3;
        if (!isInt(ft)) throw compileError(f.line, "비트 필드는 정수 타입에만 쓸 수 있어요");
        const W = this.value(this.expr(f.bits), f.line);
        if (W.cv === undefined || !isInt(W.t)) throw compileError(f.line, "비트 필드의 크기는 정수 상수여야 해요");
        const width = Number(W.cv);
        if (width < 0 || width > ft.bits) throw compileError(f.line, `비트 필드 '${f.name ?? ""}'의 크기는 0부터 ${ft.bits}까지예요`);
        if (width === 0 || f.name === null) {
          unit = width === 0 ? null : unit;
          if (f.name === null && width > 0) {
            if (!unit || unit.size !== ft.size || unit.used + width > ft.size * 8) {
              bytes = Math.ceil(bytes / ft.size) * ft.size;
              unit = { size: ft.size, used: 0 };
              bytes += ft.size;
            }
            unit.used += width;
          }
          f.skip = true;
          continue;
        }
        if (!t.isUnion && (!unit || unit.size !== ft.size || unit.used + width > ft.size * 8)) {
          bytes = Math.ceil(bytes / ft.size) * ft.size;
          f.byteOff = bytes;
          unit = { size: ft.size, used: 0 };
          bytes += ft.size;
        } else if (t.isUnion) f.byteOff = 0;
        if (unit) unit.used += width;
        ft = { ...ft, bits: width, bitfield: true, rank: width < 32 ? 2 : ft.rank, name: ft.name };
        f.type = ft;
        f.off = t.isUnion ? 0 : off;
        off += 1;
        align = Math.max(align, alignOf(ft));
        maxCells = Math.max(maxCells, 1);
        maxBytes = Math.max(maxBytes, ft.size);
        continue;
      }
      unit = null;
      const a = alignOf(ft);
      f.type = ft;
      if (t.isUnion) {
        f.off = 0;
        f.byteOff = 0;
        maxCells = Math.max(maxCells, cells(ft));
        maxBytes = Math.max(maxBytes, ft.size);
      } else {
        bytes = Math.ceil(bytes / a) * a;
        f.off = off;
        f.byteOff = bytes;
        bytes += ft.size;
        off += cells(ft);
      }
      align = Math.max(align, a);
    }
    t.fields = t.fields.filter((f) => !f.skip);
    if (t.isUnion) {
      off = maxCells;
      bytes = maxBytes;
    }
    t.size = Math.ceil(bytes / align) * align;
    t.align = align;
    t.cellCount = off;
    t.laying = false;
    return t;
  }

  /** 구조체 포인터를 쓸 때 구조체 모양이 정해져 있는지 확인해요. */
  need(t, line) {
    if (isStruct(t)) this.layout(t, line);
    else if (isArr(t)) this.need(t.of, line);
    return t;
  }

  // ---------- 값 변환 ----------
  value(E, line) {
    if (E.builtinName) {
      throw compileError(line ?? E.line, `표준 함수 '${E.builtinName}'는 값으로 쓸 수 없어요`, `함수를 부르려면 ${E.builtinName}(...) 처럼 괄호를 붙여요.`);
    }
    if (isFunc(E.t)) return { t: ptr(E.t), ev: E.ev, fnName: E.fnName };
    if (isVoid(E.t)) throw compileError(line ?? E.line, "void 함수의 결과는 값으로 쓸 수 없어요", "돌려주는 값이 없는 함수예요.");
    return rv(E);
  }

  conv(E, to, line, what = "값") {
    const from = E.t;
    if (sameType(from, to)) return E;
    if (isObj(to) || isObj(from)) return this.convObj(E, to, line, what);
    if (this.cpp && isStruct(from) && isStruct(to) && this.baseOff(from, to) !== null) {
      // 자식 객체를 부모 타입 값으로: 부모 부분만 잘라서 복사해요
      const off = this.baseOff(from, to);
      const n = cells(to);
      const ev = E.ev;
      const vptrs = to.vptrOffs || [];
      return { t: to, ev: (f) => { const v = cloneCells(to, ev(f).slice(off, off + n)); for (const o of vptrs) v[o] = to; return v; } };
    }
    if (isVoid(to)) return { t: to, ev: E.ev };
    if (isArith(to) && isArith(from)) {
      const out = { t: to, ev: (f) => convert(E.ev(f), from, to) };
      if (E.cv !== undefined) {
        const v = convert(E.cv, from, to);
        out.cv = v;
        out.ev = () => v;
      }
      return out;
    }
    if (isPtr(to)) {
      if (E.isNull) return { t: to, ev: () => null, isNull: true, cv: null };
      if (isPtr(from)) {
        const a = from.to;
        const b = to.to;
        if (isFunc(b) || isFunc(a)) {
          const okFn = isFunc(a) && isFunc(b) && (b.any ? isInt(a.ret) : sameType(a, b) || b.noProto || a.noProto);
          if (!okFn) {
            throw compileError(line, `${what}의 함수 모양이 맞지 않아요`,
              b.any ? "비교 함수는 int cmp(const void *a, const void *b) 모양이어야 해요." : `${typeName(to)}가 필요한데 ${typeName(from)}를 넣었어요.`);
          }
          return { t: to, ev: E.ev };
        }
        if (this.cpp && isStruct(a) && isStruct(b) && a !== b && this.baseOff(a, b) !== null) {
          // 자식 클래스 주소 → 부모 클래스 주소 (부모 부분을 가리켜요)
          const off = this.baseOff(a, b);
          const ev = E.ev;
          return { t: to, ev: off ? (f) => { const q = ev(f); return q === null ? null : new Ptr(q.store, q.off + off); } : ev };
        }
        if (this.cpp && isStruct(a) && isStruct(b) && a !== b && this.baseOff(b, a) !== null) {
          throw compileError(line, `부모 클래스 주소(${typeName(from)})를 자식 클래스 주소(${typeName(to)})에 그냥 넣을 수 없어요`,
            `정말 그 자식 클래스 객체라면 static_cast<${typeName(to)}>(…) 처럼 밝혀 주세요.`);
        }
        const ok = sameType(a, b) || isVoid(a) || isVoid(b) || (isCharLike(a) && isCharLike(b)) ||
          (isArr(a) && sameType(a.of, b)) || b.k === "file";
        if (!ok) {
          throw compileError(line, `${what}의 주소 타입이 맞지 않아요`, `${typeName(to)}가 필요한데 ${typeName(from)}를 넣었어요.`);
        }
        if (isVoid(a) && !isVoid(b)) {
          if (this.cpp) {
            throw compileError(line, `C++에서는 void*를 ${typeName(to)}에 그냥 넣을 수 없어요`,
              `(${typeName(to)})malloc(…) 처럼 타입을 밝혀 주세요. (C에서는 괜찮지만 C++에서는 오류예요)`);
          }
          const target = this.need(b, line);
          return { t: to, ev: (f) => retypeHeap(E.ev(f), target, line) };
        }
        return { t: to, ev: E.ev };
      }
      if (E.strChar) {
        throw compileError(line, "문자열에는 큰따옴표를 써요", `글자 하나는 '작은따옴표', 여러 글자는 "큰따옴표"로 써요.`);
      }
      throw compileError(line, `${what}에 정수를 넣었는데 주소(포인터)가 필요해요`,
        isInt(from) ? "scanf라면 변수 앞에 &를 붙였는지 확인해 보세요." : `${typeName(to)}가 필요해요.`);
    }
    if (isInt(to) && to.bits === 1 && isPtr(from)) return { t: to, ev: (f) => (E.ev(f) === null ? 0 : 1) };
    if (isArith(to) && isPtr(from)) {
      if (E.from && E.from.strlit && isCharLike(to)) {
        throw compileError(line, `char에는 글자 하나만 넣을 수 있어요`, `글자 하나는 'a'처럼 작은따옴표로 써요. 여러 글자를 담으려면 char 이름[크기] 배열을 써요.`);
      }
      throw compileError(line, `${what}에 주소(포인터)를 넣을 수 없어요`, `${friendlyType(to)}가 필요한데 ${friendlyType(from)}를 넣었어요.`);
    }
    throw compileError(line, `${typeName(from)}를 ${typeName(to)}로 바꿀 수 없어요`);
  }

  // ---------- 식 ----------
  expr(node) {
    const E = this.exprInner(node);
    E.line = node.line;
    if (this.cpp && E.ev && !E.lv && !E.temp && TEMP_KINDS.has(node.k) && isStruct(E.t) && E.t.isCppClass && this.hasDtor(E.t)) {
      return this.tempObject(E, node.line);
    }
    return E;
  }

  /**
   * C++: 이름 없는 임시 객체 T("x"), make(), a + b 는 그 문장이 끝날 때 소멸자를 불러요.
   * 변수·매개변수·돌려주는 값을 바로 만드는 데 쓰면(복사 생략) 그 객체가 되므로 없애지 않아요: E.temp.on = false
   */
  tempObject(E, line) {
    const rt = this.rt;
    const type = E.t;
    const temp = { on: true };
    let destroy = null;
    const ev = E.ev;
    return {
      ...E,
      temp,
      ev: (f) => {
        const v = ev(f);
        if (temp.on) {
          if (!destroy) destroy = this.destroyFn(type, line);
          rt.temps.push({ type, cells: v, destroy });
        }
        return v;
      },
    };
  }

  /** 문장 하나를 실행하고, 그동안 생긴 임시 객체를 만든 순서의 거꾸로 없애요. */
  withTemps(fn) {
    if (!this.cpp) return fn;
    const rt = this.rt;
    const drain = (n) => {
      while (rt.temps.length > n) {
        const t = rt.temps.pop();
        // 임시 객체의 값은 다른 객체로 복사되었을 수 있어서, 따로 떼어 낸 칸으로 소멸자를 불러요
        const st = new Store(t.cells.length, "임시 객체", t.type);
        st.cells = cloneCells(t.type, t.cells, true);
        t.destroy(new Ptr(st, 0));
      }
    };
    return (f) => {
      const n = rt.temps.length;
      let r;
      try {
        r = fn(f);
      } catch (e) {
        if (e instanceof CppThrow) drain(n);
        else rt.temps.length = n;
        throw e;
      }
      drain(n);
      return r;
    };
  }

  /**
   * 원소의 일생: 복사 생성자나 소멸자를 직접 만든 클래스면 { copy, destroy }, 아니면 null.
   * vector에 넣고 빼고 자리를 옮길 때 진짜 C++(g++)처럼 복사 생성자와 소멸자를 불러요.
   */
  elemLife(elem, line) {
    if (!this.cpp || !isStruct(elem) || !elem.isCppClass) return null;
    if (elem.lifeMemo !== undefined) return elem.lifeMemo;
    const cc = this.copyCtor(elem);
    const hd = this.hasDtor(elem);
    if (!cc && !hd) return (elem.lifeMemo = null);
    const unit = cells(elem);
    const zeros = zerosOf(elem);
    const rt = this.rt;
    let destroyFn = null;
    const life = {
      cc,
      /** 원소 하나 복사 (복사 생성자) → 새 칸들 */
      copy: (src) => {
        if (!cc) return cloneCells(elem, src.store.cells.slice(src.off, src.off + unit));
        const st = new Store(unit, "원소", elem);
        st.cells = zeros.slice();
        const ret = rt.ret;
        this.invoke(cc, [new Ptr(st, 0), src], line, false);
        rt.ret = ret;
        return st.cells;
      },
      copyCells: (v) => { const st = new Store(unit, "원소", elem); st.cells = v; return life.copy(new Ptr(st, 0)); },
      destroy: (p) => {
        if (!hd) return;
        if (!destroyFn) destroyFn = this.destroyFn(elem, line);
        destroyFn(p);
      },
    };
    elem.lifeMemo = life;
    if (cc) copyHooks.set(elem, life.copy);
    return life;
  }

  /** 복사 생략: 이 값으로 바로 객체를 만들어요 (임시 객체가 아니에요) */
  elide(E) {
    if (E && E.temp) E.temp.on = false;
    return E;
  }

  exprInner(node) {
    const rt = this.rt;
    const line = node.line;
    switch (node.k) {
      case "num": {
        const v = node.value;
        return { t: node.type, ev: () => v, cv: v, isNull: !node.isChar && (v === 0 || v === 0n) };
      }
      case "str": {
        let st = this.strings.get(node.key || node);
        if (!st) {
          const type = arr(T.char, node.bytes.length + 1);
          st = new Store(node.bytes.length + 1, "문자열 상수", type);
          node.bytes.forEach((b, i) => { st.cells[i] = convert(b, T.int, T.char); });
          st.cells[node.bytes.length] = 0;
          st.readonly = true;
          this.strings.set(node.key || node, st);
        }
        const p = new Ptr(st, 0);
        return { t: st.type, lv: () => p, strlit: true };
      }
      case "id": return this.identifier(node);
      case "bin": return this.binary(node);
      case "assign": return this.assign(node);
      case "unary": return this.unary(node);
      case "pre": case "post": return this.incdec(node, node.k === "pre");
      case "call": return this.call(node);
      case "index": return this.index(node);
      case "member": return this.member(node);
      case "vaarg": return this.vaArg(node);
      case "new": return this.newExpr(node);
      case "lambda": return this.lambdaExpr(node);
      case "host": return { t: node.t, ev: () => node.get() };
      case "cmpobj": throw compileError(line, `${node.dir}<…>() 는 sort 같은 함수의 비교 자리에만 쓸 수 있어요`);
      case "construct": {
        const type = this.resolveType(node.type, { line });
        if (isStruct(type)) {
          // Counter(5): 이름 없는 객체
          const c = this.constructInit(type, node.args ? { k: "ctor", args: node.args, line } : node.list, line, typeName(type));
          const n = cells(type);
          const zeros = zerosOf(type);
          return { t: type, ev: (f) => { const st = new Store(n, "임시 객체", type); st.cells = zeros.slice(); if (c) c(f, new Ptr(st, 0)); return st.cells; } };
        }
        if (!isObj(type)) {
          const empty = node.args ? node.args.length === 0 : !node.list || !node.list.items || node.list.items.length === 0;
          if (empty) {
            // int(), double{}: 0으로 시작하는 값 (템플릿의 T() 에서 자주 써요)
            return this.cast({ k: "cast", type: node.type, e: { k: "num", value: 0, type: T.int, text: "0", line }, line });
          }
          if (!node.args || node.args.length !== 1) throw compileError(line, `${typeName(type)}(…)에는 값 하나를 넣어요`);
          return this.cast({ k: "cast", type: node.type, e: node.args[0], line });
        }
        return { t: type, ev: this.objectValue(type, node.args ? { k: "ctor", args: node.args, line } : node.list, line, typeName(type)) };
      }
      case "delete": return this.deleteExpr(node);
      case "compound": return this.compound(node);
      case "cast": return this.cast(node);
      case "sizeof": {
        let t = node.type ? this.resolveType(node.type, { allowVla: Boolean(this.fn) }) : this.expr(node.e).t;
        if (t.k === "ref") t = t.to; // sizeof(int&) 는 sizeof(int)
        if (t.k === "func" || node.e && this.expr(node.e).fnName) throw compileError(line, "함수에는 sizeof를 쓸 수 없어요");
        if (isDyn(t)) {
          const dims = node.type ? vlaDims(t) : [];
          const size = sizeDyn(t);
          return { t: T.ulong, ev: (f) => { fillDims(dims, f, rt); return BigInt(size(f)); } };
        }
        if (isVoid(t)) t = { size: 1 };
        const size = BigInt(t.size);
        return { t: T.ulong, ev: () => size, cv: size };
      }
      case "cond": {
        const c = this.condition(node.c);
        const A = this.value(this.expr(node.a), line);
        const B = this.value(this.expr(node.b), line);
        let t;
        let a = A;
        let b = B;
        if (isArith(A.t) && isArith(B.t)) {
          t = common(A.t, B.t);
          a = this.conv(A, t, line);
          b = this.conv(B, t, line);
        } else if (isPtr(A.t) && (isPtr(B.t) || B.isNull)) {
          t = A.t;
          b = this.conv(B, t, line);
        } else if (A.isNull && isPtr(B.t)) {
          t = B.t;
          a = this.conv(A, t, line);
        } else if (this.cpp && (isObj(A.t) || isObj(B.t))) {
          // string ? "글자" : string 처럼 한쪽이 string이면 string으로 맞춰요
          t = isObj(A.t) ? A.t : B.t;
          a = this.conv(A, t, line);
          b = this.conv(B, t, line);
        } else if (this.cpp && sameType(A.t, B.t)) {
          t = A.t;
        } else {
          throw compileError(line, "? : 의 두 값의 종류가 달라요", `${friendlyType(A.t)}와 ${friendlyType(B.t)}는 함께 쓸 수 없어요.`);
        }
        const out = { t, ev: (f) => (truthy(c(f)) ? a.ev(f) : b.ev(f)) };
        return out;
      }
      case "alignof": {
        const t = this.need(this.resolveType(node.type, { line }), line);
        if (isFunc(t)) throw compileError(line, "함수에는 _Alignof를 쓸 수 없어요");
        const v = BigInt(isVoid(t) ? 1 : alignOf(t));
        return { t: T.ulong, ev: () => v, cv: v };
      }
      case "offsetof": {
        let t = this.resolveType(node.type, { line });
        let off = 0;
        for (const name of node.path) {
          if (!isStruct(t)) throw compileError(line, `offsetof: '${name}' 앞이 구조체가 아니에요`);
          this.layout(t, line);
          const field = t.fields.find((x) => x.name === name);
          if (!field) throw compileError(line, `${typeName(t)}에는 '${name}' 멤버가 없어요`);
          if (field.type.bitfield) throw compileError(line, "비트 필드에는 offsetof를 쓸 수 없어요");
          off += field.byteOff;
          t = field.type;
        }
        const v = BigInt(off);
        return { t: T.ulong, ev: () => v, cv: v };
      }
      case "generic": {
        // _Generic: 식의 타입에 맞는 값 하나만 골라서 써요 (나머지는 실행하지 않아요)
        const t = this.value(this.expr(node.e), line).t;
        let chosen = null;
        let fallback = null;
        for (const a of node.assoc) {
          if (a.type === null) {
            if (fallback) throw compileError(a.line, "_Generic에 default가 두 번 나왔어요");
            fallback = a;
            continue;
          }
          const at = this.resolveType(a.type, { line: a.line });
          if (sameType(at, t) && Boolean(at.isBool) === Boolean(t.isBool)) {
            if (chosen) throw compileError(a.line, `_Generic에 ${typeName(at)}가 두 번 나왔어요`);
            chosen = a;
          }
        }
        const pick = chosen || fallback;
        if (!pick) {
          throw compileError(line, `_Generic에 ${typeName(t)} 타입에 맞는 자리가 없어요`, "default: 값 을 넣어 두면 나머지 타입을 모두 받아요.");
        }
        return this.expr(pick.value);
      }
      case "comma": {
        const L = this.expr(node.l);
        const R = this.expr(node.r);
        const Rv = isVoid(R.t) ? R : rv(R);
        return { t: Rv.t, ev: (f) => { L.ev ? L.ev(f) : L.lv(f); return Rv.ev(f); } };
      }
      default:
        throw compileError(line, "알 수 없는 식이에요");
    }
  }

  identifier(node) {
    const { line } = node;
    const cls = this.cpp && this.fn ? this.fn.cls : null;
    if (cls && !this.lookupLocal(node.name)) {
      // 멤버 함수 안: 멤버 이름은 this->이름
      const field = this.findField(cls, node.name);
      if (field) {
        if (this.fn.isStatic) throw compileError(line, `static 함수에서는 멤버 변수 '${node.name}'를 쓸 수 없어요`, "static 함수에는 this(객체)가 없어요.");
        return this.member({ k: "member", e: { k: "id", name: "this", line }, name: node.name, arrow: true, line });
      }
      if (cls.staticNames.has(node.name)) return this.identifier({ ...node, name: `${cls.qname || cls.tag}::${node.name}` });
      if (this.findMethod(cls, node.name)) throw compileError(line, `멤버 함수 '${node.name}'는 ${node.name}() 처럼 괄호를 붙여 불러요`);
    }
    if (this.cpp && node.name === "this" && !this.lookup("this")) {
      throw compileError(line, "this는 클래스의 멤버 함수 안에서만 쓸 수 있어요", this.fn && this.fn.isStatic ? "static 함수에는 this가 없어요." : "");
    }
    const name = this.resolveName(node.name);
    const info = this.lookup(name);
    if (info && this.lambda && info.slot !== undefined && !info.store && info.enumConst === undefined && info.constValue === undefined) {
      this.noteLambdaUse(name, info, line);
    }
    if (info) {
      if (info.enumConst !== undefined) {
        const v = info.enumConst;
        return { t: T.int, ev: () => v, cv: v };
      }
      return this.variable(info, line);
    }
    const fi = this.funcs.get(name);
    if (fi) return { t: fi.type, ev: () => fi.ref, fnName: name };
    if (this.cpp) {
      const E = this.stdIdentifier(name, line);
      if (E) return E;
      if (name.startsWith("std::")) return { t: T.void, builtinName: name.slice(5) };
    }
    if (BUILTINS[name]) return { t: T.void, builtinName: name };
    if (name === "true" || name === "false") {
      this.needHeader("stdbool.h", name, line);
      const v = name === "true" ? 1 : 0;
      // C에서는 int 1/0이지만, C++에서는 bool 타입이에요 (f(true)가 f(bool)을 골라요)
      return { t: this.cpp ? T.bool : T.int, ev: () => v, cv: v };
    }
    if (name === "nullptr" && this.cpp) return { t: ptr(T.void), ev: () => null, isNull: true, cv: null };
    if (name === "NULL") {
      if (!NULL_HEADERS.some((h) => this.hasHeader(h))) this.needHeader("stdio.h", "NULL", line);
      return { t: ptr(T.void), ev: () => null, isNull: true, cv: null };
    }
    if (name === "__func__" && this.fn) {
      // 지금 함수의 이름 (문자열)
      return this.exprInner({ k: "str", bytes: utf8(this.fn.name), line, key: `__func__:${this.fn.name}` });
    }
    if (name === "stdin" || name === "stdout" || name === "stderr") {
      this.needHeader("stdio.h", name, line);
      const stream = { stdin: STDIN, stdout: STDOUT, stderr: STDERR }[name];
      return { t: FILE_T, ev: () => stream };
    }
    if (name === "errno" && this.hasHeader("errno.h")) {
      if (!this.errnoInfo) {
        const st = new Store(1, "errno", T.int);
        st.cells[0] = 0;
        this.rt.errnoStore = st;
        this.errnoInfo = { name: "errno", type: T.int, store: st, line };
      }
      return this.variable(this.errnoInfo, line);
    }
    const names = [...this.visibleNames(), ...this.funcs.keys()];
    throw compileError(line, `'${name}'라는 변수를 찾을 수 없어요`,
      `쓰기 전에 int ${name}; 처럼 먼저 선언해야 해요. 이름의 대소문자와 오타도 확인해 보세요.${suggest(name, names)}`);
  }

  variable(info, line) {
    const rt = this.rt;
    const { type, name } = info;
    if (type.k === "ref") {
      // 참조: 칸에는 가리키는 곳의 주소가 들어 있어요
      const lv = info.store ? () => info.store.cells[0] : (f) => f[info.slot].cells[0];
      return this.withLoad({ t: type.to, lv, varName: name, isConst: Boolean(type.toConst) }, line);
    }
    if (info.constValue !== undefined) {
      // C++: const int N = 10; 의 N은 상수예요 (배열 크기, case에 쓸 수 있어요)
      const v = info.constValue;
      const E = this.variable({ ...info, constValue: undefined }, line);
      return { ...E, cv: v, ev: () => v };
    }
    const uninit = () => runtimeError(line, `값을 넣지 않은 변수 '${name}'를 사용했어요`,
      `C에서는 변수를 만들기만 하면 쓰레기 값이 들어 있어요. 먼저 값을 넣어 주세요. 예: ${typeName(type)} ${name} = 0;`);
    if (info.store) {
      const st = info.store;
      const p = new Ptr(st, 0);
      const E = { t: type, lv: () => p, varName: name, isConst: Boolean(info.isConst) };
      if (isScalar(type)) {
        E.ev = () => { const v = st.cells[0]; if (v === undefined) throw uninit(); return v; };
        E.set = (f, v) => { st.cells[0] = v; };
      }
      return this.withLoad(E, line);
    }
    const slot = info.slot;
    const E = { t: type, lv: (f) => new Ptr(f[slot], 0), varName: name, isConst: Boolean(info.isConst) };
    if (isScalar(type)) {
      E.ev = (f) => { const v = f[slot].cells[0]; if (v === undefined) throw uninit(); return v; };
      E.set = (f, v) => { f[slot].cells[0] = v; };
    }
    return this.withLoad(E, line);
  }

  /** 주소(lv)로 값을 읽는 방법을 붙여요. 구조체는 전체를 복사해서 읽어요. */
  withLoad(E, line) {
    if (E.ev || isArr(E.t) || isFunc(E.t)) return E;
    const rt = this.rt;
    const lv = E.lv;
    if (isStruct(E.t)) {
      const n = cells(this.layout(E.t, line));
      const t = E.t;
      E.ev = hasObj(t) ? (f) => cloneCells(t, rt.loadStruct(lv(f), n, line)) : (f) => rt.loadStruct(lv(f), n, line);
    } else if (isObj(E.t)) {
      // string, vector를 값으로 쓰면 복사본이 생겨요
      const t = E.t;
      E.ev = (f) => cloneValue(t, rt.load(lv(f), line));
    } else {
      E.ev = (f) => rt.load(lv(f), line);
    }
    return E;
  }

  member(node) {
    const { line } = node;
    const rt = this.rt;
    const base = this.expr(node.e);
    const where = node.e.k === "id" ? node.e.name : "이 값";
    let st;
    let lvBase;
    if (node.arrow) {
      const V = this.value(base, line);
      if (!isPtr(V.t) || !isStruct(V.t.to)) {
        if (isStruct(V.t)) throw compileError(line, "구조체 변수에는 -> 대신 . 을 써요", `예: ${where}.${node.name}`);
        throw compileError(line, "-> 는 구조체 포인터에만 쓸 수 있어요", `${where}는 ${friendlyType(V.t)}예요.`);
      }
      st = this.layout(V.t.to, line);
      lvBase = (f) => { const p = V.ev(f); if (p === null) rt.check(null, line, false); return p; };
    } else {
      if (isPtr(base.t) && isStruct(base.t.to)) {
        throw compileError(line, "구조체 포인터에는 . 대신 -> 를 써요", `예: ${where}->${node.name}  (또는 (*${where}).${node.name})`);
      }
      if (!isStruct(base.t)) throw compileError(line, `'.${node.name}'는 구조체에만 쓸 수 있어요`, `${where}는 ${friendlyType(base.t)}예요.`);
      st = this.layout(base.t, line);
      if (base.lv) lvBase = base.lv;
      else {
        // 함수가 돌려준 구조체처럼 이름 없는 값: 잠깐 쓸 칸을 만들어요
        const ev = base.ev;
        lvBase = (f) => {
          const tmp = new Store(cells(st), "임시 값", st);
          tmp.cells = ev(f).slice();
          return new Ptr(tmp, 0);
        };
      }
    }
    const found = st.isCppClass && st.methodMap ? this.findField(st, node.name) : null;
    const field = found ? found.field : st.fields.find((x) => x.name === node.name);
    const owner = found ? found.owner : st;
    if (!field && st.methodMap) {
      if (this.findMethod(st, node.name) || st.staticFns.has(node.name)) {
        throw compileError(line, `멤버 함수 '${node.name}'는 ${where}${node.arrow ? "->" : "."}${node.name}() 처럼 괄호를 붙여 불러요`);
      }
      if (st.staticNames.has(node.name)) return this.identifier({ k: "id", name: `${st.qname || st.tag}::${node.name}`, line });
    }
    if (field && field.access && !this.canAccess(owner, field.access)) {
      throw compileError(line, `'${node.name}'는 ${owner !== st ? `부모 클래스 ${typeName(owner)}의 ` : ""}${field.access} 멤버라 ${field.access === "protected" ? "그 클래스와 자식 클래스 밖에서는" : "클래스 밖에서"} 쓸 수 없어요`,
        `클래스의 public 멤버 함수(예: get${node.name[0].toUpperCase()}${node.name.slice(1)}())로 꺼내거나, public: 아래로 옮겨요.`);
    }
    if (!field) {
      const names = st.fields.filter((x) => !hiddenField(x)).map((x) => x.name);
      throw compileError(line, `${typeName(st)}에는 '${node.name}' 멤버가 없어요`,
        `있는 멤버: ${names.join(", ")}.${suggest(node.name, names)}`);
    }
    const off = found ? found.off : field.off;
    const as = st.isUnion && isScalar(field.type) ? field.type : undefined;
    const E = {
      t: field.type,
      lv: as
        ? (f) => { const p = lvBase(f); return new Ptr(p.store, p.off + off, as); }
        : (f) => { const p = lvBase(f); return new Ptr(p.store, p.off + off); },
      varName: `${where}${node.arrow ? "->" : "."}${node.name}`,
      bitfield: Boolean(field.type.bitfield),
      isConst: node.arrow ? Boolean(this.value(base, line).t.toConst) : Boolean(base.isConst),
    };
    return this.withLoad(E, line);
  }

  ptrArith(P, I, sign, line) {
    const elem = this.need(P.t.to, line);
    if (isVoid(elem)) throw compileError(line, "void* 로는 주소 계산을 할 수 없어요", "먼저 (int *) 처럼 알맞은 타입으로 바꿔 주세요.");
    if (isFunc(elem)) throw compileError(line, "함수 포인터로는 주소 계산을 할 수 없어요");
    const stride = cellsDyn(elem);
    const rt = this.rt;
    if (typeof stride === "function") {
      return {
        t: P.t,
        ev: (f) => {
          const p = P.ev(f);
          if (p === null) rt.check(null, line, false);
          return new Ptr(p.store, p.off + sign * Number(I.ev(f)) * stride(f));
        },
      };
    }
    return {
      t: P.t,
      ev: (f) => {
        const p = P.ev(f);
        if (p === null) rt.check(null, line, false);
        return new Ptr(p.store, p.off + sign * Number(I.ev(f)) * stride);
      },
    };
  }

  binary(node) {
    const { op, line } = node;
    if (op === "&&" || op === "||") {
      const L = this.condition(node.l, true);
      const R = this.condition(node.r, true);
      return op === "&&"
        ? { t: this.boolT, ev: (f) => (truthy(L(f)) && truthy(R(f)) ? 1 : 0) }
        : { t: this.boolT, ev: (f) => (truthy(L(f)) || truthy(R(f)) ? 1 : 0) };
    }
    const L = this.value(this.expr(node.l), line);
    if (L.t.k === "stream") return this.streamOp(node, L);
    const R = this.value(this.expr(node.r), line);
    if (this.cpp && isStruct(L.t) && L.t.isPair && sameType(L.t, R.t) && op in COMPARE) return this.pairCompare(op, L, R, line);
    if (this.cpp && (isStruct(L.t) || isStruct(R.t))) {
      const E = this.userOp(op, [L, R], [node.l, node.r], line);
      if (E) return E;
      if (op === "==" || op === "!=" || !isStruct(L.t) || !isStruct(R.t) || L.t.methodMap) throw this.noOpError(op, [L, R], line);
    }
    return this.binaryValues(op, L, R, line);
  }

  binaryValues(op, L, R, line) {
    if (isObj(L.t) || isObj(R.t)) return this.objBinary(op, L, R, line);
    if (op in COMPARE) {
      if (isArith(L.t) && isArith(R.t)) {
        const ct = common(L.t, R.t);
        const a = this.conv(L, ct, line);
        const b = this.conv(R, ct, line);
        const cmp = COMPARE[op];
        if (a.cv !== undefined && b.cv !== undefined) {
          const v = cmp(a.cv, b.cv);
          return { t: this.boolT, ev: () => v, cv: v };
        }
        return { t: this.boolT, ev: (f) => cmp(a.ev(f), b.ev(f)) };
      }
      if ((isPtr(L.t) || L.isNull) && (isPtr(R.t) || R.isNull)) {
        const strlit = (L.from && L.from.strlit) || (R.from && R.from.strlit);
        if (strlit) {
          throw compileError(line, `문자열은 ${op} 로 비교할 수 없어요`,
            "글자가 같은지 보려면 strcmp(a, b) == 0 을 써요. (#include <string.h> 필요)");
        }
        const cmp = ptrCompare(op, line);
        return { t: this.boolT, ev: (f) => cmp(L.ev(f), R.ev(f)) };
      }
      if (isStruct(L.t) || isStruct(R.t)) {
        throw compileError(line, `구조체는 ${op} 로 한 번에 비교할 수 없어요`, "멤버를 하나씩 비교해 주세요. 예: a.x == b.x && a.y == b.y");
      }
      throw compileError(line, `${friendlyType(L.t)}와 ${friendlyType(R.t)}는 비교할 수 없어요`);
    }
    if (op === "+" || op === "-") {
      if (isPtr(L.t) && isInt(R.t)) return this.ptrArith(L, R, op === "+" ? 1 : -1, line);
      if (op === "+" && isInt(L.t) && isPtr(R.t)) return this.ptrArith(R, L, 1, line);
      if (op === "-" && isPtr(L.t) && isPtr(R.t)) {
        const strideOf = cellsDyn(L.t.to);
        return {
          t: T.long,
          ev: (f) => {
            const a = L.ev(f); const b = R.ev(f);
            if (a === null || b === null || a.store !== b.store) throw runtimeError(line, "서로 다른 배열의 주소는 뺄 수 없어요");
            const stride = typeof strideOf === "function" ? strideOf(f) : strideOf;
            return BigInt((a.off - b.off) / stride);
          },
        };
      }
    }
    if (!isArith(L.t) || !isArith(R.t)) {
      throw compileError(line, `'${op}' 계산은 숫자끼리만 할 수 있어요`, `${friendlyType(L.t)}와 ${friendlyType(R.t)}를 계산하려고 했어요.`);
    }
    if (["%", "&", "|", "^", "<<", ">>"].includes(op) && (!isInt(L.t) || !isInt(R.t))) {
      throw compileError(line, `실수에는 '${op}'를 쓸 수 없어요`,
        op === "%" ? "실수의 나머지는 fmod(a, b)를 써요. (#include <math.h> 필요)" : `'${op}'는 정수에만 쓸 수 있어요.`);
    }
    if (op === "<<" || op === ">>") {
      const t = promote(L.t);
      const a = this.conv(L, t, line);
      const b = this.conv(R, promote(R.t), line);
      const fn = arithFn(op, t, line);
      return this.folded(t, a, b, fn);
    }
    const ct = common(L.t, R.t);
    const a = this.conv(L, ct, line);
    const b = this.conv(R, ct, line);
    return this.folded(ct, a, b, arithFn(op, ct, line));
  }

  folded(t, a, b, fn) {
    if (a.cv !== undefined && b.cv !== undefined) {
      try {
        const v = fn(a.cv, b.cv);
        return { t, ev: () => v, cv: v };
      } catch { /* 0으로 나누기 같은 오류는 실행할 때 알려줘요 */ }
    }
    return { t, ev: (f) => fn(a.ev(f), b.ev(f)) };
  }

  lvalue(node, what) {
    const E = this.expr(node);
    if (!E.lv) {
      throw compileError(node.line, `${what} 왼쪽에는 변수가 와야 해요`,
        node.k === "num" ? "숫자에는 값을 넣을 수 없어요." : "값을 넣을 수 있는 변수나 배열 칸을 써 주세요.");
    }
    if (E.from && E.from.strlit || E.strlit) throw compileError(node.line, "문자열 상수에는 값을 넣을 수 없어요");
    if (E.isConst) {
      throw compileError(node.line, `const로 정한 ${E.varName ? `'${E.varName}'는` : "값은"} 바꿀 수 없어요`,
        "const는 '이 값은 바꾸지 않아요'라는 약속이에요. 정말 바꿔야 한다면 선언에서 const를 지워요.");
    }
    return E;
  }

  assign(node) {
    const { line } = node;
    const L = this.lvalue(node.l, `'${node.op}'`);
    const rt = this.rt;
    if (this.cpp && isStruct(L.t) && (node.op !== "=" || (L.t.methodMap && L.t.methodMap.has("operator=")))) {
      const R = this.expr(node.r);
      const U = this.userOp(node.op, [L, R], [node.l, node.r], line);
      if (U) return U;
      throw this.noOpError(node.op, [L, R], line);
    }
    if (isArr(L.t)) {
      const R = this.expr(node.r);
      throw compileError(line, "배열에는 = 로 한꺼번에 값을 넣을 수 없어요",
        R.strlit || isCharLike(L.t.of)
          ? `글자를 넣으려면 strcpy(${L.varName || "배열"}, "글자"); 를 써요. (#include <string.h> 필요)`
          : "반복문으로 한 칸씩 넣어 주세요.");
    }
    if (L.t.k === "file") throw compileError(line, "FILE에는 값을 넣을 수 없어요");
    const what = L.varName ? `'${L.varName}'에 넣는 값` : "넣는 값";
    if (isStruct(L.t)) {
      if (node.op !== "=") throw compileError(line, `구조체에는 '${node.op}' 계산을 쓸 수 없어요`, "멤버에 하나씩 계산해 주세요.");
      const R = this.value(this.expr(node.r), line);
      if (!sameType(R.t, L.t)) {
        throw compileError(line, "구조체 타입이 달라서 넣을 수 없어요", `${typeName(L.t)}에 ${typeName(R.t)}를 넣으려고 했어요.`);
      }
      return { t: L.t, ev: (f) => { const p = L.lv(f); const v = R.ev(f); rt.storeStruct(p, v, line); return v; } };
    }
    if (node.op === "=") {
      const R = this.conv(this.value(this.expr(node.r), line), L.t, line, what);
      if (L.set) {
        const set = L.set;
        return { t: L.t, ev: (f) => { const v = R.ev(f); set(f, v); return v; } };
      }
      return { t: L.t, ev: (f) => { const p = L.lv(f); const v = R.ev(f); rt.storeAt(p, v, line); return v; } };
    }
    if (isObj(L.t)) {
      if (L.t.k !== "string" || node.op !== "+=") throw compileError(line, `${friendlyType(L.t)}에는 '${node.op}'를 쓸 수 없어요`);
      const S = this.objRef(L, line);
      const add = this.bytesOf(this.value(this.expr(node.r), line), line, "+=");
      return { t: L.t, ev: (f) => { const st = S(f); setStr(st, strBytes(st).concat(add(f))); return cloneValue(L.t, st); } };
    }
    const op = node.op.slice(0, -1);
    const R = this.value(this.expr(node.r), line);
    // L op= R 을 L = L op R 처럼 계산해요 (L은 한 번만 찾아요).
    let p;
    const cur = { t: L.t, ev: () => rt.load(p, line) };
    const result = this.conv(this.binaryValues(op, cur, R, line), L.t, line, what);
    return {
      t: L.t,
      ev: (f) => {
        p = L.lv(f);
        const v = result.ev(f);
        rt.storeAt(p, v, line);
        return v;
      },
    };
  }

  unary(node) {
    const { op, line } = node;
    const rt = this.rt;
    if (op === "&") {
      const E = this.expr(node.e);
      if (E.builtinName) throw compileError(line, `표준 함수 '${E.builtinName}'의 주소는 쓸 수 없어요`);
      if (isFunc(E.t)) return { t: ptr(E.t), ev: E.ev, fnName: E.fnName };
      if (E.bitfield) throw compileError(line, "비트 필드에는 &를 붙일 수 없어요", "비트 필드는 바이트 단위 주소가 없어요. 일반 변수에 옮겨 담아서 쓰세요.");
      if (!E.lv) throw compileError(line, "숫자나 계산 결과에는 &를 붙일 수 없어요", "&는 변수나 배열 칸 앞에 붙여서 그 주소를 구해요.");
      const t = ptr(E.t);
      if (E.isConst) t.toConst = true;
      return { t, ev: E.lv, varName: E.varName };
    }
    if (op === "*") {
      const P = this.value(this.expr(node.e), line);
      if (!isPtr(P.t)) {
        throw compileError(line, "'*'는 주소(포인터) 앞에만 쓸 수 있어요", `${friendlyType(P.t)} 앞에 *를 붙였어요. 곱하기라면 양쪽에 값이 있는지 확인해 보세요.`);
      }
      if (isFunc(P.t.to)) return { t: P.t.to, ev: P.ev };
      if (isVoid(P.t.to)) throw compileError(line, "void* 가 가리키는 값은 바로 읽을 수 없어요", "먼저 (int *) 처럼 알맞은 타입으로 바꿔 주세요.");
      if (P.t.to.k === "file") throw compileError(line, "FILE 안의 값은 읽을 수 없어요");
      const lv = (f) => P.ev(f);
      return this.withLoad({ t: this.need(P.t.to, line), lv, isConst: Boolean(P.t.toConst) }, line);
    }
    const E = this.value(this.expr(node.e), line);
    if (this.cpp && isStruct(E.t)) {
      const U = this.userOp(op, [E], [node.e], line);
      if (U) return U;
      throw this.noOpError(op, [E], line);
    }
    if (op === "!" && E.t.k === "stream") {
      const S = E.ev;
      return { t: T.bool, ev: (f) => (rt.streamState(S(f)).fail ? 1 : 0) };
    }
    if (op === "!") {
      if (!isScalar(E.t)) throw compileError(line, "'!'는 참/거짓으로 볼 수 있는 값에만 쓸 수 있어요");
      return { t: this.boolT, ev: (f) => (truthy(E.ev(f)) ? 0 : 1), cv: E.cv !== undefined ? (truthy(E.cv) ? 0 : 1) : undefined };
    }
    if (!isArith(E.t)) throw compileError(line, `'${op}'는 숫자에만 쓸 수 있어요`);
    if (op === "~" && !isInt(E.t)) throw compileError(line, "'~'는 정수에만 쓸 수 있어요");
    const t = promote(E.t);
    const a = this.conv(E, t, line);
    let fn;
    if (op === "+") fn = (x) => x;
    else if (op === "-") {
      if (isFloat(t)) fn = (x) => -x;
      else if (is64(t)) fn = (x) => (t.unsigned ? BigInt.asUintN(64, -x) : BigInt.asIntN(64, -x));
      else fn = t.unsigned ? (x) => (-x) >>> 0 : (x) => (-x) | 0;
    } else if (is64(t)) fn = (x) => (t.unsigned ? BigInt.asUintN(64, ~x) : BigInt.asIntN(64, ~x));
    else fn = t.unsigned ? (x) => (~x) >>> 0 : (x) => ~x;
    if (a.cv !== undefined) {
      const v = fn(a.cv);
      return { t, ev: () => v, cv: v };
    }
    return { t, ev: (f) => fn(a.ev(f)) };
  }

  incdec(node, pre) {
    const { line } = node;
    const rt = this.rt;
    const L = this.lvalue(node.e, `'${node.op}'`);
    const t = L.t;
    if (this.cpp && isStruct(t)) {
      // ++a 는 operator++(), a++ 는 operator++(int)
      const raws = pre ? [L] : [L, { t: T.int, ev: () => 0, cv: 0 }];
      const nodes = pre ? [node.e] : [node.e, { k: "num", value: 0, type: T.int, line }];
      const U = this.userOp(node.op, raws, nodes, line);
      if (U) return U;
      throw compileError(line, `${typeName(t)}에는 ${pre ? `앞에 붙는 ${node.op}` : `뒤에 붙는 ${node.op}`} 연산자가 없어요`,
        pre ? `${typeName(t)} &operator${node.op}() { …; return *this; } 를 만들어요.` : `${typeName(t)} operator${node.op}(int) { … } 를 만들어요. (int는 뒤에 붙는다는 표시예요)`);
    }
    if (!isScalar(t)) throw compileError(line, `'${node.op}'는 숫자나 주소 변수에만 쓸 수 있어요`);
    const d = node.op === "++" ? 1 : -1;
    let step;
    if (isPtr(t)) {
      if (isVoid(t.to)) throw compileError(line, "void* 로는 주소 계산을 할 수 없어요");
      const stride = cellsDyn(this.need(t.to, line));
      if (typeof stride === "function") {
        throw compileError(line, `크기가 실행 중에 정해지는 배열의 포인터에는 '${node.op}'를 쓸 수 없어요`, "p = p + 1 처럼 써 주세요.");
      }
      step = (v) => { if (v === null) rt.check(null, line, false); return new Ptr(v.store, v.off + d * stride); };
    } else if (is64(t)) step = (v) => convert(v + BigInt(d), t, t);
    else if (isFloat(t)) step = (v) => convert(v + d, t, t);
    else step = (v) => convert(v + d, T.int, t);
    if (L.set) {
      const { ev: get, set } = L;
      return pre
        ? { t, ev: (f) => { const v = step(get(f)); set(f, v); return v; } }
        : { t, ev: (f) => { const old = get(f); set(f, step(old)); return old; } };
    }
    return {
      t,
      ev: (f) => {
        const p = L.lv(f);
        const old = rt.load(p, line);
        const v = step(old);
        rt.storeAt(p, v, line);
        return pre ? v : old;
      },
    };
  }

  index(node) {
    const { line } = node;
    const rt = this.rt;
    let B = this.expr(node.e);
    if (this.cpp && B.t.k === "map") return this.mapLookup(B, node.i, line, true);
    if (this.cpp && isObj(B.t) && B.t.k !== "string" && B.t.k !== "vector") throw compileError(line, `${B.t.name}에는 [ ]를 쓸 수 없어요`);
    if (this.cpp && isObj(B.t)) return this.objIndex(B, node.i, line, false);
    if (this.cpp && isStruct(B.t)) {
      const Ix = this.expr(node.i);
      const U = this.userOp("[]", [B, Ix], [node.e, node.i], line);
      if (U) return U;
      throw this.noOpError("[]", [B, Ix], line);
    }
    let I = this.expr(node.i);
    if (B.fnName) throw compileError(line, `함수 '${B.fnName}'에는 [ ]를 쓸 수 없어요`);
    B = this.value(B, line);
    I = this.value(I, line);
    if (isInt(B.t) && isPtr(I.t)) [B, I] = [I, B];
    if (!isPtr(B.t)) {
      const name = node.e.k === "id" ? `'${node.e.name}'는` : "이 값은";
      throw compileError(line, `${name} 배열이 아니라서 [ ]를 쓸 수 없어요`, `${friendlyType(B.t)}예요. 배열은 int a[10]; 처럼 만들어요.`);
    }
    if (!isInt(I.t)) {
      throw compileError(line, "배열 번호는 정수여야 해요", isFloat(I.t) ? "실수를 번호로 쓰려면 (int)를 붙여 정수로 바꿔 주세요." : "");
    }
    const elem = this.need(B.t.to, line);
    if (isVoid(elem)) throw compileError(line, "void* 에는 [ ]를 쓸 수 없어요", "먼저 알맞은 타입의 포인터로 바꿔 주세요.");
    if (isFunc(elem)) throw compileError(line, "함수 포인터에는 [ ]를 쓸 수 없어요");
    const stride = cellsDyn(elem);
    const lv = typeof stride === "function"
      ? (f) => {
        const p = B.ev(f);
        if (p === null) rt.check(null, line, false);
        return new Ptr(p.store, p.off + Number(I.ev(f)) * stride(f));
      }
      : (f) => {
        const p = B.ev(f);
        if (p === null) rt.check(null, line, false);
        return new Ptr(p.store, p.off + Number(I.ev(f)) * stride);
      };
    const E = { t: elem, lv, isConst: Boolean(B.t.toConst) };
    if (isArr(elem) && B.t.toConst) E.isConst = true;
    return this.withLoad(E, line);
  }

  cast(node) {
    const { line } = node;
    const to = this.resolveType(node.type);
    const E0 = this.expr(node.e);
    if (isVoid(to)) return { t: T.void, ev: E0.ev || E0.lv || (() => undefined) };
    const E = this.value(E0, line);
    if (isArith(to) && isArith(E.t)) return this.conv(E, to, line);
    if (isPtr(to)) {
      if (E.isNull) return { t: to, ev: () => null, isNull: true, cv: null };
      if (isPtr(E.t)) {
        const a = E.t.to;
        const b = to.to;
        if (isArith(a) && isArith(b) && (a.size !== b.size || a.k !== b.k)) {
          throw compileError(line, `${typeName(E.t)}를 ${typeName(to)}로 바꿔서 메모리를 읽는 건 지원하지 않아요`,
            "이 실행기는 값을 바이트로 쪼개 두지 않아서, 다른 크기의 타입으로 읽으면 결과가 틀려요. 같은 메모리를 다른 타입으로 보려면 union을 써 보세요.");
        }
        if (this.cpp && isStruct(a) && isStruct(b) && a !== b) {
          const up = this.baseOff(a, b);
          const down = this.baseOff(b, a);
          if (up !== null || down !== null) {
            const off = up !== null ? up : -down;
            const ev = E.ev;
            return { t: to, ev: (f) => { const q = ev(f); return q === null ? null : new Ptr(q.store, q.off + off); } };
          }
        }
        if (isVoid(E.t.to) && !isVoid(to.to) && !isFunc(to.to)) {
          const target = this.need(to.to, line);
          return { t: to, ev: (f) => retypeHeap(E.ev(f), target, line) };
        }
        return { t: to, ev: E.ev };
      }
      throw compileError(line, "정수를 주소(포인터)로 바꾸는 건 지원하지 않아요");
    }
    if (isPtr(E.t) && isInt(to) && to.bits === 1) return this.conv(E, to, line);
    if (isPtr(E.t)) throw compileError(line, "주소(포인터)를 숫자로 바꾸는 건 지원하지 않아요");
    throw compileError(line, `${typeName(E.t)}를 ${typeName(to)}로 바꿀 수 없어요`);
  }

  // ---------- 함수 호출 ----------
  call(node) {
    const { line } = node;
    if (this.cpp && node.callee.k === "member") {
      if (node.callee.arrow) {
        const P = this.value(this.expr(node.callee.e), line);
        if (isPtr(P.t) && isStruct(P.t.to) && P.t.to.methodMap) {
          return this.methodCall(P.t.to, P.ev, Boolean(P.t.toConst), node.callee.name, node);
        }
        if (isPtr(P.t) && isObj(P.t.to)) {
          return this.objMethod(this.withLoad({ t: P.t.to, lv: P.ev, isConst: Boolean(P.t.toConst) }, line), node.callee.name, node);
        }
      } else {
        const B = this.expr(node.callee.e);
        if (B.t.k === "stream") return this.streamMethod(B, node.callee.name, node);
        if (isStruct(B.t) && B.t.methodMap) return this.methodCall(B.t, this.selfOf(B, line), Boolean(B.isConst), node.callee.name, node);
        if (isObj(B.t)) return this.objMethod(B, node.callee.name, node);
      }
    }
    if (node.callee.k === "id") {
      const cls = this.cpp && this.fn ? this.fn.cls : null;
      if (cls && !this.lookupLocal(node.callee.name)) {
        // 멤버 함수 안에서 다른 멤버 함수 부르기: add() → this->add()
        const qual = node.callee.name.lastIndexOf("::");
        if (qual > 0 && !this.fn.isStatic) {
          // Animal::speak() : 부모 클래스의 함수를 (가상 함수라도) 그대로 불러요
          const ownerName = node.callee.name.slice(0, qual);
          const member = node.callee.name.slice(qual + 2);
          const baseCls = this.classMap.get(ownerName) || [...this.classMap.values()].find((c) => c.tag === ownerName);
          const off = baseCls ? this.baseOff(cls, baseCls) : null;
          if (baseCls && off !== null && baseCls.methodMap.has(member)) {
            const self = this.identifier({ k: "id", name: "this", line });
            const sev = self.ev;
            const selfEv = off ? (f) => { const p = sev(f); return new Ptr(p.store, p.off + off); } : sev;
            const pre = node.args.map((a) => (a.k === "initlist" ? { t: { k: "initlist" }, initlist: true } : this.expr(a)));
            const group = baseCls.methodMap.get(member);
            const fi = group.length > 1 ? this.pickOverload(group, pre, node, member) : group[0];
            return this.invokeMember(baseCls, fi, selfEv, Boolean(self.t.toConst), pre, node, member, true);
          }
        }
        if (this.findMethod(cls, node.callee.name)) {
          if (this.fn.isStatic) throw compileError(line, `static 함수에서는 멤버 함수 ${node.callee.name}()를 부를 수 없어요`);
          const self = this.identifier({ k: "id", name: "this", line });
          return this.methodCall(cls, self.ev, Boolean(self.t.toConst), node.callee.name, node);
        }
        if (cls.staticFns.has(node.callee.name)) return this.call({ ...node, callee: { ...node.callee, name: `${cls.qname || cls.tag}::${node.callee.name}` } });
      }
      let name = this.resolveName(node.callee.name);
      const info = this.lookup(name);
      if (this.cpp && !info && !this.funcs.has(name)) {
        const base = this.stdName(name);
        if (base !== null && MANIP_MAKERS[base]) {
          this.needHeader("iomanip", `std::${base}`, line);
          if (node.args.length !== 1) throw compileError(line, `${base}에는 값 하나를 넣어요`, `예: ${base}(2)`);
          const A = this.conv(this.value(this.expr(node.args[0]), line), T.int, line, `${base}의 값`);
          const make = MANIP_MAKERS[base];
          return { t: MANIP, ev: (f) => make(Number(A.ev(f))) };
        }
        if (MANIP_MAKERS[name]) this.stdIdentifier(name, line); // using이 없다고 알려 줘요
        if (base === "min" || base === "max") return this.stdMinMax(base, node);
        if (base === "swap") return this.stdSwap(node);
        if (base !== null && ALGOS.has(base)) return this.stdAlgo(base, node);
        if (STR_FUNCS.has(base)) return this.stdStrFunc(base, node);
        if (base === null && STR_FUNCS.has(name)) {
          throw compileError(line, `'${name}'는 std::${name}이에요`, `맨 위에 using namespace std; 를 넣거나 std::${name} 처럼 써요.`);
        }
        if (name.startsWith("std::")) {
          if (!BUILTINS[base]) this.stdIdentifier(name, line);
          name = base;
        } else if (!BUILTINS[name] && Object.hasOwn(STD_LATER, name)) {
          throw compileError(line, `C++의 ${name}()은 아직 준비 중이에요 (C++ ${STD_LATER[name]}단계)`, "지금은 C 방식의 함수와 cout, cin을 쓸 수 있어요.");
        }
      }
      if (!info && ["va_start", "va_end", "va_copy"].includes(name) && this.hasHeader("stdarg.h")) {
        return this.stdarg(name, node);
      }
      if (!info) {
        const user = this.funcs.get(name);
        const tl = this.cpp ? this.templates.get(name) : null;
        if (user && !node.callee.targs) {
          // 보통 함수가 맞지 않으면 같은 이름의 함수 템플릿을 써 봐요 (py_str(int) 와 py_str(vector<T>))
          if (tl && tl[0].kind === "func" && user.overloads.length) {
            const pre = node.args.map((a) => (a.k === "initlist" ? { t: { k: "initlist" }, initlist: true } : this.expr(a)));
            if (!this.tryPick(user.overloads, pre, node.line, name)) return this.callTemplate(tl, node, null);
          }
          return this.callUser(user, node);
        }
        if (tl && tl[0].kind === "func") return this.callTemplate(tl, node, node.callee.targs);
        const b = BUILTINS[name];
        if (b) return this.callBuiltin(name, b, node);
        const all = [...this.funcs.keys(), ...Object.keys(BUILTINS).filter((n) => this.hasHeader(BUILTINS[n].header))];
        throw compileError(line, `'${name}' 함수를 찾을 수 없어요`,
          `함수를 만들었는지, 이름이 맞는지 확인해 보세요.${suggest(name, all)}`);
      }
    }
    // 함수 포인터로 부르기: fp(1, 2), (*fp)(1, 2), ops[i](1, 2)
    const C = this.value(this.expr(node.callee), line);
    if (C.t.k === "lambda") {
      const lev = C.ev;
      return this.callWith(C.t.ftype, node, "람다", (f, vals) => lev(f).call(vals));
    }
    if (this.cpp && isStruct(C.t)) {
      const raws = [C, ...node.args.map((a) => this.expr(a))];
      const U = this.userOp("()", raws, [node.callee, ...node.args], line);
      if (U) return U;
      throw this.noOpError("()", raws, line);
    }
    if (!isFuncPtr(C.t)) {
      const name = node.callee.k === "id" ? `'${node.callee.name}'는` : "이 값은";
      throw compileError(line, `${name} 함수가 아니라서 ( )를 붙일 수 없어요`, `${friendlyType(C.t)}예요.`);
    }
    const ftype = C.t.to;
    const getRef = C.ev;
    const rt = this.rt;
    return this.callWith(ftype, node, "함수 포인터", (f, vals, used, types) => {
      const ref = getRef(f);
      return rt.callFn(ref, vals, line, used, types);
    });
  }

  /** <stdarg.h>: va_start(목록, 마지막 매개변수), va_end(목록), va_copy(새 목록, 목록) */
  stdarg(name, node) {
    const { line } = node;
    const rt = this.rt;
    const need = { va_start: 2, va_end: 1, va_copy: 2 }[name];
    if (node.args.length !== need) throw this.argCountError(name, need, node.args.length, line);
    const list = this.lvalue(node.args[0], name);
    if (list.t.k !== "valist") throw compileError(line, `${name}의 첫 번째 값에는 va_list 변수가 와야 해요`);
    if (name === "va_end") return { t: T.void, ev: (f) => { rt.storeAt(list.lv(f), null, line); } };
    if (name === "va_copy") {
      const src = this.value(this.expr(node.args[1]), line);
      if (src.t.k !== "valist") throw compileError(line, "va_copy의 두 번째 값에는 va_list가 와야 해요");
      return { t: T.void, ev: (f) => { const c = src.ev(f); rt.storeAt(list.lv(f), c && { args: c.args, i: c.i }, line); } };
    }
    const fn = this.fn;
    if (!fn.type.variadic) {
      throw compileError(line, "va_start는 ... 이 있는 함수 안에서만 쓸 수 있어요", "예: int sum(int count, ...) { va_list args; va_start(args, count); ... }");
    }
    const last = fn.params[fn.params.length - 1];
    const arg = node.args[1];
    if (!last || arg.k !== "id" || arg.name !== last.name) {
      throw compileError(line, "va_start의 두 번째 값은 ... 바로 앞 매개변수의 이름이에요", last ? `예: va_start(${node.args[0].name || "args"}, ${last.name});` : "");
    }
    return { t: T.void, ev: (f) => { rt.storeAt(list.lv(f), { args: f.varargs, i: 0 }, line); } };
  }

  /** 복합 리터럴: (int[]){1, 2, 3} 처럼 이름 없이 만드는 값 */
  compound(node) {
    const { line } = node;
    if (this.cpp && isStruct(node.type) && node.type.isCppClass && node.type.ctors && node.type.ctors.some((c) => !c.implicit)) {
      return this.exprInner({ k: "construct", type: node.type, list: node.init, line });
    }
    const type = this.resolveType(node.type, { initLen: this.initLength(node.type, node.init) });
    if (isVoid(type) || isFunc(type)) throw compileError(line, "복합 리터럴의 타입이 올바르지 않아요");
    const size = cells(type);
    const init = this.initializer(type, node.init, line, "복합 리터럴");
    return this.withLoad({
      t: type,
      lv: (f) => {
        const st = new Store(size, "복합 리터럴", type);
        init(f, st);
        return new Ptr(st, 0);
      },
    }, line);
  }

  vaArg(node) {
    const { line } = node;
    const rt = this.rt;
    const list = this.value(this.expr(node.e), line);
    if (list.t.k !== "valist") throw compileError(line, "va_arg의 첫 번째 값에는 va_list 변수가 와야 해요");
    const want = this.resolveType(node.type);
    if ((isInt(want) && want.rank < T.int.rank) || (isFloat(want) && want.bits === 32)) {
      throw compileError(line, `va_arg로는 ${typeName(want)}를 꺼낼 수 없어요`,
        isFloat(want) ? "float 값은 넘길 때 double이 돼요. va_arg(args, double)로 꺼내요." : "char, short 값은 넘길 때 int가 돼요. va_arg(args, int)로 꺼내요.");
    }
    return {
      t: want,
      ev: (f) => {
        const cur = list.ev(f);
        if (!cur) throw runtimeError(line, "va_start를 먼저 불러야 해요", "va_arg를 쓰기 전에 va_start(목록, 마지막 매개변수); 를 불러요.");
        if (cur.i >= cur.args.length) {
          throw runtimeError(line, "넘겨받은 값보다 더 많이 꺼냈어요",
            `이 함수에는 ... 자리에 값이 ${cur.args.length}개 넘어왔는데 ${cur.i + 1}번째를 꺼내려고 했어요. 개수를 함께 넘겨서 그만큼만 꺼내요.`);
        }
        const { v, t } = cur.args[cur.i++];
        const kind = (x) => (isFloat(x) ? "실수" : isPtr(x) ? "주소" : isStruct(x) ? "구조체" : "정수");
        if (kind(t) !== kind(want)) {
          throw runtimeError(line, `va_arg로 ${typeName(want)}를 꺼냈는데 넘어온 값은 ${typeName(t)}예요`,
            `넘긴 값의 종류(${kind(t)})에 맞는 타입으로 꺼내 주세요.`);
        }
        return isArith(want) ? convert(v, t, want) : v;
      },
    };
  }

  callUser(fi, node) {
    let pre = null;
    if (fi.overloads && fi.overloads.length > 1) {
      pre = node.args.map((a) => (a.k === "initlist" ? { t: { k: "initlist" }, initlist: true } : this.expr(a)));
      fi = this.pickOverload(fi.overloads, pre, node, fi.name);
    }
    const target = fi;
    return this.callWith(fi.type, node, fi.name, (f, vals, used, types) => this.invoke(target, vals, node.line, used, types), fi, pre);
  }

  callWith(ftype, node, name, run, fi = null, pre = null) {
    const { line } = node;
    const params = ftype.params;
    const loose = ftype.noProto && !(fi && fi.def);
    const need = params.filter((p) => !p.dflt).length; // 기본 인자가 있는 매개변수는 빼도 돼요
    const countOk = ftype.variadic ? node.args.length >= params.length : node.args.length >= need && node.args.length <= params.length;
    if (!loose && !countOk) {
      if (ftype.variadic) throw compileError(line, `함수 '${name}'에는 값이 적어도 ${params.length}개 필요한데 ${node.args.length}개를 넣었어요`);
      if (need !== params.length) throw compileError(line, `함수 '${name}'에는 값 ${need}~${params.length}개가 필요한데 ${node.args.length}개를 넣었어요`);
      throw this.argCountError(name, params.length, node.args.length, line);
    }
    const extraTypes = [];
    const argNodes = [...node.args];
    for (let i = node.args.length; i < params.length && !ftype.variadic; i++) argNodes.push(params[i].dflt);
    const args = argNodes.map((a, i) => {
      if (a && a.k === "initlist") {
        const pt = params[i] ? params[i].type : null;
        const target = pt && pt.k === "ref" ? pt.to : pt;
        if (!target || !(isStruct(target) || isObj(target))) throw compileError(line, `'${name}'의 ${i + 1}번째 값에는 { } 를 쓸 수 없어요`);
        const make = this.elemValue(target, a, line, `'${name}'의 ${i + 1}번째 값`);
        if (pt.k === "ref") {
          if (!pt.toConst) throw compileError(line, `{ } 값은 ${typeName(pt)}로 받을 수 없어요`, `const ${typeName(target)} & 로 받아 주세요.`);
          return { ev: (f) => { const st = new Store(cells(target), "임시 값", target); st.cells = make(f); return new Ptr(st, 0); } };
        }
        return { ev: isStruct(target) ? make : (f) => make(f)[0] };
      }
      const raw = pre && pre[i] && !pre[i].initlist ? pre[i] : this.expr(a);
      if (params[i] && isStruct(params[i].type) && sameType(raw.t, params[i].type)) this.elide(raw); // 값 매개변수를 바로 만들어요
      if (params[i] && params[i].type.k === "ref") return { ev: this.bindRef(params[i].type, raw, line, `'${name}'의 ${i + 1}번째 값`) };
      if (this.cpp && params[i] && isStruct(params[i].type) && this.copyCtor(params[i].type) && sameType(raw.t, params[i].type) && a && a.k && raw.lv) {
        // 값으로 넘기면 복사 생성자로 복사본을 만들어요
        const pt = params[i].type;
        const make = this.classInit(pt, { k: "ctor", args: [a], line }, line, `'${name}'의 ${i + 1}번째 값`);
        const zeros = zerosOf(pt);
        return { ev: (f) => { const st = new Store(cells(pt), "복사본", pt); st.cells = zeros.slice(); make(f, new Ptr(st, 0)); return st.cells; } };
      }
      const E = this.value(raw, line);
      if (params[i]) return this.conv(E, params[i].type, line, `'${name}'의 ${i + 1}번째 값`);
      // ... 자리의 값: char, short는 int로, float은 double로 커져서 넘어가요
      const V = isFloat(E.t) ? this.conv(E, T.double, line) : isInt(E.t) ? this.conv(E, promote(E.t), line) : E;
      extraTypes.push(V.t);
      return V;
    }).map((E) => E.ev);
    const used = !node.unused;
    const n = args.length;
    const ev = (f) => {
      const vals = new Array(n);
      for (let i = 0; i < n; i++) vals[i] = args[i](f);
      return run(f, vals, used, extraTypes);
    };
    // 참조를 돌려주는 함수: 결과가 변수처럼 쓰여요 (f() = 3;)
    if (ftype.ret.k === "ref") return this.withLoad({ t: ftype.ret.to, lv: ev, isConst: Boolean(ftype.ret.toConst) }, line);
    return { t: ftype.ret, ev };
  }

  argCountError(name, need, got, line) {
    return compileError(line, `함수 '${name}'에는 값 ${need}개가 필요한데 ${got}개를 넣었어요`);
  }

  invoke(fi, vals, line, used, extraTypes = []) {
    const rt = this.rt;
    if (!fi.body) throw runtimeError(line, `함수 '${fi.name}'의 내용({ … })이 없어요`, "선언만 하고 만들지 않은 함수예요.");
    if (++rt.depth > MAX_DEPTH) {
      rt.depth = 0;
      throw runtimeError(line, "함수가 자기 자신을 너무 깊이 불렀어요", `${MAX_DEPTH}번 넘게 들어갔어요. 재귀 함수에 멈추는 조건(if ...: return)이 있는지 확인해 보세요.`);
    }
    const frame = new Array(fi.slotCount);
    for (let i = 0; i < fi.params.length; i++) {
      const p = fi.params[i];
      const st = new Store(p.cells, p.name, p.type);
      if (p.cells === 1 && !isStruct(p.type)) st.cells[0] = vals[i]; // 멤버가 하나인 구조체도 칸 배열이에요
      else st.cells = vals[i].slice(); // 구조체는 복사해서 넘겨요
      frame[p.slot] = st;
    }
    if (fi.type.variadic) {
      frame.varargs = vals.slice(fi.params.length).map((v, i) => ({ v, t: extraTypes[i] || T.int }));
    }
    rt.stack.push({ fi, frame });
    const jmpCtx = rt.jmpCtx;
    rt.jmpCtx = null;
    const code = fi.body(frame);
    rt.jmpCtx = jmpCtx;
    rt.stack.pop();
    rt.depth--;
    if (fi.name === "main") rt.mainFrame = frame;
    if (code === RETURN) {
      const v = rt.ret;
      rt.ret = undefined;
      return v;
    }
    if (fi.name === "main") return 0;
    if (!isVoid(fi.type.ret) && used) {
      throw runtimeError(fi.endLine, `함수 '${fi.name}'가 값을 돌려주지 않고 끝났어요`, "모든 경우에 return 값; 이 있는지 확인해 보세요.");
    }
    return undefined;
  }

  checkFormat(name, kind, fmtNode, args, line) {
    if (!fmtNode || fmtNode.k !== "str") return;
    const parts = parseFormat(fmtNode.bytes).filter((p) => p.spec && p.spec.conv !== "%");
    const wanted = [];
    for (const { spec } of parts) {
      if (kind === "scanf" && spec.conv === "[") spec.ok = true;
      if (!spec.ok) {
        throw compileError(line, `${name}의 형식 '%${spec.conv || ""}'를 알 수 없어요`,
          "자주 쓰는 형식: %d 정수, %f 실수, %c 글자, %s 문자열, %% 는 % 기호.");
      }
      if (kind === "printf" && spec.width === "*") wanted.push({ spec, star: true });
      if (kind === "printf" && spec.prec === "*") wanted.push({ spec, star: true });
      if (kind === "scanf" && spec.width === "*") continue; // %*d 는 읽기만 하고 값을 넣지 않아요
      wanted.push({ spec });
    }
    if (wanted.length !== args.length) {
      const fewer = args.length < wanted.length;
      throw compileError(line, `${name}의 형식(%)은 ${wanted.length}개인데 값은 ${args.length}개예요`,
        fewer ? "% 개수만큼 값을 넣어 주세요." : "값이 너무 많아요. 형식 문자열에 %가 빠졌는지 확인해 보세요.");
    }
    wanted.forEach(({ spec, star }, i) => {
      const E = args[i];
      const t = E.t;
      const c = spec.conv;
      const pos = `${i + 1}번째 값`;
      if (isStruct(t)) {
        throw compileError(line, `구조체는 ${name}로 한 번에 ${kind === "printf" ? "출력" : "입력"}할 수 없어요`,
          `멤버를 하나씩 써 주세요. 예: ${E.varName || "p"}.멤버 (${pos})`);
      }
      if (kind === "printf") {
        if (star) {
          if (!isInt(t)) throw compileError(line, `${name}의 * 자리에는 정수가 와야 해요`);
          return;
        }
        if ("diouxXc".includes(c)) {
          if (isFloat(t)) {
            throw compileError(line, `%${c}에는 정수를 넣어야 하는데 실수(${t.name})를 넣었어요`,
              `실수는 %f로 출력해요. 정수로 출력하려면 (int)를 붙여요. (${pos})`);
          }
          if (isPtr(t)) {
            throw compileError(line, `%${c}에는 정수를 넣어야 하는데 ${friendlyType(t)}를 넣었어요`,
              isCharLike(t.to) ? `문자열은 %s로 출력해요. (${pos})` : `주소는 %p로 출력해요. (${pos})`);
          }
        } else if ("fFeEgG".includes(c)) {
          if (!isFloat(t)) {
            throw compileError(line, `%${c}에는 실수를 넣어야 하는데 ${friendlyType(t)}를 넣었어요`,
              `정수는 %d로 출력하거나, (double)을 붙여 실수로 바꿔 주세요. (${pos})`);
          }
        } else if (c === "s") {
          if (!isPtr(t) || !isCharLike(t.to)) {
            throw compileError(line, `%s에는 문자열을 넣어야 하는데 ${friendlyType(t)}를 넣었어요`,
              isInt(t) && t.bits === 8 || E.charLit ? `글자 하나는 %c로 출력해요. (${pos})` : `(${pos})`);
          }
        } else if (c === "p") {
          if (!isPtr(t)) throw compileError(line, `%p에는 주소(포인터)를 넣어야 해요 (${pos})`);
        }
        return;
      }
      // scanf
      if (isPtr(t) && t.toConst) {
        throw compileError(line, "const로 정한 변수에는 scanf로 값을 넣을 수 없어요", `const를 지우거나 다른 변수에 읽어 주세요. (${pos})`);
      }
      if (!isPtr(t)) {
        const varName = E.from ? null : node2name(E);
        throw compileError(line, "scanf로 읽을 변수 앞에는 &를 붙여야 해요",
          `scanf는 값을 넣을 곳의 주소가 필요해요. 예: scanf("%${c}", &${varName || "변수"});`);
      }
      let target = t.to;
      if (isArr(target)) target = target.of;
      const want = (ok, msg) => { if (!ok) throw compileError(line, msg[0], `${msg[1]} (${pos})`); };
      if ("diouxX".includes(c)) {
        want(isInt(target) && target.bits > 8 || isInt(target) && spec.len === "hh",
          [`%${c}는 정수 변수에 읽어요`, isFloat(target) ? `${target.name} 변수에는 %${target.bits === 64 ? "lf" : "f"}를 써요.` : `${friendlyType(target)}에는 쓸 수 없어요.`]);
        if (is64(target) && !["l", "ll", "j", "z", "t"].includes(spec.len)) {
          throw compileError(line, `${target.name} 변수에는 %l${c}를 써요 (${pos})`);
        }
      } else if ("fFeEgG".includes(c)) {
        want(isFloat(target), [`%${c}는 실수 변수에 읽어요`, isInt(target) ? "정수 변수에는 %d를 써요." : ""]);
        if (target.bits === 64 && spec.len !== "l" && spec.len !== "L") {
          throw compileError(line, "double 변수에는 %f 대신 %lf를 써야 해요", `scanf에서 %f는 float용이에요. (${pos})`);
        }
        if (target.bits === 32 && spec.len === "l") {
          throw compileError(line, "float 변수에는 %lf 대신 %f를 써요", `(${pos})`);
        }
      } else if (c === "c") {
        want(isCharLike(target), ["%c는 char 변수에 읽어요", `${friendlyType(target)}에는 %d를 써요.`]);
      } else if (c === "s" || c === "[") {
        want(isCharLike(target), [`%${c}는 char 배열에 읽어요`, "예: char name[20]; scanf(\"%s\", name);"]);
      }
    });

    function node2name(E) {
      return E.varName || null;
    }
  }

  callBuiltin(name, b, node) {
    const { line } = node;
    const rt = this.rt;
    this.needHeader(b.header, name, line);
    const params = b.params.map((p) => this.btype(p, line));
    const nfixed = params.length;
    const nmin = b.min ?? nfixed; // 게임 명령처럼 뒤쪽 값을 빼도 되는 함수 (빼면 impl 이 기본값을 써요)
    if (node.args.length < nmin || (!b.variadic && node.args.length > nfixed)) {
      if (nmin !== nfixed && node.args.length >= 0) {
        throw compileError(line, `${name}에는 값을 ${nmin}~${nfixed}개 넣어요`, `지금 ${node.args.length}개를 넣었어요.`);
      }
      throw this.argCountError(name, nfixed, node.args.length, line);
    }
    const raw = node.args.map((a) => {
      const E = this.expr(a);
      if (a.k === "num" && a.isChar) E.charLit = true;
      return E;
    });
    const vals = raw.map((E) => {
      const V = this.value(E, line);
      V.charLit = E.charLit;
      V.varName = E.varName;
      return V;
    });
    for (const i of b.writes || []) {
      if (vals[i] && isPtr(vals[i].t) && vals[i].t.toConst) {
        throw compileError(line, `const로 정한 곳에는 ${name}로 값을 넣을 수 없어요`, `${vals[i].varName ? `'${vals[i].varName}'는 ` : ""}const라서 바꿀 수 없어요.`);
      }
    }
    if (b.format) {
      const fi = b.formatIndex || 0;
      this.checkFormat(name, b.format, node.args[fi], vals.slice(fi + 1), line);
    }
    const args = vals.map((E, i) => {
      if (i < nfixed) {
        const pt = params[i];
        if (pt === TEXT) return this.textArg(E, name, i, line);
        if (pt === FILE_T) {
          if (!isPtr(E.t) || E.t.to.k !== "file") {
            throw compileError(line, `${name}의 ${i + 1}번째 값에는 파일(FILE *)이 와야 해요`, "fopen으로 연 파일이나 stdin, stdout을 넣어요.");
          }
          return E;
        }
        return this.conv(E, pt, line, `'${name}'의 ${i + 1}번째 값`);
      }
      // 가변 인자는 기본 승격을 해요 (float → double, char/short → int).
      if (isFloat(E.t)) return this.conv(E, T.double, line);
      if (isInt(E.t)) return this.conv(E, promote(E.t), line);
      return E;
    });
    const types = args.map((E) => E.t);
    const evs = args.map((E) => E.ev);
    const n = evs.length;
    const impl = b.impl;
    return {
      t: this.btype(b.ret, line),
      ev: (f) => {
        const vs = new Array(n);
        for (let i = 0; i < n; i++) vs[i] = evs[i](f);
        return impl(rt, vs, line, types);
      },
    };
  }

  /** 글자 매개변수 (게임 명령): char * 문자열이나 std::string 을 JS 글자로 */
  textArg(E, name, i, line) {
    const rt = this.rt;
    const ev = E.ev;
    const decoder = new TextDecoder();
    if (E.t.k === "string") return { t: TEXT, ev: (f) => decoder.decode(Uint8Array.from(strBytes(ev(f)))) };
    if (isPtr(E.t) && isCharLike(E.t.to)) {
      return {
        t: TEXT,
        ev: (f) => {
          const p = ev(f);
          if (p === null) throw runtimeError(line, `${name}의 ${i + 1}번째 값이 NULL 이에요`, "글자(문자열)를 넣어 주세요.");
          return decoder.decode(Uint8Array.from(rt.readCString(p, line)));
        },
      };
    }
    throw compileError(line, `'${name}'의 ${i + 1}번째 값에는 글자(문자열)를 넣어요`,
      isArith(E.t) ? (this.cpp ? "숫자를 글자로 바꾸려면 to_string(x) 를 써요." : "숫자를 글자로 바꾸려면 sprintf(buf, \"%d\", x) 로 글자를 만들어요.") : `${friendlyType(E.t)}를 넣었어요.`);
  }

  // ---------- 초기화 ----------
  constIndex(node, line) {
    const E = this.value(this.expr(node), line);
    if (E.cv === undefined || !isInt(E.t)) throw compileError(line, "[번호] = 의 번호는 정수 상수여야 해요");
    return Number(E.cv);
  }

  initLength(type, init) {
    if (!isArr(type) || type.lenExpr !== null || !init) return null;
    if (init.k === "str") return init.bytes.length + 1;
    if (init.k !== "initlist") return null;
    const items = init.items;
    if (type.of.k === "array" && items.length && items.every((x) => x.k !== "initlist" && x.k !== "str" && x.k !== "desig")) {
      const inner = this.resolveType(type.of);
      return Math.ceil(items.length / cells(inner));
    }
    let idx = 0;
    let max = 0;
    for (const x of items) {
      if (x.k === "desig" && x.index) idx = this.constIndex(x.index, x.line);
      idx++;
      max = Math.max(max, idx);
    }
    return max;
  }

  /** 처음 값 넣기: (frame, store) => void 를 돌려줘요. */
  initializer(type, init, line, name) {
    if (!init) return null;
    if (isObj(type)) {
      const ev = this.objectValue(type, init, line, name);
      return (f, st) => { st.cells[0] = ev(f); };
    }
    if (init.k === "ctor") {
      // int x(5); 는 int x = 5; 와 같아요
      if (init.args.length !== 1 || isStruct(type) || isArr(type)) {
        throw compileError(line, `'${name}'의 괄호 안 처음 값이 맞지 않아요`, isStruct(type) ? "생성자는 C++ 3단계(클래스)에서 지원해요. { } 로 처음 값을 넣어 주세요." : "값 하나를 넣어요.");
      }
      init = init.args[0];
    }
    if (isArr(type) || (isStruct(type) && init.k === "initlist")) {
      // 묶음(배열, 구조체): 먼저 모두 0으로 채우고, 적힌 값만 넣어요 (C 규칙)
      const zeros = zerosOf(type);
      const entries = [];
      this.place(type, init, 0, entries, line, name);
      return (f, st) => {
        for (let i = 0; i < zeros.length; i++) st.cells[i] = zeros[i];
        for (const e of entries) {
          if (e.n) {
            const v = e.ev(f);
            for (let k = 0; k < e.n; k++) st.cells[e.off + k] = v[k];
          } else st.cells[e.off] = e.ev(f);
          if (e.tag) (st.unionTags || (st.unionTags = new Map())).set(e.off, e.tag);
        }
      };
    }
    if (isStruct(type)) {
      const E = this.conv(this.value(this.expr(init), line), type, line, `'${name}'의 처음 값`);
      return (f, st) => {
        const v = E.ev(f);
        for (let k = 0; k < v.length; k++) st.cells[k] = v[k];
      };
    }
    const entries = [];
    this.place(type, init, 0, entries, line, name);
    const ev = entries[0].ev;
    return (f, st) => { st.cells[0] = ev(f); };
  }

  charHint(E, node) {
    if (node.k === "str") E.strChar = true;
    return E;
  }

  /** 처음 값 하나를 off 위치에 놓아요. */
  place(type, init, off, entries, line, name) {
    if (isObj(type)) {
      entries.push({ off, ev: this.objectValue(type, init, line, name) });
      return undefined;
    }
    if (isArr(type)) return this.flattenArray(type, init, off, entries, line, name);
    if (isStruct(type)) {
      if (init.k === "initlist") return this.flattenStruct(type, init, off, entries, line, name);
      const E = this.conv(this.value(this.expr(init), line), type, line, `'${name}'의 처음 값`);
      entries.push({ off, ev: E.ev, n: cells(type) });
      return undefined;
    }
    let node = init;
    if (init.k === "initlist") {
      if (init.items.length !== 1) throw compileError(line, `'${name}'는 값이 하나라서 { } 안에 하나만 넣을 수 있어요`);
      node = init.items[0];
    }
    if (node.k === "desig" || node.k === "initlist") throw compileError(line, `'${name}'의 처음 값 모양이 맞지 않아요`);
    const E = this.conv(this.value(this.charHint(this.expr(node), node), line), type, line, `'${name}'의 처음 값`);
    entries.push({ off, ev: E.ev });
    return undefined;
  }

  flattenStruct(st, init, base, entries, line, name) {
    this.layout(st, line);
    let fi = 0;
    for (let x of init.items) {
      if (x.k === "desig") {
        if (x.field == null) throw compileError(line, "구조체에는 [번호] = 를 쓸 수 없어요", "멤버 이름으로 .이름 = 값 처럼 써요.");
        fi = st.fields.findIndex((f) => f.name === x.field);
        if (fi < 0) {
          const names = st.fields.map((f) => f.name);
          throw compileError(line, `${typeName(st)}에는 '${x.field}' 멤버가 없어요`, `있는 멤버: ${names.join(", ")}.${suggest(x.field, names)}`);
        }
        x = x.init;
      }
      if (fi >= st.fields.length) {
        throw compileError(line, `'${name}'의 처음 값이 멤버 수(${st.fields.length}개)보다 많아요`);
      }
      if (st.isUnion && init.items.length > 1) {
        throw compileError(line, `공용체 '${name}'에는 처음 값을 하나만 넣을 수 있어요`, "공용체의 멤버들은 같은 자리를 함께 써요. 예: .f = 1.5");
      }
      const f = st.fields[fi];
      const before = entries.length;
      this.place(f.type, x, base + f.off, entries, line, `${name}.${f.name}`);
      if (st.isUnion && isScalar(f.type)) for (let k = before; k < entries.length; k++) entries[k].tag = f.type;
      fi++;
    }
  }

  flattenArray(type, init, base, entries, line, name) {
    if (init.k === "str") {
      if (!isCharLike(type.of)) throw compileError(line, `'${name}'는 글자 배열이 아니라서 문자열로 처음 값을 넣을 수 없어요`);
      if (init.bytes.length > type.len) {
        throw compileError(line, `문자열이 배열 '${name}'보다 길어요`,
          `배열은 ${type.len}칸인데 글자는 끝의 \\0까지 ${init.bytes.length + 1}칸이 필요해요.`);
      }
      init.bytes.forEach((b, i) => {
        const v = convert(b, T.int, T.char);
        entries.push({ off: base + i, ev: () => v });
      });
      return;
    }
    if (init.k !== "initlist") {
      throw compileError(line, `배열 '${name}'의 처음 값은 { }로 감싸야 해요`, `예: int ${name}[3] = {1, 2, 3};`);
    }
    const items = init.items;
    const elem = type.of;
    const elemCells = cells(elem);
    if (isArr(elem) && items.every((x) => x.k !== "initlist" && x.k !== "str" && x.k !== "desig")) {
      // 중괄호를 생략한 2차원 배열: 차례대로 채워요
      if (items.length > cells(type)) throw compileError(line, `배열 '${name}'에 처음 값이 너무 많아요`);
      const scalar = baseOf(type);
      items.forEach((x, i) => {
        const E = this.conv(this.value(this.expr(x), line), scalar, line, `'${name}'의 처음 값`);
        entries.push({ off: base + i, ev: E.ev });
      });
      return;
    }
    let idx = 0;
    for (let x of items) {
      if (x.k === "desig") {
        if (x.index == null) throw compileError(line, "배열에는 .이름 = 을 쓸 수 없어요", "번호로 [2] = 값 처럼 써요.");
        idx = this.constIndex(x.index, line);
        x = x.init;
      }
      if (idx < 0 || idx >= type.len) {
        throw compileError(line, `배열 '${name}'에 처음 값이 너무 많아요`, `배열은 ${type.len}칸이에요.`);
      }
      this.place(elem, x, base + idx * elemCells, entries, line, `${name}[${idx}]`);
      idx++;
    }
  }

  // ---------- 선언 ----------
  declareEnums(defs) {
    for (const def of defs || []) {
      let next = 0;
      for (const item of def.items) {
        if (item.expr) {
          const E = this.value(this.expr(item.expr), item.line);
          if (E.cv === undefined || !isInt(E.t)) throw compileError(item.line, `enum '${item.name}'의 값은 정수 상수여야 해요`);
          next = Number(E.cv);
        }
        this.declare({ name: item.name, enumConst: next, type: T.int, line: item.line });
        next++;
      }
    }
  }

  declaration(node, global) {
    const closures = [];
    this.declareEnums(node.enums);
    for (let item of node.items) {
      if (item.type.k === "func") {
        if (!global) throw compileError(item.line, "함수 안에서 다른 함수를 선언할 수 없어요", "함수 선언은 main 위쪽에 써 주세요.");
        this.declareFunction(item, null);
        continue;
      }
      if (item.storage === "extern") {
        this.externDeclaration(item, global);
        continue;
      }
      if (this.cpp) item = { ...item, type: this.deduceAuto(item.type, item.init, item.line, item.name) };
      const type = this.resolveType(item.type, { allowVla: !global, initLen: this.initLength(item.type, item.init) });
      if (type.k === "ref") {
        closures.push(...this.refDeclaration(item, type, global));
        continue;
      }
      if (isVoid(type)) throw compileError(item.line, `void 타입으로는 변수 '${item.name}'를 만들 수 없어요`);
      const dyn = isDyn(type);
      if (dyn && item.init) throw compileError(item.line, "크기가 변하는 배열에는 처음 값을 넣을 수 없어요");
      if (dyn && item.storage === "static") throw compileError(item.line, "static 배열의 크기는 상수여야 해요");
      const size = cells(type);
      const old = global ? this.globalScope.vars.get(item.name) : null;
      if (old && old.externDecl) {
        // extern int g; 뒤에 나온 진짜 정의: 같은 저장 공간을 써요
        const fits = sameType(old.type, type) || (isArr(old.type) && old.type.len == null && isArr(type) && sameType(old.type.of, type.of));
        if (!fits) throw compileError(item.line, `'${item.name}'의 extern 선언과 정의의 타입이 달라요`, `${old.line}번째 줄의 extern 선언과 맞춰 주세요.`);
        if (old.type !== type && isArr(type)) {
          old.type = type;
          old.store.type = type;
          old.store.cells = zerosOf(type).slice();
        }
        old.externDecl = false;
        old.isConst = item.isConst;
        const init = this.initializer(type, item.init, item.line, item.name);
        if (init) this.globalInits.push(() => init(null, old.store));
        continue;
      }
      if (global || item.storage === "static") {
        const st = new Store(size, item.name, type);
        st.cells = zerosOf(type).slice();
        const info = { name: item.name, type, store: st, line: item.line, global, isConst: item.isConst, constValue: this.constValueOf(item, type) };
        this.declare(info);
        if (global) this.globals.push(info);
        else this.fn.locals.push(info);
        const init = this.makeInit(type, item.init, item.line, item.name);
        if (!global && this.cpp) {
          // C++의 static 지역 변수: 처음 이 줄에 왔을 때 만들고, 프로그램이 끝날 때 없애요
          const dtor = this.hasDtor(type) ? this.destroyFn(type, item.line) : null;
          const exitList = this.rt.atexitFns;
          const sline = item.line;
          let done = false;
          closures.push((f) => {
            if (done) return NORMAL;
            this.rt.line = sline;
            if (init) init(f, st);
            done = true;
            if (dtor) exitList.push(() => dtor(new Ptr(st, 0)));
            return NORMAL;
          });
          continue;
        }
        if (init) this.globalInits.push(() => init(null, st));
        continue;
      }
      const slot = this.fn.slotCount++;
      const info = { name: item.name, type, slot, line: item.line, vla: dyn, isConst: item.isConst, constValue: this.constValueOf(item, type) };
      this.declare(info);
      this.fn.locals.push(info);
      const init = this.makeInit(type, item.init, item.line, item.name);
      const { name, line } = item;
      const rt = this.rt;
      const dims = vlaDims(type);
      if (dyn) {
        closures.push((f) => {
          rt.line = line;
          fillDims(dims, f, rt);
          const real = concrete(type, f);
          const n = cells(real);
          if (n > 10_000_000) throw runtimeError(line, `배열 '${name}'이 너무 커요`, "1000만 칸 이하로 만들어 주세요.");
          f[slot] = new Store(n, name, real);
          return NORMAL;
        });
        continue;
      }
      if (dims.length) {
        // int (*p)[m] 처럼 VLA를 가리키는 포인터
        closures.push((f) => {
          rt.line = line;
          fillDims(dims, f, rt);
          const st = new Store(size, name, type);
          f[slot] = st;
          if (init) init(f, st);
          return NORMAL;
        });
        continue;
      }
      const empty = hasObj(type) ? zerosOf(type) : null; // string, vector는 빈 값으로 시작해요
      closures.push(init
        ? (f) => { rt.line = line; const st = new Store(size, name, type); if (empty) st.cells = empty.slice(); f[slot] = st; init(f, st); return NORMAL; }
        : empty
          ? (f) => { const st = new Store(size, name, type); st.cells = empty.slice(); f[slot] = st; return NORMAL; }
          : (f) => { f[slot] = new Store(size, name, type); return NORMAL; });
    }
    return closures;
  }

  /** 변수의 처음 값을 넣는 함수 (f, 저장 칸). C++ 클래스는 생성자를 불러요 */
  makeInit(type, init, line, name) {
    if (this.cpp && ((isStruct(type) && type.isCppClass) || (isArr(type) && this.needsConstruct(type)))) {
      const c = this.constructInit(type, init, line, name);
      return c ? (f, st) => c(f, new Ptr(st, 0)) : null;
    }
    return this.initializer(type, init, line, name);
  }

  /** C++: 상수로 처음 값을 넣은 const 정수는 상수 식이에요 */
  constValueOf(item, type) {
    if (!this.cpp || !item.isConst || !isInt(type) || !item.init || item.init.k === "initlist") return undefined;
    let E;
    try { E = this.value(this.expr(item.init), item.line); } catch { return undefined; }
    return E.cv !== undefined && isArith(E.t) ? convert(E.cv, E.t, type) : undefined;
  }

  /** int &r = x; */
  refDeclaration(item, type, global) {
    const { name, line } = item;
    if (!item.init) throw compileError(line, `참조 '${name}'는 처음에 무엇을 가리킬지 정해야 해요`, `예: int &${name} = 변수이름;`);
    const node = item.init.k === "initlist" && item.init.items.length === 1 ? item.init.items[0] : item.init;
    if (node.k === "initlist") throw compileError(line, `참조 '${name}'에는 값 하나를 넣어요`);
    const init = this.expr(node);
    // const T &r = make(); : 임시 객체가 r과 함께 살다가, r의 블록이 끝날 때 없어져요
    const ownsTemp = Boolean(init.temp) && !global && item.storage !== "static";
    const bind = this.bindRef(type, this.elide(init), line, `참조 '${name}'`);
    if (global || item.storage === "static") {
      const st = new Store(1, name, type);
      const info = { name, type, store: st, line, global, isConst: false };
      this.declare(info);
      if (global) this.globals.push(info);
      else this.fn.locals.push(info);
      let done = false;
      if (global) this.globalInits.push(() => { st.cells[0] = bind(null); });
      return global ? [] : [(f) => { if (!done) { st.cells[0] = bind(f); done = true; } return NORMAL; }];
    }
    const slot = this.fn.slotCount++;
    const info = { name, type, slot, line, isConst: false, ownsTemp };
    this.declare(info);
    this.fn.locals.push(info);
    const rt = this.rt;
    return [(f) => { rt.line = line; const st = new Store(1, name, type); st.cells[0] = bind(f); f[slot] = st; return NORMAL; }];
  }

  /** extern int g; : 다른 곳(보통 아래쪽)에서 정의한 전역 변수를 미리 알려요 */
  externDeclaration(item, global) {
    if (item.init) throw compileError(item.line, "extern 선언에는 처음 값을 넣지 않아요", "값은 extern 없이 정의하는 곳에서 넣어요. 예: int g = 7;");
    const type = this.resolveType(item.type, { param: true });
    const { name, line } = item;
    let g = this.globalScope.vars.get(name);
    if (!g) {
      if (this.funcs.has(name)) throw compileError(line, `'${name}'는 이미 함수 이름이에요`);
      const st = new Store(cells(type), name, type);
      st.cells = zerosOf(type).slice();
      g = { name, type, store: st, line, global: true, isConst: item.isConst, externDecl: true };
      this.globalScope.vars.set(name, g);
      this.globals.push(g);
    } else {
      const fits = g.global && (sameType(g.type, type) || (isArr(type) && type.len == null && isArr(g.type) && sameType(g.type.of, type.of)));
      if (!fits) throw compileError(line, `'${name}'의 extern 선언이 원래 타입과 달라요`, `${g.line}번째 줄의 선언과 맞춰 주세요.`);
    }
    if (!global) {
      const here = this.scope.vars.get(name);
      if (here && here !== g) throw compileError(line, `'${name}'를 이미 선언했어요`);
      this.scope.vars.set(name, g);
    }
  }

  declareFunction(item, def) {
    const type = this.resolveType(item.type);
    const { name, line } = item;
    if (BUILTINS[name] && this.hasHeader(BUILTINS[name].header)) {
      throw compileError(line, `'${name}'는 이미 표준 라이브러리에 있는 함수 이름이에요`, "다른 이름을 써 주세요.");
    }
    if (this.globalScope.vars.has(name)) throw compileError(line, `'${name}'는 이미 변수 이름이에요`);
    const group = this.funcs.get(name);
    let old = group;
    if (group && this.cpp) {
      // C++ 오버로딩: 매개변수 타입이 다르면 같은 이름의 다른 함수예요
      const sameParams = (a, b) => a.params.length === b.params.length && a.params.every((p, i) => sameType(p.type, b.params[i].type) && (p.type.k === "ref") === (b.params[i].type.k === "ref"));
      old = group.overloads.find((o) => sameParams(o.type, type)) || null;
      if (!old) {
        if (name === "main") throw compileError(line, "main 함수는 하나만 만들 수 있어요");
        const fi = { name, type, def, line, body: null, slotCount: 0, locals: [], params: [], ns: item.ns };
        fi.ref = new FnRef(fi);
        group.overloads.push(fi);
        return fi;
      }
      // 앞의 선언에만 적은 기본 인자는 그대로 써요
      type.params.forEach((p, i) => {
        const q = old.type.params[i];
        if (!p.dflt && q.dflt) p.dflt = q.dflt;
        else if (p.dflt && !q.dflt) q.dflt = p.dflt;
      });
    }
    if (old) {
      const same = sameType(old.type.ret, type.ret) &&
        (old.type.noProto || type.noProto || (old.type.params.length === type.params.length &&
          old.type.params.every((p, i) => sameType(p.type, type.params[i].type))));
      if (!same) throw compileError(line, `함수 '${name}'의 선언과 정의가 서로 달라요`, `${old.line}번째 줄의 선언과 매개변수, 돌려주는 타입을 맞춰 주세요.`);
      if (def && old.def) throw compileError(line, `함수 '${name}'를 두 번 만들었어요`, `${old.def.line}번째 줄에 이미 있어요.`);
      if (def) { old.def = def; old.type = type; old.line = line; }
      return old;
    }
    const fi = { name, type, def, line, body: null, slotCount: 0, locals: [], params: [], ns: item.ns };
    fi.ref = new FnRef(fi);
    fi.overloads = [fi];
    this.funcs.set(name, fi);
    return fi;
  }

  compileFunction(fi) {
    const def = fi.def;
    this.fn = fi;
    this.ns = def.ns || "";
    fi.slotCount = 0;
    fi.locals = [];
    fi.params = [];
    this.push();
    if (fi.cls && !fi.isStatic) {
      // 멤버 함수: 보이지 않는 첫 매개변수 this (객체의 주소)
      const info = { name: "this", type: fi.thisType, slot: fi.slotCount++, line: def.line, cells: 1, isConst: true, isThis: true };
      this.declare(info);
      fi.params.push(info);
    }
    const dims = [];
    def.type.params.forEach((p, i) => {
      if (!p.name && !this.cpp) throw compileError(def.line, `함수 '${fi.name}'의 ${i + 1}번째 매개변수에 이름이 필요해요`);
      if (!p.name) p = { ...p, name: ` 이름없음${i}` }; // C++: 쓰지 않는 매개변수는 이름을 빼도 돼요 (operator++(int))
      let type = fi.type.params[i].type;
      if (hasAnyLen(type)) {
        // int m[n][n] 같은 매개변수: 앞의 매개변수 n으로 크기를 정해요
        type = this.resolveType(p.type, { param: true, allowVla: true, line: p.line });
        if (isArr(type)) type = ptr(type.of);
        dims.push(...vlaDims(type));
      }
      const info = { name: p.name, type, slot: fi.slotCount++, line: p.line, cells: cells(this.need(type, p.line)), isConst: p.isConst };
      this.declare(info);
      fi.locals.push(info);
      fi.params.push(info);
    });
    this.fnLabels = this.allLabels(def.body);
    const prologue = fi.kind === "ctor" ? this.ctorPrologue(fi, def.inits, def.line) : null;
    const inner = this.block(def.body, false);
    const body = prologue ? (f) => { prologue(f); return inner(f); } : inner;
    const rt = this.rt;
    fi.body = dims.length ? (f) => { fillDims(dims, f, rt); return body(f); } : body;
    this.ns = "";
    const last = def.body.body[def.body.body.length - 1];
    fi.endLine = last ? last.line : def.body.line;
    this.pop();
    this.fn = null;
  }

  // ---------- 문장 ----------
  condition(node, inner = false) {
    if (!inner && node.k === "assign" && node.op === "=" && !node.paren) {
      throw compileError(node.line, "조건에 = 를 썼어요",
        "같은지 비교하려면 == 를 써요. 예: if (x == 5). 정말 값을 넣으려면 괄호를 한 번 더 씌워 주세요.");
    }
    const E = this.value(this.expr(node), node.line);
    if (E.t.k === "stream") {
      // while (cin >> x): 읽기에 성공하면 참
      const rt = this.rt;
      const S = E.ev;
      return (f) => (rt.streamState(S(f)).fail ? 0 : 1);
    }
    if (!isScalar(E.t)) throw compileError(node.line, "조건에는 참/거짓으로 볼 수 있는 값이 와야 해요");
    return this.withTemps(E.ev);
  }

  seq(list, labels = null) {
    if (list.jumpPoints) return this.jumpSeq(list, labels);
    const n = list.length;
    const rt = this.rt;
    if (labels && labels.size) {
      // goto: 이 블록에 있는 이름표로 가는 점프는 여기서 받아서 그 자리부터 다시 실행해요
      return (f) => {
        let i = 0;
        while (i < n) {
          const c = list[i](f);
          if (c === GOTO && labels.has(rt.gotoLabel)) {
            i = labels.get(rt.gotoLabel);
            continue;
          }
          if (c) return c;
          i++;
        }
        return NORMAL;
      };
    }
    if (n === 0) return () => NORMAL;
    if (n === 1) return list[0];
    return (f) => {
      for (let i = 0; i < n; i++) {
        const c = list[i](f);
        if (c) return c;
      }
      return NORMAL;
    };
  }

  /** setjmp가 있는 블록: longjmp가 오면 그 setjmp 문장부터 다시 실행해요 (setjmp는 이번엔 longjmp의 값을 돌려줘요) */
  jumpSeq(list, labels) {
    const n = list.length;
    const rt = this.rt;
    const points = new Set(list.jumpPoints);
    return (f) => {
      const token = { dead: false };
      const stackLen = rt.stack.length;
      const depth = rt.depth;
      const saved = rt.jmpCtx;
      let i = 0;
      try {
        while (i < n) {
          let c;
          rt.jmpCtx = points.has(i) ? { token, index: i } : null;
          try {
            c = list[i](f);
          } catch (e) {
            if (e instanceof JumpSignal && e.ctx.token === token) {
              rt.stack.length = stackLen;
              rt.depth = depth;
              rt.jumpValue = e.value;
              i = e.ctx.index;
              continue;
            }
            throw e;
          }
          if (c === GOTO && labels && labels.has(rt.gotoLabel)) {
            i = labels.get(rt.gotoLabel);
            continue;
          }
          if (c) return c;
          i++;
        }
        return NORMAL;
      } finally {
        token.dead = true;
        rt.jmpCtx = saved;
      }
    };
  }

  /** 이 문장 자체(안쪽 문장 말고)의 식에 setjmp(...) 호출이 있나요? */
  hasSetjmp(node) {
    if (!node || typeof node !== "object") return false;
    if (Array.isArray(node)) return node.some((x) => this.hasSetjmp(x));
    if (node.k === "call" && node.callee && node.callee.k === "id" && node.callee.name === "setjmp") return true;
    for (const [key, v] of Object.entries(node)) {
      if (key === "then" || key === "otherwise" || key === "body" || key === "stmt" || key === "type") continue;
      if (v && typeof v === "object" && this.hasSetjmp(v)) return true;
    }
    return false;
  }

  /** 블록 바로 안에 있는 이름표들 */
  labelsOf(stmts) {
    const names = new Set();
    for (let s of stmts) {
      while (s && s.k === "label") {
        if (names.has(s.name)) throw compileError(s.line, `이름표 '${s.name}'가 두 번 나왔어요`);
        names.add(s.name);
        s = s.stmt;
      }
    }
    return names;
  }

  /** 함수 안 어디에 있든 모든 이름표 (goto 오류 안내용) */
  allLabels(node, out = new Set()) {
    if (!node || typeof node !== "object") return out;
    if (Array.isArray(node)) { node.forEach((x) => this.allLabels(x, out)); return out; }
    if (node.k === "label") out.add(node.name);
    for (const key of ["body", "stmt", "then", "otherwise"]) if (node[key]) this.allLabels(node[key], out);
    return out;
  }

  block(node, newScope = true) {
    if (newScope) this.push();
    this.labelScopes.push(this.labelsOf(node.body));
    const list = [];
    const labels = new Map();
    for (const s of node.body) this.collect(s, list, labels);
    this.labelScopes.pop();
    // C++: 블록이 끝나면 이 블록에서 만든 객체의 소멸자를 거꾸로 불러요
    const dying = this.cpp ? [...this.scope.vars.values()]
      .filter((i) => i.slot !== undefined && !i.store && !i.isThis && (this.hasDtor(i.type) || (i.ownsTemp && this.hasDtor(i.type.to)))).reverse()
      .map((i) => ({ slot: i.slot, ref: Boolean(i.ownsTemp), fn: this.destroyFn(i.ownsTemp ? i.type.to : i.type, node.line) })) : [];
    if (newScope) this.pop();
    const run = this.seq(list, labels);
    if (!dying.length) return run;
    const cleanup = (f) => {
      for (const d of dying) {
        const st = f[d.slot];
        if (st && !st.destroyed) {
          st.destroyed = true;
          d.fn(d.ref ? st.cells[0] : new Ptr(st, 0));
        }
      }
    };
    return (f) => {
      let c;
      try {
        c = run(f);
      } catch (e) {
        // 예외가 이 블록을 빠져나가면 여기서 만든 객체들의 소멸자를 불러요
        if (e instanceof CppThrow) cleanup(f);
        throw e;
      }
      cleanup(f);
      return c;
    };
  }

  /** 문장 하나를 클로저 목록에 넣어요. 이름표 자리도 기억해요. */
  collect(s, list, labels) {
    while (s.k === "label") {
      labels.set(s.name, list.length);
      s = s.stmt;
    }
    if (this.hasHeader("setjmp.h") && this.hasSetjmp(s)) (list.jumpPoints || (list.jumpPoints = [])).push(list.length);
    list.push(...this.statements(s));
  }

  /** 문장 하나를 클로저 목록으로 (선언은 여러 개가 될 수 있어요). */
  statements(node) {
    if (node.k === "decl") return this.declaration(node, false).map((c) => this.withTemps(c));
    const s = this.statement(node);
    return [node.k === "return" ? this.withTemps(s) : s];
  }

  statement(node) {
    const rt = this.rt;
    const line = node.line;
    switch (node.k) {
      case "block": return this.block(node);
      case "decl": return this.seq(this.declaration(node, false).map((c) => this.withTemps(c)));
      case "empty": return () => NORMAL;
      case "staticassert": this.staticAssert(node); return () => NORMAL;
      case "using": this.usingDecl(node); return () => NORMAL;
      case "rangefor": return this.rangeFor(node);
      case "try": return this.tryStatement(node);
      case "throw": return this.throwStatement(node);
      case "bind": {
        // auto [a, b] = p;
        const E = this.expr(node.e);
        const n = cells(E.t);
        const t = E.t;
        let holder = null;
        const lv = E.lv && node.bind.ref ? E.lv : null;
        const tmp = this.value(E, line);
        const binder = this.bindNames(node.bind, t, () => holder, line, Boolean(E.isConst));
        return (f) => {
          rt.line = line;
          if (lv) holder = lv(f);
          else {
            const st = new Store(n, "나눠 받은 값", t);
            const v = tmp.ev(f);
            st.cells = isStruct(t) ? cloneCells(t, v) : [v];
            holder = new Ptr(st, 0);
          }
          binder(f);
          return NORMAL;
        };
      }
      case "expr": {
        if (node.e.k === "call") node.e.unused = true;
        const E = this.expr(node.e);
        if (E.fnName) throw compileError(line, `함수 '${E.fnName}' 뒤에 괄호가 필요해요`, `${E.fnName}(...); 처럼 써요.`);
        const ev = E.ev || E.lv;
        return this.withTemps((f) => { rt.line = line; ev(f); return NORMAL; });
      }
      case "if": {
        const c = this.condition(node.cond);
        const th = this.statement(node.then);
        const el = node.otherwise ? this.statement(node.otherwise) : null;
        return el
          ? (f) => { rt.line = line; return truthy(c(f)) ? th(f) : el(f); }
          : (f) => { rt.line = line; return truthy(c(f)) ? th(f) : NORMAL; };
      }
      case "while": {
        const c = this.condition(node.cond);
        this.loops++;
        const body = this.statement(node.body);
        this.loops--;
        return (f) => {
          for (;;) {
            rt.line = line;
            if (!truthy(c(f))) return NORMAL;
            const r = body(f);
            if (r === BREAK) return NORMAL;
            if (r === RETURN || r === GOTO) return r;
          }
        };
      }
      case "dowhile": {
        this.loops++;
        const body = this.statement(node.body);
        this.loops--;
        const c = this.condition(node.cond);
        return (f) => {
          do {
            const r = body(f);
            if (r === BREAK) return NORMAL;
            if (r === RETURN || r === GOTO) return r;
            rt.line = line;
          } while (truthy(c(f)));
          return NORMAL;
        };
      }
      case "for": {
        this.push();
        let init = null;
        if (node.init) {
          init = node.init.k === "decl" ? this.seq(this.declaration(node.init, false)) : this.statement(node.init);
        }
        const c = node.cond ? this.condition(node.cond) : null;
        const stepE = node.step ? this.expr(node.step) : null;
        const step = stepE ? this.withTemps(stepE.ev || stepE.lv) : null;
        this.loops++;
        const body = this.statement(node.body);
        this.loops--;
        this.pop();
        return (f) => {
          if (init) init(f);
          for (;;) {
            rt.line = line;
            if (c && !truthy(c(f))) return NORMAL;
            const r = body(f);
            if (r === BREAK) return NORMAL;
            if (r === RETURN || r === GOTO) return r;
            if (step) step(f);
          }
        };
      }
      case "switch": return this.switchStatement(node);
      case "case": case "default":
        throw compileError(line, `${node.k}는 switch 바로 안에서만 쓸 수 있어요`);
      case "break":
        if (this.loops === 0 && this.switches === 0) throw compileError(line, "break는 반복문이나 switch 안에서만 쓸 수 있어요");
        return () => BREAK;
      case "continue":
        if (this.loops === 0) throw compileError(line, "continue는 반복문 안에서만 쓸 수 있어요");
        return () => CONTINUE;
      case "return": {
        let ret = this.lambda ? this.lambda.ftype.ret : this.fn.type.ret;
        if (ret.k === "autoRet") {
          // 람다: 처음 나온 return 의 값으로 돌려주는 타입을 정해요
          if (!node.e) ret = T.void;
          else if (node.e.k === "initlist") throw compileError(line, "람다에서 { } 를 돌려주려면 -> 타입 을 적어 주세요");
          else ret = this.value(this.expr(node.e), line).t;
          this.lambda.ftype.ret = ret;
        }
        if (!node.e) {
          if (!isVoid(ret)) throw compileError(line, `함수 '${this.fn.name}'는 값을 돌려줘야 해요`, `return 뒤에 돌려줄 값을 써 주세요. 예: return 0;`);
          return () => { rt.ret = undefined; return RETURN; };
        }
        if (isVoid(ret)) {
          throw compileError(line, `void 함수 '${this.fn.name}'는 값을 돌려줄 수 없어요`, "값을 돌려주려면 함수 앞의 void를 int 같은 타입으로 바꿔요.");
        }
        if (node.e.k === "initlist") {
          // return {1, 2}; : 돌려주는 타입의 값을 { }로 만들어요
          let ev;
          if (isStruct(ret)) {
            const c = this.constructInit(ret, node.e, line, "돌려주는 값");
            const zeros = zerosOf(ret);
            ev = (f) => { const st = new Store(cells(ret), "돌려주는 값", ret); st.cells = zeros.slice(); if (c) c(f, new Ptr(st, 0)); return st.cells; };
          } else if (isObj(ret)) ev = this.objectValue(ret, node.e, line, "돌려주는 값");
          else if (node.e.items.length === 1) ev = this.conv(this.value(this.expr(node.e.items[0]), line), ret, line, "돌려주는 값").ev;
          else throw compileError(line, `${typeName(ret)}를 돌려줄 때는 { } 안에 값 하나만 넣어요`);
          return (f) => { rt.line = line; rt.ret = ev(f); return RETURN; };
        }
        if (ret.k === "ref") {
          const ev = this.bindRef(ret, this.expr(node.e), line, "돌려주는 참조");
          return (f) => { rt.line = line; rt.ret = ev(f); return RETURN; };
        }
        const E = this.conv(this.value(this.elide(this.expr(node.e)), line), ret, line, "돌려주는 값");
        const ev = E.ev;
        // return 지역객체; : 그 객체는 그대로 넘겨주므로 여기서 소멸자를 부르지 않아요 (진짜 C++의 복사 생략)
        const local = this.cpp && node.e.k === "id" ? this.lookupLocal(node.e.name) : null;
        if (local && local.slot !== undefined && !local.isThis && local.type.k !== "ref" && sameType(local.type, ret) && (isStruct(ret) || isObj(ret))) {
          // 지역 객체를 그대로 넘겨줘요: 복사하지 않고(복사 생성자 없이), 여기서 소멸자도 부르지 않아요
          const slot = local.slot;
          const obj = isObj(ret);
          return (f) => { rt.line = line; const st = f[slot]; rt.ret = obj ? st.cells[0] : st.cells.slice(); st.destroyed = true; return RETURN; };
        }
        if (local && local.slot !== undefined && !local.isThis && this.hasDtor(local.type)) {
          const slot = local.slot;
          return (f) => { rt.line = line; rt.ret = ev(f); if (f[slot]) f[slot].destroyed = true; return RETURN; };
        }
        return (f) => { rt.line = line; rt.ret = ev(f); return RETURN; };
      }
      case "label": {
        // 블록 바로 안이 아닌 곳(예: if 안)의 이름표는 goto로 갈 수 없어요
        return this.statement(node.stmt);
      }
      case "goto": {
        const name = node.name;
        if (!this.labelScopes.some((set) => set.has(name))) {
          if (this.fnLabels.has(name)) {
            throw compileError(line, `goto로 다른 블록 안쪽의 이름표 '${name}'로 들어갈 수 없어요`,
              "goto는 같은 블록이나 바깥 블록에 있는 이름표로만 갈 수 있어요. 이름표를 바깥으로 옮겨 보세요.");
          }
          throw compileError(line, `이름표 '${name}'가 없어요`, `goto ${name}; 로 가려면 함수 안에 ${name}: 이 있어야 해요.${suggest(name, [...this.fnLabels])}`);
        }
        return () => { rt.gotoLabel = name; return GOTO; };
      }
      case "func":
        throw compileError(line, "함수 안에서 다른 함수를 만들 수 없어요", "함수는 main 바깥에 따로 만들어요.");
      default:
        throw compileError(line, "알 수 없는 문장이에요");
    }
  }

  switchStatement(node) {
    const rt = this.rt;
    const { line } = node;
    const E = this.value(this.expr(node.e), line);
    if (!isInt(E.t)) throw compileError(line, "switch에는 정수(또는 글자) 값만 쓸 수 있어요");
    const t = promote(E.t);
    const val = this.conv(E, t, line).ev;
    this.push();
    this.switches++;
    const list = [];
    const labels = new Map();
    this.labelScopes.push(this.labelsOf(node.body.body));
    const cases = new Map();
    let defaultIndex = -1;
    for (const s of node.body.body) {
      if (s.k === "case") {
        const C = this.value(this.expr(s.e), s.line);
        if (C.cv === undefined || !isInt(C.t)) throw compileError(s.line, "case에는 정수나 'a' 같은 상수만 쓸 수 있어요");
        const key = String(convert(C.cv, C.t, t));
        if (cases.has(key)) throw compileError(s.line, `case ${key}가 두 번 나왔어요`);
        cases.set(key, list.length);
      } else if (s.k === "default") {
        if (defaultIndex >= 0) throw compileError(s.line, "default가 두 번 나왔어요");
        defaultIndex = list.length;
      } else {
        this.collect(s, list, labels);
      }
    }
    this.labelScopes.pop();
    this.switches--;
    this.pop();
    return (f) => {
      rt.line = line;
      const key = String(val(f));
      const start = cases.has(key) ? cases.get(key) : defaultIndex;
      if (start < 0) return NORMAL;
      for (let i = start; i < list.length; i++) {
        const c = list[i](f);
        if (c === GOTO && labels.has(rt.gotoLabel)) { i = labels.get(rt.gotoLabel) - 1; continue; }
        if (c === BREAK) return NORMAL;
        if (c) return c;
      }
      return NORMAL;
    };
  }

  /** using namespace std; / using std::cout; */
  usingDecl(node) {
    if (node.ns === "std") this.usingStd = true;
    else if (node.ns) this.usingNs.add(node.ns);
    else {
      if (!STD_STREAMS[node.name] && !MANIPULATORS[node.name] && !MANIP_MAKERS[node.name] && !["min", "max", "swap"].includes(node.name) && !BUILTINS[node.name]) {
        throw compileError(node.line, `std::${node.name}는 아직 없어요`);
      }
      this.usingNames.add(node.name);
    }
  }

  /** _Static_assert(조건, "설명"): 컴파일할 때 조건을 확인해요 */
  staticAssert(node) {
    const E = this.value(this.expr(node.e), node.line);
    if (E.cv === undefined || !isInt(E.t)) {
      throw compileError(node.line, "_Static_assert의 조건은 컴파일할 때 알 수 있는 정수 상수여야 해요", "예: _Static_assert(sizeof(int) == 4, \"int는 4바이트\");");
    }
    if (!truthy(E.cv)) {
      throw compileError(node.line, `_Static_assert가 실패했어요${node.msg ? `: ${node.msg}` : ""}`, "컴파일할 때 확인하는 조건이 거짓이에요.");
    }
  }

  // ---------- 프로그램 ----------
  compile(ast) {
    this.rt.invoke = (fi, vals, line, used, types) => this.invoke(fi, vals, line, used, types);
    this.builtinTypes = ast.builtinTypes || {};
    for (const t of Object.values(this.builtinTypes)) if (isStruct(t)) this.layout(t, 0);
    this.rt.builtinTypes = this.builtinTypes;
    if (this.cpp) this.registerClasses(ast.classes || []);
    if (this.cpp && ast.templates) this.templates = ast.templates;
    // 함수 이름을 먼저 모두 등록해서, 뒤에 만든 함수도 부를 수 있게 해요.
    for (const item of ast.items) {
      if (item.k !== "func") continue;
      const method = this.cpp ? this.attachClassMethod(item) : null;
      if (!method && item.special) throw compileError(item.line, `${item.name}: 이런 클래스가 없어요`);
      item.fi = method || this.declareFunction(item, item);
    }
    for (const item of ast.items) {
      this.ns = item.ns || "";
      if (item.k === "func") {
        const fi = item.fi;
        if (fi.def === item || fi.defItem === item) this.compileFunction(fi);
      } else if (item.k === "staticassert") {
        this.staticAssert(item);
      } else if (item.k === "using") {
        this.usingDecl(item);
      } else if (item.k === "template") {
        // 템플릿은 쓰일 때 타입마다 만들어요
      } else {
        this.declaration(item, true);
        // 클래스 안에서 몸통까지 만든 멤버 함수들은 클래스가 나온 자리에서 컴파일해요
        for (const cls of item.classes || []) {
          for (const fi of cls.allFis) {
            if (!fi.def || fi.defItem || fi.compiled || (fi.def.k === "func")) continue; // 클래스 밖에서 만든 것은 그 자리에서
            fi.compiled = true;
            this.compileFunction(fi);
          }
        }
        this.ns = "";
      }
    }
    const undefinedExtern = this.globals.find((g) => g.externDecl);
    if (undefinedExtern && undefinedExtern.staticMember) {
      throw compileError(undefinedExtern.line, `static 멤버 '${undefinedExtern.name}'를 클래스 밖에서 정의해 주세요`,
        `클래스 아래에 ${typeName(undefinedExtern.type)} ${undefinedExtern.name} = 0; 처럼 써요. (또는 클래스 안에서 static inline 으로 값을 넣어요)`);
    }
    if (undefinedExtern) {
      throw compileError(undefinedExtern.line, `extern으로 선언한 '${undefinedExtern.name}'의 정의가 없어요`,
        `이 앱은 파일 하나로 실행돼요. 아래쪽에 ${typeName(undefinedExtern.type)} ${undefinedExtern.name} = 0; 처럼 정의를 넣어 주세요.`);
    }
    if (this.cpp) {
      this.rt.describeThrow = (e) => this.describeThrow(e);
      this.makeStdThrower();
    }
    const main = this.funcs.get("main");
    if (!main || !main.def) {
      throw compileError(1, "main 함수가 없어요", "C 프로그램은 int main(void) { … } 에서 시작해요.");
    }
    const mp = main.type.params;
    if (mp.length !== 0 && !(mp.length === 2 && isInt(mp[0].type) && isPtr(mp[1].type))) {
      throw compileError(main.line, "main 함수의 매개변수가 올바르지 않아요", "int main(void) 또는 int main(int argc, char *argv[]) 로 써요.");
    }
    return {
      run: () => {
        for (const init of this.globalInits) init();
        let args = [];
        if (mp.length === 2) {
          const name = new Store(5, "프로그램 이름", arr(T.char, 5));
          [109, 97, 105, 110, 0].forEach((b, i) => { name.cells[i] = b; });
          const argv = new Store(2, "argv", arr(ptr(T.char), 2));
          argv.cells[0] = new Ptr(name, 0);
          argv.cells[1] = null;
          args = [1, new Ptr(argv, 0)];
        }
        const code = this.invoke(main, args, main.line, true);
        return code === undefined ? 0 : Number(code);
      },
      // main이 끝나거나 exit()한 뒤(atexit 함수와 static 지역 객체 다음): 전역 객체의 소멸자를 거꾸로
      cleanup: () => {
        if (!this.cpp) return;
        const gs = [...this.globals].reverse();
        this.globals = [];
        for (const g of gs) if (this.hasDtor(g.type)) this.destroyFn(g.type, g.line)(new Ptr(g.store, 0));
      },
      main,
      globals: this.globals,
      includes: this.includes,
      // 게임: main 이 끝난 뒤 update/draw 를 부를 때
      findFunction: (name) => {
        const fi = this.funcs.get(name);
        return fi && fi.def && fi.body ? fi : null;
      },
      callFunction: (fi, args) => this.invoke(fi, args, fi.line, true),
    };
  }
}
