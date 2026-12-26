// 인물·장소·퀘스트 데이터 검사기 (docs/12 확정판 부록 B — 초안). 디자인팀 2-2 틀이 오면 칸이 바뀔 수 있다.
import { DATA_ID, checkStringId } from '../ids';
import { ExprError, parseEffect, parseExpr, refsOf } from '../dialogue/expr';
import type { FlagLedger, LocaleTable } from '../dialogue/types';
import type { Problem } from '../problem';
import type { CharacterDef, PlaceDef, QuestDef } from './types';

export interface WorldData {
  characters: Record<string, CharacterDef>;
  places: Record<string, PlaceDef>;
  quests: Record<string, QuestDef>;
  /** 있는 장면 ID들 */
  scenes: Set<string>;
  ledger: FlagLedger;
  locales: Record<string, LocaleTable>;
}

export function checkWorld(w: WorldData): Problem[] {
  const P: Problem[] = [];
  const err = (where: string, msg: string) => P.push({ level: 'error', where, msg });
  const warn = (where: string, msg: string) => P.push({ level: 'warn', where, msg });
  const line = (where: string, id: string | undefined, need = true) => {
    if (!id) { if (need) err(where, '문장 ID가 없음'); return; }
    const bad = checkStringId(id);
    if (bad) err(where, bad);
    for (const [lang, t] of Object.entries(w.locales)) {
      if (!t[id]) err(where, `[${lang}] 문장 표에 없는 ID '${id}'`);
      else if (!t[id].context?.trim()) err(where, `[${lang}] '${id}' 맥락 메모 없음`);
    }
  };
  const expr = (where: string, src: string | undefined) => {
    if (src === undefined) return;
    try {
      const r = refsOf(parseExpr(src));
      for (const n of r.names) if (!w.ledger[n]) err(where, `플래그 장부에 없는 이름 '${n}'`);
      for (const c of r.chars) if (!w.characters[c]) err(where, `없는 인물 '${c}'`);
    } catch (e) { err(where, `식 오류: ${(e as ExprError).message}`); }
  };
  const effect = (where: string, src: string) => { try { parseEffect(src); } catch (e) { err(where, `효과 식 오류: ${(e as Error).message}`); } };
  const char = (where: string, id: string | undefined) => { if (id && !w.characters[id]) err(where, `없는 인물 '${id}'`); };
  const place = (where: string, id: string | undefined) => { if (id && !w.places[id]) err(where, `없는 장소 '${id}'`); };
  const scene = (where: string, id: string | undefined) => { if (id && !w.scenes.has(id)) err(where, `없는 장면 '${id}'`); };

  for (const [key, c] of Object.entries(w.characters)) {
    const at = `인물 ${key}`;
    if (!DATA_ID.character.test(c.id)) err(at, `인물 ID 형식이 아님 (C-세 자리)`);
    if (c.id !== key) err(at, `파일 키와 id가 다름`);
    if (/^C-9\d{2}$/.test(c.id) && c.canon !== false) warn(at, `C-900번대는 시험 전용 — canon: false를 적기`);
    line(`${at}.nameId`, c.nameId, false);
    line(`${at}.unclearLine`, c.unclearLine, false);
    place(`${at}.home`, c.home);
  }
  for (const [key, p] of Object.entries(w.places)) {
    const at = `장소 ${key}`;
    if (!DATA_ID.place.test(p.id)) err(at, `장소 ID 형식이 아님 (place.<지역>.<장소>)`);
    if (p.id !== key) err(at, `파일 키와 id가 다름`);
    if (p.id.split('.')[1] !== p.region) err(at, `region '${p.region}'이(가) ID의 지역 조각과 다름`);
    line(`${at}.nameId`, p.nameId);
    line(`${at}.descId`, p.descId, false);
    place(`${at}.parent`, p.parent);
    if (p.parent === p.id) err(at, `자기 자신을 parent로 가짐`);
    expr(`${at}.when`, p.when);
    char(`${at}.owner`, p.owner);
    p.residents?.forEach((r) => char(`${at}.residents`, r));
    p.scenes?.forEach((s) => scene(`${at}.scenes`, s));
    p.exits?.forEach((e, i) => { place(`${at}.exits[${i}]`, e.to); expr(`${at}.exits[${i}].when`, e.when); });
  }
  for (const [key, q] of Object.entries(w.quests)) {
    const at = `퀘스트 ${key}`;
    if (!DATA_ID.quest.test(q.id)) err(at, `퀘스트 ID 형식이 아님 (quest.<출신>.<이름>)`);
    if (q.id !== key) err(at, `파일 키와 id가 다름`);
    if (q.id.split('.')[1] !== q.origin) err(at, `origin '${q.origin}'이(가) ID의 출신 조각과 다름`);
    line(`${at}.nameId`, q.nameId);
    char(`${at}.giver`, q.giver);
    place(`${at}.place`, q.place);
    expr(`${at}.start`, q.start);
    expr(`${at}.fail`, q.fail);
    if (!q.steps.length) err(at, `단계(steps)가 없음`);
    const ids = new Set<string>();
    q.steps.forEach((s) => {
      const sa = `${at}.steps.${s.id}`;
      if (ids.has(s.id)) err(sa, `단계 id '${s.id}'가 겹침`);
      ids.add(s.id);
      line(`${sa}.goalId`, s.goalId);
      if (!s.goalId.startsWith(`${q.id}.`)) err(sa, `목표 글 ID는 '${q.id}.'로 시작해야 함`);
      expr(`${sa}.done`, s.done);
      s.do?.forEach((d) => effect(sa, d));
      scene(`${sa}.scene`, s.scene);
      place(`${sa}.place`, s.place);
    });
    if (!q.outcomes.length) err(at, `끝 갈래(outcomes)가 없음`);
    q.outcomes.forEach((o) => { expr(`${at}.outcomes.${o.id}`, o.when); o.do?.forEach((d) => effect(`${at}.outcomes.${o.id}`, d)); });
  }
  return P;
}
