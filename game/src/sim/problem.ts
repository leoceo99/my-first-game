// 검사기 공용: 문제 한 줄과, 그것을 "파일:줄 — 이유" 꼴로 보여 주는 도우미.
// JSON을 import하면 줄 번호가 사라지므로, 원문 글(raw)에서 경로 조각을 차례로 찾아 줄을 어림한다.

export interface Problem {
  level: 'error' | 'warn';
  /** 장면ID/노드.ask.byFamily.믿는다 처럼 데이터 안의 위치 */
  where: string;
  msg: string;
  /** game/ 기준 파일 경로 (알 때만) */
  file?: string;
  /** JSON 안 경로 조각(줄 찾기용). 없으면 where에서 어림한다 */
  path?: string[];
}

/**
 * raw(JSON 원문)에서 경로 조각을 차례로 따라가 그 줄 번호(1부터)를 돌려준다.
 * 예: ['nodes', 'q1', 'ask', 'byFamily', '믿는다'] → "믿는다" 키가 있는 줄. 못 찾은 조각에서는 그 앞 줄로 멈춘다.
 */
export function lineOf(raw: string, path: string[]): number {
  let at = 0;
  for (const part of path) {
    if (!part) continue;
    const i = raw.indexOf(`"${part}"`, at);
    if (i < 0) break;
    at = i;
  }
  return raw.slice(0, at).split('\n').length;
}

/** where(장면ID/노드.칸.칸)를 JSON 경로 조각으로 */
export function pathOfWhere(where: string): string[] {
  const slash = where.indexOf('/');
  if (slash < 0) return [];
  const [node, ...rest] = where.slice(slash + 1).split('.');
  return ['nodes', node, ...rest];
}

/** 문제 목록을 사람이 읽는 줄로. rawByFile이 있으면 파일:줄을 붙인다 */
export function formatProblems(problems: Problem[], rawByFile: Record<string, string> = {}): string[] {
  return problems.map((p) => {
    const tag = p.level === 'error' ? '오류' : '경고';
    let loc = '';
    if (p.file) {
      const raw = rawByFile[p.file];
      loc = raw ? `${p.file}:${lineOf(raw, p.path ?? pathOfWhere(p.where))} ` : `${p.file} `;
    }
    return `[${tag}] ${loc}(${p.where}) ${p.msg}`;
  });
}
