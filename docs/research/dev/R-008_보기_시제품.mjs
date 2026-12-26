// R-008 시제품(연구용, 게임 코드 아님): ① 의도 × 계열 해석표 ② 번역 상태 ③ 검술 동작 타임라인 → 정적 HTML 한 장. 외부 라이브러리 없음.
// 사용: node docs/research/dev/R-008_보기_시제품.mjs <출력.html>
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
const G = new URL('../../../game/', import.meta.url);
const J = (p) => JSON.parse(readFileSync(new URL(p, G), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const intents = J('data/dialogue/intents.json');
const scene = J('data/dialogue/scenes/test/elder_night.json');
const koScene = J('locales/ko/scenes/test/elder_night.json');
const koInt = J('locales/ko/intents.json');
const FAM = ['믿는다', '따진다', '떠본다', '숨긴다'];
const FCOL = { 믿는다: '#dff0df', 따진다: '#f5dcdc', 떠본다: '#f3efd2', 숨긴다: '#dcdff0' };
// ── ① 의도 × 계열 표 (질문 노드마다)
const allowedFor = (ask) => { const ex = ask.intents ?? ''; const base = intents.filter((i) => (ex.includes('common60') ? true : i.tier === 'common')); const extra = (ask.sceneIntents ?? []).map((s) => ({ id: s.id, family: s.family, name: s.name + '(장면 전용)', tier: 'scene' })); return [...base, ...extra]; };
let matrix = '';
for (const [nid, n] of Object.entries(scene.nodes)) {
  if (!n.ask) continue; const a = n.ask; const rows = allowedFor(a);
  let withReply = 0, withRoute = 0;
  const body = FAM.map((f) => rows.filter((i) => i.family === f).map((i) => {
    const r = a.byIntent?.[i.id]; const fr = a.byFamily?.[f]; const rep = a.replies?.[i.id]; const frep = a.familyReplies?.[f];
    if (r) withRoute++; if (rep) withReply++;
    const route = r ? `<b>${esc(r.go)}</b> <small>(의도 예외)</small>` : fr ? `${esc(fr.go)} <small>(계열 기본)</small>` : '<span style="color:#c00">길 없음</span>';
    const reply = rep ? `전용 ${rep.length}` : frep ? `계열 ${frep.length}` : '<span style="color:#c00">없음</span>';
    return `<tr style="background:${FCOL[f]}"><td>${esc(f)}</td><td>${esc(i.id)} <small>${esc(i.name ?? '')}</small></td><td>${route}</td><td>${reply}</td></tr>`;
  }).join('')).join('');
  matrix += `<h3>노드 ${esc(nid)} — 허용 의도 ${rows.length}개 · 의도 예외 길 ${withRoute}개 · 의도 전용 반응 ${withReply}개 (나머지는 계열 기본)</h3><table><tr><th>계열</th><th>의도</th><th>다음 노드</th><th>NPC 반응 후보</th></tr>${body}</table>`;
}
// ── ② 번역 상태: ko 기준 키 대비 다른 언어
const locRoot = new URL('locales/', G);
const have = existsSync(locRoot) ? readdirSync(locRoot) : [];
const koKeys = Object.keys({ ...koScene, ...koInt });
const LANGS = ['ko', 'en', 'ja'];
let trans = '<table><tr><th>언어</th><th>문장 수</th><th>빠진 문장</th><th>맥락 메모 없음</th><th>90자 초과</th><th>상태</th></tr>';
for (const lg of LANGS) {
  let table = {};
  const sp = new URL(`${lg}/scenes/test/elder_night.json`, locRoot), ip = new URL(`${lg}/intents.json`, locRoot);
  if (existsSync(sp)) table = { ...table, ...JSON.parse(readFileSync(sp, 'utf8')) };
  if (existsSync(ip)) table = { ...table, ...JSON.parse(readFileSync(ip, 'utf8')) };
  const miss = koKeys.filter((k) => !table[k]).length; const noCtx = Object.values(table).filter((e) => !e.context).length; const long = Object.values(table).filter((e) => [...(e.text ?? '')].length > 90).length;
  const pct = ((koKeys.length - miss) / koKeys.length * 100).toFixed(0);
  trans += `<tr><td>${lg}${have.includes(lg) ? '' : ' <small>(폴더 없음)</small>'}</td><td>${Object.keys(table).length}</td><td>${miss} / ${koKeys.length}</td><td>${noCtx}</td><td>${long}</td><td><div style="background:#ddd;width:160px"><div style="background:#5a5;width:${pct * 1.6}px;height:10px"></div></div> ${pct}%</td></tr>`;
}
trans += '</table>';
// ── ③ 검술 동작 타임라인
const sw = J('data/combat/longsword_basic.json');
const val = (k, key, i) => (k.pose === 'guard' ? sw.guard : { ...sw.guard, ...k })[key]?.[i] ?? sw.guard[key][i];
let clips = '';
for (const c of sw.clips) {
  const W = 520, H = 140, X = (t) => 30 + (t / c.duration) * (W - 40);
  const keys = c.keys; let svg = `<svg width="${W}" height="${H}" font-family="sans-serif" font-size="10"><rect x="${X(c.hit[0])}" y="8" width="${X(c.hit[1]) - X(c.hit[0])}" height="${H - 30}" fill="#fcc"/><text x="${X(c.hit[0])}" y="20" fill="#a00">판정 구간 ${c.hit[0]}~${c.hit[1]}초</text>`;
  const colors = ['#c33', '#3a3', '#33c']; ['x', 'y', 'z'].forEach((_, ai) => { const pts = keys.map((k) => `${X(k.t)},${H - 20 - ((val(k, 'grip', ai) + 0.5) / 1.5) * (H - 40)}`).join(' '); svg += `<polyline points="${pts}" fill="none" stroke="${colors[ai]}"/>`; });
  keys.forEach((k) => { svg += `<line x1="${X(k.t)}" y1="${H - 20}" x2="${X(k.t)}" y2="${H - 14}" stroke="#000"/><text x="${X(k.t) - 6}" y="${H - 4}">${k.t}</text>`; });
  svg += `<text x="30" y="${H - 22}" fill="#666">손 위치 x(빨)·y(초)·z(파), 키 ${keys.length}개 (직선 근사 — 실제는 부드러운 곡선)</text></svg>`;
  clips += `<h3>${esc(c.id)} <small>${c.duration}초 · ${esc(c.nameId)}</small></h3>${svg}`;
}
const html = `<!doctype html><meta charset=utf-8><title>R-008 보기 시제품</title><style>body{font-family:sans-serif;margin:20px}table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #bbb;padding:3px 8px}small{color:#666}</style>
<h1>R-008 보기 시제품 (연구용)</h1><h2>① 의도 × 계열 해석표 — ${esc(scene.id)}</h2>${matrix}<h2>② 번역 상태 (한국어 기준)</h2>${trans}<h2>③ 검술 동작 타임라인 — longsword_basic</h2>${clips}`;
writeFileSync(process.argv[2], html);
console.log(`저장 ${process.argv[2]} (${(html.length / 1024).toFixed(1)}KB)`);
