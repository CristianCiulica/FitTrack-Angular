import { FoodEntry, NutritionRecord } from '../../core/models/nutrition.model';

type WindowData = { from: string; to: string; records: NutritionRecord[] };

// Only new food entries can be queued. Offline edits and deletes must never
// overwrite a more recent change made on another device.
export class DiaryCache {
  constructor(private readonly uid: string) {}

  private get key() {
    return 'fittrack_diary:' + this.uid;
  }
  private entryKey(id: string) {
    return 'fittrack_diary_pending:' + id + ':' + this.uid;
  }

  save(data: WindowData) {
    if (!this.uid) return;
    try {
      localStorage.setItem(this.key, JSON.stringify(data));
    } catch {
      // A stale cache is worse than a cache miss after a successful server write.
      try {
        localStorage.removeItem(this.key);
      } catch {
        /* Storage is disabled. */
      }
    }
  }

  read(date: string): WindowData | null {
    if (!this.uid) return null;
    try {
      const data = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      return data?.from <= date && date <= data.to && Array.isArray(data.records) ? data : null;
    } catch {
      return null;
    }
  }

  enqueue(row: FoodEntry): boolean {
    if (!this.uid) return false;
    try {
      localStorage.setItem(this.entryKey(row.id), JSON.stringify(row));
      return true;
    } catch {
      return false;
    }
  }

  pending(): FoodEntry[] {
    if (!this.uid) return [];
    const result: FoodEntry[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith('fittrack_diary_pending:') || !key.endsWith(':' + this.uid)) continue;
        try {
          const row = JSON.parse(localStorage.getItem(key) ?? 'null');
          if (row?.kind === 'entry' && row.food?.values && this.entryKey(row.id) === key)
            result.push(row);
        } catch {
          /* Ignore a malformed row, still recover the rest. */
        }
      }
    } catch {
      /* Offline storage is optional. */
    }
    return result;
  }

  acknowledge(row: FoodEntry) {
    try {
      const key = this.entryKey(row.id);
      if (localStorage.getItem(key) === JSON.stringify(row)) localStorage.removeItem(key);
    } catch {
      /* A retry uses the same server-side record id. */
    }
  }
}

export function mergeDiary(records: NutritionRecord[], updates: NutritionRecord[]) {
  const rows = new Map(records.map((row) => [row.id, row]));
  for (const row of updates) rows.set(row.id, row);
  return [...rows.values()];
}
