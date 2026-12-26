// 대화 장면 검사기 (docs/12 확정판 5절 · T-008). 작가가 장면 파일을 고친 뒤 `npm run check:dialogue`(또는 npm test)로 실수를 잡는다.
// 오류 = 게임이 틀리게 돈다(반드시 고침). 경고 = 돌기는 하지만 작가가 확인할 것.
import { ExprError, parseEffect, parseExpr, refsOf, type Effect, type Expr } from './expr';
import { checkStringId, DATA_ID } from '../ids';
import type { Problem } from '../problem';
import {
  asLineRef, FAMILIES, localIntentLineId, replyGroupOf, type Ask, type CharacterDef, type Family, type FlagLedger, type IntentDef,
  type IntentDictionary, type LineCand, type LineRef, type LocaleTable, type Scene,
} from './types';

export type { Problem } from '../problem';

export interface CheckContext {
  ledger: FlagLedger;
  characters: Record<string, CharacterDef>;
  intents: IntentDef[];
  /** 대답 묶음 기본표 등 (없으면 묶음 없이 검사) */
  dictionary?: Pick<IntentDictionary, 'replyGroups'>;
  /** 언어 → 문장 표 (장면 문장 + 공통 문장) */
  locales: Record<string, LocaleTable>;
  /** 장면 ID → 파일 경로 (문제에 "파일:줄"을 붙인다) */
  files?: Record<string, string>;
  /** 화면에 한 번에 보이는 대사 최대 글자 수 */
  maxLineLength?: number;
  /** 일반 장면 한 노드의 대답 단위(의도별 + 묶음) 최소 수 — 결정 12-22 13번 "약 20묶음으로 시작"의 절반 */
  minReplyUnits?: number;
  /** 일반 장면 대답 묶음 수의 허용 범위 ("약 20개") */
  replyGroupRange?: [number, number];
}

const PARTNERS = ['동료', '증인', '무리', '적'];
const RESULTS = ['OK', 'FAIL', '중립'];

