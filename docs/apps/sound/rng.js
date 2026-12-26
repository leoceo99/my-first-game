// 사운드실 D1 — 씨앗을 받는 결정적 난수. 같은 씨앗이면 같은 값 줄이 나와요.

/** mulberry32: 0 이상 1 미만을 돌려주는 함수를 만들어요. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 씨앗 여럿을 섞어 새 씨앗 하나. */
export function mixSeed(...parts) {
  let h = 2166136261;
  for (const p of parts) {
    for (const c of String(p)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h = Math.imul(h ^ 31, 16777619);
  }
  return h >>> 0;
}
