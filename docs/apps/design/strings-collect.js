// 기획실 A10.1.3 어디에 · A10.1.4 모으는 곳 — 화면 없이 도는 로직.
// 나뭇가지: design/plan/branches/A-design/A10.1.md
// 받는 프로젝트 꼴(필요한 칸만):
//   { screens: [{ id, name, parts: [{ id, type, text, textId? }] }],
//     dialogs: [{ id, name, lines: [{ id, text, textId? }] }],
//     cards:   [{ id, name, texts: { desc: "…" }, textIds? }],
//     tables:  [{ id, name, columns: [{ id, type: "text"|"textKey"|… }], rows: [{ id, cells, textIds? }] }],
//     code:    [{ file, text }] }
// 쓰는 곳은 저장하지 않고 그때그때 모아요. 퀘스트 일지는 2차.

import { escapeText } from "./message.js";
import { addStrings, entryByKey, setSource } from "./strings.js";

export const SCREEN_FUNCTIONS = ["화면.알림", "화면.글", "화면.말풍선"];

const worthCollecting = (text) => typeof text === "string" && /\p{L}/u.test(text);

/** 프로젝트의 글을 모두 글 모음에 넣고, 각 자리에 textId를 붙인 새 프로젝트를 돌려줘요. */
export function collect(bank, project) {
  const specs = [];
  const attach = []; // specs와 같은 차례로 id를 받을 함수
  const changes = [];
  const known = new Set(bank.entries.map((e) => e.id));
  const take = (text, textId, spec, put) => {
    if (textId && known.has(textId)) {
      if (typeof text === "string") changes.push([textId, text]);
      return;
    }
    if (!worthCollecting(text)) return;
    specs.push({ ...spec, source: text });
    attach.push(put);
  };
  const next = structuredClone(project);

  (next.screens ?? []).forEach((s, si) => (s.parts ?? []).forEach((p, pi) => take(
    p.text, p.textId,
    { kind: "ui", place: s.id, part: p.id, placeNo: si + 1, partType: p.type, partNo: pi + 1 },
    (id) => { p.textId = id; },
  )));
  (next.dialogs ?? []).forEach((d, di) => (d.lines ?? []).forEach((l, li) => take(
    l.text, l.textId,
    { kind: "dlg", place: d.id, part: l.id, placeNo: di + 1, partType: "line", partNo: li + 1 },
    (id) => { l.textId = id; },
  )));
  (next.cards ?? []).forEach((c, ci) => Object.entries(c.texts ?? {}).forEach(([field, text], fi) => take(
    text, c.textIds?.[field],
    { kind: "card", place: c.id, part: field, placeNo: ci + 1, partNo: fi + 1 },
    (id) => { c.textIds = { ...c.textIds, [field]: id }; },
  )));
  (next.tables ?? []).forEach((t, ti) => (t.rows ?? []).forEach((r, ri) => t.columns
    .filter((col) => col.type === "text")
    .forEach((col, ci) => take(
      r.cells[col.id], r.textIds?.[col.id],
      { kind: "tbl", path: [String(t.id), String(r.id), String(col.id)], placeNo: ti + 1, partNo: ri * 100 + ci + 1 },
      (id) => { r.textIds = { ...r.textIds, [col.id]: id }; },
    ))));

  const added = addStrings(bank, specs);
  added.added.forEach((e, i) => attach[i](e.id));
  let out = added.bank;
  for (const [id, text] of changes) out = setSource(out, id, text);
  return { bank: out, project: next, added: added.added.length };
}

// ── A10.1.3 어디에 ───────────────────────────────────────────

