import { z } from 'zod';
import { NO_CONTROL_CHARS_PATTERN, UuidSchema } from './common';
import { BodyAreaSchema, PlanStatusSchema } from './enums';

export const MAX_PLAN_WEEKS = 16;

// ─────────────────────────────────────────────────────────────
// Request schemas
// ─────────────────────────────────────────────────────────────

/** Request to generate a plan for one of the person's goals. */
export const PlanGenerateRequestSchema = z.strictObject({
  goalId: UuidSchema,
  durationWeeks: z
    .int({ error: 'Must be a whole number' })
    .min(1, { error: 'At least 1 week' })
    .max(MAX_PLAN_WEEKS, { error: `At most ${MAX_PLAN_WEEKS} weeks` }),
});

/** Archive or restore a plan. */
export const PlanUpdateSchema = z.strictObject({ status: PlanStatusSchema });


/** "w<week>-s<session>", e.g. "w3-s2". Weeks 1–16, sessions 1–7. */
export const SessionRefSchema = z
  .string()
  .regex(/^w(?:[1-9]|1[0-6])-s[1-7]$/, { error: 'Invalid session reference' });

/** How a session went. */
export const PlanFeedbackSchema = z
  .strictObject({
    sessionRef: SessionRefSchema,
    difficulty: z
      .int({ error: 'Must be a whole number' })
      .min(1, { error: 'Difficulty is 1–5' })
      .max(5, { error: 'Difficulty is 1–5' }),
    painReported: z.boolean(),
    painArea: BodyAreaSchema.optional(),
  })
  .superRefine((fb, ctx) => {
    if (fb.painReported && fb.painArea === undefined) {
      ctx.addIssue({ code: 'custom', path: ['painArea'], message: 'Tell us where you felt pain' });
    }
    if (!fb.painReported && fb.painArea !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['painArea'], message: 'Only set when pain is reported' });
    }
  });

// ─────────────────────────────────────────────────────────────
// Plan content schema. Every generated plan is validated against this before
// the safety post-check, and stored plans are re-validated whenever they're
// read from the device or imported from a backup.
// ─────────────────────────────────────────────────────────────

const planText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(NO_CONTROL_CHARS_PATTERN, { error: 'Control characters are not allowed' });

/** Must match a slug in the exercise library; membership is checked by the safety rules. */
export const ExerciseSlugSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'Invalid exercise slug' });

/** 'bodyweight' or the ID of one of the person's equipment items (checked by the safety rules). */
export const EquipmentRefSchema = z.union([z.literal('bodyweight'), UuidSchema]);

export const PrescribedExerciseSchema = z
  .strictObject({
    exerciseSlug: ExerciseSlugSchema,
    equipmentRef: EquipmentRefSchema,
    sets: z.int().min(1).max(10),
    reps: z.int().min(1).max(50).optional(),
    durationSec: z.int().min(10).max(3600).optional(),
    loadKg: z.number().min(0).max(500).optional(),
    restSec: z.int().min(0).max(600),
    rpe: z.int().min(1).max(10),
    notes: planText(200).optional(),
  })
  .refine((e) => (e.reps === undefined) !== (e.durationSec === undefined), {
    error: 'Give either reps or durationSec, not both',
    path: ['reps'],
  });

export const WarmupCooldownItemSchema = z.strictObject({
  exerciseSlug: ExerciseSlugSchema,
  durationSec: z.int().min(30).max(1200),
});

export const PlanSessionSchema = z.strictObject({
  day: z.int().min(1).max(7),
  focus: planText(80),
  warmup: z.array(WarmupCooldownItemSchema).max(6),
  exercises: z.array(PrescribedExerciseSchema).min(1).max(15),
  cooldown: z.array(WarmupCooldownItemSchema).max(6),
});

export const PlanWeekSchema = z
  .strictObject({
    week: z.int().min(1).max(MAX_PLAN_WEEKS),
    sessions: z.array(PlanSessionSchema).min(1).max(7),
  })
  .refine((w) => new Set(w.sessions.map((s) => s.day)).size === w.sessions.length, {
    error: 'Each day may appear only once per week',
    path: ['sessions'],
  });

export const PlanOutputSchema = z
  .strictObject({
    title: planText(120),
    weeks: z.array(PlanWeekSchema).min(1).max(MAX_PLAN_WEEKS),
    progressionNotes: planText(1000),
    safetyNotes: planText(1000),
  })
  .refine((p) => p.weeks.every((w, i) => w.week === i + 1), {
    error: 'Weeks must be numbered 1, 2, 3… in order',
    path: ['weeks'],
  });

export type PlanGenerateRequest = z.infer<typeof PlanGenerateRequestSchema>;
export type PlanFeedbackInput = z.infer<typeof PlanFeedbackSchema>;
export type PlanOutput = z.infer<typeof PlanOutputSchema>;
