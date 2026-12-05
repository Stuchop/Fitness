import { z } from 'zod';

/** Any RFC 9562 UUID (records use crypto.randomUUID()). */
export const UuidSchema = z.uuid({ error: 'Must be a valid ID' });

/** ISO-8601 timestamp as stored in records. */
export const TimestampSchema = z.iso.datetime({ error: 'Invalid timestamp' });

/** Letters (any language), digits, space and . , ' ( ) - only. No newlines, tags or control chars. */
export const SAFE_NAME_PATTERN = /^[\p{L}\p{N} .,'()-]+$/u;

/** Rejects ASCII/Unicode control characters (includes newlines and tabs). */
export const NO_CONTROL_CHARS_PATTERN = /^[^\p{Cc}]*$/u;

/**
 * Number with one decimal place, rounded after range checks.
 * Ranges are inclusive.
 */
export function decimal1(min: number, max: number) {
  return z
    .number({ error: 'Must be a number' })
    .min(min, { error: `Must be at least ${min}` })
    .max(max, { error: `Must be at most ${max}` })
    .transform((v) => Math.round(v * 10) / 10);
}

export type FieldErrors = Record<string, string[]>;

/**
 * Turns a ZodError into `{ "path.to.field": ["message", ...] }` for showing
 * under form fields. Messages come from our schemas only, never echoed input.
 */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const fields: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_root';
    (fields[key] ??= []).push(issue.message);
  }
  return fields;
}

/** True if an object has at least one defined value (used for partial updates). */
export const nonEmptyPatch = (value: Record<string, unknown>) =>
  Object.values(value).some((v) => v !== undefined);
