/**
 * Schemas for records as stored on the device and in backup files.
 * Every record is validated on write, on read and on import, so damaged or
 * tampered data is never shown or used.
 */
import { z } from 'zod';
import { CATALOG_SLUGS } from '../catalog';
import { NO_CONTROL_CHARS_PATTERN, SAFE_NAME_PATTERN, TimestampSchema, UuidSchema } from './common';
import {
  ActivityLevelSchema,
  BodyAreaSchema,
  EquipmentCategorySchema,
  EquipmentLocationSchema,
  FitnessLevelSchema,
  GoalStatusSchema,
  GoalTypeSchema,
  GoalUnitSchema,
  HealthConditionSchema,
  PlanStatusSchema,
  SexSchema,
  UnitSystemSchema,
} from './enums';
import { InjurySchema, ScreeningSchema } from './health';
import { PlanOutputSchema, SessionRefSchema } from './plans';

export const ProfileRecordSchema = z.strictObject({
  birthYear: z.int().min(1900).max(2100),
  sex: SexSchema.nullable(),
  heightCm: z.number().min(100).max(250),
  weightKg: z.number().min(30).max(300),
  fitnessLevel: FitnessLevelSchema,
  activityLevel: ActivityLevelSchema,
  daysPerWeek: z.int().min(1).max(7),
  sessionMinutes: z.int().min(10).max(120),
  units: UnitSystemSchema,
  updatedAt: TimestampSchema,
});

export const HealthRecordSchema = z.strictObject({
  screening: ScreeningSchema,
  conditions: z.array(HealthConditionSchema).max(HealthConditionSchema.options.length),
  injuries: z.array(InjurySchema).max(BodyAreaSchema.options.length),
  clinicianClearance: z.boolean(),
  consentVersion: z.string().max(20),
  consentAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const GoalRecordSchema = z.strictObject({
  id: UuidSchema,
  type: GoalTypeSchema,
  targetValue: z.number().positive().max(1000).nullable(),
  targetUnit: GoalUnitSchema.nullable(),
  targetDate: z.iso.date().nullable(),
  priority: z.int().min(1).max(5),
  status: GoalStatusSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

const equipmentShared = {
  id: UuidSchema,
  quantity: z.int().min(1).max(20),
  location: EquipmentLocationSchema,
  minLoadKg: z.number().min(0).max(500).nullable(),
  maxLoadKg: z.number().min(0).max(500).nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
};

export const EquipmentRecordSchema = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('catalog'), catalogSlug: z.enum(CATALOG_SLUGS), ...equipmentShared }),
  z.strictObject({
    source: z.literal('custom'),
    customName: z.string().min(2).max(60).regex(SAFE_NAME_PATTERN),
    customCategory: EquipmentCategorySchema,
    ...equipmentShared,
  }),
]);

export const PlanRecordSchema = z.strictObject({
  id: UuidSchema,
  goalId: UuidSchema.nullable(),
  title: z.string().min(1).max(120).regex(NO_CONTROL_CHARS_PATTERN),
  durationWeeks: z.int().min(1).max(16),
  content: PlanOutputSchema,
  status: PlanStatusSchema,
  generatorVersion: z.string().max(20),
  seed: z.int().min(0).max(0xffffffff),
  inputHash: z.string().regex(/^[0-9a-f]{8,64}$/),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const FeedbackRecordSchema = z
  .strictObject({
    id: UuidSchema,
    planId: UuidSchema,
    sessionRef: SessionRefSchema,
    difficulty: z.int().min(1).max(5),
    painReported: z.boolean(),
    painArea: BodyAreaSchema.nullable(),
    createdAt: TimestampSchema,
  })
  .refine((f) => f.painReported === (f.painArea !== null), { error: 'Pain area must match pain reported' });

/** AES-GCM ciphertext as stored when the app is locked with a passcode. */
export const EncryptedValueSchema = z.strictObject({
  enc: z.literal(1),
  iv: z.base64(),
  ct: z.base64(),
});

export const MetaRecordSchema = z.strictObject({
  schemaVersion: z.literal(1),
  createdAt: TimestampSchema,
  locked: z.boolean(),
  kdf: z.strictObject({ salt: z.base64(), iterations: z.int().min(100_000).max(10_000_000) }).nullable(),
  verifier: EncryptedValueSchema.nullable(),
  lastBackupAt: TimestampSchema.nullable(),
  failedUnlocks: z.int().min(0),
  lockoutUntil: TimestampSchema.nullable(),
});

export type ProfileRecord = z.infer<typeof ProfileRecordSchema>;
export type HealthRecord = z.infer<typeof HealthRecordSchema>;
export type GoalRecord = z.infer<typeof GoalRecordSchema>;
export type EquipmentRecord = z.infer<typeof EquipmentRecordSchema>;
export type PlanRecord = z.infer<typeof PlanRecordSchema>;
export type FeedbackRecord = z.infer<typeof FeedbackRecordSchema>;
export type EncryptedValue = z.infer<typeof EncryptedValueSchema>;
export type MetaRecord = z.infer<typeof MetaRecordSchema>;
