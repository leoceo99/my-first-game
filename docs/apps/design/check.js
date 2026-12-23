// 기획실 A10.3 검사 — 빠짐 · 넘침 · 자리 깨짐 · 그 밖 · 결과 목록.
// 나뭇가지: design/plan/branches/A-design/A10.3.md
// 검사는 알려 주기만 하고 빌드를 막지 않아요. 깨진·빠진 번역은 게임에서 원문으로 보여요.
// 넘침의 넓이는 화면 쪽에서 실제 글씨체로 재는 함수(measure)를 받아 써요.

import { breakage, format, literalText, slots, stripEffects } from "./message.js";
import {
  entryById, filterByState, resolveEntry, setTranslations, stateOf, targetLanguages,
  translatable, translationOf, limitStatus,
} from "./strings.js";

export const GROUPS = ["broken", "missing", "overflow", "other"];
export const GROUP_NAMES = { broken: "깨짐", missing: "빠짐", overflow: "넘침", other: "그 밖" };

// ── A10.3.1 빠짐 ─────────────────────────────────────────────

export const missingIds = (bank, lang) => filterByState(bank, lang, ["empty"]);

/** 빌드 전 알림. 막지 않아요. 빌드에 넣는 언어만. */
export function buildCheck(bank) {
  const warnings = [];
  for (const l of bank.languages) {
    if (l.code === bank.sourceLang || !l.inBuild) continue;
    const n = missingIds(bank, l.code).length;
    if (n) warnings.push(`${l.name}에 빠진 번역 ${n}개 — 원문으로 보여요`);
  }
  return { blocked: false, warnings };
}

// ── A10.3.3 자리 깨짐 ────────────────────────────────────────

export function brokenIssues(bank, entry, lang) {
  const t = translationOf(bank, entry.id, lang);
  return t && !entry.noTranslate ? breakage(entry.source, t.text) : [];
}

// ── A10.3.2 넘침 ─────────────────────────────────────────────

/** 값 자리에 넣을 가장 긴 가짜 값(4자). */
const longValues = (message) => Object.fromEntries(
  slots(message).map((s) => [s.name, s.kind === "select" ? "other" : 8888]),
);

/** 게임에서 보일 글(가장 긴 값). */
export function shownText(bank, entry, lang) {
  const r = resolveEntry(bank, entry, lang);
  return stripEffects(format(r.message, longValues(r.message), { lang: r.lang }).text);
}

/**
 * layouts = [{ screenId, name, size, boxes: [{ key, width, maxLines? }] }]
 * measure(글, { lang, screenId, size, box }) → px
 */
export function overflowIssues(bank, lang, layouts, measure) {
  const byKey = new Map(bank.entries.map((e) => [e.key, e]));
  const out = [];
  for (const layout of layouts) {
    for (const box of layout.boxes) {
      const entry = byKey.get(box.key);
      if (!entry) continue;
      const text = shownText(bank, entry, lang);
      const context = { lang, screenId: layout.screenId, size: layout.size, box };
      const widths = text.split("\n").map((line) => measure(line, context));
      let over = 0;
      if (box.maxLines > 1) {
        // 줄 바꿈 상자는 높이(줄 수)를 넘을 때만.
        const lines = widths.reduce((n, w) => n + Math.max(1, Math.ceil(w / box.width)), 0);
        if (lines > box.maxLines) over = (lines - box.maxLines) * box.width;
      } else over = Math.ceil(Math.max(...widths) - box.width);
      if (over > 0) {
        out.push({
          id: entry.id, key: entry.key, lang, group: "overflow", kind: "width",
          screenId: layout.screenId, size: layout.size, over,
          message: `+${over}px · ${layout.name} · ${layout.size}`,
        });
      }
    }
  }
  return out;
}

export function limitIssue(bank, entry, lang) {
  if (entry.limit === null || stateOf(bank, entry.id, lang) === "empty") return null;
  const s = limitStatus(entry, translationOf(bank, entry.id, lang).text);
  return s.over ? { kind: "limit", count: s.count, limit: s.limit, message: `한계 ${s.limit}자 → ${s.count}자` } : null;
}

// ── A10.3.4 그 밖 ────────────────────────────────────────────

const edgeSpaceProblem = (source, text) => {
  if (/^\s/.test(text) && !/^\s/.test(source)) return "앞에 빈칸이 있어요";
  if (/\s$/.test(text) && !/\s$/.test(source)) return "뒤에 빈칸이 있어요";
  if (/ {2,}/.test(text) && !/ {2,}/.test(source)) return "빈칸이 두 칸 있어요";
  return null;
};

/** glossary = [{ term: "번개", translations: { en: "Beongae" } }] (A6.1.5 용어 사전의 정한 말) */
export function otherIssues(bank, entry, lang, glossary = []) {
  const t = translationOf(bank, entry.id, lang);
  if (!t || entry.noTranslate) return [];
  const out = [];
  const space = edgeSpaceProblem(entry.source, t.text);
  if (space) out.push({ kind: "space", message: space });
  for (const g of glossary) {
    const want = g.translations[lang];
    if (want && entry.source.includes(g.term) && !t.text.toLowerCase().includes(want.toLowerCase())) {
      out.push({ kind: "name", term: g.term, message: `'${g.term}'는 '${want}'로 써야 해요` });
    }
  }
  const letters = /\p{L}/u.test(literalText(entry.source));
  const hangulLeft = bank.sourceLang === "ko" && lang !== "ko" && /[가-힣]/.test(literalText(t.text));
  if ((letters && t.text.trim() === entry.source.trim()) || hangulLeft) {
    out.push({ kind: "same", message: `원문 그대로예요 (${entry.source})` });
  }
  return out;
}

