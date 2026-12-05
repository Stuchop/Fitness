/**
 * Minimal key-value storage interface. The app uses IndexedDB (idb-backend.ts);
 * tests use the in-memory implementation below. `batch` must be atomic: either
 * every operation is applied or none is.
 */

export const DATA_STORES = ['profile', 'health', 'goals', 'equipment', 'plans', 'feedback'] as const;
export const ALL_STORES = ['meta', ...DATA_STORES] as const;

export type DataStore = (typeof DATA_STORES)[number];
export type StoreName = (typeof ALL_STORES)[number];

export type BatchOp =
  | { type: 'put'; store: StoreName; key: string; value: unknown }
  | { type: 'delete'; store: StoreName; key: string }
  | { type: 'clear'; store: StoreName };

export interface Backend {
  get(store: StoreName, key: string): Promise<unknown | undefined>;
  getAll(store: StoreName): Promise<Array<{ key: string; value: unknown }>>;
  batch(ops: BatchOp[]): Promise<void>;
}

/** In-memory backend for tests. Values are deep-copied in and out, like IndexedDB's structured clone. */
export class MemoryBackend implements Backend {
  private stores = new Map<StoreName, Map<string, unknown>>(ALL_STORES.map((s) => [s, new Map()]));

  private store(name: StoreName): Map<string, unknown> {
    const s = this.stores.get(name);
    if (!s) throw new Error(`Unknown store ${name}`);
    return s;
  }

  async get(store: StoreName, key: string): Promise<unknown | undefined> {
    const v = this.store(store).get(key);
    return v === undefined ? undefined : structuredClone(v);
  }

  async getAll(store: StoreName): Promise<Array<{ key: string; value: unknown }>> {
    return [...this.store(store).entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => ({ key, value: structuredClone(value) }));
  }

  async batch(ops: BatchOp[]): Promise<void> {
    // Apply to copies first so a failure leaves nothing half-written.
    const next = new Map([...this.stores].map(([k, v]) => [k, new Map(v)]));
    for (const op of ops) {
      const s = next.get(op.store);
      if (!s) throw new Error(`Unknown store ${op.store}`);
      if (op.type === 'put') s.set(op.key, structuredClone(op.value));
      else if (op.type === 'delete') s.delete(op.key);
      else s.clear();
    }
    this.stores = next;
  }

  /** Test helper: write a raw value, bypassing validation and encryption. */
  rawPut(store: StoreName, key: string, value: unknown) {
    this.store(store).set(key, value);
  }
}
