// 해 그림자 범위를 플레이어에 맞추는 계산 (R-011 안 A). 화면(Three.js)과 분리된 순수 로직.
// 범위를 지도 전체에 고정하지 않고 플레이어를 따라 옮기되, 그림자 지도의 한 점(텍셀) 단위로만 옮겨
// 걸을 때 그림자 가장자리가 자글거리지 않게 한다.

export type V3 = [number, number, number];

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** 해를 바라보는 방향(toSun)에 대한 빛 화면의 가로·세로·앞 축. Three.js 카메라의 lookAt과 같은 기준. */
export function lightBasis(toSun: V3): { right: V3; up: V3; forward: V3 } {
  const forward = norm([-toSun[0], -toSun[1], -toSun[2]]);
  const right = norm(cross(forward, [0, 1, 0]));
  return { right, up: cross(right, forward), forward };
}

/**
 * 그림자 범위의 중심. focus(플레이어 발밑)를 빛 화면의 텍셀 격자에 맞춘다.
 * range: 범위 한 변(m), mapSize: 그림자 지도 한 변(픽셀).
 */
export function snapShadowCenter(focus: V3, toSun: V3, range: number, mapSize: number): V3 {
  const { right, up, forward } = lightBasis(toSun);
  const texel = range / mapSize;
  const r = Math.round(dot(focus, right) / texel) * texel;
  const u = Math.round(dot(focus, up) / texel) * texel;
  const f = dot(focus, forward);
  return [0, 1, 2].map((i) => right[i] * r + up[i] * u + forward[i] * f) as V3;
}

/** 점이 그림자 범위(빛 화면에서 range×range 정사각형) 안에 있는가 */
export function inShadowRange(point: V3, center: V3, toSun: V3, range: number): boolean {
  const { right, up } = lightBasis(toSun);
  const d: V3 = [point[0] - center[0], point[1] - center[1], point[2] - center[2]];
  return Math.abs(dot(d, right)) <= range / 2 && Math.abs(dot(d, up)) <= range / 2;
}
