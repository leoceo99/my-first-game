// 저장 데이터 형식(v3)과 죽음·되감기 규칙. 브라우저 저장소와 분리된 순수 로직이다 (R-004·R-009, 결정 12-22 8번).
// - 저장 한 칸 = 출신 한 판(run) = 삶 최대 3개. 지난 삶은 죽는 순간 잠긴다(sealed).
// - 옛 저장(v1·v2)은 변환기로 올린다. 출시한 변환 단계는 고치지 않고 새 단계를 덧붙인다.
// - 체크섬은 저장 손상과 손쉬운 고치기를 걸러내는 장치일 뿐 보안이 아니다(코드가 공개되어 있다).
import { clampPitch } from './player';

/** 저장하는 플레이어 정보: 위치와 방향만 (점프 중 속도 등은 저장하지 않는다) */
export interface SavedPlayer { x: number; z: number; yaw: number; pitch: number }

export const SAVE_VERSION = 3;
/** 한 판의 삶(목숨) 수. 마지막 삶이 죽으면 엔딩. */
export const MAX_LIVES = 3;

export type Difficulty = 'easy' | 'normal' | 'hard'; // 'easy' = 가장 쉬운 난이도 (이름은 디자인 확정 전 임시)
export type DeathContext = 'story' | 'tutorial' | 'practice';
/** 대화 상태의 플래그 값과 같은 모양 (sim/dialogue의 Value). 지금은 자리만 마련해 둔다. */
export type FlagValue = string | number | boolean | string[];
export type Flags = Record<string, FlagValue>;

/** 한 삶 안의 저장 지점 */
export interface LifeSnapshot { savedAt: string; player: SavedPlayer; camera: 'first' | 'third' }

export interface LifeRecord {
  no: number; // 1~3
  sealed: boolean;
  sealedReason: string | null;
  /** 죽을 때 "되돌리기"가 허용된 상태였는가. 아니면 저장 지점을 버려 되살릴 수 없게 한다. */
  rewindable: boolean;
  snapshot: LifeSnapshot | null;
  /** 이번 삶에만 남는 기억 (대화의 life 범위) */
  flags: Flags;
}

export interface RunState {
  runId: string;
  origin: string;
  difficulty: Difficulty;
  /** 되돌리기 옵션. 가장 쉬운 난이도에서만 효력이 있다. */
  rewindOption: boolean;
  /** 지금 삶 번호 (1~3) */
  life: number;
  livesLeft: number;
  ended: boolean;
  lives: LifeRecord[];
  /** meta: 주인공의 기억(되감겨도 남음), run: 이번 판 내내 남는 값. 대화 연결은 아직 없음. */
  flags: { meta: Flags; run: Flags };
}

export interface SaveData { version: number; savedAt: string; run: RunState }

export function newRun(opts: { runId?: string; origin?: string; difficulty?: Difficulty; rewindOption?: boolean } = {}): RunState {
  return {
    runId: opts.runId ?? 'run-1',
    origin: opts.origin ?? 'proto',
    difficulty: opts.difficulty ?? 'normal',
    rewindOption: opts.rewindOption ?? false,
    life: 1,
    livesLeft: MAX_LIVES,
    ended: false,
    lives: [newLife(1, null)],
    flags: { meta: {}, run: {} },
  };
}

function newLife(no: number, snapshot: LifeSnapshot | null): LifeRecord {
  return { no, sealed: false, sealedReason: null, rewindable: false, snapshot, flags: {} };
}

export const canRewind = (run: RunState): boolean => run.difficulty === 'easy' && run.rewindOption;

/** 지금 삶에 저장 지점을 쓴다. 잠긴 삶·지난 삶·끝난 판에는 쓸 수 없다(null). */
export function writeSnapshot(run: RunState, snapshot: LifeSnapshot, lifeNo = run.life): RunState | null {
  const rec = run.lives[lifeNo - 1];
  if (!rec || rec.sealed || lifeNo !== run.life || run.ended) return null;
  return { ...run, lives: run.lives.map((l) => (l === rec ? { ...l, snapshot } : l)) };
}

