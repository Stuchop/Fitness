/**
 * The vault sits between the repository and the raw storage backend. It owns
 * the optional passcode: when one is set, every data record is stored as
 * AES-GCM ciphertext and can only be read while the app is unlocked.
 *
 * The key lives in memory only. Locking (manually, on idle, or by closing the
 * tab) forgets it. Wrong passcodes are throttled with a growing lock-out.
 */
import { EncryptedValueSchema, MetaRecordSchema, type MetaRecord } from '../domain/validation/records';
import { DATA_STORES, type Backend, type BatchOp, type DataStore } from './backend';
import { DecryptError, KDF_ITERATIONS, decryptValue, deriveKey, encryptValue, fromBase64, newSalt, toBase64 } from './crypto';
import { StorageError } from './errors';

export const MIN_PASSCODE_LENGTH = 6;
export const MAX_PASSCODE_LENGTH = 128;
/** Wrong attempts allowed before lock-outs start. */
export const FREE_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 30_000;
const MAX_LOCKOUT_MS = 15 * 60_000;
const VERIFIER_VALUE = 'personal-fitness-planner:ok';
const VERIFIER_AAD = 'meta:verifier';

const aad = (store: DataStore, key: string) => `${store}:${key}`;

export function validatePasscode(passcode: string): void {
  if (passcode.length < MIN_PASSCODE_LENGTH || passcode.length > MAX_PASSCODE_LENGTH) {
    throw new StorageError('VALIDATION_FAILED', {
      fields: { passcode: [`Use ${MIN_PASSCODE_LENGTH} to ${MAX_PASSCODE_LENGTH} characters`] },
    });
  }
}

export type VaultOptions = { iterations?: number; now?: () => Date };

export class Vault {
  private key: CryptoKey | null = null;
  private readonly iterations: number;
  private readonly now: () => Date;

  constructor(
    private readonly backend: Backend,
    options: VaultOptions = {},
  ) {
    this.iterations = options.iterations ?? KDF_ITERATIONS;
    this.now = options.now ?? (() => new Date());
  }

  // ── Meta ────────────────────────────────────────────────────

  private defaultMeta(): MetaRecord {
    return {
      schemaVersion: 1,
      createdAt: this.now().toISOString(),
      locked: false,
      kdf: null,
      verifier: null,
      lastBackupAt: null,
      failedUnlocks: 0,
      lockoutUntil: null,
    };
  }

  async getMeta(): Promise<MetaRecord> {
    const raw = await this.backend.get('meta', 'meta');
    if (raw === undefined) return this.defaultMeta();
    const parsed = MetaRecordSchema.safeParse(raw);
    if (!parsed.success) throw new StorageError('DAMAGED_DATA', { cause: parsed.error });
    return parsed.data;
  }

  private async putMeta(meta: MetaRecord, extra: BatchOp[] = []): Promise<void> {
    await this.backend.batch([...extra, { type: 'put', store: 'meta', key: 'meta', value: meta }]);
  }

  async recordBackup(): Promise<void> {
    const meta = await this.getMeta();
    await this.putMeta({ ...meta, lastBackupAt: this.now().toISOString() });
  }

  // ── Lock state ──────────────────────────────────────────────

  async hasPasscode(): Promise<boolean> {
    return (await this.getMeta()).locked;
  }

  /** True when a passcode is set and the app hasn't been unlocked. */
  async isLocked(): Promise<boolean> {
    return (await this.hasPasscode()) && this.key === null;
  }

  lock(): void {
    this.key = null;
  }

  private async keyFor(meta: MetaRecord, passcode: string): Promise<CryptoKey> {
    if (!meta.kdf) throw new StorageError('NO_PASSCODE');
    return deriveKey(passcode, fromBase64(meta.kdf.salt), meta.kdf.iterations);
  }

  private async verify(meta: MetaRecord, key: CryptoKey): Promise<boolean> {
    if (!meta.verifier) return false;
    try {
      return (await decryptValue(key, meta.verifier, VERIFIER_AAD)) === VERIFIER_VALUE;
    } catch (err) {
      if (err instanceof DecryptError) return false;
      throw err;
    }
  }

