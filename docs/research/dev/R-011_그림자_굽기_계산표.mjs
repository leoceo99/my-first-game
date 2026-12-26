// R-011: 산식으로 만든 계산표(연구용, 게임 코드 아님). 측정이 아니라 계산이다.
// 가정은 아래 상수. 사용: node docs/research/dev/R-011_그림자_굽기_계산표.mjs
const MB = 1048576;
console.log('(가) 그림자 지도 한 장의 "한 점(texel)이 덮는 길이" — 범위(m) ÷ 해상도(texel)');
console.log('범위\\해상도'.padEnd(10), [512, 1024, 2048, 4096].map((s) => String(s).padStart(8)).join(''));
for (const range of [20, 40, 60, 80, 120, 200]) console.log(`${range}m`.padEnd(10), [512, 1024, 2048, 4096].map((s) => `${(range / s * 100).toFixed(1)}cm`.padStart(8)).join(''));
console.log('\n(나) 우리 현재 그림자 범위 60m(−30~30m): 낮음 없음 / 보통 1024 → ' + (60 / 1024 * 100).toFixed(1) + 'cm / 높음 2048 → ' + (60 / 2048 * 100).toFixed(1) + 'cm');
console.log('    튜토리얼 지도 80×64m 전체를 한 장으로 덮으려면 최소 80m: 1024 → ' + (80 / 1024 * 100).toFixed(1) + 'cm, 2048 → ' + (80 / 2048 * 100).toFixed(1) + 'cm');
console.log('\n(다) 계단식(CSM) 호출 증가 어림: E-1 실측(그림자 켬 207회 − 끔 115회 = 그림자 단계 약 92회)을 계단 수만큼 곱함(가정: 모든 그림자 던지는 물체가 모든 계단에 보임, 최악)');
for (const c of [1, 2, 3, 4]) console.log(`  계단 ${c}개: 호출 ${115 + 92 * c}회(최악) / 그림자 던지는 물체를 절반으로 줄이면 ${115 + 46 * c}회`);
console.log('\n(라) 라이트맵 용량: 면적(㎡) × (밀도 texel/m)² × 바이트 × 시간대 수 — 원본(RGBA8) vs 8bpp 압축, 밉맵 제외(라이트맵은 보통 밉맵 없이 쓰므로 ×1)');
const BYTES = { raw: 4, comp: 1 };
const AREAS = [['튜토리얼 지도 80×64m(5,120㎡)', 5120], ['마을 300×300m(9만㎡, 표면 중 굽는 면 30% 가정 → 2.7만㎡)', 27000], ['지역 3×3km(900만㎡, 굽는 면 5% 가정 → 45만㎡)', 450000]];
for (const [name, area] of AREAS) {
  console.log(' ' + name);
  for (const d of [1, 2, 4]) for (const slots of [1, 4, 8]) {
    const texels = area * d * d;
    console.log(`   밀도 ${d}texel/m · 시간대 ${slots}벌: 원본 ${(texels * BYTES.raw * slots / MB).toFixed(1)}MB · 압축 ${(texels * BYTES.comp * slots / MB).toFixed(1)}MB`);
  }
}
console.log('\n참고: EA Frostbite 공개 자료의 목표 밀도는 25cm/texel(=4texel/m) 수준(Battlefront II), 이전 작품은 50cm/texel(=2texel/m).');
