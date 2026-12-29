// 하루 시간대의 빛·하늘·안개 표 (작업 2-7 → 시간대 순환, 체크리스트 05 A-3.2).
// 새벽·아침·낮·해 질 녘·밤·한밤 여섯 개의 "열쇠 장면"을 두고, 그 사이 시각은 부드럽게 섞는다(24시간 되감김).
// 화면에 그리는 일은 engine/look.ts. 이 파일은 화면과 분리된 순수 계산이라 테스트할 수 있다.

export type LookId = 'dawn' | 'morning' | 'day' | 'dusk' | 'night' | 'midnight';

export interface LookPreset {
  id: LookId;
  /** 하늘: 꼭대기 · 중간 · 지평선, 땅 아래쪽(반사용) */
  sky: { top: number; mid: number; horizon: number; ground: number };
  /** 해(밤에는 달) 둘레 번짐 세기 */
  sunGlow: number;
  /** 별이 보이는 정도 0~1 */
  stars: number;
  fog: { color: number; near: number; far: number };
  /** 해(밤에는 달): 방향과 세기. pos는 방향만 의미(길이는 무시) */
  sun: { color: number; intensity: number; pos: [number, number, number] };
  hemi: { sky: number; ground: number; intensity: number };
  /** 화면 밝기(톤 매핑 노출) */
  exposure: number;
  /** 창문 빛깔(어두운 유리 ↔ 따뜻한 불빛) */
  windowColor: number;
  /** 우물 옆 등불 세기(0이면 꺼짐) */
  lantern: { color: number; intensity: number };
  /** 후처리: 색 입히기(색 + 세기), 가장자리 어둡힘 세기, 필름 입자 세기 */
  grade: { color: number; alpha: number; vignette: number; grain: number };
}

/** 열쇠 장면과 그 시각(시). 시각 순서대로: 한밤 1.5 · 새벽 5.5 · 아침 8 · 낮 13 · 해 질 녘 18.5 · 밤 21.5 */
export const KEYS: readonly { hour: number; look: LookPreset }[] = [
  { hour: 1.5, look: {
    id: 'midnight',
    sky: { top: 0x050814, mid: 0x0e1630, horizon: 0x1c2848, ground: 0x080a10 },
    sunGlow: 0.35, stars: 1,
    fog: { color: 0x0e1628, near: 6, far: 40 },
    sun: { color: 0x8fa4ee, intensity: 0.9, pos: [10, 28, 10] },
    hemi: { sky: 0x303c66, ground: 0x0c0f16, intensity: 0.9 },
    exposure: 1.35,
    windowColor: 0xe09a50,
    lantern: { color: 0xffa050, intensity: 26 },
    grade: { color: 0x2846a0, alpha: 0.16, vignette: 0.7, grain: 0.09 },
  } },
  { hour: 5.5, look: {
    id: 'dawn',
    sky: { top: 0x3a4a78, mid: 0x9a7c8c, horizon: 0xf0b08a, ground: 0x2a2428 },
    sunGlow: 0.9, stars: 0.2,
    fog: { color: 0xb89a94, near: 14, far: 62 },
    sun: { color: 0xffb27a, intensity: 2.6, pos: [-34, 6, -12] },
    hemi: { sky: 0x8a8cb8, ground: 0x3c3236, intensity: 1.5 },
    exposure: 1.0,
    windowColor: 0xc88a50,
    lantern: { color: 0xffa050, intensity: 12 },
    grade: { color: 0xff9678, alpha: 0.09, vignette: 0.5, grain: 0.06 },
  } },
  { hour: 8, look: {
    id: 'morning',
    sky: { top: 0x5a84b4, mid: 0xa8b8c4, horizon: 0xe4d6bc, ground: 0x3a3226 },
    sunGlow: 0.5, stars: 0,
    fog: { color: 0xbfc0b8, near: 20, far: 74 },
    sun: { color: 0xffe0b0, intensity: 3.0, pos: [-30, 16, -10] },
    hemi: { sky: 0xb4c4d8, ground: 0x4e4436, intensity: 1.4 },
    exposure: 0.95,
    windowColor: 0x222a30,
    lantern: { color: 0xffa050, intensity: 0 },
    grade: { color: 0xffecc8, alpha: 0.06, vignette: 0.4, grain: 0.05 },
  } },
  { hour: 13, look: {
    id: 'day',
    sky: { top: 0x4f6f94, mid: 0x8d9ba8, horizon: 0xaab2b8, ground: 0x3a3226 },
    sunGlow: 0.25, stars: 0,
    fog: { color: 0x9aa3ab, near: 22, far: 78 },
    sun: { color: 0xffe3b8, intensity: 3.1, pos: [22, 24, 12] },
    hemi: { sky: 0xaab8c8, ground: 0x4a3f33, intensity: 1.3 },
    exposure: 0.95,
    windowColor: 0x1b2229,
    lantern: { color: 0xffa050, intensity: 0 },
    grade: { color: 0xffeed2, alpha: 0.05, vignette: 0.4, grain: 0.05 },
  } },
  { hour: 18.5, look: {
    id: 'dusk',
    sky: { top: 0x252b4a, mid: 0x7a566a, horizon: 0xe0905a, ground: 0x2a1f22 },
    sunGlow: 1.0, stars: 0.05,
    fog: { color: 0xb07a5e, near: 12, far: 60 },
    sun: { color: 0xff9650, intensity: 4.2, pos: [34, 7, 12] },
    hemi: { sky: 0x8d84b4, ground: 0x4c3c3c, intensity: 1.9 },
    exposure: 1.1,
    windowColor: 0xffb25e,
    lantern: { color: 0xffa050, intensity: 26 },
    grade: { color: 0xff783c, alpha: 0.12, vignette: 0.6, grain: 0.07 },
  } },
  { hour: 21.5, look: {
    id: 'night',
    sky: { top: 0x0a1028, mid: 0x1c2a4a, horizon: 0x34456a, ground: 0x10141e },
    sunGlow: 0.5, stars: 0.9,
    fog: { color: 0x1a2438, near: 8, far: 46 },
    sun: { color: 0x9db4ff, intensity: 1.1, pos: [-18, 24, -14] },
    hemi: { sky: 0x40507c, ground: 0x141820, intensity: 1.1 },
    exposure: 1.25,
    windowColor: 0xffb25e,
    lantern: { color: 0xffa050, intensity: 30 },
    grade: { color: 0x3c5ab4, alpha: 0.14, vignette: 0.65, grain: 0.08 },
  } },
];

