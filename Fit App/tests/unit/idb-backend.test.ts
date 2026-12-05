// IndexedDB backend against fake-indexeddb (Vitest only; see tests/setup.ts).
import { describe, expect, it } from 'vitest';
import { openIdbBackend } from '@/storage/idb-backend';
import { Repository } from '@/storage/repository';
import { Vault } from '@/storage/vault';
import { validProfile } from '../fixtures';

describe('IndexedDB backend', () => {
  it('stores, reads, deletes and clears in batches', async () => {
    const db = await openIdbBackend();
    await db.batch([
      { type: 'put', store: 'goals', key: 'a', value: { n: 1 } },
      { type: 'put', store: 'goals', key: 'b', value: { n: 2 } },
    ]);
    expect(await db.get('goals', 'a')).toEqual({ n: 1 });
    await db.batch([{ type: 'delete', store: 'goals', key: 'a' }]);
    expect((await db.getAll('goals')).map((r) => r.key)).toEqual(['b']);
    await db.batch([{ type: 'clear', store: 'goals' }]);
    expect(await db.getAll('goals')).toEqual([]);
  });

  it('keeps data across re-opening, encrypted when a passcode is set', async () => {
    const first = new Vault(await openIdbBackend(), { iterations: 100_000 });
    await new Repository(first).saveProfile(validProfile(new Date()));
    await first.setPasscode('correct horse');

    const again = new Vault(await openIdbBackend());
    expect(await again.isLocked()).toBe(true);
    await again.unlock('correct horse');
    expect((await new Repository(again).getProfile())?.heightCm).toBe(175);
  });
});
