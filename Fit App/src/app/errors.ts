/**
 * Turns any error into a message safe to show. Storage errors already carry
 * friendly messages; anything else is logged (name and message only, never
 * the person's data) and replaced with a generic message.
 */
import { isStorageError } from '../storage/errors';

export function describeError(err: unknown, context: string): string {
  if (isStorageError(err)) return err.message;
  console.error(`${context} failed`, err instanceof Error ? `${err.name}: ${err.message}` : 'unknown error');
  return 'Something went wrong. Please try again.';
}

/** Field-level messages from a validation error, keyed by field path. */
export function fieldErrors(err: unknown): Record<string, string[]> {
  return isStorageError(err) && err.fields ? err.fields : {};
}
