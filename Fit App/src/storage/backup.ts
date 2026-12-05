/**
 * Backup files: export everything to one JSON file and import it on another
 * device. Imports are treated as untrusted input: size-capped, parsed safely,
 * strictly validated (unknown fields rejected), cross-checked, and summarised
 * before anything is replaced. Protected backups are AES-GCM encrypted with
 * a key derived from a passcode and a fresh salt.
 */
import { z } from 'zod';
import {
  EncryptedValueSchema,
  EquipmentRecordSchema,
  FeedbackRecordSchema,
  GoalRecordSchema,
  HealthRecordSchema,
  PlanRecordSchema,
  ProfileRecordSchema,
  TimestampSchema,
} from '../domain/validation';
import type { DataStore } from './backend';
import { DecryptError, KDF_ITERATIONS, decryptValue, deriveKey, encryptValue, fromBase64, newSalt, toBase64 } from './crypto';
import { StorageError } from './errors';
import type { Repository } from './repository';
import { validatePasscode, type Vault } from './vault';

export const BACKUP_FORMAT = 'personal-fitness-planner-backup';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const PAYLOAD_AAD = `${BACKUP_FORMAT}:v${BACKUP_VERSION}`;

export const BackupDataSchema = z
  .strictObject({
    profile: ProfileRecordSchema.nullable(),
    health: HealthRecordSchema.nullable(),
    goals: z.array(GoalRecordSchema).max(500),
    equipment: z.array(EquipmentRecordSchema).max(50),
    plans: z.array(PlanRecordSchema).max(200),
    feedback: z.array(FeedbackRecordSchema).max(5000),
  })
  .superRefine((d, ctx) => {
    const unique = (ids: string[], path: string) => {
      if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', path: [path], message: 'Duplicate IDs' });
    };
    unique(d.goals.map((g) => g.id), 'goals');
    unique(d.equipment.map((e) => e.id), 'equipment');
    unique(d.plans.map((p) => p.id), 'plans');
    unique(d.feedback.map((f) => f.id), 'feedback');
    const goalIds = new Set(d.goals.map((g) => g.id));
    const planIds = new Set(d.plans.map((p) => p.id));
    if (d.plans.some((p) => p.goalId !== null && !goalIds.has(p.goalId))) {
      ctx.addIssue({ code: 'custom', path: ['plans'], message: 'Plan refers to a missing goal' });
    }
    if (d.feedback.some((f) => !planIds.has(f.planId))) {
      ctx.addIssue({ code: 'custom', path: ['feedback'], message: 'Feedback refers to a missing plan' });
    }
  });

export type BackupData = z.infer<typeof BackupDataSchema>;

const envelopeBase = {
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: TimestampSchema,
};

const PlainEnvelopeSchema = z.strictObject({ ...envelopeBase, encrypted: z.literal(false), data: z.unknown() });
const EncryptedEnvelopeSchema = z.strictObject({
  ...envelopeBase,
  encrypted: z.literal(true),
  kdf: z.strictObject({ salt: z.base64(), iterations: z.int().min(100_000).max(10_000_000) }),
  payload: EncryptedValueSchema,
});
const EnvelopeSchema = z.discriminatedUnion('encrypted', [PlainEnvelopeSchema, EncryptedEnvelopeSchema]);

export type BackupSummary = {
  exportedAt: string;
  encrypted: boolean;
  hasProfile: boolean;
  hasHealth: boolean;
  goals: number;
  equipment: number;
  plans: number;
  feedback: number;
};

/** Everything the person has, as validated records. */
export async function collectBackupData(repo: Repository): Promise<BackupData> {
  const [profile, health, goals, equipment, plans, feedback] = await Promise.all([
    repo.getProfile(),
    repo.getHealth(),
    repo.listGoals(),
    repo.listEquipment(),
    repo.listPlans(),
    repo.listFeedback(),
  ]);
  return BackupDataSchema.parse({ profile, health, goals, equipment, plans, feedback });
}

/**
 * Builds the backup file contents. With a passcode the data is encrypted.
 * Records the backup time so the app can remind people when one is due.
 */
export async function exportBackup(
  repo: Repository,
  vault: Vault,
  opts: { passcode?: string; now?: Date; iterations?: number } = {},
): Promise<string> {
  const data = await collectBackupData(repo);
  const exportedAt = (opts.now ?? new Date()).toISOString();
  let file: unknown;
  if (opts.passcode !== undefined) {
    validatePasscode(opts.passcode);
    const salt = newSalt();
    const iterations = opts.iterations ?? KDF_ITERATIONS;
    const key = await deriveKey(opts.passcode, salt, iterations);
    file = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt,
      encrypted: true,
      kdf: { salt: toBase64(salt), iterations },
      payload: await encryptValue(key, data, PAYLOAD_AAD),
    };
  } else {
    file = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, encrypted: false, data };
  }
  await vault.recordBackup();
  return JSON.stringify(file, null, 2);
}

/**
 * Reads and checks a backup file without changing anything.
 * @throws StorageError IMPORT_INVALID | IMPORT_NEEDS_PASSCODE | WRONG_PASSCODE
 */
export async function readBackup(text: string, passcode?: string): Promise<{ data: BackupData; summary: BackupSummary }> {
  if (new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES) {
    throw new StorageError('IMPORT_INVALID', { message: 'That file is too large to be a backup from this app.' });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new StorageError('IMPORT_INVALID', { cause: err });
  }
  const envelope = EnvelopeSchema.safeParse(json);
  if (!envelope.success) throw new StorageError('IMPORT_INVALID', { cause: envelope.error });

  let raw: unknown;
  if (envelope.data.encrypted) {
    if (!passcode) throw new StorageError('IMPORT_NEEDS_PASSCODE');
    const key = await deriveKey(passcode, fromBase64(envelope.data.kdf.salt), envelope.data.kdf.iterations);
    try {
      raw = await decryptValue(key, envelope.data.payload, PAYLOAD_AAD);
    } catch (err) {
      if (err instanceof DecryptError) throw new StorageError('WRONG_PASSCODE', { cause: err });
      throw err;
    }
  } else {
    raw = envelope.data.data;
  }

  const data = BackupDataSchema.safeParse(raw);
  if (!data.success) throw new StorageError('IMPORT_INVALID', { cause: data.error });

  return {
    data: data.data,
    summary: {
      exportedAt: envelope.data.exportedAt,
      encrypted: envelope.data.encrypted,
      hasProfile: data.data.profile !== null,
      hasHealth: data.data.health !== null,
      goals: data.data.goals.length,
      equipment: data.data.equipment.length,
      plans: data.data.plans.length,
      feedback: data.data.feedback.length,
    },
  };
}

/** Replaces everything on this device with the backup's contents, in one atomic write. */
export async function restoreBackup(vault: Vault, data: BackupData): Promise<void> {
  const parsed = BackupDataSchema.parse(data);
  const records: Array<{ store: DataStore; key: string; value: unknown }> = [];
  if (parsed.profile) records.push({ store: 'profile', key: 'me', value: parsed.profile });
  if (parsed.health) records.push({ store: 'health', key: 'me', value: parsed.health });
  for (const g of parsed.goals) records.push({ store: 'goals', key: g.id, value: g });
  for (const e of parsed.equipment) records.push({ store: 'equipment', key: e.id, value: e });
  for (const p of parsed.plans) records.push({ store: 'plans', key: p.id, value: p });
  for (const f of parsed.feedback) records.push({ store: 'feedback', key: f.id, value: f });
  await vault.replaceAll(records);
}
