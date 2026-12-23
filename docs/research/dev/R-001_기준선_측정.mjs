// R-001 보강: 현재 글자 겹침 매칭기(game/src/sim/dialogue/match.ts와 같은 식)의 "하나 빼고 맞히기" 정확도 측정. 읽기 전용, 게임 코드 수정 없음.
// 사용: node docs/research/dev/R-001_기준선_측정.mjs (경로는 저장소 루트 기준으로 아래 root를 맞출 것)
import { readFileSync } from 'node:fs';
const root = '/home/user/my-first-game/game/';
const ko = JSON.parse(readFileSync(root + 'locales/ko/intents.json', 'utf8'));
const intents = JSON.parse(readFileSync(root + 'data/dialogue/intents.json', 'utf8'));
const normalize = (s) => s.toLowerCase().replace(/[\s.,!?…~"'“”‘’·()\-]/g, '');
function bigrams(s){const m=new Map();const t=normalize(s);if(t.length===1)m.set(t,1);for(let i=0;i<t.length-1;i++){const g=t.slice(i,i+2);m.set(g,(m.get(g)??0)+1);}return m;}
function sim(a,b){const A=bigrams(a),B=bigrams(b);let inter=0,na=0,nb=0;for(const v of A.values())na+=v;for(const v of B.values())nb+=v;for(const [g,v] of A)inter+=Math.min(v,B.get(g)??0);return na+nb===0?0:2*inter/(na+nb);}
const ex = {};
for (const i of intents) ex[i.id] = (ko[`intent.${i.id}`]?.examples ?? []).filter(e=>!e.startsWith('('));
const counts = Object.values(ex).map(a=>a.length);
console.log('의도 수', Object.keys(ex).length, '예문 합', counts.reduce((a,b)=>a+b,0), '의도당 최소/평균/최대', Math.min(...counts), (counts.reduce((a,b)=>a+b,0)/counts.length).toFixed(2), Math.max(...counts));
let total=0, top1=0, abstain=0, wrong=0; const conf = {};
const conf2 = new Map();
for (const [id, list] of Object.entries(ex)) {
  list.forEach((q, qi) => {
    let best=null, top=0;
    for (const [id2, l2] of Object.entries(ex)) for (let j=0;j<l2.length;j++){ if(id2===id && j===qi) continue; const s=sim(q,l2[j]); if(s>top){top=s;best=id2;} }
    total++;
    if (top < 0.34) abstain++;
    else if (best===id) top1++;
    else { wrong++; const k=`${id}→${best}`; conf2.set(k,(conf2.get(k)??0)+1); }
  });
}
console.log('총 질의', total, '정답', top1, (100*top1/total).toFixed(1)+'%', '되묻기(임계값 미만)', abstain, (100*abstain/total).toFixed(1)+'%', '오답', wrong, (100*wrong/total).toFixed(1)+'%');
console.log('오답 쌍 상위:', [...conf2.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8));
