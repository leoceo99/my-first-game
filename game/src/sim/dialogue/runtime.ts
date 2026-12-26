// 대화 장면 실행기 (docs/12 확정판 4절). 화면과 분리된 순수 로직.
// 플레이어 말 → (빈 입력 / 의도 하나) → resolve로 고쳐 읽기 → (byIntent, 없으면 byFamily) → 효과 → 첫 반응 문장 → 다음 노드.
import { evaluate, parseEffect, parseExpr, specificity, type EvalEnv, type Expr, type Value } from './expr';
import {
  asLineRef, replyGroupOf, type Ask, type CharacterDef, type Family, type FlagLedger, type IntentDef, type LineCand, type LineRef,
  type RepeatScope, type Route, type Scene,
} from './types';

/**
 * 같은 말 반복 금지 범위의 기본값 (11-19 결정 9: 플레이어가 고른다 · 기본값은 "한 삶 안에서").
 * - 'life': 같은 문장은 한 삶 안에서 한 번. 되감기면 NPC가 잊으므로 다시 할 수 있다.
 * - 'run' : 같은 문장은 세 삶 전체에서 한 번. 세 삶 반복 대사(repeatAcrossLives)만 삶마다 한 번 다시 한다.
 * 설정 화면이 생기면 DialogueState의 repeatScope에 플레이어 값을 넣는다(생성자 옵션 또는 setRepeatScope).
 */
export const DEFAULT_REPEAT_SCOPE: RepeatScope = 'life';

export interface DialogueOptions {
  /** 같은 말 반복 금지 범위 (플레이어 설정). 없으면 DEFAULT_REPEAT_SCOPE */
  repeatScope?: RepeatScope;
}

export interface LogEntry { scene: string; node: string; intent: string | null; family: Family | null; empty?: boolean }

export class DialogueState implements EvalEnv {
  flags: Record<string, Value> = {};
  trustOf: Record<string, number> = {};
  /** 문장 ID → 이번 삶에 한 횟수 / 세 삶 전체에 한 횟수 */
  saidLife = new Map<string, number>();
  saidRun = new Map<string, number>();
  /** 이번 삶에 이미 지나간 once 노드 (장면ID/노드) */
  onceLife = new Set<string>();
  log: LogEntry[] = [];
  repeatScope: RepeatScope;
  /** 이번 입력의 내장 변수 (intent · family · input.empty) */
  input: { intent?: string; family?: Family; empty?: boolean } = {};

  constructor(readonly ledger: FlagLedger, opts: DialogueOptions = {}) {
    this.repeatScope = opts.repeatScope ?? DEFAULT_REPEAT_SCOPE;
    for (const [name, def] of Object.entries(ledger)) if (def.default !== undefined && def.per !== 'character') this.flags[name] = clone(def.default);
    if (this.flags.life === undefined) this.flags.life = 1;
  }

  /** 플레이어 설정이 바뀌었을 때 */
  setRepeatScope(scope: RepeatScope): void { this.repeatScope = scope; }

  get(name: string): Value | undefined {
    if (name === 'intent') return this.input.intent;
    if (name === 'family') return this.input.family;
    if (name === 'input.empty') return this.input.empty === true;
    return this.flags[name];
  }
  trust(who: string): number { return this.trustOf[who] ?? 0; }

  /** 되감기: 이번 삶의 기억(life 범위)·신뢰·한 말 기록을 지우고 삶 번호를 올린다. meta·run은 남는다. */
  newLife(): void {
    for (const [name, def] of Object.entries(this.ledger)) {
      if ((def.scope !== 'life' && def.scope !== 'scene') || def.per === 'character') continue;
      this.reset(name);
    }
    this.trustOf = {};
    this.saidLife.clear();
    this.onceLife.clear();
    this.flags.life = Number(this.flags.life ?? 1) + 1;
  }

  /** 장면이 시작·끝날 때: scene 범위 플래그를 처음 값으로 */
  resetScene(): void {
    for (const [name, def] of Object.entries(this.ledger)) if (def.scope === 'scene') this.reset(name);
  }

  private reset(name: string): void {
    const def = this.ledger[name];
    if (def.default !== undefined) this.flags[name] = clone(def.default); else delete this.flags[name];
  }

  apply(effectSrc: string): void {
    const e = parseEffect(effectSrc);
    if (e.k === 'set') this.flags[e.name] = evaluate(e.value, this);
    else if (e.k === 'trust') {
      const r = this.ledger.trust?.range ?? [-Infinity, Infinity];
      this.trustOf[e.who] = Math.max(r[0], Math.min(r[1], this.trust(e.who) + e.delta));
    } else if (e.k === 'inc') {
      const r = this.ledger[e.name]?.range ?? [-Infinity, Infinity];
      this.flags[e.name] = Math.max(r[0], Math.min(r[1], Number(this.flags[e.name] ?? 0) + e.delta));
    } else {
      const cur = this.flags[e.name];
      this.flags[e.name] = [...(Array.isArray(cur) ? cur : []), e.value];
    }
  }

