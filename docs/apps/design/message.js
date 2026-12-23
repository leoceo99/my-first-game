// 기획실 A10 글 꼴 — ICU MessageFormat 1의 작은 부분집합 해석기(자체 구현).
// 나뭇가지: design/plan/branches/A-design/A10.1.md(글 꼴), A10.2.md(복수 꼴 칸), A10.3.md(자리 깨짐)
// 되는 꼴: {이름} · {n, plural, =0 {…} one {…} other {…}} (안에서 #) · {g, select, a {…} other {…}}
// 글자 { } 는 ICU처럼 작은따옴표로 감싸요('{'). 이름 없는 자리(%s, {0})는 쓰지 않아요.

export const PLURAL_ORDER = ["zero", "one", "two", "few", "many", "other"];
export const MAX_SELECT_ITEMS = 8;
export const MAX_DEPTH = 2;
export const SLOT_CHARS = 4; // 글자 수를 셀 때 자리 하나의 길이
export const EFFECTS = ["떨림", "흔들림", "느리게", "크게", "색", "쉼"];
const SINGLE_EFFECTS = new Set(["쉼"]); // 닫는 표시가 없는 효과
const NAME_RE = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const PRINTF_RE = /%(?:\d+\$)?[sdif](?![A-Za-z])/;

export const isBlank = (s) => !s || s.trim() === "";

// ── 해석 ─────────────────────────────────────────────────────

class Broken extends Error {
  constructor(code, at) {
    super(code);
    this.code = code;
    this.at = at;
  }
}

/** 돌려주는 값: { ok, nodes, errors: [{code, at}], warnings: [{code}] } */
export function parse(message) {
  const s = String(message);
  let i = 0;
  const warnings = [];

  const skipSpace = () => { while (/\s/.test(s[i] ?? "")) i++; };
  const readWord = () => {
    skipSpace();
    const start = i;
    while (i < s.length && !/[\s,{}]/.test(s[i])) i++;
    return s.slice(start, i);
  };
  const expect = (ch) => {
    skipSpace();
    if (s[i] !== ch) throw new Broken("braces", i);
    i++;
  };

  function readNodes(depth, inPlural) {
    const nodes = [];
    let text = "";
    const flush = () => {
      if (!text) return;
      if (PRINTF_RE.test(text) && !warnings.some((w) => w.code === "printf")) warnings.push({ code: "printf" });
      nodes.push({ type: "text", value: text });
      text = "";
    };
    while (i < s.length) {
      const c = s[i];
      if (c === "'") {
        const n = s[i + 1];
        if (n === "'") { text += "'"; i += 2; continue; }
        if (n === "{" || n === "}" || (n === "#" && inPlural)) {
          i++;
          while (i < s.length) {
            if (s[i] === "'" && s[i + 1] === "'") { text += "'"; i += 2; continue; }
            if (s[i] === "'") { i++; break; }
            text += s[i++];
          }
          continue;
        }
        text += c; i++;
      } else if (c === "{") {
        flush();
        nodes.push(readArg(depth));
      } else if (c === "}") {
        if (depth === 0) throw new Broken("braces", i);
        break;
      } else if (c === "#" && inPlural) {
        flush();
        nodes.push({ type: "pound" });
        i++;
      } else {
        text += c; i++;
      }
    }
    flush();
    return nodes;
  }

  function readArg(depth) {
    const at = i++;
    const name = readWord();
    skipSpace();
    if (i >= s.length) throw new Broken("braces", at);
    if (!NAME_RE.test(name)) throw new Broken(name === "" || /^\d+$/.test(name) ? "unnamed" : "bad-name", at);
    if (s[i] === "}") { i++; return { type: "arg", name }; }
    expect(",");
    const type = readWord();
    if (type !== "plural" && type !== "select") throw new Broken("unknown-type", at);
    if (depth >= MAX_DEPTH) throw new Broken("too-deep", at);
    expect(",");
    const options = {};
    for (;;) {
      skipSpace();
      if (s[i] === "}") { i++; break; }
      const key = readWord();
      if (!key) throw new Broken("braces", i);
      if (type === "plural" && !PLURAL_ORDER.includes(key) && !/^=\d+$/.test(key)) throw new Broken("bad-form", i);
      expect("{");
      options[key] = readNodes(depth + 1, type === "plural");
      expect("}");
    }
    if (!options.other) throw new Broken("no-other", at);
    if (type === "select" && Object.keys(options).length > MAX_SELECT_ITEMS) throw new Broken("too-many", at);
    return { type, name, options };
  }

  try {
    const nodes = readNodes(0, false);
    return { ok: true, nodes, errors: [], warnings };
  } catch (e) {
    if (!(e instanceof Broken)) throw e;
    return { ok: false, nodes: [], errors: [{ code: e.code, at: e.at }], warnings };
  }
}

