// R-010: 우리 게임이 시작할 때 코드로 그리는 질감(materials.ts의 recipe)의 "한 번 만드는 데 걸리는 CPU 시간" 어림 측정(연구용, 게임 코드 아님).
// materials.ts의 rng·makeNoise·fbm·shade·paint 계산식을 그대로 옮기고(캔버스 대신 배열), 풀·흙 recipe로 크기별 시간을 잰다.
// 주의: Node(V8)에서의 값이다. 브라우저 메인 스레드·캔버스 비용은 따로 있어 절대값은 다를 수 있다. 상대 비교용.
// 사용: node docs/research/dev/R-010_질감_생성_비용_측정.mjs
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function makeNoise(seed) {
  const N = 256, r = rng(seed); const g = new Float32Array(N * N); for (let i = 0; i < g.length; i++) g[i] = r();
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y, wx, wy = wx) => { const xi = Math.floor(x), yi = Math.floor(y), fx = sm(x - xi), fy = sm(y - yi); const x0 = ((xi % wx) + wx) % wx, x1 = (x0 + 1) % wx, y0 = ((yi % wy) + wy) % wy, y1 = (y0 + 1) % wy; const a = g[y0 * N + x0], b = g[y0 * N + x1], c = g[y1 * N + x0], d = g[y1 * N + x1]; return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
}
function fbm(n, u, v, base, oct = 4) { let sum = 0, amp = 0.5, tot = 0; for (let o = 0; o < oct; o++) { const f = base * 2 ** o; sum += n(u * f, v * f, f) * amp; tot += amp; amp *= 0.5; } return sum / tot; }
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
function paint(size, fn) { const col = new Uint8ClampedArray(size * size * 4), bump = new Uint8ClampedArray(size * size * 4); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const [r, g, b, h] = fn(x / size, y / size); const i = (y * size + x) * 4; col[i] = r; col[i + 1] = g; col[i + 2] = b; col[i + 3] = 255; const hv = Math.max(0, Math.min(255, h * 255)); bump[i] = bump[i + 1] = bump[i + 2] = hv; bump[i + 3] = 255; } return [col, bump]; }
const recipes = {
  '풀(grass)': (s) => { const n = makeNoise(11), n2 = makeNoise(12); return paint(s, (u, v) => { const a = fbm(n, u, v, 2, 5), blades = n2(u * 64, v * 64, 64); const c = shade([62, 84, 40], 0.7 + a * 0.7 + (blades - 0.5) * 0.35); return [c[0], c[1], c[2], 0.4 + blades * 0.5]; }); },
  '흙(dirt)': (s) => { const n = makeNoise(21), n2 = makeNoise(22); return paint(s, (u, v) => { const a = fbm(n, u, v, 2, 5), p = n2(u * 48, v * 48, 48); const c = shade([122, 94, 62], 0.65 + a * 0.6 + (p > 0.82 ? 0.25 : 0)); return [c[0], c[1], c[2], 0.3 + a * 0.4 + (p > 0.82 ? 0.3 : 0)]; }); },
};
const REPEAT = 5;
for (const [name, f] of Object.entries(recipes)) {
  f(64); // 예열
  const row = [];
  for (const s of [128, 256, 512, 1024, 2048]) { const ts = []; for (let k = 0; k < REPEAT; k++) { const t0 = performance.now(); f(s); ts.push(performance.now() - t0); } ts.sort((a, b) => a - b); row.push(`${s}²: ${ts[Math.floor(REPEAT / 2)].toFixed(1)}ms`); }
  console.log(name.padEnd(12), row.join(' · '));
}
console.log('\n프레임 한 장 예산: 30fps=33ms, 60fps=16.7ms. 칸 하나에 새 질감 종류가 N개 필요하면 위 시간 × N이 한 프레임에 몰린다.');
