import { describe, expect, it } from 'vitest';
import { inShadowRange, lightBasis, snapShadowCenter, type V3 } from '../../src/sim/shadowFit';
import { WORLD_HALF } from '../../src/sim/player';
import { QUALITY, QUALITY_LEVELS } from '../../src/sim/quality';

const SUN: V3 = [22, 24, 12];

describe('그림자 범위', () => {
  it('지도 어디에 있어도(가장자리·귀퉁이 포함) 플레이어 둘레가 범위 안이다', () => {
    for (const level of QUALITY_LEVELS) {
      const { shadowRange: range, shadowMapSize: size } = QUALITY[level];
      for (const x of [-WORLD_HALF, -35, 0, 35, WORLD_HALF]) {
        for (const z of [-WORLD_HALF, -35, 0, 35, WORLD_HALF]) {
          const c = snapShadowCenter([x, 0, z], SUN, range, size);
          for (const [dx, dz] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) {
            expect(inShadowRange([x + dx, 0, z + dz], c, SUN, range)).toBe(true);
          }
        }
      }
    }
  });
  it('중심은 텍셀 격자 위에서만 움직인다(가장자리 흔들림 방지)', () => {
    const { right, up } = lightBasis(SUN);
    const range = 48, size = 1024, texel = range / size;
    const cells = (p: V3) => [right, up].map((a) => (p[0] * a[0] + p[1] * a[1] + p[2] * a[2]) / texel);
    for (let i = 0; i < 50; i++) {
      for (const v of cells(snapShadowCenter([i * 0.013, 0, i * -0.007], SUN, range, size))) {
        expect(Math.abs(v - Math.round(v))).toBeLessThan(1e-6);
      }
    }
  });
  it('텍셀보다 작게 움직이면 중심이 격자 방향으로는 그대로다', () => {
    const a = snapShadowCenter([10, 0, 10], SUN, 48, 1024);
    const b = snapShadowCenter([10.001, 0, 10], SUN, 48, 1024);
    const { right, up } = lightBasis(SUN);
    for (const axis of [right, up]) {
      const d = (b[0] - a[0]) * axis[0] + (b[1] - a[1]) * axis[1] + (b[2] - a[2]) * axis[2];
      expect(Math.abs(d)).toBeLessThan(1e-9);
    }
  });
});
