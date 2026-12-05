import { z } from 'zod';
import { decimal1 } from './common';
import {
  ActivityLevelSchema,
  FitnessLevelSchema,
  SexSchema,
  UnitSystemSchema,
} from './enums';

export const MIN_AGE = 18;
export const MAX_AGE = 100;

/**
 * About-you form.
 *
 * A factory, not a constant, so the age window is computed from the current
 * time (and tests can pin the clock). Only the birth year is collected; the
 * `confirmedAdult` tick covers people whose 18th birthday falls later in the
 * year. It's not stored.
 *
 * Strict: unknown keys are rejected.
 */
export function makeProfileInputSchema(now: Date = new Date()) {
  const year = now.getUTCFullYear();
  return z.strictObject({
    birthYear: z
      .int({ error: 'Birth year must be a whole number' })
      .min(year - MAX_AGE, { error: `Age must be ${MAX_AGE} or under` })
      .max(year - MIN_AGE, { error: `You must be ${MIN_AGE} or over to use this app` }),
    confirmedAdult: z.literal(true, { error: `You must confirm you are ${MIN_AGE} or over` }),
    sex: SexSchema.optional(),
    heightCm: decimal1(100, 250),
    weightKg: decimal1(30, 300),
    fitnessLevel: FitnessLevelSchema,
    activityLevel: ActivityLevelSchema,
    daysPerWeek: z
      .int({ error: 'Must be a whole number' })
      .min(1, { error: 'At least 1 day' })
      .max(7, { error: 'At most 7 days' }),
    sessionMinutes: z
      .int({ error: 'Must be a whole number' })
      .min(10, { error: 'At least 10 minutes' })
      .max(120, { error: 'At most 120 minutes' }),
    units: UnitSystemSchema.default('METRIC'),
  });
}

export type ProfileInput = z.infer<ReturnType<typeof makeProfileInputSchema>>;