export function checkScene(scene: Scene, ctx: CheckContext): Problem[] {
  const P: Problem[] = [];
  const file = ctx.files?.[scene.id];
  const push = (level: Problem['level'], where: string, msg: string) => P.push({ level, where: `${scene.id}${where ? '/' + where : ''}`, msg, ...(file ? { file } : {}) });
  const err = (where: string, msg: string) => push('error', where, msg);
  const warn = (where: string, msg: string) => push('warn', where, msg);
  const nodes = scene.nodes ?? {};
  const intentMap = new Map(ctx.intents.map((i) => [i.id, i]));
  const locals = new Map((scene.localIntents ?? []).map((s) => [s.id, s]));
  const familyOf = (id: string): Family | undefined => intentMap.get(id)?.family ?? locals.get(id)?.family;
  const maxLen = ctx.maxLineLength ?? 90;
  const minUnits = ctx.minReplyUnits ?? 10;
  const [gMin, gMax] = ctx.replyGroupRange ?? [15, 25];
  const commonGroups = ctx.dictionary?.replyGroups ?? {};
  const groupTable = { ...commonGroups };
  const cyclic = cyclicNodes(scene);
  const speaker = ctx.characters[scene.cast?.[0] ?? ''];

  // ── 식 검사: 문법, 장부에 없는 이름, 없는 인물, 범위·값. resolveOnly = intent·family를 써도 되는 곳
  const checkNames = (where: string, e: Expr, resolveOnly = false) => {
    const r = refsOf(e);
    for (const n of r.names) if (!ctx.ledger[n]) err(where, `플래그 장부에 없는 이름 '${n}' (오타? data/flags.json에 먼저 적기)`);
    for (const c of r.chars) if (!ctx.characters[c]) err(where, `없는 인물 '${c}'`);
    for (const v of r.vars) if ((v === 'intent' || v === 'family') && !resolveOnly) err(where, `'${v}'는 resolve 줄에서만 쓸 수 있음`);
    if (r.chars.length && !ctx.ledger.trust) err(where, `플래그 장부에 'trust'가 없음`);
  };
  const cond = (where: string, src: string | undefined, resolveOnly = false) => {
    if (src === undefined) return;
    try { checkNames(where, parseExpr(src), resolveOnly); } catch (e) { err(where, `조건 식 오류: ${(e as Error).message}`); }
  };
  const effect = (where: string, src: string) => {
    let e: Effect;
    try { e = parseEffect(src); } catch (x) { return err(where, `효과 식 오류: ${(x as ExprError).message}`); }
    if (e.k === 'trust') {
      if (!ctx.characters[e.who]) err(where, `없는 인물 '${e.who}'`);
      return;
    }
    const def = ctx.ledger[e.name];
    if (!def) return err(where, `플래그 장부에 없는 이름 '${e.name}'`);
    if (e.k === 'add') { if (def.type !== 'list') err(where, `'${e.name}'은(는) 목록(list)이 아니라 add를 쓸 수 없음`); return; }
    if (e.k === 'inc') { if (def.type !== 'int') err(where, `'${e.name}'은(는) 숫자(int)가 아니라 += 를 쓸 수 없음`); return; }
    checkNames(where, e.value);
    const v = e.value;
    if (def.type === 'enum' && v.k === 'str' && !def.values?.includes(v.v)) err(where, `'${e.name}'에 없는 값 '${v.v}' (가능: ${def.values?.join(', ')})`);
    if (def.type === 'int' && v.k === 'num' && def.range && (v.v < def.range[0] || v.v > def.range[1])) err(where, `'${e.name}' 범위 밖 값 ${v.v} (${def.range.join('~')})`);
    if (def.type === 'bool' && v.k !== 'bool' && v.k !== 'name' && v.k !== 'knows' && v.k !== 'has') err(where, `'${e.name}'은(는) 참/거짓(true/false)이어야 함`);
    if (def.type === 'int' && (v.k === 'str' || v.k === 'bool')) err(where, `'${e.name}'은(는) 숫자여야 함`);
  };

  // ── 문장 ID: 규칙에 맞나, 이 장면(또는 인물 카드) 것인가, 모든 언어에 있고 맥락 메모가 있나, 길이, 금지 낱말
  const lines: { where: string; ref: LineRef }[] = [];
  const line = (where: string, l: LineCand) => {
    const ref = asLineRef(l);
    lines.push({ where, ref });
    cond(where, ref.when);
    const bad = checkStringId(ref.line);
    if (bad) err(where, bad);
    else if (!ref.line.startsWith(`${scene.id}.`) && !ref.line.startsWith('char.')) err(where, `문장 '${ref.line}'은(는) 이 장면 것(${scene.id}.…)도 인물 카드 것(char.…)도 아님`);
    if (ref.allowRepeat && (!Number.isInteger(ref.allowRepeat.max) || ref.allowRepeat.max < 2 || !ref.allowRepeat.why?.trim()))
      err(where, `'${ref.line}'의 allowRepeat는 max(2 이상 정수)와 why(이유)가 모두 있어야 함`);
    for (const [lang, table] of Object.entries(ctx.locales)) {
      const entry = table[ref.line];
      if (!entry) { err(where, `[${lang}] 문장 표에 없는 ID '${ref.line}'`); continue; }
      if (!entry.context?.trim()) err(where, `[${lang}] '${ref.line}' 맥락 메모 없음`);
      if (!entry.text?.trim()) { err(where, `[${lang}] '${ref.line}' 문장 없음`); continue; }
      if (entry.text.length > maxLen) warn(where, `[${lang}] '${ref.line}' ${entry.text.length}자 — 화면 한 번(${maxLen}자)을 넘음`);
      for (const ns of speaker?.neverSay ?? []) for (const w of ns.words) if (entry.text.includes(w)) {
        if (ns.until) warn(where, `[${lang}] '${ref.line}'에 ${speaker!.id}의 금지 낱말 '${w}' — 조건부 금지(until: ${ns.until}), 사람이 확인`);
        else err(where, `[${lang}] '${ref.line}'에 ${speaker!.id}가 절대 하지 않는 말 '${w}' (인물 카드 neverSay)`);
      }
    }
  };

  // ── 장면 머리
  if (!DATA_ID.scene.test(scene.id ?? '')) err('', `장면 ID 형식이 아님 (scene.<출신>.<장면>, 출신 = o01~o99·common·test)`);
  if (scene.tier !== 'normal' && scene.tier !== 'important') err('tier', `tier는 'normal'(일반) 또는 'important'(중요)`);
  cond('when', scene.when);
  for (const c of scene.cast ?? []) if (!ctx.characters[c]) err('cast', `없는 인물 '${c}'`);
  if (!scene.cast?.length) err('cast', `말하는 인물(cast)이 없음`);
  if (!nodes[scene.start]) err('start', `시작 노드 '${scene.start}'가 없음`);
  if (scene.threshold !== undefined && !(scene.threshold > 0 && scene.threshold < 1)) err('threshold', `threshold는 0과 1 사이 (지금 ${scene.threshold})`);

  // 장면 전용 의도
  const seenLocal = new Set<string>();
  for (const s of scene.localIntents ?? []) {
    const w = 'localIntents';
    if (!DATA_ID.localIntent.test(s.id)) err(w, `장면 전용 의도 '${s.id}'는 'scene:'으로 시작해야 함 (예: scene:name_son)`);
    if (intentMap.has(s.id)) err(w, `장면 전용 의도 '${s.id}'가 공통 사전 이름과 겹침`);
    if (seenLocal.has(s.id)) err(w, `장면 전용 의도 '${s.id}'가 두 번 선언됨`);
    seenLocal.add(s.id);
    if (!FAMILIES.includes(s.family)) err(w, `장면 전용 의도 '${s.id}'의 계열 '${s.family}'이(가) 4계열이 아님 — 계열이 없으면 갈 곳이 사라진다`);
    if (!s.desc?.trim()) warn(w, `장면 전용 의도 '${s.id}'에 뜻(desc)이 없음`);
    const lid = localIntentLineId(scene.id, s.id);
    for (const [lang, table] of Object.entries(ctx.locales)) {
      const e = table[lid];
      if (!e) err(w, `[${lang}] 장면 전용 의도 '${s.id}'의 대표 문장 '${lid}'이(가) 없음`);
      else if ((e.examples?.length ?? 0) < 3) warn(w, `[${lang}] 장면 전용 의도 '${s.id}' 예문이 ${e.examples?.length ?? 0}개 — 알아듣기 어렵다 (3개 이상)`);
    }
  }

  // 장면 대답 묶음 (결정 12-22 13번)
  const inSceneGroup = new Map<string, string>();
  for (const [g, ids] of Object.entries(scene.replyGroups ?? {})) {
    const w = `replyGroups`;
    if (!DATA_ID.replyGroup.test(g)) err(w, `대답 묶음 이름 '${g}'은(는) 'reply:'으로 시작해야 함 (예: reply:open_truth)`);
    if (!ids.length) err(w, `대답 묶음 '${g}'이(가) 비어 있음`);
    for (const id of ids) {
      if (!familyOf(id)) err(w, `대답 묶음 '${g}'에 사전에도 장면 전용 의도에도 없는 '${id}'`);
      if (inSceneGroup.has(id)) err(w, `의도 '${id}'가 두 묶음(${inSceneGroup.get(id)}, ${g})에 들어 있음 — 한 의도는 한 묶음에만`);
      inSceneGroup.set(id, g);
    }
    const fams = new Set(ids.map(familyOf).filter(Boolean));
    if (fams.size > 1) warn(w, `대답 묶음 '${g}'에 여러 계열(${[...fams].join('·')})이 섞임 — 갈 곳은 계열로 정해지니 대답 결이 어긋날 수 있다`);
    groupTable[g] = ids;
  }
  const groupOf = replyGroupOf(scene, commonGroups);
  const liveGroups = new Set(groupOf.values());
  if (scene.tier === 'normal' && liveGroups.size && (liveGroups.size < gMin || liveGroups.size > gMax))
    warn('replyGroups', `대답 묶음이 ${liveGroups.size}개 — 일반 장면은 약 20개(${gMin}~${gMax})로 시작한다 (결정 12-22 13번)`);

  // 단정 대상
  const nameOwner = new Map<string, string>();
  for (const s of scene.suspects ?? []) {
    if (!/^[a-z][a-z0-9_]*$/.test(s.id)) err('suspects', `후보 id '${s.id}'는 영문 소문자·숫자·_ (SURE에 '범인=${s.id}'로 남는다)`);
    if (!s.names?.length) err('suspects', `후보 '${s.id}'에 부르는 이름(names)이 없음`);
    for (const n of s.names ?? []) {
      if (nameOwner.has(n)) err('suspects', `이름 '${n}'이(가) 두 후보(${nameOwner.get(n)}, ${s.id})에 겹침 — 누구를 말했는지 가를 수 없다`);
      nameOwner.set(n, s.id);
    }
  }
  if (scene.suspects?.length && !ctx.ledger.SURE) err('suspects', `플래그 장부에 'SURE'가 없음`);

  // ── 노드마다
  const edges = new Map<string, string[]>();
  const target = (from: string, where: string, to: string | undefined) => {
    if (!to) return;
    if (!nodes[to]) err(where, `없는 노드 '${to}'로 감`);
    edges.set(from, [...(edges.get(from) ?? []), to]);
  };
  for (const [id, n] of Object.entries(nodes)) {
    const exits = [n.go, n.ask, n.end].filter((x) => x !== undefined && x !== false).length;
    if (exits === 0) err(id, `다음이 없음 (go·ask·end 중 하나 필요)`);
    if (exits > 1) err(id, `go·ask·end 중 하나만 써야 함`);
    for (const d of n.do ?? []) effect(id, d);
    (n.say ?? []).forEach((l) => line(id, l));
    target(id, id, n.go);
    if (n.say?.length === 1 && cyclic.has(id) && !n.once && !asLineRef(n.say[0]).allowRepeat && !asLineRef(n.say[0]).repeatAcrossLives)
      warn(id, `다시 올 수 있는 노드인데 할 말이 1줄뿐 — 두 번째에는 침묵한다 (once 또는 allowRepeat, 줄 더하기)`);
    if (n.decision && !n.ask) err(id, `decision(결정 노드)은 ask가 있는 노드에만`);
    if (n.ask) checkAsk(id, n.ask, !!n.decision);
  }

  function replyLines(ask: Ask, key: string): LineCand[] { return ask.replies?.[key] ?? []; }

  function checkAsk(id: string, ask: Ask, decision: boolean) {
    const where = `${id}.ask`;
    if (!/^common(50|60)(\s*\+\s*\[.*\])?$/.test(ask.intents?.trim() ?? '')) err(where, `intents 형식이 아님 ("common50" 또는 "common50 + ['appeal_faith']")`);
    const allowed = new Map<string, Family>();
    const all = ask.intents?.trim().startsWith('common60');
    for (const i of ctx.intents) if (all || i.tier === 'common') allowed.set(i.id, i.family);
    for (const m of (ask.intents ?? '').matchAll(/'([^']+)'/g)) {
      const f = familyOf(m[1]);
      if (!f) err(where, `의도 사전에도 장면 전용 의도에도 없는 '${m[1]}'`);
      else allowed.set(m[1], f);
    }
    for (const s of scene.localIntents ?? []) allowed.set(s.id, s.family);

    for (const f of FAMILIES) if (!ask.byFamily?.[f]) err(`${where}.byFamily`, `계열 '${f}'의 갈 곳(byFamily)이 없음 — 그 계열 의도가 갈 곳을 잃는다`);
    for (const [f, r] of Object.entries(ask.byFamily ?? {})) {
      const w = `${where}.byFamily.${f}`;
      if (!FAMILIES.includes(f as Family)) err(w, `byFamily에 4계열이 아닌 '${f}'`);
      target(id, w, r.go);
      for (const d of r.do ?? []) effect(w, d);
      cond(w, r.when);
      if (r.inherit !== undefined) err(w, `inherit는 byIntent 줄에만 쓴다`);
    }
    for (const [i, r] of Object.entries(ask.byIntent ?? {})) {
      const w = `${where}.byIntent.${i}`;
      if (!allowed.has(i)) err(w, `byIntent의 '${i}'은(는) 이 노드가 받지 않는 의도 (intents에 더하기)`);
      target(id, w, r.go);
      for (const d of r.do ?? []) effect(w, d);
      cond(w, r.when);
      if (r.inherit !== undefined && typeof r.inherit !== 'boolean') err(w, `inherit는 true 또는 false`);
    }
    if (ask.empty) {
      target(id, `${where}.empty`, ask.empty.go);
      for (const d of ask.empty.do ?? []) effect(`${where}.empty`, d);
    }
    (ask.resolve ?? []).forEach((r, k) => {
      const w = `${where}.resolve`;
      if (!r.when) err(w, `resolve ${k + 1}번째 줄에 when이 없음`);
      cond(w, r.when, true);
      if (!familyOf(r.as)) err(w, `resolve의 as '${r.as}'은(는) 사전에도 장면 전용 의도에도 없음 — 고쳐 읽은 뒤 갈 곳이 없다`);
    });

    // 첫 반응
    const units = new Set<string>();
    for (const [key, ls] of Object.entries(ask.replies ?? {})) {
      const w = `${where}.replies.${key}`;
      if (key.startsWith('reply:')) {
        if (!groupTable[key]) err(w, `없는 대답 묶음 '${key}' (docs/13 10절 기본표 또는 장면 replyGroups에 먼저 만들기)`);
        else if (![...allowed.keys()].some((i) => groupOf.get(i) === key)) warn(w, `대답 묶음 '${key}'에 이 노드가 받는 의도가 하나도 없음 — 쓰이지 않는다`);
      } else if (!allowed.has(key)) err(w, `replies의 '${key}'은(는) 이 노드가 받지 않는 의도`);
      if (ls.length) units.add(key);
      ls.forEach((l) => line(w, l));
    }
    for (const f of FAMILIES) {
      const ls = ask.familyReplies?.[f];
      if (!ls?.length) warn(`${where}.familyReplies`, `계열 '${f}' 기본 반응(familyReplies)이 없음 — 의도별·묶음 반응이 없는 말에 NPC가 침묵한다`);
      ls?.forEach((l) => line(`${where}.familyReplies.${f}`, l));
    }
    const sourceOf = (i: string): string => {
      if (replyLines(ask, i).length) return i;
      const g = groupOf.get(i);
      if (g && replyLines(ask, g).length) return g;
      return `family:${allowed.get(i) ?? familyOf(i)}`;
    };
    if (scene.tier === 'important') {
      const missing = [...allowed.keys()].filter((i) => !replyLines(ask, i).length);
      if (missing.length) warn(`${where}.replies`, `중요 장면인데 의도별 대답이 없는 의도 ${missing.length}개 (${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ' …' : ''}) — 중요 장면은 뜻마다 다른 대답 (결정 12-22 13번)`);
    } else if (units.size < minUnits) {
      warn(`${where}.replies`, `일반 장면인데 대답 단위(의도별 + 묶음)가 ${units.size}개 — 약 20묶음으로 시작한다 (결정 12-22 13번, 최소 ${minUnits})`);
    }
    for (const [a, b] of speaker?.confusablePairs ?? []) {
      if (!allowed.has(a) || !allowed.has(b)) continue;
      const sa = sourceOf(a), sb = sourceOf(b);
      if (sa === sb) (scene.tier === 'important' ? err : warn)(`${where}.replies`, `${speaker!.id}에게 헷갈리는 짝 '${a}'·'${b}'가 같은 대답(${sa})을 씀 — 한쪽에 의도별 대답을 쓰기 (인물 카드 confusablePairs)`);
    }

    // 되묻기
    const then = ask.unclear?.then as unknown;
    if (!ask.unclear) err(where, `되묻기(unclear)가 없음`);
    else if (typeof then === 'string') err(`${where}.unclear`, `then이 옛 표기 '${then}' — { "go": "노드" } 또는 { "family": "숨긴다" }로`);
    else if (!then || typeof then !== 'object') err(`${where}.unclear`, `then이 없음 ({ "go": "노드" } 또는 { "family": "숨긴다" })`);
    else {
      const t = then as { go?: string; family?: string };
      if (t.go) target(id, `${where}.unclear`, t.go);
      else if (!t.family || !FAMILIES.includes(t.family as Family)) err(`${where}.unclear`, `then의 family '${t.family}'이(가) 4계열이 아님`);
    }
    if (!ask.unclear?.say?.length && !speaker?.unclearLine) err(`${where}.unclear`, `되묻는 말이 없음 (unclear.say도, 인물 카드 unclearLine도 없음)`);
    ask.unclear?.say?.forEach((l) => line(`${where}.unclear`, l));
    if (!ask.unclear?.say?.length && speaker?.unclearLine) line(`${where}.unclear`, speaker.unclearLine);

    for (const c of ask.choices ?? []) if (!allowed.has(c)) err(where, `말 고르기 후보 '${c}'은(는) 받지 않는 의도`);
    if (ask.choices && (ask.choices.length < 7 || ask.choices.length > 10)) warn(where, `말 고르기 후보는 7~10개 (지금 ${ask.choices.length}개)`);
    // 계열 기본 반응이 한 줄뿐이면 같은 계열 말을 두 번 하면 두 번째에 침묵 → 반복 금지 위험 알림
    for (const f of FAMILIES) if ((ask.familyReplies?.[f]?.length ?? 0) === 1 && cyclic.has(id)) warn(where, `계열 '${f}' 기본 반응이 1줄뿐인데 이 노드는 다시 올 수 있음`);

    // 결정 노드 (의심 설계 4계열)
    if (decision) {
      if (!ask.familyResult) err(`${where}`, `결정 노드(decision)인데 familyResult가 없음`);
      else {
        for (const f of FAMILIES) if (!RESULTS.includes(ask.familyResult[f] as string)) err(`${where}.familyResult`, `familyResult의 '${f}'이(가) OK·FAIL·중립 중 하나가 아님`);
        if (!PARTNERS.includes(ask.familyResult.partner as string)) err(`${where}.familyResult`, `partner는 ${PARTNERS.join('·')} 중 하나`);
        for (const fl of ['FAMILY_OK', 'FAMILY_FAIL']) if (!ctx.ledger[fl]) err(`${where}.familyResult`, `플래그 장부에 '${fl}'이(가) 없음`);
      }
    } else if (ask.familyResult) warn(`${where}.familyResult`, `familyResult가 있지만 decision: true가 아니라 기록되지 않는다`);
  }

  // ── 도달할 수 없는 노드 (조건은 무시하고 길만 본다)
  const seen = new Set<string>();
  const stack = [scene.start];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n) || !nodes[n]) continue;
    seen.add(n);
    stack.push(...(edges.get(n) ?? []));
  }
  for (const id of Object.keys(nodes)) if (!seen.has(id)) err(id, `시작에서 갈 수 없는 노드`);
  if (![...seen].some((n) => nodes[n]?.end)) err('', `끝(end) 노드에 닿을 수 없음`);

  // ── 반복 대사: 같은 문장 ID를 두 곳 이상에서 씀, 인물마다 세 삶 반복 대사 최대 1줄
  const count = new Map<string, number>();
  for (const { ref } of lines) count.set(ref.line, (count.get(ref.line) ?? 0) + 1);
  for (const [l, n] of count) if (n > 1) warn('', `문장 '${l}'을(를) ${n}곳에서 씀 — 한 곳에서 이미 말했으면 다른 곳에서 침묵한다`);
  const echoes = new Set(lines.filter((x) => x.ref.repeatAcrossLives).map((x) => x.ref.line));
  if (echoes.size > 1) err('', `세 삶 반복 대사가 ${echoes.size}줄 — 인물마다 최대 1줄 (인물 양식 0절 6)`);

  return P;
}

