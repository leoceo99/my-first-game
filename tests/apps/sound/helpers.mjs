// 시험 도우미 — 어떤 높이 둘레의 세기를 재요.
export function goertzel(s, hz, rate = 48000) {
  const c = 2 * Math.cos((2 * Math.PI * hz) / rate);
  let a = 0;
  let b = 0;
  for (const v of s) [a, b] = [v + c * a - b, a];
  return Math.sqrt(Math.max(0, a * a + b * b - c * a * b)) / s.length;
}
export const band = (s, from, to, step) => {
  let sum = 0;
  for (let f = from; f <= to; f += step) sum += goertzel(s, f) ** 2;
  return Math.sqrt(sum);
};
/** 올라가며 0을 지나는 수로 잰 높이(Hz). */
export function freqOf(s, from, to, rate = 48000) {
  const at = [];
  for (let i = Math.max(1, Math.round(from * rate)); i < Math.round(to * rate); i++) {
    if (s[i - 1] < 0 && s[i] >= 0) at.push(i - 1 + -s[i - 1] / (s[i] - s[i - 1]));
  }
  return ((at.length - 1) * rate) / (at.at(-1) - at[0]);
}