  /** 문장을 이번 범위에서 몇 번 했나 (반복 금지 판정용) */
  timesSaid(ref: LineRef): number {
    const life = this.saidLife.get(ref.line) ?? 0;
    if (this.repeatScope === 'life' || ref.repeatAcrossLives) return life;
    return this.saidRun.get(ref.line) ?? 0;
  }
  markSaid(line: string): void {
    this.saidLife.set(line, (this.saidLife.get(line) ?? 0) + 1);
    this.saidRun.set(line, (this.saidRun.get(line) ?? 0) + 1);
  }
}

const clone = <T>(v: T): T => (Array.isArray(v) ? ([...v] as T) : v);

export interface SpokenLine { id: string | null; speaker: string }
export interface Turn {
  node: string;
  lines: SpokenLine[];
  /** 플레이어 차례면 "말 고르기" 후보(의도 ID), 아니면 null */
  choices: string[] | null;
  ended: boolean;
}

const exprCache = new Map<string, Expr>();
const cond = (src: string | undefined): Expr | null => {
  if (!src) return null;
  let e = exprCache.get(src);
  if (!e) { e = parseExpr(src); exprCache.set(src, e); }
  return e;
};

export interface DialogueData {
  intents: IntentDef[];
  /** 대답 묶음 기본표 (docs/13 10절) */
  replyGroups?: Record<string, string[]>;
  characters?: Record<string, CharacterDef>;
  /** 셈 묶음 (인물 카드 counters의 group:이름) */
  groups?: Record<string, string[]>;
}

export class SceneRunner {
  private node = '';
  private unclearCount = 0;
  private intentMap: Map<string, IntentDef>;
  private groupOf: Map<string, string>;
  private readonly data: DialogueData;
  ended = false;

  constructor(readonly scene: Scene, data: IntentDef[] | DialogueData, readonly state: DialogueState) {
    this.data = Array.isArray(data) ? { intents: data } : data;
    this.intentMap = new Map(this.data.intents.map((i) => [i.id, i]));
    this.groupOf = replyGroupOf(scene, this.data.replyGroups ?? {});
  }

  get speaker(): string { return this.scene.cast[0] ?? ''; }
  get currentNode(): string { return this.node; }

  begin(): Turn {
    this.state.resetScene();
    return this.enter(this.scene.start, []);
  }