/** 삶의 저장 지점을 읽는다. 잠긴 삶은 거부(null). 되돌리기는 rewindDeath로만 한다. */
export function loadLife(run: RunState, lifeNo = run.life): LifeSnapshot | null {
  const rec = run.lives[lifeNo - 1];
  if (!rec || (rec.sealed && !(canRewind(run) && rec.rewindable))) return null;
  return rec.snapshot;
}

export type DeathOutcome = 'rewind' | 'ending' | 'retry';

/**
 * 죽음 처리. 지금 삶을 잠그고 목숨 −1, 다음 삶을 요람의 날(cradle)에서 연다. 셋째 삶이면 엔딩.
 * 튜토리얼·연습장에서는 아무것도 바뀌지 않는다('retry').
 */
export function sealLife(
  run: RunState,
  cause: string,
  opts: { context?: DeathContext; cradle?: LifeSnapshot | null } = {},
): { run: RunState; outcome: DeathOutcome } {
  if (opts.context === 'tutorial' || opts.context === 'practice') return { run, outcome: 'retry' };
  if (run.ended) return { run, outcome: 'ending' };
  const keep = canRewind(run);
  const lives = run.lives.map((l) => (l.no === run.life
    ? { ...l, sealed: true, sealedReason: cause, rewindable: keep, snapshot: keep ? l.snapshot : null }
    : l));
  const livesLeft = run.livesLeft - 1;
  if (livesLeft <= 0) return { run: { ...run, lives, livesLeft: 0, ended: true }, outcome: 'ending' };
  lives.push(newLife(run.life + 1, opts.cradle ?? null));
  return { run: { ...run, lives, livesLeft, life: run.life + 1 }, outcome: 'rewind' };
}

/** 되돌리기(가장 쉬운 난이도 + 옵션): 마지막 죽음을 없던 일로 한다. 안 되면 null. */
export function rewindDeath(run: RunState): RunState | null {
  if (!canRewind(run)) return null;
  const dead = run.ended ? run.lives[run.life - 1] : run.lives[run.life - 2];
  if (!dead?.sealed || !dead.rewindable) return null;
  const revived = { ...dead, sealed: false, sealedReason: null, rewindable: false };
  return { ...run, life: dead.no, livesLeft: run.livesLeft + 1, ended: false, lives: [...run.lives.slice(0, dead.no - 1), revived] };
}

/**
 * next를 저장하면 stored에서 이미 잠긴 삶이 되살아나는가? (옛 탭·옛 메모리 상태로 덮어쓰기 방지)
 * 되돌리기가 허용된 죽음은 예외다.
 */
export function revives(stored: RunState, next: RunState): boolean {
  if (stored.runId !== next.runId) return false;
  return stored.lives.some((l) => l.sealed && !next.lives[l.no - 1]?.sealed && !(canRewind(stored) && l.rewindable));
}

// ── 직렬화

/** FNV-1a 32비트 */
function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function serialize(run: RunState, savedAt: string): string {
  const body = { savedAt, run };
  return JSON.stringify({ version: SAVE_VERSION, checksum: checksum(JSON.stringify(body)), ...body });
}

/** 더 새 게임이 만든 저장인가 (덮어쓰면 안 된다) */
export function isFutureSave(text: string): boolean {
  try { return Number(JSON.parse(text)?.version) > SAVE_VERSION; } catch { return false; }
}

/** 문자열 → 저장 데이터. 깨졌거나 모르는 형식이면 null. 옛 버전은 한 단계씩 변환한다. */
export function deserialize(text: string | null | undefined): SaveData | null {
  if (!text) return null;
  let raw: any;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!isObj(raw) || typeof raw.version !== 'number') return null;
  if (raw.version > SAVE_VERSION) return null;
  if (raw.version === SAVE_VERSION) {
    if (raw.checksum !== checksum(JSON.stringify({ savedAt: raw.savedAt, run: raw.run }))) return null;
  } else {
    if (raw.version === 1) raw = migrateV1(raw);
    if (raw.version === 2) raw = migrateV2(raw);
    if (raw.version !== SAVE_VERSION) return null;
  }
  const run = readRun(raw.run);
  if (!run) return null;
  return { version: SAVE_VERSION, savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : '', run };
}