export const LOOK_IDS: readonly LookId[] = KEYS.map((k) => k.look.id);
export const DEFAULT_HOUR = 13;

/** 이름 → 대표 시각 (주소의 ?time=낮 대신 ?time=day) */
export function hourOfId(id: LookId): number { return KEYS.find((k) => k.look.id === id)!.hour; }
export function isLookId(v: unknown): v is LookId {
  return typeof v === 'string' && (LOOK_IDS as readonly string[]).includes(v);
}

/** 24시간 되감김 */
export function wrapHour(h: number): number { return ((h % 24) + 24) % 24; }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function lerpColor(a: number, b: number, t: number): number {
  const r = lerp((a >> 16) & 255, (b >> 16) & 255, t), g = lerp((a >> 8) & 255, (b >> 8) & 255, t), bl = lerp(a & 255, b & 255, t);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}
function lerpDir(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  // 길이가 달라도 방향만 섞고 길이는 36으로 맞춘다(그림자 범위가 항상 같게)
  const v: [number, number, number] = [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const len = Math.hypot(...v) || 1;
  return [v[0] / len * 36, v[1] / len * 36, v[2] / len * 36];
}

/** 두 열쇠 장면을 t(0~1)만큼 섞는다. id는 t가 절반을 넘으면 뒤쪽 이름 */
export function mixLook(a: LookPreset, b: LookPreset, t: number): LookPreset {
  const L = (x: number, y: number) => lerp(x, y, t);
  const C = (x: number, y: number) => lerpColor(x, y, t);
  return {
    id: t < 0.5 ? a.id : b.id,
    sky: { top: C(a.sky.top, b.sky.top), mid: C(a.sky.mid, b.sky.mid), horizon: C(a.sky.horizon, b.sky.horizon), ground: C(a.sky.ground, b.sky.ground) },
    sunGlow: L(a.sunGlow, b.sunGlow),
    stars: L(a.stars, b.stars),
    fog: { color: C(a.fog.color, b.fog.color), near: L(a.fog.near, b.fog.near), far: L(a.fog.far, b.fog.far) },
    sun: { color: C(a.sun.color, b.sun.color), intensity: L(a.sun.intensity, b.sun.intensity), pos: lerpDir(a.sun.pos, b.sun.pos, t) },
    hemi: { sky: C(a.hemi.sky, b.hemi.sky), ground: C(a.hemi.ground, b.hemi.ground), intensity: L(a.hemi.intensity, b.hemi.intensity) },
    exposure: L(a.exposure, b.exposure),
    windowColor: C(a.windowColor, b.windowColor),
    lantern: { color: C(a.lantern.color, b.lantern.color), intensity: L(a.lantern.intensity, b.lantern.intensity) },
    grade: { color: C(a.grade.color, b.grade.color), alpha: L(a.grade.alpha, b.grade.alpha), vignette: L(a.grade.vignette, b.grade.vignette), grain: L(a.grade.grain, b.grade.grain) },
  };
}

/** 그 시각(시)의 빛·하늘·안개. 열쇠 시각 사이는 섞고, 마지막(밤)과 처음(한밤)은 자정을 넘겨 섞는다. */
export function lookAtHour(hour: number): LookPreset {
  const h = wrapHour(hour);
  const n = KEYS.length;
  // h가 속한 구간 [i, i+1]을 찾는다 (마지막 구간은 24시를 넘겨 첫 열쇠로)
  let i = n - 1;
  for (let k = 0; k < n - 1; k++) if (h >= KEYS[k].hour && h < KEYS[k + 1].hour) { i = k; break; }
  if (h < KEYS[0].hour) i = n - 1; // 0시~첫 열쇠 전: 마지막(밤)에서 넘어오는 중
  const a = KEYS[i], b = KEYS[(i + 1) % n];
  const aHour = a.hour - (h < KEYS[0].hour && i === n - 1 ? 24 : 0);
  const bHour = b.hour + (i === n - 1 && !(h < KEYS[0].hour) ? 24 : 0);
  const t = (h - aHour) / (bHour - aHour);
  return mixLook(a.look, b.look, Math.min(1, Math.max(0, t)));
}

/** 주소 값 → 시각. ?time=13.5 / ?time=dusk, 예전 ?look=dusk도 받는다. 틀리면 낮(13시). */
export function pickHour(timeParam: string | null, lookParam: string | null = null): number {
  for (const p of [timeParam, lookParam]) {
    if (p === null || p === '') continue;
    if (isLookId(p)) return hourOfId(p);
    const n = Number(p);
    if (Number.isFinite(n)) return wrapHour(n);
  }
  return DEFAULT_HOUR;
}

/** 시각 → "13:30" */
export function formatHour(h: number): string {
  const w = wrapHour(h), hh = Math.floor(w), mm = Math.floor((w - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
