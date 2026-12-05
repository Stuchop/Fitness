/**
 * Errors the storage layer raises. Every `message` is written for the person
 * using the app and never contains their data.
 */
import type { FieldErrors } from '../domain/validation/common';

export type StorageErrorCode =
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'DUPLICATE'
  | 'LIMIT_REACHED'
  | 'LOCKED'
  | 'WRONG_PASSCODE'
  | 'TOO_MANY_ATTEMPTS'
  | 'PASSCODE_ALREADY_SET'
  | 'NO_PASSCODE'
  | 'DAMAGED_DATA'
  | 'IMPORT_INVALID'
  | 'IMPORT_NEEDS_PASSCODE'
  | 'STORAGE_UNAVAILABLE';

const DEFAULT_MESSAGE: Record<StorageErrorCode, string> = {
  VALIDATION_FAILED: 'Some of the information entered is invalid.',
  NOT_FOUND: 'That item no longer exists.',
  DUPLICATE: 'You already have that item.',
  LIMIT_REACHED: "You've reached the limit for this.",
  LOCKED: 'The app is locked. Enter your passcode to continue.',
  WRONG_PASSCODE: 'That passcode is not right.',
  TOO_MANY_ATTEMPTS: 'Too many wrong passcodes. Please wait a moment and try again.',
  PASSCODE_ALREADY_SET: 'A passcode is already set.',
  NO_PASSCODE: 'No passcode is set.',
  DAMAGED_DATA: "Some saved information couldn't be read. It may have been damaged.",
  IMPORT_INVALID: "That file isn't a valid backup from this app.",
  IMPORT_NEEDS_PASSCODE: 'This backup is protected. Enter the passcode it was made with.',
  STORAGE_UNAVAILABLE: "This browser won't let the app save data. Private browsing can cause this.",
};

export class StorageError extends Error {
  override name = 'StorageError';
  readonly code: StorageErrorCode;
  readonly fields?: FieldErrors;

  constructor(code: StorageErrorCode, options: { message?: string; fields?: FieldErrors; cause?: unknown } = {}) {
    super(options.message ?? DEFAULT_MESSAGE[code], { cause: options.cause });
    this.code = code;
    this.fields = options.fields;
  }
}

export const isStorageError = (err: unknown): err is StorageError => err instanceof StorageError;