  /**
   * Unlocks with the passcode.
   * @throws StorageError WRONG_PASSCODE | TOO_MANY_ATTEMPTS | NO_PASSCODE
   */
  async unlock(passcode: string): Promise<void> {
    const meta = await this.getMeta();
    if (!meta.locked) throw new StorageError('NO_PASSCODE');
    const now = this.now();
    if (meta.lockoutUntil && new Date(meta.lockoutUntil) > now) throw new StorageError('TOO_MANY_ATTEMPTS');

    const key = await this.keyFor(meta, passcode);
    if (await this.verify(meta, key)) {
      this.key = key;
      if (meta.failedUnlocks > 0 || meta.lockoutUntil) await this.putMeta({ ...meta, failedUnlocks: 0, lockoutUntil: null });
      return;
    }

    const failed = meta.failedUnlocks + 1;
    const over = failed - FREE_ATTEMPTS;
    const lockoutUntil =
      over >= 0 ? new Date(now.getTime() + Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** over)).toISOString() : null;
    await this.putMeta({ ...meta, failedUnlocks: failed, lockoutUntil });
    throw new StorageError(lockoutUntil ? 'TOO_MANY_ATTEMPTS' : 'WRONG_PASSCODE');
  }

  // ── Record access ───────────────────────────────────────────

  private async requireKeyIfLocked(meta: MetaRecord): Promise<CryptoKey | null> {
    if (!meta.locked) return null;
    if (!this.key) throw new StorageError('LOCKED');
    return this.key;
  }

  private async decode(meta: MetaRecord, store: DataStore, key: string, raw: unknown): Promise<unknown> {
    const k = await this.requireKeyIfLocked(meta);
    if (!k) return raw;
    const ev = EncryptedValueSchema.safeParse(raw);
    if (!ev.success) throw new StorageError('DAMAGED_DATA', { cause: ev.error });
    try {
      return await decryptValue(k, ev.data, aad(store, key));
    } catch (err) {
      throw new StorageError('DAMAGED_DATA', { cause: err });
    }
  }

  private async encode(meta: MetaRecord, store: DataStore, key: string, value: unknown): Promise<unknown> {
    const k = await this.requireKeyIfLocked(meta);
    return k ? encryptValue(k, value, aad(store, key)) : value;
  }

  async read(store: DataStore, key: string): Promise<unknown | undefined> {
    const meta = await this.getMeta();
    await this.requireKeyIfLocked(meta);
    const raw = await this.backend.get(store, key);
    return raw === undefined ? undefined : this.decode(meta, store, key, raw);
  }

  /** All records in a store. Records that can't be decrypted are reported, not returned. */
  async readAll(store: DataStore): Promise<{ items: Array<{ key: string; value: unknown }>; damaged: number }> {
    const meta = await this.getMeta();
    await this.requireKeyIfLocked(meta);
    const items: Array<{ key: string; value: unknown }> = [];
    let damaged = 0;
    for (const { key, value } of await this.backend.getAll(store)) {
      try {
        items.push({ key, value: await this.decode(meta, store, key, value) });
      } catch (err) {
        if (err instanceof StorageError && err.code === 'DAMAGED_DATA') damaged++;
        else throw err;
      }
    }
    return { items, damaged };
  }

  /** Applies puts and deletes atomically, encrypting values when a passcode is set. */
  async write(ops: Array<{ type: 'put'; store: DataStore; key: string; value: unknown } | { type: 'delete'; store: DataStore; key: string }>): Promise<void> {
    const meta = await this.getMeta();
    const encoded: BatchOp[] = [];
    for (const op of ops) {
      encoded.push(op.type === 'put' ? { ...op, value: await this.encode(meta, op.store, op.key, op.value) } : op);
    }
    await this.backend.batch(encoded);
  }

  /** Replaces the whole contents of the data stores in one atomic write (used by import). */
  async replaceAll(records: Array<{ store: DataStore; key: string; value: unknown }>): Promise<void> {
    const meta = await this.getMeta();
    const ops: BatchOp[] = DATA_STORES.map((store) => ({ type: 'clear', store }));
    for (const r of records) ops.push({ type: 'put', store: r.store, key: r.key, value: await this.encode(meta, r.store, r.key, r.value) });
    await this.backend.batch(ops);
  }

  /** Deletes every record and the passcode. The app starts fresh afterwards. */
  async eraseEverything(): Promise<void> {
    await this.backend.batch([{ type: 'clear', store: 'meta' }, ...DATA_STORES.map((store) => ({ type: 'clear' as const, store }))]);
    this.key = null;
  }

  // ── Passcode management ─────────────────────────────────────

  private async readAllPlain(meta: MetaRecord): Promise<Array<{ store: DataStore; key: string; value: unknown }>> {
    const out: Array<{ store: DataStore; key: string; value: unknown }> = [];
    for (const store of DATA_STORES) {
      for (const { key, value } of await this.backend.getAll(store)) {
        out.push({ store, key, value: await this.decode(meta, store, key, value) });
      }
    }
    return out;
  }

  private async rekey(meta: MetaRecord, passcode: string | null): Promise<void> {
    const records = await this.readAllPlain(meta);
    let nextMeta: MetaRecord;
    let key: CryptoKey | null = null;
    if (passcode === null) {
      nextMeta = { ...meta, locked: false, kdf: null, verifier: null, failedUnlocks: 0, lockoutUntil: null };
    } else {
      const salt = newSalt();
      key = await deriveKey(passcode, salt, this.iterations);
      nextMeta = {
        ...meta,
        locked: true,
        kdf: { salt: toBase64(salt), iterations: this.iterations },
        verifier: await encryptValue(key, VERIFIER_VALUE, VERIFIER_AAD),
        failedUnlocks: 0,
        lockoutUntil: null,
      };
    }
    const ops: BatchOp[] = [];
    for (const r of records) {
      ops.push({ type: 'put', store: r.store, key: r.key, value: key ? await encryptValue(key, r.value, aad(r.store, r.key)) : r.value });
    }
    ops.push({ type: 'put', store: 'meta', key: 'meta', value: nextMeta });
    await this.backend.batch(ops); // all records and the new meta change together, or not at all
    this.key = key;
  }

  /** Sets a passcode and encrypts everything. @throws PASSCODE_ALREADY_SET | VALIDATION_FAILED */
  async setPasscode(passcode: string): Promise<void> {
    validatePasscode(passcode);
    const meta = await this.getMeta();
    if (meta.locked) throw new StorageError('PASSCODE_ALREADY_SET');
    await this.rekey(meta, passcode);
  }

  /** Changes the passcode after checking the current one. */
  async changePasscode(current: string, next: string): Promise<void> {
    validatePasscode(next);
    await this.unlock(current);
    await this.rekey(await this.getMeta(), next);
  }

  /** Removes the passcode after checking it, and stores everything unencrypted. */
  async removePasscode(current: string): Promise<void> {
    await this.unlock(current);
    await this.rekey(await this.getMeta(), null);
  }

  /** Checks a passcode without changing lock state (used before protected exports). */
  async checkPasscode(passcode: string): Promise<boolean> {
    const meta = await this.getMeta();
    if (!meta.locked) return false;
    return this.verify(meta, await this.keyFor(meta, passcode));
  }
}