/** [빈칸 빼기] / [빈칸 모두 빼기]. 확인·초벌 상태는 그대로. */
export function trimSpaces(bank, lang, ids) {
  const items = [];
  for (const id of ids) {
    const t = translationOf(bank, id, lang);
    if (!t) continue;
    const source = entryById(bank, id).source;
    let text = t.text.trim();
    if (!/ {2,}/.test(source)) text = text.replace(/ {2,}/g, " ");
    text = source.match(/^\s*/)[0] + text + source.match(/\s*$/)[0];
    items.push({ id, text, ok: t.ok, src: t.src });
  }
  return setTranslations(bank, lang, items);
}

/** [괜찮음]·숨기기. 원문이나 번역이 바뀌면 다시 살펴요. */
export function dismiss(bank, { id, lang, kind }) {
  const source = entryById(bank, id).source;
  const text = translationOf(bank, id, lang)?.text ?? "";
  const rest = bank.hidden.filter((h) => !(h.id === id && h.lang === lang && h.kind === kind));
  return { ...bank, hidden: [...rest, { id, lang, kind, source, text }], rev: bank.rev + 1 };
}

// ── A10.3.5 결과 목록 ────────────────────────────────────────

function checkEntry(bank, entry, lang, { glossary }) {
  const make = (group, p) => ({ id: entry.id, key: entry.key, lang, group, ...p });
  const out = brokenIssues(bank, entry, lang).map((p) => make("broken", p));
  if (stateOf(bank, entry.id, lang) === "empty") out.push(make("missing", { kind: "empty", message: "빠짐" }));
  else {
    const limit = limitIssue(bank, entry, lang);
    if (limit) out.push(make("overflow", limit));
  }
  out.push(...otherIssues(bank, entry, lang, glossary).map((p) => make("other", p)));
  return out;
}

const isDismissed = (bank, issue) => (issue.group === "other" || issue.group === "overflow")
  && bank.hidden.some((h) => h.id === issue.id && h.lang === issue.lang && h.kind === issue.kind
    && h.source === entryById(bank, issue.id).source && h.text === (translationOf(bank, issue.id, issue.lang)?.text ?? ""));

function collectIssues(bank, entries, options) {
  const { langs = targetLanguages(bank), layouts = [], measure } = options;
  const out = [];
  const ids = new Set(entries.map((e) => e.id));
  for (const lang of langs) {
    const found = entries.flatMap((e) => checkEntry(bank, e, lang, options));
    if (measure) found.push(...overflowIssues(bank, lang, layouts, measure).filter((i) => ids.has(i.id)));
    out.push(...found.filter((i) => !isDismissed(bank, i)));
  }
  return sortIssues(out, langs);
}

/** 언어 차례, 그 안에서 깨짐 → 빠짐 → 넘침 → 그 밖. */
function sortIssues(issues, langs) {
  return [...issues].sort((a, b) => langs.indexOf(a.lang) - langs.indexOf(b.lang)
    || GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
}

/** options = { langs?, layouts?, measure?, glossary? } → { issues, rev, options } */
export function runCheck(bank, options = {}) {
  return { issues: collectIssues(bank, translatable(bank), options), rev: bank.rev, options };
}

export const isStale = (result, bank) => result.rev !== bank.rev;

/** 고친 줄만 다시 검사. 지워진 키는 저절로 빠져요. */
export function recheck(result, bank, ids) {
  const changed = new Set(ids);
  const alive = new Set(bank.entries.map((e) => e.id));
  const kept = result.issues.filter((i) => !changed.has(i.id) && alive.has(i.id));
  const fresh = collectIssues(bank, translatable(bank).filter((e) => changed.has(e.id)), result.options);
  const langs = result.options.langs ?? targetLanguages(bank);
  return { ...result, issues: sortIssues([...kept, ...fresh], langs), rev: bank.rev };
}

/** 언어별 묶음 [{ lang, total, broken, missing, overflow, other }] */
export function summary(result, bank) {
  return (result.options.langs ?? targetLanguages(bank)).map((lang) => {
    const list = result.issues.filter((i) => i.lang === lang);
    const counts = Object.fromEntries(GROUPS.map((g) => [g, list.filter((i) => i.group === g).length]));
    return { lang, total: list.length, ...counts };
  });
}

export const resultText = (result) => (result.issues.length ? `문제 ${result.issues.length}개` : "문제 없어요");

/** F8 / Shift+F8: 다음·앞 문제 번호(돌아가요). 없으면 -1. */
export function nextIssue(result, index, dir = 1) {
  const n = result.issues.length;
  if (!n) return -1;
  if (index < 0) return dir > 0 ? 0 : n - 1;
  return (index + dir + n) % n;
}
