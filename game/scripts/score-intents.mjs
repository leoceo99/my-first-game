// 의도 매처 채점: 시험 문장 묶음으로 모든 매처를 재어 표를 출력한다. 모델·인터넷 없음.
// 사용: npm run score:intents -- [--set=data/dialogue/tests/ko_sample.json] [--matcher=ngram] [--csv=폴더]
//   --set     시험 문장 파일 (game/ 기준 또는 절대 경로)
//   --matcher 자세한 표(짝별 오답·혼동)를 볼 매처 id. 기본 ngram
//   --csv     매처마다 전체 혼동 행렬 CSV를 쓸 폴더
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { runnerImport } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const read = (p) => JSON.parse(readFileSync(isAbsolute(p) ? p : join(root, p), 'utf8'));
const { module: m } = await runnerImport(join(root, 'src/sim/intent/index.ts'), { root, configFile: false, logLevel: 'error' });

const dictionary = read('data/dialogue/intents.json');
const locale = read('locales/ko/intents.json');
const examples = Object.fromEntries(dictionary.intents.map((i) => [i.id, locale[`intent.${i.id}`]?.examples ?? []]));
const familyOf = Object.fromEntries(dictionary.intents.map((i) => [i.id, i.family]));
const pairs = m.pairsOf(dictionary.intents);
const setPath = args.set ?? 'data/dialogue/tests/ko_sample.json';
const set = read(setPath);
const unknown = set.sentences.filter((s) => s.intent !== null && !(s.intent in examples));
if (unknown.length) { console.error(`의도 사전에 없는 정답: ${[...new Set(unknown.map((s) => s.intent))].join(', ')}`); process.exit(1); }

const matchers = m.MATCHERS.map((make) => make(examples));
const detail = matchers.find((x) => x.id === (args.matcher ?? 'ngram'));
if (!detail) { console.error(`매처 없음: ${args.matcher} (있는 것: ${matchers.map((x) => x.id).join(', ')})`); process.exit(1); }

const exampleCount = Object.values(examples).reduce((n, l) => n + l.length, 0);
console.log(`시험 묶음 ${setPath}: ${set.sentences.length}문장 / 의도 ${dictionary.intents.length}개, 예문 ${exampleCount}개, 허용 의도 = 전체\n`);

const results = [];
for (const matcher of matchers) {
  const start = performance.now();
  const rows = await m.run(matcher, set.sentences);
  results.push({ matcher, rows, ms: (performance.now() - start) / set.sentences.length });
}
const p = m.percent;
const setNames = [...new Set(set.sentences.map((s) => s.set ?? ''))];
for (const name of setNames) {
  const n = set.sentences.filter((s) => (s.set ?? '') === name).length;
  const stats = results.map((r) => ({ ...r, s: m.summarize(r.rows.filter((x) => (x.sentence.set ?? '') === name), familyOf) }));
  console.log(`## 묶음 ${name || '(이름 없음)'} (${n}문장)`);
  if (stats[0].s.top1.total) {
    console.log(m.table(['매처', '기준값', '1등', '상위3', '계열', '되묻기', '정답 판정', '오답 판정', '답한 것 중 정답'],
      stats.map(({ matcher, s }) => [matcher.label, String(matcher.threshold), p(s.top1), p(s.top3), p(s.family), p(s.reask), p(s.correct), p(s.wrong), p(s.precision)])));
  } else {
    console.log(m.table(['매처', '범위 밖을 되물음', '빈 입력을 침묵'], stats.map(({ matcher, s }) => [matcher.label, p(s.outOfScope), p(s.silence)])));
  }
  console.log('');
}

console.log('## 기준값에 따른 변화 (정답 있는 문장 전체: 답한 비율 / 답한 것 중 정답 / 범위 밖을 되물음)');
const thresholds = [0.1, 0.2, 0.25, 0.3, 0.34, 0.4, 0.5, 0.6];
const sweep = [];
for (const t of thresholds) {
  const row = [String(t)];
  for (const matcher of matchers) {
    const s = m.summarize(await m.run(matcher, set.sentences, undefined, t));
    row.push(`${(100 - 100 * s.reask.rate).toFixed(0)}% / ${p(s.precision)} / ${p(s.outOfScope)}`);
  }
  sweep.push(row);
}
console.log(m.table(['기준값', ...matchers.map((x) => x.label)], sweep));

const rows = results.find((r) => r.matcher === detail).rows;
console.log(`\n## 헷갈리는 짝별 오답률: ${detail.label} (시험 문장이 있는 짝 중 오답률 높은 15개)`);
const errors = m.pairErrors(rows, pairs);
console.log(m.table(['짝', '문장 수', '1등이 상대', '상대로 판정'],
  errors.slice(0, 15).map((e) => [`${e.a} - ${e.b}`, String(e.total), `${e.top1} (${(100 * e.top1 / e.total).toFixed(1)}%)`, String(e.judged)])));
console.log(`시험된 짝 ${errors.length}/${pairs.length}개, 1등 기준 오답 10% 넘는 짝 ${errors.filter((e) => e.top1 / e.total > 0.1).length}개`);

const mistakes = m.topMistakes(rows, pairs);
const total = mistakes.reduce((n, x) => n + x.count, 0);
const inPair = mistakes.filter((x) => x.inPair).reduce((n, x) => n + x.count, 0);
console.log(`\n## 많이 헷갈린 것 (정답 -> 1등): ${detail.label}`);
console.log(m.table(['정답', '1등', '수', '사전의 짝'], mistakes.slice(0, 12).map((x) => [x.expected, x.got, String(x.count), x.inPair ? '예' : '아니오'])));
console.log(`1등 오답 ${total}개 중 사전의 헷갈리는 짝 안: ${inPair}개`);

console.log('\n## 문장당 처리 시간 (이 작업 환경의 참고값, 디렉터 노트북 아님) · 내려받는 모델 0바이트');
console.log(m.table(['매처', 'ms/문장'], results.map((r) => [r.matcher.label, r.ms.toFixed(2)])));

if (args.csv) {
  const dir = resolve(args.csv);
  mkdirSync(dir, { recursive: true });
  for (const r of results) writeFileSync(join(dir, `confusion_${r.matcher.id}.csv`), m.confusionCsv(m.confusionMatrix(r.rows)));
  console.log(`\n전체 혼동 행렬 CSV: ${dir}`);
}