/** 코드의 글("키") 부름. 이어 붙여 만든 키는 앞부분(prefix)만. */
export function codeKeys(code) {
  const keys = [];
  const prefixes = [];
  code.text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(/(?<![\p{L}\p{N}_])글\(\s*(f?)(["'])(.*?)\2\s*(\+|%|\.format)?/gu)) {
      const [, f, , body, joined] = m;
      if (f && body.includes("{")) prefixes.push(body.slice(0, body.indexOf("{")));
      else if (joined) prefixes.push(body);
      else keys.push({ key: body, line: i + 1 });
    }
  });
  return { keys, prefixes: prefixes.filter(Boolean) };
}

/** 글 id → [{ kind, label, target }] */
export function usages(bank, project) {
  const out = new Map(bank.entries.map((e) => [e.id, []]));
  const add = (id, kind, label, target) => out.get(id)?.push({ kind, label, target });
  for (const s of project.screens ?? []) {
    for (const p of s.parts ?? []) add(p.textId, "ui", `${s.name} 화면 · ${p.type}`, { screenId: s.id, partId: p.id });
  }
  for (const d of project.dialogs ?? []) {
    (d.lines ?? []).forEach((l, i) => add(l.textId, "dlg", `대화 '${d.name}' ${i + 1}번 줄`, { dialogId: d.id, lineId: l.id }));
  }
  for (const c of project.cards ?? []) {
    for (const [field, id] of Object.entries(c.textIds ?? {})) add(id, "card", `카드 '${c.name}'`, { cardId: c.id, field });
  }
  for (const t of project.tables ?? []) {
    for (const r of t.rows ?? []) {
      for (const [col, id] of Object.entries(r.textIds ?? {})) add(id, "tbl", `표 '${t.name}'`, { tableId: t.id, rowId: r.id, col });
      for (const col of t.columns.filter((x) => x.type === "textKey")) {
        add(entryByKey(bank, r.cells[col.id])?.id, "tbl", `표 '${t.name}'`, { tableId: t.id, rowId: r.id, col: col.id });
      }
    }
  }
  for (const c of project.code ?? []) {
    for (const k of codeKeys(c).keys) {
      add(entryByKey(bank, k.key)?.id, "code", `코드 ${c.file} ${k.line}줄`, { file: c.file, line: k.line });
    }
  }
  return out;
}

/** 안 쓰는 글의 id. 코드에서 만들어 부르는 키는 세지 않아요. */
export function unusedIds(bank, project) {
  const used = usages(bank, project);
  const prefixes = (project.code ?? []).flatMap((c) => codeKeys(c).prefixes);
  return bank.entries
    .filter((e) => used.get(e.id).length === 0 && !prefixes.some((p) => e.key.startsWith(p)))
    .map((e) => e.id);
}

/** 원문 → 같은 원문을 쓰는 글 id들(2개 이상인 것만). "같은 글 n곳" */
export function sameTexts(bank) {
  const groups = new Map();
  for (const e of bank.entries) groups.set(e.source, [...(groups.get(e.source) ?? []), e.id]);
  return new Map([...groups].filter(([, ids]) => ids.length > 1));
}

/** 키를 바꿀 때 코드의 글("옛 키")도 함께. { code, count } */
export function renameInCode(codeList, from, to) {
  let count = 0;
  const escaped = from.replace(/\./g, "\\.");
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])(글\\(\\s*)(["'])${escaped}\\2`, "gu");
  const code = codeList.map((c) => ({
    ...c, text: c.text.replace(re, (_, head, q) => { count++; return `${head}${q}${to}${q}`; }),
  }));
  return { code, count };
}

// ── A10.1.4 코드에 바로 쓴 글 ────────────────────────────────

/** 화면에 보이는 함수에 바로 쓴 글. print 같은 개발용 기록은 안 봐요. */
export function findBareText(code, functions = SCREEN_FUNCTIONS) {
  const names = functions.map((f) => f.replace(/\./g, "\\.")).join("|");
  const re = new RegExp(`(?<![\\p{L}\\p{N}_.])(${names})\\(\\s*(["'])((?:\\\\.|(?!\\2)[^\\\\])*)\\2`, "gu");
  const hits = [];
  let offset = 0;
  code.text.split("\n").forEach((line, i) => {
    if (!/^\s*(#|\/\/)/.test(line)) {
      for (const m of line.matchAll(re)) {
        if (!worthCollecting(m[3])) continue;
        const end = offset + m.index + m[0].length;
        const start = end - m[3].length - 2;
        const joined = /^\s*\+/.test(line.slice(m.index + m[0].length));
        hits.push({ file: code.file, line: i + 1, start, end, text: m[3], fn: m[1], joined });
      }
    }
    offset += line.length + 1;
  });
  return hits;
}

/** [옮기기]: 글 모음에 넣고 코드는 글("키")로. 이어 붙인 글은 자리를 써야 해서 안 옮겨요. */
export function moveBareText(bank, code, hit, { name } = {}) {
  if (hit.joined) return { ok: false, reason: "joined", message: "이어 붙이지 말고 {이름} 자리를 써 주세요", bank, code };
  const file = code.file.split("/").pop().replace(/\.[^.]*$/, "");
  const source = hit.text.replace(/\\n/g, "\n").replace(/\\(["'\\])/g, "$1");
  const r = addStrings(bank, [{ kind: "code", place: file, part: name, source: escapeText(source) }]);
  const { key } = r.added[0];
  const text = `${code.text.slice(0, hit.start)}글("${key}")${code.text.slice(hit.end)}`;
  return { ok: true, key, bank: r.bank, code: { ...code, text } };
}
