/**
 * Passcode-based encryption with the browser's built-in Web Crypto API.
 *
 * - Key: PBKDF2-SHA-256 (600,000 iterations by default) from the passcode and
 *   a random 16-byte salt. The key is non-extractable and kept in memory only.
 * - Data: AES-256-GCM with a random 12-byte IV per value. Additional
 *   authenticated data (e.g. "health:me") binds each ciphertext to its record,
 *   so values can't be swapped between records.
 */
import type { EncryptedValue } from '../domain/validation/records';

export const KDF_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export class DecryptError extends Error {
  override name = 'DecryptError';
}

const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('Web Crypto is not available (the app must be served over HTTPS or localhost)');
  return s;
};

export function randomBytes(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

export function newSalt(): Uint8Array {
  return randomBytes(SALT_BYTES);
}

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();

export async function deriveKey(passcode: string, salt: Uint8Array, iterations = KDF_ITERATIONS): Promise<CryptoKey> {
  const material = await subtle().importKey('raw', utf8.encode(passcode.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptValue(key: CryptoKey, value: unknown, aad: string): Promise<EncryptedValue> {
  const iv = randomBytes(IV_BYTES);
  const ct = await subtle().encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: utf8.encode(aad) },
    key,
    utf8.encode(JSON.stringify(value)),
  );
  return { enc: 1, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

/** @throws DecryptError for a wrong key, wrong AAD or tampered data. */
export async function decryptValue(key: CryptoKey, value: EncryptedValue, aad: string): Promise<unknown> {
  let plain: ArrayBuffer;
  try {
    plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: fromBase64(value.iv) as BufferSource, additionalData: utf8.encode(aad) },
      key,
      fromBase64(value.ct) as BufferSource,
    );
  } catch (err) {
    throw new DecryptError('Decryption failed', { cause: err });
  }
  try {
    return JSON.parse(fromUtf8.decode(plain)) as unknown;
  } catch (err) {
    throw new DecryptError('Decrypted data is not valid JSON', { cause: err });
  }
}
