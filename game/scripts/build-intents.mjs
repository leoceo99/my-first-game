// docs/13(공통 의도 사전)의 표를 게임 데이터로 옮긴다 (E-2 → 2-5 확정판 형식).
// 출력: data/dialogue/intents.json  { families, intents, groups, aliases, replyGroups }
//       locales/ko/intents.json     의도마다 대표 문장(첫 예문 = "말 고르기" 버튼 글) + 예문
// 사용: node scripts/build-intents.mjs   — docs/13을 고친 뒤 다시 실행한다. 손으로 두 JSON을 고치지 않는다.
// 표시: ★ = 중요 장면 전용(id 칸) · ◇ = 일상 의도(stance:false, 이름 칸) · ⚑ = SURE 기록(이름 칸)
import { readFileSync, writeFileSync } from 'node:fs';

const doc = readFileSync(new URL('../../docs/13_공통의도사전_초안.md', import.meta.url), 'utf8');
const FAMILY = { '1': '믿는다', '2': '따진다', '3': '떠본다', '4': '숨긴다' };
const FAMILIES = Object.values(FAMILY);
const stripTags = (s) => s.replace(/\[수정[^\]]*\]/g, '').trim();
const fail = (msg) => { console.error(`docs/13 변환 실패: ${msg}`); process.exit(1); };

const intents = [];
const ko = {};
const groups = {};
const aliases = {};
const replyGroups = {};
let section = null; // '1'~'4' = 계열 표, '8-1' 별칭, '8-2' 묶음, '10' 대답 묶음
let lineNo = 0;
for (const line of doc.split('\n')) {
  lineNo++;
  const h2 = line.match(/^## (\d+)\. /);
  if (h2) { section = h2[1]; continue; }
  const h3 = line.match(/^### (\d+-\d+)\. /);
  if (h3) { section = h3[1]; continue; }
  const cells = line.split('|').map((c) => c.trim());
  if (cells.length < 4 || /^-+$/.test(cells[1] ?? '')) continue;

  if (FAMILY[section]) {
    if (cells.length < 8 || !/^\d+$/.test(cells[1])) continue;
    const [, num, rawId, rawName, desc, pairs, examples] = cells;
    const id = rawId.replace('★', '').trim();
    if (!/^[a-z][a-z0-9_]*$/.test(id)) fail(`${lineNo}줄: 의도 id 형식이 아님 '${id}' (영문 소문자·숫자·_)`);
    const name = stripTags(rawName).replace(/[◇⚑]/g, '').trim();
    const ex = [...examples.matchAll(/"([^"]*)"|\(([^)]*)\)/g)]
      .filter((m) => m[1] !== undefined || /^[^가-힣]*$|^(빈 칸|고개를|돌아선다|말없이)/.test(m[2] ?? ''))
      .map((m) => (m[1] !== undefined ? m[1] : `(${m[2]})`));
    const def = {
      id, family: FAMILY[section], tier: rawId.includes('★') ? 'important' : 'common', name, desc: stripTags(desc),
      confusable: pairs.split(',').map((s) => s.trim()).filter(Boolean), no: Number(num),
    };
    if (rawName.includes('◇')) def.stance = false;
    if (rawName.includes('⚑')) def.records = 'SURE';
    intents.push(def);
    ko[`intent.${id}`] = { text: ex[0] ?? name, examples: ex, context: `의도 '${name}'(${def.family})의 대표 문장. "말 고르기" 버튼 글로 쓰인다. 플레이어(주인공)가 NPC에게 하는 말. 출처 docs/13.` };
  } else if (section === '8-1') {
    const from = cells[1].match(/`([a-z_]+)`/)?.[1];
    if (!from) continue;
    const grp = cells[3].match(/묶음 `([a-z_]+)`/) ?? cells[4]?.match(/묶음 `([a-z_]+)`/);
    const ids = [...cells[3].matchAll(/`([a-z_]+)`/g)].map((m) => m[1]);
    const to = cells[3].startsWith('묶음') || ids.length > 1 ? (grp ? `group:${grp[1]}` : null) : ids[0];
    if (to && to !== from) aliases[from] = to;
  } else if (section === '8-2') {
    const g = cells[1].match(/^`([a-z_]+)`/)?.[1];
    if (g) groups[g] = cells[2].split(',').map((s) => s.trim()).filter(Boolean);
  } else if (section === '10') {
    const g = cells[1].match(/^`(reply:[a-z_]+)`/)?.[1];
    if (!g) continue;
    if (!FAMILIES.includes(cells[2])) fail(`${lineNo}줄: 묶음 ${g}의 계열 '${cells[2]}'이(가) 4계열이 아님`);
    replyGroups[g] = cells[3].split(',').map((s) => s.trim()).filter(Boolean);
  }
}

// 변환 단계에서 바로 잡는 실수 (검사기도 같은 것을 다시 본다)
if (intents.length !== 60) fail(`의도가 60개가 아님: ${intents.length}`);
const known = new Set(intents.map((i) => i.id));
// 별칭은 사전에 없는 카드 이름만 잇는다(진짜 의도 id를 가리지 않게. 예: 카드의 `flatter`＊는 사전 `flatter` 그대로).
for (const from of Object.keys(aliases)) if (known.has(from)) delete aliases[from];
for (const [from, to] of Object.entries(aliases)) if (!to.startsWith('group:') && !known.has(to)) fail(`별칭 ${from} → 사전에 없는 '${to}'`);
if (known.size !== intents.length) fail('같은 의도 id가 두 번 나옴');
const seen = new Map();
for (const [g, ids] of Object.entries(replyGroups)) for (const id of ids) {
  if (!known.has(id)) fail(`대답 묶음 ${g}에 사전에 없는 의도 '${id}'`);
  if (seen.has(id)) fail(`의도 '${id}'가 두 묶음(${seen.get(id)}, ${g})에 들어 있음`);
  seen.set(id, g);
}
for (const [g, ids] of Object.entries(groups)) for (const id of ids) if (!known.has(id)) fail(`셈 묶음 ${g}에 사전에 없는 의도 '${id}'`);

const out = { families: FAMILIES, intents, groups, aliases, replyGroups };
writeFileSync(new URL('../data/dialogue/intents.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
writeFileSync(new URL('../locales/ko/intents.json', import.meta.url), JSON.stringify(ko, null, 2) + '\n');
const count = (f) => intents.filter((i) => i.family === f).length;
console.log(`의도 ${intents.length}개 (중요 ${intents.filter((i) => i.tier === 'important').length}개, 일상 ${intents.filter((i) => i.stance === false).length}개) · 계열 ${FAMILIES.map((f) => `${f} ${count(f)}`).join(' · ')}`);
console.log(`대답 묶음 ${Object.keys(replyGroups).length}개 (묶인 의도 ${seen.size}개) · 셈 묶음 ${Object.keys(groups).length}개 · 별칭 ${Object.keys(aliases).length}개 저장`);
