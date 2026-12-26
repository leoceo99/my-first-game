// 화면 견본 설정 (A-1 후속, 작업 2-7): 하늘·해·안개·화면 처리 값을 데이터로 둔다.
// 영상 8단계 중 조명·안개·후처리를 견본 2안(낮 / 해 질 녘)으로 보여 주기 위한 것. 화면 그리기는 engine/look.ts.

export type LookId = 'day' | 'dusk';
export const LOOK_IDS: readonly LookId[] = ['day', 'dusk'];

export interface LookPreset {
  id: LookId;
  /** 하늘: 꼭대기 · 중간 · 지평선, 땅 아래쪽(반사용) */
  sky: { top: number; mid: number; horizon: number; ground: number };
  /** 해 둘레 번짐 세기(0이면 없음) */
  sunGlow: number;
  fog: { color: number; near: number; far: number };
  sun: { color: number; intensity: number; pos: [number, number, number] };
  hemi: { sky: number; ground: number; intensity: number };
  /** 화면 밝기(톤 매핑 노출) */
  exposure: number;
  /** 창문 빛깔(낮: 어두운 유리, 해 질 녘: 따뜻한 불빛) */
  windowColor: number;
  /** 우물 옆 등불(해 질 녘만) */
  lantern: { on: boolean; color: number; intensity: number };
  /** 후처리: 색 입히기(CSS 색), 가장자리 어둡힘 세기, 필름 입자 세기 */
  grade: { color: string; vignette: number; grain: number };
}

export const LOOKS: Record<LookId, LookPreset> = {
  day: {
    id: 'day',
    sky: { top: 0x4f6f94, mid: 0x8d9ba8, horizon: 0xaab2b8, ground: 0x3a3226 },
    sunGlow: 0.25,
    fog: { color: 0x9aa3ab, near: 22, far: 78 },
    sun: { color: 0xffe3b8, intensity: 3.1, pos: [22, 24, 12] },
    hemi: { sky: 0xaab8c8, ground: 0x4a3f33, intensity: 1.3 },
    exposure: 0.95,
    windowColor: 0x1b2229,
    lantern: { on: false, color: 0xffa050, intensity: 0 },
    grade: { color: 'rgba(255,238,210,0.05)', vignette: 0.4, grain: 0.05 },
  },
  dusk: {
    id: 'dusk',
    sky: { top: 0x252b4a, mid: 0x7a566a, horizon: 0xe0905a, ground: 0x2a1f22 },
    sunGlow: 1.0,
    fog: { color: 0xb07a5e, near: 12, far: 60 },
    sun: { color: 0xff9650, intensity: 4.2, pos: [34, 7, 12] },
    hemi: { sky: 0x8d84b4, ground: 0x4c3c3c, intensity: 1.9 },
    exposure: 1.1,
    windowColor: 0xffb25e,
    lantern: { on: true, color: 0xffa050, intensity: 26 },
    grade: { color: 'rgba(255,120,60,0.12)', vignette: 0.6, grain: 0.07 },
  },
};

export const DEFAULT_LOOK: LookId = 'day';

export function isLookId(v: unknown): v is LookId {
  return typeof v === 'string' && (LOOK_IDS as readonly string[]).includes(v);
}

/** 주소의 ?look= 값을 고른다. 틀리면 기본(낮). */
export function pickLook(param: string | null): LookPreset {
  return LOOKS[isLookId(param) ? param : DEFAULT_LOOK];
}