/** 다시 올 수 있는 노드(순환 안에 있는 노드)를 찾는다 */
export function cyclicNodes(scene: Scene): Set<string> {
  const g = new Map<string, string[]>();
  for (const [id, n] of Object.entries(scene.nodes ?? {})) {
    const then = n.ask?.unclear?.then as { go?: string } | string | undefined;
    const to = [n.go, ...Object.values(n.ask?.byFamily ?? {}).map((r) => r?.go), ...Object.values(n.ask?.byIntent ?? {}).map((r) => r.go), n.ask?.empty?.go,
      typeof then === 'string' ? then.replace(/^default:/, '') : then?.go];
    g.set(id, to.filter((x): x is string => !!x));
  }
  const out = new Set<string>();
  for (const start of g.keys()) {
    const seen = new Set<string>();
    const st = [...(g.get(start) ?? [])];
    while (st.length) {
      const n = st.pop()!;
      if (n === start) { out.add(start); break; }
      if (seen.has(n)) continue;
      seen.add(n);
      st.push(...(g.get(n) ?? []));
    }
  }
  return out;
}

/** 의도 사전 자체 검사: 대답 묶음 기본표(한 의도 한 묶음·같은 계열·약 20개·빠진 의도), 셈 묶음·별칭이 사전 이름을 가리키나 */
export function checkDictionary(dict: IntentDictionary, range: [number, number] = [15, 25], file = 'data/dialogue/intents.json'): Problem[] {
  const P: Problem[] = [];
  const err = (where: string, msg: string) => P.push({ level: 'error', where, msg, file, path: [where.split('.')[0]] });
  const warn = (where: string, msg: string) => P.push({ level: 'warn', where, msg, file, path: [where.split('.')[0]] });
  const map = new Map(dict.intents.map((i) => [i.id, i]));
  if (map.size !== dict.intents.length) err('intents', `같은 의도 id가 두 번 나옴`);
  for (const i of dict.intents) {
    if (!/^[a-z][a-z0-9_]*$/.test(i.id)) err('intents', `의도 id '${i.id}' 형식이 아님 (영문 소문자·숫자·_)`);
    if (!FAMILIES.includes(i.family)) err('intents', `의도 '${i.id}'의 계열 '${i.family}'이(가) 4계열이 아님`);
    for (const c of i.confusable) if (!map.has(c)) err('intents', `의도 '${i.id}'의 헷갈리는 짝 '${c}'이(가) 사전에 없음`);
  }
  const owner = new Map<string, string>();
  for (const [g, ids] of Object.entries(dict.replyGroups ?? {})) {
    if (!DATA_ID.replyGroup.test(g)) err('replyGroups', `대답 묶음 이름 '${g}'은(는) 'reply:'으로 시작해야 함`);
    for (const id of ids) {
      if (!map.has(id)) err('replyGroups', `대답 묶음 '${g}'에 사전에 없는 의도 '${id}'`);
      if (owner.has(id)) err('replyGroups', `의도 '${id}'가 두 묶음(${owner.get(id)}, ${g})에 들어 있음 — 한 의도는 한 묶음에만`);
      owner.set(id, g);
    }
    const fams = new Set(ids.map((id) => map.get(id)?.family).filter(Boolean));
    if (fams.size > 1) warn('replyGroups', `대답 묶음 '${g}'에 여러 계열(${[...fams].join('·')})이 섞임`);
  }
  const n = Object.keys(dict.replyGroups ?? {}).length;
  if (n < range[0] || n > range[1]) warn('replyGroups', `대답 묶음 기본표가 ${n}개 — 약 20개(${range[0]}~${range[1]})로 시작한다 (결정 12-22 13번)`);
  const loose = dict.intents.filter((i) => !owner.has(i.id)).map((i) => i.id);
  if (loose.length) warn('replyGroups', `대답 묶음에 들지 않은 의도 ${loose.length}개 (${loose.slice(0, 6).join(', ')}) — 일반 장면에서 계열 기본 반응만 쓴다`);
  for (const [g, ids] of Object.entries(dict.groups ?? {})) for (const id of ids) if (!map.has(id)) err('groups', `셈 묶음 '${g}'에 사전에 없는 의도 '${id}'`);
  for (const [from, to] of Object.entries(dict.aliases ?? {})) {
    if (map.has(from)) err('aliases', `별칭 '${from}'이(가) 진짜 의도 id를 가림`);
    if (to.startsWith('group:') ? !dict.groups?.[to.slice(6)] : !map.has(to)) err('aliases', `별칭 '${from}' → '${to}'을(를) 풀 수 없음`);
  }
  return P;
}