export const PROBLEM_TEXT = {
  braces: "괄호가 짝이 안 맞아요",
  unnamed: "'%s' 대신 이름 있는 자리를 써 주세요",
  printf: "'%s' 대신 이름 있는 자리를 써 주세요",
  "no-other": "other 칸이 비었어요",
  "bad-name": "자리 이름에는 글자, 숫자, 밑줄만 쓸 수 있어요",
  "bad-form": "모르는 복수 꼴이 있어요",
  "unknown-type": "모르는 꼴이 있어요",
  "too-deep": "꼴은 두 겹까지만 겹칠 수 있어요",
  "too-many": "고르기 항목은 8개까지예요",
};

/** 쓰는 중 알림 문구 목록(깨진 꼴 + %s). 비면 괜찮아요. */
export function lint(message) {
  const r = parse(message);
  return [...r.errors, ...r.warnings].map((e) => PROBLEM_TEXT[e.code]);
}

function walk(nodes, visit) {
  for (const n of nodes) {
    visit(n);
    if (n.options) for (const sub of Object.values(n.options)) walk(sub, visit);
  }
}

/** 자리 목록 [{name, kind: "value"|"plural"|"select"}]. 깨진 꼴이면 빈 목록. */
export function slots(message) {
  const found = new Map();
  walk(parse(message).nodes, (n) => {
    if (!n.name) return;
    const kind = n.type === "arg" ? "value" : n.type;
    if (!found.has(n.name) || kind !== "value") found.set(n.name, kind);
  });
  return [...found].map(([name, kind]) => ({ name, kind }));
}

/** 글자 부분만(자리·꼴 말고) 모은 글. */
export function literalText(message) {
  const r = parse(message);
  if (!r.ok) return String(message);
  let out = "";
  walk(r.nodes, (n) => { if (n.type === "text") out += n.value; });
  return out;
}

// ── 채우기 ───────────────────────────────────────────────────

const ruleCache = new Map();
function pluralRules(lang) {
  if (!ruleCache.has(lang)) ruleCache.set(lang, new Intl.PluralRules(lang));
  return ruleCache.get(lang);
}

/** 언어에 필요한 복수 꼴(CLDR). 예: en → ["one","other"], ko → ["other"] */
export function pluralForms(lang) {
  const have = pluralRules(lang).resolvedOptions().pluralCategories;
  return PLURAL_ORDER.filter((f) => have.includes(f));
}

/** 그 꼴이 쓰이는 예시 숫자(3개까지). */
export function pluralExamples(lang, form) {
  const out = [];
  for (let n = 0; n <= 200 && out.length < 3; n++) if (pluralRules(lang).select(n) === form) out.push(n);
  return out;
}

const blankNodes = (nodes) => nodes.every((n) => n.type === "text" && isBlank(n.value));

/**
 * 글 꼴에 값을 채워요. 돌려주는 값: { text, ok, missing: [자리 이름], usedOther }
 * 값이 없는 자리는 {이름} 그대로. 깨진 꼴이면 ok=false, 글 그대로.
 * usedOther: 필요한 복수 칸이 비어서 other를 대신 썼어요.
 */
export function format(message, values = {}, { lang = "ko" } = {}) {
  const r = parse(message);
  if (!r.ok) return { text: String(message), ok: false, missing: [], usedOther: false };
  const missing = new Set();
  let usedOther = false;
  const has = (name) => Object.prototype.hasOwnProperty.call(values, name) && values[name] != null;

  const render = (nodes, pound) => nodes.map((n) => {
    if (n.type === "text") return n.value;
    if (n.type === "pound") return pound;
    if (n.type === "arg") {
      if (has(n.name)) return String(values[n.name]);
      missing.add(n.name);
      return `{${n.name}}`;
    }
    const given = has(n.name);
    if (!given) missing.add(n.name);
    let branch = n.options.other;
    let nextPound = pound;
    if (n.type === "plural") {
      nextPound = given ? new Intl.NumberFormat(lang).format(Number(values[n.name])) : `{${n.name}}`;
      if (given) {
        const num = Number(values[n.name]);
        const form = pluralRules(lang).select(num);
        const pick = n.options[`=${num}`] ?? n.options[form];
        if (pick && !blankNodes(pick)) branch = pick;
        else if (form !== "other" && pluralForms(lang).includes(form)) usedOther = true;
      }
    } else if (given && Object.prototype.hasOwnProperty.call(n.options, String(values[n.name]))) {
      const pick = n.options[String(values[n.name])];
      if (!blankNodes(pick)) branch = pick;
    }
    return render(branch, nextPound);
  }).join("");

  return { text: render(r.nodes, "#"), ok: true, missing: [...missing], usedOther };
}

