import { describe, expect, it } from 'vitest';
import intents from '../../data/dialogue/intents.json';
import locale from '../../locales/ko/intents.json';
import sample from '../../data/dialogue/tests/ko_sample.json';
import { matchIntent } from '../../src/sim/dialogue/match';
import { createMatcher, MATCHERS, ngramMatcher, type Examples } from '../../src/sim/intent';

const examples: Examples = { thank: ['고맙소.', '덕분에 살았어요.'], leave: ['이만 가 보겠소.'], ask_why: ['왜 그랬소?'] };

describe.each(MATCHERS.map((make) => [make(examples).id, make] as const))('매처 계약: %s', (_id, make) => {
  const matcher = make(examples);

  it('예문과 같은 말은 그 의도로 판정하고, 후보는 점수 높은 순이다', async () => {
    const r = await matcher.match('고맙소.');
    expect(r).toMatchObject({ intent: 'thank', reason: 'ok' });
    expect(r.ranked[0]).toEqual({ id: 'thank', score: r.score });
    expect(r.ranked.map((x) => x.score)).toEqual(r.ranked.map((x) => x.score).sort((a, b) => b - a));
  });

  it('허용 의도만 본다', async () => {
    const r = await matcher.match('고맙소.', { allowed: new Set(['leave', 'ask_why']) });
    expect(r.intent).not.toBe('thank');
    expect(r.ranked.every((x) => x.id === 'leave' || x.id === 'ask_why')).toBe(true);
    expect(await matcher.match('고맙소.', { allowed: new Set() })).toMatchObject({ intent: null, ranked: [], reason: 'unsure' });
  });

  it('빈 입력은 침묵이다 (한 글자 대답은 아니다)', async () => {
    for (const input of ['', '   ', '…', '?!', '123']) {
      expect(await matcher.match(input)).toMatchObject({ intent: null, ranked: [], reason: 'silence' });
    }
    expect((await matcher.match('네')).reason).not.toBe('silence');
  });

  it('확신이 낮으면 null', async () => {
    expect(await matcher.match('qwerty zxcv')).toMatchObject({ intent: null, reason: 'unsure' });
    expect(await matcher.match('고맙소.', { threshold: 1.01 })).toMatchObject({ intent: null, reason: 'unsure' });
  });
});

describe('판정 규칙', () => {
  it('1·2등 차이가 margin보다 작으면 되묻는다', async () => {
    const make = (margin: number) => createMatcher({ id: 'x', label: 'x', threshold: 0.5, margin, score: () => [{ id: 'a', score: 0.8 }, { id: 'b', score: 0.75 }] });
    expect((await make(0).match('말')).intent).toBe('a');
    expect((await make(0.1).match('말')).intent).toBeNull();
  });
});

describe('글자 겹침 매처 = 지금 게임의 match.ts', () => {
  const real: Examples = Object.fromEntries(intents.intents.map((i) => [i.id, (locale as Record<string, { examples?: string[] }>)[`intent.${i.id}`]?.examples ?? []]));

  it('시범 문장 전부에서 판정·점수가 같다', async () => {
    const matcher = ngramMatcher(real);
    for (const s of sample.sentences) {
      const mine = await matcher.match(s.text), game = matchIntent(s.text, real);
      expect([mine.intent, mine.score, mine.second], s.text).toEqual([game.intent, game.score, game.second]);
    }
  });

  it('시범 묶음의 정답 ID는 모두 의도 사전에 있다', () => {
    const ids = new Set(intents.intents.map((i) => i.id));
    for (const s of sample.sentences) {
      if (s.intent !== null) expect(ids.has(s.intent), s.text).toBe(true);
      if ('pair' in s) expect(ids.has(s.pair as string), s.text).toBe(true);
    }
  });
});