/** v1 형식: { version:1, pos:[x,z], facing } — 카메라 설정이 없었다. */
function migrateV1(v1: any): any {
  const pos = Array.isArray(v1.pos) ? v1.pos : [NaN, NaN];
  return {
    version: 2,
    savedAt: v1.savedAt,
    player: { x: pos[0], z: pos[1], yaw: v1.facing ?? 0, pitch: 0 },
    camera: 'third',
  };
}

/** v2 형식: { version:2, savedAt, player, camera } — 첫째 삶의 저장 지점이 된다. */
function migrateV2(v2: any): any {
  const run = newRun();
  run.lives[0].snapshot = { savedAt: v2.savedAt ?? '', player: v2.player, camera: v2.camera };
  return { version: 3, savedAt: v2.savedAt, run };
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

function readFlags(v: unknown): Flags | null {
  if (!isObj(v)) return null;
  const ok = Object.values(v).every((x) => typeof x === 'string' || typeof x === 'boolean'
    || (typeof x === 'number' && Number.isFinite(x)) || (Array.isArray(x) && x.every((s) => typeof s === 'string')));
  return ok ? (v as Flags) : null;
}

/** 저장 지점 검사. 없으면 null, 깨졌으면 undefined. */
function readSnapshot(v: any): LifeSnapshot | null | undefined {
  if (v === null) return null;
  const p = v?.player;
  if (!p || ![p.x, p.z, p.yaw, p.pitch].every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined;
  return {
    savedAt: typeof v.savedAt === 'string' ? v.savedAt : '',
    player: { x: p.x, z: p.z, yaw: p.yaw, pitch: clampPitch(p.pitch) },
    camera: v.camera === 'first' ? 'first' : 'third',
  };
}

/** 판 데이터 검사: 모양뿐 아니라 "삶 번호·목숨·잠금"이 서로 맞아야 한다. */
function readRun(r: any): RunState | null {
  if (!isObj(r) || typeof r.runId !== 'string' || typeof r.origin !== 'string') return null;
  if (!['easy', 'normal', 'hard'].includes(r.difficulty) || typeof r.rewindOption !== 'boolean') return null;
  if (![1, 2, 3].includes(r.life) || !Array.isArray(r.lives) || r.lives.length !== r.life) return null;
  const lives: LifeRecord[] = [];
  for (let i = 0; i < r.lives.length; i++) {
    const l = r.lives[i];
    if (!isObj(l) || l.no !== i + 1 || typeof l.sealed !== 'boolean') return null;
    const snapshot = readSnapshot(l.snapshot);
    const flags = readFlags(l.flags);
    if (snapshot === undefined || !flags) return null;
    lives.push({
      no: l.no, sealed: l.sealed, sealedReason: typeof l.sealedReason === 'string' ? l.sealedReason : null,
      rewindable: l.rewindable === true, snapshot, flags,
    });
  }
  const sealed = lives.filter((l) => l.sealed).length;
  // 지난 삶은 모두 잠겨 있고, 지금 삶은 판이 끝났을 때만 잠겨 있다
  if (lives.slice(0, -1).some((l) => !l.sealed) || lives[r.life - 1].sealed !== r.ended) return null;
  if (r.livesLeft !== MAX_LIVES - sealed || r.ended !== (r.livesLeft === 0)) return null;
  const meta = readFlags(r.flags?.meta), run = readFlags(r.flags?.run);
  if (!meta || !run) return null;
  return {
    runId: r.runId, origin: r.origin, difficulty: r.difficulty, rewindOption: r.rewindOption,
    life: r.life, livesLeft: r.livesLeft, ended: r.ended, lives, flags: { meta, run },
  };
}
