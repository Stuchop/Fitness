import { z } from 'zod';
import { BodyAreaSchema, HealthConditionSchema, InjurySeveritySchema } from './enums';

/**
 * Version of the health-data consent text shown to the user. Bump it whenever
 * the wording changes; older versions are rejected so users must re-consent.
 */
export const CURRENT_HEALTH_CONSENT_VERSION = '2026-11-28';

/** PAR-Q+ style general screening. Every answer is required. */
export const ScreeningSchema = z.strictObject({
  heartConditionOrHighBloodPressure: z.boolean(),
  chestPain: z.boolean(),
  dizzinessOrFainting: z.boolean(),
  otherChronicCondition: z.boolean(),
  prescribedMedication: z.boolean(),
  boneJointOrSoftTissueProblem: z.boolean(),
  medicallySupervisedOnly: z.boolean(),
});

export const InjurySchema = z.strictObject({
  area: BodyAreaSchema,
  severity: InjurySeveritySchema,
});

/**
 * Health-check form. No free text anywhere: everything is a coded value.
 * Whether a "yes" answer blocks plan generation is a safety rule, not a
 * validation rule.
 */
export const HealthInputSchema = z.strictObject({
  screening: ScreeningSchema,
  conditions: z
    .array(HealthConditionSchema)
    .max(HealthConditionSchema.options.length)
    .refine((list) => new Set(list).size === list.length, { error: 'Conditions must not repeat' })
    .default([]),
  injuries: z
    .array(InjurySchema)
    .max(BodyAreaSchema.options.length)
    .refine((list) => new Set(list.map((i) => i.area)).size === list.length, {
      error: 'Only one injury entry per body area',
    })
    .default([]),
  clinicianClearance: z.boolean(),
  consent: z.strictObject({
    accepted: z.literal(true, { error: 'Consent is required to store health information' }),
    version: z.literal(CURRENT_HEALTH_CONSENT_VERSION, {
      error: 'Please review and accept the latest consent',
    }),
  }),
});

export type HealthInput = z.infer<typeof HealthInputSchema>;
export type Screening = z.infer<typeof ScreeningSchema>;
