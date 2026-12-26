// 사람이 읽는 채점표 만들기 (한글은 두 칸 너비로 맞춘다)
import type { Confusion, Ratio } from './score';

const width = (s: string) => [...s].reduce((w, c) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/.test(c) ? 2 : 1), 0);
const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - width(s)));

export function table(head: string[], rows: string[][]): string {
  const widths = head.map((h, i) => Math.max(width(h), ...rows.map((r) => width(r[i] ?? ''))));
  const line = (cells: string[]) => `| ${cells.map((c, i) => pad(c, widths[i])).join(' | ')} |`;
  return [line(head), `|${widths.map((w) => '-'.repeat(w + 2)).join('|')}|`, ...rows.map(line)].join('\n');
}

export const percent = (r: Ratio) => (r.total ? `${(100 * r.rate).toFixed(1)}%` : '-');

/** 혼동 행렬 전체를 CSV로 (행 = 정답, 열 = 판정) */
export function confusionCsv(matrix: Confusion): string {
  const rows = Object.keys(matrix).sort();
  const cols = [...new Set(rows.flatMap((r) => Object.keys(matrix[r])))].sort();
  return [['정답\\판정', ...cols], ...rows.map((r) => [r, ...cols.map((c) => String(matrix[r][c] ?? 0))])]
    .map((cells) => cells.join(',')).join('\n') + '\n';
}