  /** 이 노드에서 받아들이는 의도와 그 계열 (intents 식 + 장면 전용 의도) */
  allowed(ask: Ask): Map<string, Family> {
    const out = new Map<string, Family>();
    const spec = ask.intents.trim();
    const all = spec.startsWith('common60');
    for (const i of this.data.intents) if (all || i.tier === 'common') out.set(i.id, i.family);
    for (const m of spec.matchAll(/'([^']+)'/g)) {
      const fam = this.familyOf(m[1]);
      if (fam) out.set(m[1], fam);
    }
    for (const s of this.scene.localIntents ?? []) out.set(s.id, s.family);
    return out;
  }

  /** 매칭기가 볼 의도: 공통 60개 전부 + 장면 전용. 허용 밖 의도(★)도 알아듣고 계열로 보낸다(docs/12 4절 f) */
  matchable(): Set<string> {
    return new Set([...this.data.intents.map((i) => i.id), ...(this.scene.localIntents ?? []).map((s) => s.id)]);
  }

  /** 의도 매칭 기준값: 장면이 정했으면 그 값 */
  get threshold(): number | undefined { return this.scene.threshold; }

  private familyOf(id: string): Family | undefined {
    return this.intentMap.get(id)?.family ?? this.scene.localIntents?.find((s) => s.id === id)?.family;
  }

  /** "말 고르기" 후보 7~10개: 장면이 정했으면 그대로, 아니면 예외 의도 → 반응이 있는 의도 → 계열마다 고르게 */
  choicesFor(ask: Ask): string[] {
    const allowed = this.allowed(ask);
    if (ask.choices) return ask.choices.filter((c) => allowed.has(c));
    const out: string[] = [];
    const push = (id: string) => { if (allowed.has(id) && !out.includes(id) && out.length < 10) out.push(id); };
    for (const [id, r] of Object.entries(ask.byIntent ?? {})) if (!r.when || this.ok(r.when)) push(id);
    for (const id of Object.keys(ask.replies ?? {})) push(id);
    const byFam = new Map<Family, string[]>();
    for (const [id, f] of allowed) byFam.set(f, [...(byFam.get(f) ?? []), id]);
    for (let round = 0; out.length < 8 && round < 20; round++)
      for (const ids of byFam.values()) if (ids[round] && out.length < 8) push(ids[round]);
    return out;
  }

  /** 빈 입력(아무것도 안 씀·"…"만): 장면의 empty 줄, 없으면 silence로 읽는다 (docs/12 4절 a) */
  answerEmpty(): Turn {
    const ask = this.currentAsk();
    if (!ask.empty) {
      this.state.input = { empty: true };
      try { return this.answer('silence'); } finally { this.state.input = {}; }
    }
    this.state.input = { empty: true };
    try {
      this.state.log.push({ scene: this.scene.id, node: this.node, intent: null, family: null, empty: true });
      for (const d of ask.empty.do ?? []) this.state.apply(d);
      const reply = this.replyFor(ask, 'silence', '숨긴다', true);
      return this.enter(ask.empty.go, reply ? [{ id: reply, speaker: this.speaker }] : []);
    } finally { this.state.input = {}; }
  }

  /**
   * 플레이어의 말. intent = 매칭된 의도 ID(못 알아들었으면 null). input = 플레이어가 쓴 글(단정 대상 찾기에만 쓰고 저장하지 않는다)
   */
  answer(intent: string | null, input = ''): Turn {
    const ask = this.currentAsk();
    const allowed = this.allowed(ask);
    let family = intent ? this.familyOf(intent) ?? null : null;
    if (!intent || !family) return this.unclear(ask);

    // (e) resolve: 겉말·속뜻을 게임 상태로 고쳐 읽기 — 처음 맞는 줄 하나
    const keepEmpty = this.state.input.empty;
    this.state.input = { intent, family, empty: keepEmpty };
    for (const r of ask.resolve ?? []) {
      if (this.ok(r.when)) {
        const fam = this.familyOf(r.as);
        if (fam) { intent = r.as; family = fam; }
        break;
      }
    }
    this.state.input = { intent, family, empty: keepEmpty };

    // (f) 허용 밖 의도는 계열로만: byIntent·의도별·묶음 반응을 건너뛴다
    const inside = allowed.has(intent);

    // 단정 대상 (records: SURE + suspects): 글에서 후보 이름을 못 찾으면 되묻는다
    const def = this.intentMap.get(intent);
    let sure: string | null = null;
    if (inside && def?.records === 'SURE' && this.scene.suspects?.length) {
      const who = this.scene.suspects.find((s) => s.names.some((n) => input.includes(n)));
      if (!who) { this.state.input = {}; return this.unclear(ask); }
      sure = `범인=${who.id}`;
    }

    this.state.log.push({ scene: this.scene.id, node: this.node, intent, family });
    const special = inside ? ask.byIntent?.[intent] : undefined;
    const base = ask.byFamily[family];
    const useSpecial = special && (!special.when || this.ok(special.when));
    const route: Route | undefined = useSpecial ? special : base;
    if (!route) throw new Error(`${this.scene.id}/${this.node}: 계열 '${family}'의 갈 곳이 없음`);
    const effects = useSpecial && special!.inherit ? [...(base?.do ?? []), ...(special!.do ?? [])] : route.do ?? [];
    for (const d of effects) this.state.apply(d);
    if (sure && this.state.ledger.SURE) this.state.apply(`add SURE '${sure}'`);
    this.recordFamily(ask, intent, family);
    this.count(intent, family);
    const reply = this.replyFor(ask, intent, family, inside);
    this.state.input = {};
    return this.enter(route.go, reply ? [{ id: reply, speaker: this.speaker }] : []);
  }

  private currentAsk(): Ask {
    const ask = this.scene.nodes[this.node]?.ask;
    if (this.ended || !ask) throw new Error('지금은 플레이어 차례가 아님');
    return ask;
  }

  private unclear(ask: Ask): Turn {
    this.unclearCount++;
    this.state.log.push({ scene: this.scene.id, node: this.node, intent: null, family: null });
    if (this.unclearCount === 1) {
      const fallback = this.data.characters?.[this.speaker]?.unclearLine;
      const say = ask.unclear.say?.length ? ask.unclear.say : fallback ? [fallback] : [];
      return { node: this.node, lines: [this.say(say)], choices: this.choicesFor(ask), ended: false };
    }
    const then = ask.unclear.then as { go?: string; family?: Family } | string;
    if (typeof then === 'string') return this.enter(then.replace(/^default:/, ''), []); // 옛 표기(검사기는 오류로 알린다)
    if (then.go) return this.enter(then.go, []);
    const fam = then.family!;
    const route = ask.byFamily[fam];
    if (!route) throw new Error(`${this.scene.id}/${this.node}: 되묻기 뒤 계열 '${fam}'의 갈 곳이 없음`);
    for (const d of route.do ?? []) this.state.apply(d);
    const reply = this.pick(ask.familyReplies?.[fam] ?? []);
    return this.enter(route.go, reply ? [{ id: reply, speaker: this.speaker }] : []);
  }

  /** 첫 반응 (docs/12 4절 h): 의도별 → 대답 묶음 → 계열 기본 → 말 없음(null) */
  private replyFor(ask: Ask, intent: string, family: Family, inside: boolean): string | null {
    if (inside) {
      const own = this.pick(ask.replies?.[intent] ?? []);
      if (own) return own;
      const g = this.groupOf.get(intent);
      const grp = g ? this.pick(ask.replies?.[g] ?? []) : null;
      if (grp) return grp;
    }
    return this.pick(ask.familyReplies?.[family] ?? []);
  }

  /** 인물 카드 셈판 자동 증가 (docs/12 3-3 counters) */
  private count(intent: string, family: Family): void {
    for (const k of this.data.characters?.[this.speaker]?.counters ?? []) {
      const hit = k.counts.some((x) => x === intent || x === `family:${family}` || (x.startsWith('group:') && this.data.groups?.[x.slice(6)]?.includes(intent)));
      if (hit && this.state.ledger[k.name]) this.state.apply(`${k.name} += 1`);
    }
  }

  /** 결정 노드에서 stance 의도면 FAMILY_OK / FAMILY_FAIL에 남긴다 (docs/12 3-4 decision·familyResult) */
  private recordFamily(ask: Ask, intent: string, family: Family): void {
    if (!this.scene.nodes[this.node]?.decision || !ask.familyResult) return;
    const stance = this.intentMap.get(intent)?.stance ?? this.scene.localIntents?.find((s) => s.id === intent)?.stance ?? true;
    if (!stance) return;
    const res = ask.familyResult[family];
    const flag = res === 'OK' ? 'FAMILY_OK' : res === 'FAIL' ? 'FAMILY_FAIL' : null;
    if (flag && this.state.ledger[flag]) this.state.apply(`add ${flag} '${this.scene.id}|${family}|${ask.familyResult.partner ?? ''}'`);
  }

  private enter(nodeId: string, lines: SpokenLine[]): Turn {
    for (let hops = 0; hops < 32; hops++) {
      const node = this.scene.nodes[nodeId];
      if (!node) throw new Error(`${this.scene.id}: 없는 노드 '${nodeId}'`);
      this.node = nodeId;
      this.unclearCount = 0;
      const key = `${this.scene.id}/${nodeId}`;
      const skip = node.once && this.state.onceLife.has(key);
      if (node.once) this.state.onceLife.add(key);
      if (!skip) {
        for (const d of node.do ?? []) this.state.apply(d);
        if (node.say) lines.push(this.say(node.say));
      }
      if (node.end) { this.ended = true; this.state.resetScene(); return { node: nodeId, lines, choices: null, ended: true }; }
      if (node.ask) return { node: nodeId, lines, choices: this.choicesFor(node.ask), ended: false };
      if (!node.go) throw new Error(`${this.scene.id}/${nodeId}: 다음이 없음(go·ask·end 중 하나 필요)`);
      nodeId = node.go;
    }
    throw new Error(`${this.scene.id}: 노드가 끝없이 이어짐`);
  }

  private say(cands: LineCand[]): SpokenLine {
    return { id: this.pick(cands), speaker: this.speaker };
  }

  private ok(src: string): boolean {
    const e = cond(src);
    return !e || !!evaluate(e, this.state);
  }

  /** 대답 고르기 (docs/12 3-4): 조건 맞는 것 → 이미 한 말 빼기(반복 금지 범위·allowRepeat) → 가장 구체적인 조건(같으면 먼저 적힌 줄). 없으면 null */
  private pick(cands: LineCand[]): string | null {
    let best: LineRef | null = null;
    let bestScore = -1;
    for (const c of cands.map(asLineRef)) {
      if (c.when && !this.ok(c.when)) continue;
      if (this.state.timesSaid(c) >= (c.allowRepeat?.max ?? 1)) continue;
      const s = specificity(cond(c.when));
      if (s > bestScore) { best = c; bestScore = s; }
    }
    if (!best) return null;
    this.state.markSaid(best.line);
    return best.line;
  }
}