// ── 글로 되돌리기(저장 꼴) ───────────────────────────────────

/** 글자를 저장 꼴로: { } (복수 안에서는 #)를 따옴표로 감싸요. */
export function escapeText(value, inPlural = false) {
  const special = inPlural ? /[{}#]/ : /[{}]/;
  const chars = [...value];
  const first = chars.findIndex((c) => special.test(c));
  const doubled = (a) => a.join("").replace(/'(?=['{}#]|$)/g, "''");
  if (first < 0) return doubled(chars);
  let last = first;
  chars.forEach((c, i) => { if (special.test(c)) last = i; });
  const mid = chars.slice(first, last + 1).join("").replaceAll("'", "''");
  return `${doubled(chars.slice(0, first))}'${mid}'${doubled(chars.slice(last + 1))}`;
}

export function print(nodes, inPlural = false) {
  return nodes.map((n) => {
    if (n.type === "text") return escapeText(n.value, inPlural);
    if (n.type === "pound") return "#";
    if (n.type === "arg") return `{${n.name}}`;
    const opts = Object.entries(n.options).map(([k, v]) => `${k} {${print(v, n.type === "plural")}}`);
    return `{${n.name}, ${n.type}, ${opts.join(" ")}}`;
  }).join("");
}

// ── 도우미 단추(A10.1.2.6) ───────────────────────────────────

/** [숫자 자리 넣기]: 커서(또는 고른 범위)에 {이름}. */
export function insertSlot(message, start, name, end = start) {
  if (!NAME_RE.test(name)) throw new Error(`자리 이름이 될 수 없어요: ${name}`);
  return message.slice(0, start) + `{${name}}` + message.slice(end);
}

const replaceArg = (nodes, name) => nodes.map((n) => (n.type === "arg" && n.name === name ? { type: "pound" } : n));

/** 언어별 칸(글) → 복수 꼴 저장 글. 칸 안의 {이름}은 # 으로. */
export function joinPlural(name, cells) {
  const keys = Object.keys(cells).sort((a, b) => PLURAL_ORDER.indexOf(a) - PLURAL_ORDER.indexOf(b));
  const parts = keys.map((k) => {
    const r = parse(cells[k]);
    const body = r.ok ? print(replaceArg(r.nodes, name), true) : cells[k];
    return `${k} {${body}}`;
  });
  return `{${name}, plural, ${parts.join(" ")}}`;
}

/** [복수 꼴로]: 원문 언어에 필요한 칸을 만들고 {이름}을 # 으로 바꿔요. */
export function toPlural(message, name, lang = "ko") {
  const body = slots(message).some((s) => s.name === name) ? message : `{${name}}${message}`;
  return joinPlural(name, Object.fromEntries(pluralForms(lang).map((f) => [f, body])));
}

/** [고르기 꼴로]: keys마다 같은 글로 시작해요. other는 늘 있어요. */
export function toSelect(message, name, keys) {
  const all = [...new Set([...keys, "other"])];
  if (all.length > MAX_SELECT_ITEMS) throw new Error(PROBLEM_TEXT["too-many"]);
  return `{${name}, select, ${all.map((k) => `${k} {${message}}`).join(" ")}}`;
}

/**
 * 복수 꼴 글을 언어별 칸으로 펼쳐요. 복수 밖의 글은 칸마다 붙여요.
 * 복수 꼴이 없으면 null. 돌려주는 값: { name, cells: { one: "{n} enemy left", other: "…" } }
 * source를 주면 번역에 아직 복수 꼴이 없어도 원문의 이름으로 빈 칸을 만들어요.
 */
export function pluralCells(message, lang, source = message) {
  const want = parse(source).nodes.find((n) => n.type === "plural");
  if (!want) return null;
  const forms = pluralForms(lang);
  const r = parse(message);
  const at = r.nodes.findIndex((n) => n.type === "plural");
  if (at < 0) return { name: want.name, cells: Object.fromEntries(forms.map((f) => [f, f === "other" ? message : ""])) };
  const node = r.nodes[at];
  const cells = {};
  for (const f of forms) {
    const branch = node.options[f];
    if (!branch || blankNodes(branch)) { cells[f] = ""; continue; }
    const filled = branch.map((n) => (n.type === "pound" ? { type: "arg", name: node.name } : n));
    cells[f] = print(r.nodes.slice(0, at)) + print(filled) + print(r.nodes.slice(at + 1));
  }
  return { name: node.name, cells };
}

// ── 효과 표시 · 글자 수 ──────────────────────────────────────

const tagRe = () => new RegExp(`<(/?)(${EFFECTS.join("|")})(?=[\\s=:/>])[^<>]*>`, "g");
export const stripEffects = (text) => text.replace(tagRe(), "");

/** { names: 쓴 효과, unclosed: 짝이 안 맞는 효과 } */
export function effectMarks(text) {
  const names = new Set();
  const stack = [];
  const unclosed = new Set();
  for (const m of String(text).matchAll(tagRe())) {
    const [, slash, name] = m;
    names.add(name);
    if (SINGLE_EFFECTS.has(name)) continue;
    if (!slash) stack.push(name);
    else {
      const i = stack.lastIndexOf(name);
      if (i < 0) unclosed.add(name);
      else {
        stack.splice(i + 1).forEach((n) => unclosed.add(n));
        stack.pop();
      }
    }
  }
  stack.forEach((n) => unclosed.add(n));
  return { names: [...names], unclosed: [...unclosed] };
}

/** 글자 수: 자리는 4자, 효과 표시는 0자, 복수·고르기는 가장 긴 갈래. */
export function charCount(message) {
  const r = parse(message);
  if (!r.ok) return [...String(message)].length;
  const count = (nodes) => nodes.reduce((sum, n) => {
    if (n.type === "text") return sum + [...stripEffects(n.value)].length;
    if (n.type === "arg" || n.type === "pound") return sum + SLOT_CHARS;
    return sum + Math.max(...Object.values(n.options).map(count));
  }, 0);
  return count(r.nodes);
}

// ── 자리 깨짐(A10.3.3) ───────────────────────────────────────

/** 원문과 번역을 견줘요. 돌려주는 값: [{kind, name?, message}] — 비면 맞음. */
export function breakage(source, text) {
  if (isBlank(text)) return [];
  const r = parse(text);
  const out = [];
  const add = (kind, message, name) => out.push({ kind, message, ...(name ? { name } : {}) });
  if (!r.ok) {
    const code = r.errors[0].code;
    add(code, PROBLEM_TEXT[code]);
    return out;
  }
  if (r.warnings.length) add("printf", PROBLEM_TEXT.printf);
  const want = slots(source);
  const got = slots(text);
  for (const w of want) {
    // 고르기(성별 등)는 그 말에서 안 나눠도 되므로 없어도 돼요.
    if (w.kind !== "select" && !got.some((g) => g.name === w.name)) {
      add("missing-slot", `{${w.name}}가 없어요`, w.name);
    }
  }
  for (const g of got) {
    if (!want.some((w) => w.name === g.name)) add("unknown-slot", `원문에 없는 자리 {${g.name}}이 있어요`, g.name);
  }
  const src = effectMarks(source);
  const dst = effectMarks(text);
  for (const n of dst.unclosed) add("effect", `${n} 표시가 닫히지 않았어요`, n);
  for (const n of src.names) if (!dst.names.includes(n)) add("missing-effect", `${n} 표시가 없어요`, n);
  return out;
}

// ── 잠긴 조각(A10.2.2) ───────────────────────────────────────

/** 칸 안의 조각(자리·효과 표시) [{start, end, text}] */
export function tokens(text) {
  const out = [];
  const re = new RegExp(`\\{[\\p{L}_][\\p{L}\\p{N}_]*\\}|${tagRe().source}`, "gu");
  for (const m of text.matchAll(re)) out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  return out;
}

const locked = (source, token) => {
  if (token.text.startsWith("<")) return source.includes(token.text);
  const name = token.text.slice(1, -1);
  return slots(source).some((s) => s.name === name);
};

/** Backspace: 원문에 있는 조각은 안 지워져요. { text, caret, blocked, message? } */
export function backspace(source, text, caret) {
  if (caret <= 0) return { text, caret: 0, blocked: false };
  const t = tokens(text).find((k) => caret > k.start && caret <= k.end);
  if (t && locked(source, t)) {
    const what = t.text.startsWith("<") ? `표시 ${t.text}` : `자리 ${t.text}`;
    return { text, caret, blocked: true, message: `${what}는 꼭 있어야 해요` };
  }
  return { text: text.slice(0, caret - 1) + text.slice(caret), caret: caret - 1, blocked: false };
}

/** 조각 끌기: index번째 조각을 (옮기기 전 글의) to 자리로. */
export function moveToken(text, index, to) {
  const t = tokens(text)[index];
  if (!t || (to >= t.start && to <= t.end)) return text;
  const rest = text.slice(0, t.start) + text.slice(t.end);
  const at = to > t.end ? to - t.text.length : to;
  return rest.slice(0, at) + t.text + rest.slice(at);
}
