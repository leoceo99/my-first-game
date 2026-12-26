// R-005 시제품(연구용, 게임 코드 아님): 장면 JSON + 문장 표 → 정적 HTML 한 장.
// 사용: node docs/research/dev/R-005_장면보기_시제품.mjs <장면.json> <문장표.json> <출력.html>
// 외부 라이브러리 없음. 하는 일: ① 노드 흐름 그림(SVG, 층별 배치) ② 노드별 표 ③ 문장 표(문장 ID·맥락 메모·글자 수) ④ 간단 점검(도달 불가 노드, 문장 표에 없는 ID, 맥락 메모 없음).
import { readFileSync, writeFileSync } from 'node:fs';
const [, , scenePath, tablePath, outPath] = process.argv;
const scene = JSON.parse(readFileSync(scenePath, 'utf8'));
const table = JSON.parse(readFileSync(tablePath, 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nodes = scene.nodes;
const lineId = (l) => (typeof l === 'string' ? l : l.line);
// 간선: node → 다음 노드 (go, byFamily, byIntent, unclear.then 의 default:)
const edges = [];
for (const [id, n] of Object.entries(nodes)) {
  if (n.go) edges.push([id, n.go, '이어서']);
  const a = n.ask;
  if (a) {
    for (const [f, r] of Object.entries(a.byFamily ?? {})) edges.push([id, r.go, f]);
    for (const [i, r] of Object.entries(a.byIntent ?? {})) edges.push([id, r.go, i]);
    const t = a.unclear?.then; if (t) edges.push([id, t.replace(/^default:/, ''), '되묻기 후']);
  }
}
// 도달 가능 노드(시작에서 너비 우선), 층(시작에서의 최단 거리)
const depth = { [scene.start]: 0 }; const queue = [scene.start];
while (queue.length) { const u = queue.shift(); for (const [a, b] of edges) if (a === u && nodes[b] && !(b in depth)) { depth[b] = depth[u] + 1; queue.push(b); } }
const problems = [];
for (const id of Object.keys(nodes)) if (!(id in depth)) problems.push(['error', id, '시작에서 도달할 수 없는 노드']);
for (const [a, b] of edges) if (!nodes[b]) problems.push(['error', a, `없는 노드로 연결: ${b}`]);
const lineIds = new Set();
const collect = (arr) => (arr ?? []).forEach((l) => lineIds.add(lineId(l)));
for (const n of Object.values(nodes)) { collect(n.say); const a = n.ask; if (a) { Object.values(a.replies ?? {}).forEach(collect); Object.values(a.familyReplies ?? {}).forEach(collect); collect(a.unclear?.say); } }
for (const id of lineIds) { const e = table[id]; if (!e) problems.push(['error', id, '문장 표에 없는 문장 ID']); else if (!e.context) problems.push(['warn', id, '맥락 메모 없음']); }
for (const id of Object.keys(table)) if (id.startsWith(scene.id) && !lineIds.has(id) && !/intent_/.test(id)) problems.push(['warn', id, '장면에서 안 쓰이는 문장']);
// 흐름 그림
const layers = {}; for (const [id, d] of Object.entries(depth)) (layers[d] ??= []).push(id);
const pos = {}; const W = 150, H = 70;
Object.entries(layers).forEach(([d, ids]) => ids.forEach((id, i) => { pos[id] = [20 + i * (W + 20), 20 + d * (H + 30)]; }));
const maxX = Math.max(...Object.values(pos).map((p) => p[0])) + W + 20, maxY = Math.max(...Object.values(pos).map((p) => p[1])) + H + 20;
let svg = `<svg width="${maxX}" height="${maxY}" xmlns="http://www.w3.org/2000/svg" font-family="sans-serif" font-size="12">`;
// 같은 (출발,도착) 연결은 하나로 묶고 이름을 이어 붙인다(선·글자 겹침 방지)
const merged = new Map(); for (const [a, b, label] of edges) { const k = a + '>' + b; merged.set(k, [a, b, [...(merged.get(k)?.[2] ?? []), label]]); }
let ei = 0;
for (const [a, b, labels] of merged.values()) { if (!pos[a] || !pos[b]) continue; const [x1, y1] = pos[a], [x2, y2] = pos[b]; const off = (ei++ % 5) * 6 - 12; svg += `<line x1="${x1 + W / 2 + off}" y1="${y1 + H}" x2="${x2 + W / 2 + off}" y2="${y2}" stroke="#888"/><text x="${x1 + W / 2 + off + (x2 - x1) * 0.5 + 3}" y="${y1 + H + (y2 - y1 - H) * (0.35 + 0.1 * (ei % 4))}" fill="#555" font-size="9">${esc(labels.join('·'))}</text>`; }
for (const [id, [x, y]] of Object.entries(pos)) svg += `<rect x="${x}" y="${y}" width="${W}" height="${H}" rx="6" fill="${nodes[id].end ? '#e8e0d0' : '#dde8f0'}" stroke="#444"/><text x="${x + 8}" y="${y + 20}" font-weight="bold">${esc(id)}</text><text x="${x + 8}" y="${y + 38}" fill="#444">말 ${(nodes[id].say ?? []).length}줄${nodes[id].ask ? ' · 질문' : ''}${nodes[id].end ? ' · 끝' : ''}</text>`;
for (const id of Object.keys(nodes)) if (!pos[id]) problems.push(['error', id, '그림에 못 그림(도달 불가)']);
svg += '</svg>';
// 노드별 표
let rows = '';
for (const [id, n] of Object.entries(nodes)) {
  const say = (n.say ?? []).map((l) => `<div>${esc(table[lineId(l)]?.text ?? '⚠ ' + lineId(l))}${l.when ? ` <small>[조건 ${esc(l.when)}]</small>` : ''}</div>`).join('');
  const fam = n.ask ? Object.entries(n.ask.byFamily ?? {}).map(([f, r]) => `${esc(f)}→${esc(r.go)}${r.do ? ' <small>(' + esc(r.do.join('; ')) + ')</small>' : ''}`).join('<br>') : '';
  rows += `<tr><td>${esc(id)}</td><td>${say}</td><td>${fam}</td></tr>`;
}
// 문장 표
const sent = [...lineIds].map((id) => { const e = table[id]; return `<tr><td><code>${esc(id)}</code></td><td>${esc(e?.text ?? '')}</td><td>${esc(e?.context ?? '')}</td><td>${e ? [...e.text].length : ''}</td></tr>`; }).join('');
const prob = problems.map(([lv, w, m]) => `<tr style="background:${lv === 'error' ? '#fdd' : '#ffd'}"><td>${lv}</td><td>${esc(w)}</td><td>${esc(m)}</td></tr>`).join('') || '<tr><td colspan=3>문제 없음</td></tr>';
const html = `<!doctype html><meta charset=utf-8><title>장면 보기: ${esc(scene.id)}</title><style>body{font-family:sans-serif;margin:20px}table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #bbb;padding:4px 8px;vertical-align:top}small{color:#666}</style>
<h1>${esc(scene.id)}</h1><p>등급 ${esc(scene.tier)} · 등장 ${esc(scene.cast.join(', '))} · 시작 ${esc(scene.start)} · 노드 ${Object.keys(nodes).length}개 · 문장 ${lineIds.size}개</p>
<h2>점검 결과</h2><table><tr><th>수준</th><th>어디</th><th>내용</th></tr>${prob}</table>
<h2>흐름</h2>${svg}<h2>노드별</h2><table><tr><th>노드</th><th>NPC 말</th><th>계열별 이동</th></tr>${rows}</table>
<h2>문장 표</h2><table><tr><th>ID</th><th>한국어</th><th>맥락 메모</th><th>글자 수</th></tr>${sent}</table>`;
writeFileSync(outPath, html);
console.log(`저장 ${outPath} (${(html.length / 1024).toFixed(1)}KB), 노드 ${Object.keys(nodes).length}, 간선 ${edges.length}, 문장 ${lineIds.size}, 문제 ${problems.length}`);
