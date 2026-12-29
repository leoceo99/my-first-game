import { describe, expect, it } from 'vitest';
import { DEFAULT_HOUR, formatHour, hourOfId, isLookId, KEYS, LOOK_IDS, lookAtHour, pickHour, wrapHour } from '../../src/sim/look';

describe('하루 시간대 표', () => {
  it('열쇠 장면은 시각 순서이고 이름 여섯이 모두 있다', () => {
    expect(LOOK_IDS).toEqual(['midnight', 'dawn', 'morning', 'day', 'dusk', 'night']);
    for (let i = 1; i < KEYS.length; i++) expect(KEYS[i].hour).toBeGreaterThan(KEYS[i - 1].hour);
    for (const k of KEYS) {
      expect(k.look.fog.near).toBeLessThan(k.look.fog.far);
      expect(k.look.sun.pos[1]).toBeGreaterThan(0); // 해·달은 지평선 위(밤엔 달)
      expect(k.look.grade.vignette).toBeLessThanOrEqual(1);
    }
  });
  it('열쇠 시각에서는 그 장면 그대로', () => {
    for (const k of KEYS) {
      const p = lookAtHour(k.hour);
      expect(p.id).toBe(k.look.id);
      expect(p.exposure).toBeCloseTo(k.look.exposure, 5);
      expect(p.sky.horizon).toBe(k.look.sky.horizon);
      expect(p.fog.far).toBeCloseTo(k.look.fog.far, 5);
    }
  });
  it('사이 시각은 두 장면 사이 값이다 (낮↔해 질 녘)', () => {
    const d = KEYS.find((k) => k.look.id === 'day')!.look, k = KEYS.find((x) => x.look.id === 'dusk')!.look;
    const mid = lookAtHour((13 + 18.5) / 2);
    expect(mid.exposure).toBeGreaterThan(Math.min(d.exposure, k.exposure));
    expect(mid.exposure).toBeLessThan(Math.max(d.exposure, k.exposure));
    expect(mid.fog.far).toBeLessThan(d.fog.far);
    expect(mid.fog.far).toBeGreaterThan(k.fog.far);
  });
  it('자정을 넘겨도 이어진다 (밤 21.5 → 한밤 1.5 → 새벽 5.5, 24시 되감김)', () => {
    expect(lookAtHour(23.5).exposure).toBeGreaterThan(1.25);
    expect(lookAtHour(23.5).exposure).toBeLessThan(1.35);
    expect(lookAtHour(24 + 13).id).toBe('day');
    expect(lookAtHour(-11).id).toBe('day'); // -11 = 13시
    expect(lookAtHour(0).stars).toBeGreaterThan(0.9);
    // 모든 시각에서 값이 정상(NaN 없음)
    for (let h = 0; h < 24; h += 0.25) {
      const p = lookAtHour(h);
      for (const v of [p.exposure, p.fog.near, p.fog.far, p.sun.intensity, p.hemi.intensity, p.grade.alpha, p.stars]) expect(Number.isFinite(v)).toBe(true);
      expect(p.fog.near).toBeLessThan(p.fog.far);
    }
  });
  it('밤에는 별이 보이고 낮에는 안 보이며, 불빛은 낮에 꺼진다', () => {
    expect(lookAtHour(21.5).stars).toBeGreaterThan(0.5);
    expect(lookAtHour(13).stars).toBe(0);
    expect(lookAtHour(13).lantern.intensity).toBe(0);
    expect(lookAtHour(18.5).lantern.intensity).toBeGreaterThan(0);
    expect(lookAtHour(21.5).windowColor).toBe(0xffb25e);
  });
  it('해 방향 길이는 항상 36 (그림자 범위 고정)', () => {
    for (let h = 0; h < 24; h += 1) expect(Math.hypot(...lookAtHour(h).sun.pos)).toBeCloseTo(36, 3);
  });
  it('주소 값: 이름·숫자·예전 ?look=, 틀리면 낮', () => {
    expect(pickHour(null)).toBe(DEFAULT_HOUR);
    expect(pickHour('dusk')).toBe(hourOfId('dusk'));
    expect(pickHour('6.5')).toBe(6.5);
    expect(pickHour('30')).toBe(6);
    expect(pickHour('밤')).toBe(DEFAULT_HOUR);
    expect(pickHour(null, 'dusk')).toBe(18.5);
    expect(pickHour('night', 'dusk')).toBe(21.5);
    expect(isLookId('midnight')).toBe(true);
    expect(isLookId('noon')).toBe(false);
  });
  it('시각 표시와 되감김', () => {
    expect(formatHour(13.5)).toBe('13:30');
    expect(formatHour(25.25)).toBe('01:15');
    expect(wrapHour(-1)).toBe(23);
  });
});