/** 여러 장면을 한꺼번에 검사. 문장 표의 ID 규칙, 어느 장면도 쓰지 않는 장면 문장도 알린다. */
export function checkAll(scenes: Scene[], ctx: CheckContext, sceneTables: Record<string, LocaleTable> = {}): Problem[] {
  const out: Problem[] = [];
  const ids = new Map<string, number>();
  for (const s of scenes) ids.set(s.id, (ids.get(s.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push({ level: 'error', where: id, msg: `같은 장면 ID가 ${n}번 나옴` });
  for (const s of scenes) out.push(...checkScene(s, ctx));
  const used = new Set<string>();
  for (const s of scenes) JSON.stringify(s).replace(/"((?:scene|char)\.[^"]+)"/g, (_, id: string) => { used.add(id); return ''; });
  for (const s of scenes) for (const li of s.localIntents ?? []) used.add(localIntentLineId(s.id, li.id));
  for (const [file, table] of Object.entries(sceneTables))
    for (const [id, e] of Object.entries(table)) {
      const bad = checkStringId(id);
      if (bad) out.push({ level: 'error', where: file, msg: bad, file, path: [id] });
      if (!e?.context?.trim()) out.push({ level: 'error', where: file, msg: `'${id}' 맥락 메모 없음`, file, path: [id] });
      if (!used.has(id)) out.push({ level: 'warn', where: file, msg: `어느 장면도 쓰지 않는 문장 '${id}'`, file, path: [id] });
    }
  return out;
}
