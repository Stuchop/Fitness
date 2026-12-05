import { z } from 'zod';
import { nonEmptyPatch } from './common';
import { GoalStatusSchema, GoalTypeSchema, GoalUnitSchema, type GoalType, type GoalUnit } from './enums';

export const MAX_ACTIVE_GOALS = 5;
export const MAX_GOAL_HORIZON_DAYS = 730;

/** Which target units make sense for each goal type. Empty = no numeric target. */
export const ALLOWED_UNITS: Record<GoalType, readonly GoalUnit[]> = {
  LOSE_WEIGHT: ['KG'], // target body weight
  GAIN_MUSCLE: ['KG'], // target body weight
  BUILD_STRENGTH: ['KG'], // target lift load
  BUILD_CARDIO: ['KM', 'MINUTES'], // distance, or continuous minutes
  MOBILITY: [],
  GENERAL_FITNESS: [],
};

export const UNIT_MAX: Record<GoalUnit, number> = { KG: 500, KM: 250, MINUTES: 600 };

const targetValue = z
  .number({ error: 'Must be a number' })
  .positive({ error: 'Must be greater than 0' })
  .transform((v) => Math.round(v * 10) / 10);

const priority = z
  .int({ error: 'Must be a whole number' })
  .min(1, { error: 'Priority is 1–5' })
  .max(5, { error: 'Priority is 1–5' });

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

/** New goal. Factory so "future date" uses the current clock (and tests can pin it). */
export function makeGoalCreateSchema(now: Date = new Date()) {
  const today = isoDay(now);
  const latest = isoDay(addDays(now, MAX_GOAL_HORIZON_DAYS));

  return z
    .strictObject({
      type: GoalTypeSchema,
      targetValue: targetValue.optional(),
      targetUnit: GoalUnitSchema.optional(),
      targetDate: z.iso.date({ error: 'Use YYYY-MM-DD' }).optional(),
      priority: priority.default(3),
    })
    .superRefine((goal, ctx) => {
      const hasValue = goal.targetValue !== undefined;
      const hasUnit = goal.targetUnit !== undefined;

      if (hasValue !== hasUnit) {
        ctx.addIssue({
          code: 'custom',
          path: [hasValue ? 'targetUnit' : 'targetValue'],
          message: 'Target value and unit must be given together',
        });
      }

      if (goal.targetUnit !== undefined) {
        if (!ALLOWED_UNITS[goal.type].includes(goal.targetUnit)) {
          ctx.addIssue({
            code: 'custom',
            path: ['targetUnit'],
            message: `This unit can't be used for a ${goal.type} goal`,
          });
        } else if (goal.targetValue !== undefined && goal.targetValue > UNIT_MAX[goal.targetUnit]) {
          ctx.addIssue({
            code: 'custom',
            path: ['targetValue'],
            message: `Must be at most ${UNIT_MAX[goal.targetUnit]}`,
          });
        }
      }

      if (goal.targetDate !== undefined) {
        if (goal.targetDate <= today) {
          ctx.addIssue({ code: 'custom', path: ['targetDate'], message: 'Target date must be in the future' });
        } else if (goal.targetDate > latest) {
          ctx.addIssue({ code: 'custom', path: ['targetDate'], message: 'Target date must be within 2 years' });
        }
      }
    });
}

/**
 * Partial goal update. `type` can't be changed (create a new goal).
 * Unit-vs-type compatibility needs the stored goal type, so the repository checks it.
 */
export function makeGoalUpdateSchema(now: Date = new Date()) {
  const today = isoDay(now);
  const latest = isoDay(addDays(now, MAX_GOAL_HORIZON_DAYS));

  return z
    .strictObject({
      targetValue: targetValue.nullable().optional(),
      targetUnit: GoalUnitSchema.nullable().optional(),
      targetDate: z.iso
        .date({ error: 'Use YYYY-MM-DD' })
        .refine((d) => d > today, { error: 'Target date must be in the future' })
        .refine((d) => d <= latest, { error: 'Target date must be within 2 years' })
        .nullable()
        .optional(),
      priority: priority.optional(),
      status: GoalStatusSchema.optional(),
    })
    .refine(nonEmptyPatch, { error: 'Provide at least one field to update' });
}

export type GoalCreateInput = z.infer<ReturnType<typeof makeGoalCreateSchema>>;
export type GoalUpdateInput = z.infer<ReturnType<typeof makeGoalUpdateSchema>>;
