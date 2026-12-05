/**
 * IndexedDB backend (via the small `idb` wrapper). One database per origin,
 * one object store per record type. Schema changes bump DB_VERSION and add an
 * upgrade step below; existing data is never dropped.
 */
import { openDB, type IDBPDatabase } from 'idb';
import { ALL_STORES, type Backend, type BatchOp, type StoreName } from './backend';
import { StorageError } from './errors';

export const DB_NAME = 'personal-fitness-planner';
export const DB_VERSION = 1;

export async function openIdbBackend(): Promise<Backend> {
  let db: IDBPDatabase;
  try {
    db = await openDB(DB_NAME, DB_VERSION, {
      upgrade(database, oldVersion) {
        if (oldVersion < 1) {
          for (const store of ALL_STORES) database.createObjectStore(store);
        }
      },
    });
  } catch (err) {
    throw new StorageError('STORAGE_UNAVAILABLE', { cause: err });
  }

  return {
    async get(store: StoreName, key: string) {
      return db.get(store, key);
    },
    async getAll(store: StoreName) {
      const tx = db.transaction(store, 'readonly');
      const [keys, values] = await Promise.all([tx.store.getAllKeys(), tx.store.getAll()]);
      await tx.done;
      return keys.map((key, i) => ({ key: String(key), value: values[i] }));
    },
    async batch(ops: BatchOp[]) {
      if (ops.length === 0) return;
      const stores = [...new Set(ops.map((o) => o.store))];
      const tx = db.transaction(stores, 'readwrite');
      const requests = ops.map((op) => {
        const s = tx.objectStore(op.store);
        return op.type === 'put' ? s.put(op.value, op.key) : op.type === 'delete' ? s.delete(op.key) : s.clear();
      });
      // If any request fails the whole transaction aborts and nothing is written.
      await Promise.all([...requests, tx.done]);
    },
  };
}

/** Asks the browser not to clear the app's data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch (err) {
    console.warn('Persistent storage request failed', err instanceof Error ? err.name : 'unknown');
    return false;
  }
}
