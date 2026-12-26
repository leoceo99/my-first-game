// 저장 칸 하나 읽기·쓰기. 저장소(localStorage 등)는 밖에서 넣어 주므로 테스트할 수 있다.
// - 같은 내용의 백업 1벌을 함께 쓴다. (옛 내용을 백업으로 두면 잠긴 삶이 되살아날 수 있어 "거울 사본"이다)
// - 저장소가 막히면 메모리에 임시 보관한다(새로 고치면 사라진다).
import { deserialize, isFutureSave, revives, serialize, type RunState, type SaveData } from './save';

export interface KeyValueStore { getItem(key: string): string | null; setItem(key: string, value: string): void }

export type SlotRead = { state: 'ok'; data: SaveData } | { state: 'none' } | { state: 'broken' };
export type SlotWrite = 'stored' | 'memory' | 'refused';

export class SaveSlot {
  private memory: string | null = null; // 저장소 쓰기에 실패했을 때만 값이 있다(가장 새 내용)

  /** store: 저장소를 돌려주는 함수. 접근 자체가 막혀 있으면 예외를 던져도 된다. */
  constructor(private readonly store: () => KeyValueStore, private readonly key: string) {}

  private get(key: string): string | null {
    try { return this.store().getItem(key); } catch { return null; }
  }

  read(): SlotRead {
    const found = [this.memory, this.get(this.key), this.get(`${this.key}.bak`)];
    for (const text of found) {
      const data = deserialize(text);
      if (data) return { state: 'ok', data };
    }
    return found.some((t) => !!t) ? { state: 'broken' } : { state: 'none' };
  }

  /** 잠긴 삶을 되살리는 내용이거나, 더 새 게임의 저장이 있으면 쓰지 않는다('refused'). */
  write(run: RunState, savedAt: string): SlotWrite {
    const cur = this.read();
    if (cur.state === 'ok' && revives(cur.data.run, run)) return 'refused';
    const primary = this.get(this.key);
    if (primary && isFutureSave(primary)) return 'refused';
    const text = serialize(run, savedAt);
    try {
      const s = this.store();
      s.setItem(this.key, text);
      this.memory = null;
      try { s.setItem(`${this.key}.bak`, text); } catch { /* 백업만 실패: 본 저장은 성공 */ }
      return 'stored';
    } catch {
      this.memory = text;
      return 'memory';
    }
  }
}
