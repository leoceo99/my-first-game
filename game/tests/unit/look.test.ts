import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, isLookId, LOOK_IDS, LOOKS, pickLook } from '../../src/sim/look';

describe('화면 견본 설정', () => {
  it('견본마다 자기 이름표와 맞는 값을 가진다', () => {
    for (const id of LOOK_IDS) {
      const p = LOOKS[id];
      expect(p.id).toBe(id);
      expect(p.fog.near).toBeLessThan(p.fog.far);
      expect(p.sun.intensity).toBeGreaterThan(0);
      expect(p.sun.pos[1]).toBeGreaterThan(0); // 해는 지평선 위
      expect(p.exposure).toBeGreaterThan(0.3);
      expect(p.grade.vignette).toBeGreaterThanOrEqual(0);
      expect(p.grade.vignette).toBeLessThanOrEqual(1);
    }
  });
  it('해 질 녘은 낮보다 해가 낮고 안개가 가깝고 불빛이 켜진다', () => {
    const d = LOOKS.day, k = LOOKS.dusk;
    expect(k.sun.pos[1] / Math.hypot(...k.sun.pos)).toBeLessThan(d.sun.pos[1] / Math.hypot(...d.sun.pos));
    expect(k.fog.far).toBeLessThan(d.fog.far);
    expect(k.lantern.on).toBe(true);
    expect(d.lantern.on).toBe(false);
    expect(k.windowColor).not.toBe(d.windowColor);
  });
  it('주소 값이 틀리거나 없으면 낮', () => {
    expect(DEFAULT_LOOK).toBe('day');
    expect(pickLook(null).id).toBe('day');
    expect(pickLook('밤').id).toBe('day');
    expect(pickLook('dusk').id).toBe('dusk');
    expect(isLookId('dusk')).toBe(true);
    expect(isLookId('night')).toBe(false);
  });
});
