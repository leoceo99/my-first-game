// R-009: 삶 하나의 저장 크기 어림(연구용, 게임 코드 아님). 값은 가정이다. 실제 항목 목록(T-8.4)이 정해지면 다시 계산한다.
// 사용: node docs/research/dev/R-009_저장_크기_어림.mjs
import { gzipSync } from 'node:zlib';
let seed = 7; const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const ri = (a, b) => a + Math.floor(r() * (b - a + 1));
const pick = (arr) => arr[ri(0, arr.length - 1)];
function life({ npc, flags, logLines, quests, factions }) {
  const state = {
    v: 3, lifeNo: 2, origin: 'O09', era: 14, day: 5120,
    player: { x: 123.456, z: -78.9, yaw: 1.234, hp: 77, stamina: 54, skills: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`sk${i}`, ri(0, 100)])), inv: Array.from({ length: 30 }, (_, i) => ({ id: `item.${ri(1, 600)}`, n: ri(1, 9) })) },
    relations: Object.fromEntries(Array.from({ length: npc }, (_, i) => [`C-${String(i).padStart(4, '0')}`, { trust: ri(-3, 3), mem: Array.from({ length: ri(0, 8) }, () => `m.${ri(1, 400)}`), last: ri(0, 5000) }])),
    flags: Object.fromEntries(Array.from({ length: flags }, (_, i) => [`f.${i}`, pick([true, false, ri(0, 9), `v${ri(0, 20)}`])])),
    quests: Array.from({ length: quests }, (_, i) => ({ id: `Q-${i}`, step: ri(0, 12), state: pick(['active', 'done', 'failed']), t: ri(0, 5000) })),
    world: { factions: Object.fromEntries(Array.from({ length: factions }, (_, i) => [`F${i}`, Array.from({ length: 10 }, () => +(r() * 100).toFixed(2))])), timeline: Array.from({ length: 200 }, () => [ri(0, 5000), `ev.${ri(1, 900)}`]) },
    // 대화 기록: 압축 표기(장면·노드·의도·문장 번호·시각)
    dlog: Array.from({ length: logLines }, () => [ri(0, 3000), ri(0, 30), ri(0, 59), ri(0, 6), ri(0, 5000)]),
  };
  return state;
}
const SC = {
  '작음(인물 100·플래그 200·대화 2천줄)': { npc: 100, flags: 200, logLines: 2000, quests: 50, factions: 20 },
  '중간(인물 300·플래그 1천·대화 1만줄)': { npc: 300, flags: 1000, logLines: 10000, quests: 120, factions: 40 },
  '큼(인물 1천·플래그 3천·대화 4만줄)': { npc: 1000, flags: 3000, logLines: 40000, quests: 250, factions: 60 },
};
const kb = (n) => (n / 1024).toFixed(0) + 'KB';
console.log('시나리오'.padEnd(42), 'JSON', '압축(gzip)', '대화기록 비중');
for (const [name, p] of Object.entries(SC)) {
  const s = life(p); const j = JSON.stringify(s); const g = gzipSync(j).length; const dl = JSON.stringify(s.dlog).length;
  console.log(name.padEnd(40), kb(j.length).padStart(7), kb(g).padStart(9), `${(100 * dl / j.length).toFixed(0)}%`);
}
// 슬롯 구성: 삶당 슬롯 5 + 자동 저장 3 + 백업 1 = 9벌, 세 삶, 출신 20개 병행 가정
const big = JSON.stringify(life(SC['큼(인물 1천·플래그 3천·대화 4만줄)'])); const gz = gzipSync(big).length;
console.log(`\n최악 가정: 삶당 9벌(슬롯5+자동3+백업1) × 3삶 × 출신 5개 병행 = 135벌 → JSON ${(135 * big.length / 1048576).toFixed(0)}MB, gzip ${(135 * gz / 1048576).toFixed(0)}MB`);
