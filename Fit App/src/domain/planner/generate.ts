/**
 * Rules-based plan generator. Pure and deterministic: the same inputs (and
 * `variant`) always give the same plan.
 *
 * Steps: readiness pre-checks → constraints → eligible exercises → templates
 * per training day → fill slots → dose and progression → fit to session
 * length → schema validation → safety post-check. A plan that fails the
 * post-check is never returned.
 */
import { EXERCISES, type LibraryEntry } from '../exercises';
import {
  assertReadyForGeneration,
  checkPlanAgainstRules,
  deriveConstraints,
  eligibleExercises,
  SafetyError,
  type ReadinessCode,
  type SafetyGoal,
  type SafetyHealth,
  type SafetyProfile,
  type TrainingConstraints,
} from '../safety-rules';
import { PlanOutputSchema, type PlanOutput } from '../validation/plans';
import type { GoalType } from '../validation/enums';
import { doseFor } from './dose';
import { isDeloadWeek, progressionIndex } from './progression';
import { fingerprint, fnv1a } from './rng';
import {
  equipmentFor,
  fallbackExercise,
  loadFor,
  pickForSlot,
  pickRoutine,
  type PlannerEquipment,
  type SelectionContext,
} from './select';
import { DAYS_FOR, GOAL_TITLE, TEMPLATES, type SessionTemplate } from './templates';

export const GENERATOR_VERSION = '2.0.0';

export type PlannerInput = {
  profile: SafetyProfile;
  health: SafetyHealth;
  goal: SafetyGoal & { type: GoalType };
  equipment: PlannerEquipment[];
  durationWeeks: number;
  /** 0 for the default plan; "Shuffle exercises" increments it. */
  variant: number;
  now: Date;
};

export type PlannerResult =
  | { ok: true; plan: PlanOutput; seed: number; inputHash: string }
  | { ok: false; code: ReadinessCode | 'GENERATION_FAILED'; message: string; violations?: string[] };

type Session = PlanOutput['weeks'][number]['sessions'][number];
type Exercise = Session['exercises'][number];

const PROGRESSION_NOTES: Record<GoalType, string> = {
  BUILD_CARDIO: 'Sessions get about 10% longer each normal week. Keep the pace easy enough to talk.',
  BUILD_STRENGTH: 'Add one rep each week up to the top of the range. When every set feels steady, move up to a heavier weight.',
  GAIN_MUSCLE: 'Add one rep each week up to 12. Slow, controlled reps matter more than heavy weights.',
  LOSE_WEIGHT: 'Circuits grow by one rep a week and the cardio finisher gets a little longer. Consistency beats intensity.',
  MOBILITY: 'Holds get a little longer each week. Move gently and never push into pain.',
  GENERAL_FITNESS: 'Strength days add a rep each week and cardio days get a little longer.',
};
const DELOAD_NOTE = ' Every fourth week is an easier recovery week with less work.';
const SAFETY_NOTES =
  'Warm up first and cool down after. Stop if you feel chest pain, dizziness, unusual breathlessness or sharp pain, and seek medical advice if it does not settle.';
export const GENTLE_NOTE = ' This plan is kept gentle because of your health check.';

/** Rough working time for one exercise, in seconds (matches the safety post-check: 4 s per rep). */
const exerciseSeconds = (e: Exercise) => e.sets * ((e.durationSec ?? (e.reps ?? 0) * 4) + e.restSec);
const sessionSeconds = (s: Session) =>
  s.warmup.reduce((t, w) => t + w.durationSec, 0) +
  s.cooldown.reduce((t, c) => t + c.durationSec, 0) +
  s.exercises.reduce((t, e) => t + exerciseSeconds(e), 0);

function routineShape(minutes: number) {
  if (minutes <= 15) return { warm: 1, warmSec: 120, cool: 1, coolSec: 60 };
  if (minutes <= 30) return { warm: 2, warmSec: 120, cool: 2, coolSec: 60 };
  return { warm: 3, warmSec: 120, cool: 2, coolSec: 90 };
}

/**
 * Shrinks a session until it fits `budget` seconds, in this order: drop
 * accessory exercises, reduce sets, shorten timed work, drop exercises
 * (keeping one), shorten the warm-up and cool-down.
 */
function fitToBudget(session: Session, accessory: Set<number>, budget: number): Session {
  const s: Session = structuredClone(session);
  const accessoryIdx = [...accessory].sort((a, b) => b - a);
  let guard = 0;
  while (sessionSeconds(s) > budget && guard++ < 500) {
    const drop = accessoryIdx.shift();
    if (drop !== undefined && s.exercises.length > 1 && drop < s.exercises.length) {
      s.exercises.splice(drop, 1);
      continue;
    }
    const most = s.exercises.reduce((best, e, i) => (e.sets > (s.exercises[best]?.sets ?? 0) ? i : best), 0);
    const target = s.exercises[most];
    if (target && target.sets > 1) {
      target.sets -= 1;
      continue;
    }
    const timed = s.exercises.find((e) => (e.durationSec ?? 0) > 60);
    if (timed && timed.durationSec !== undefined) {
      timed.durationSec = Math.max(60, Math.round((timed.durationSec * 0.85) / 5) * 5);
      continue;
    }
    const rested = s.exercises.find((e) => e.restSec > 30);
    if (rested) {
      rested.restSec = Math.max(30, rested.restSec - 15);
      continue;
    }
    if (s.exercises.length > 1) {
      s.exercises.pop();
      continue;
    }
    if (s.warmup.length > 1) {
      s.warmup.pop();
      continue;
    }
    if (s.cooldown.length > 1) {
      s.cooldown.pop();
      continue;
    }
    const routine = [...s.warmup, ...s.cooldown].find((r) => r.durationSec > 30);
    if (routine) {
      routine.durationSec = Math.max(30, routine.durationSec - 30);
      continue;
    }
    const last = s.exercises[0];
    if (last?.durationSec !== undefined && last.durationSec > 10) {
      last.durationSec = Math.max(10, last.durationSec - 30);
      continue;
    }
    break;
  }
  return s;
}

function buildSession(
  template: SessionTemplate,
  day: number,
  week: number,
  sessionIndex: number,
  base: Omit<SelectionContext, 'week' | 'sessionIndex' | 'style'>,
  totalWeeks: number,
  minutes: number,
): Session {
  const ctx: SelectionContext = { ...base, week, sessionIndex, style: template.style };
  const deload = isDeloadWeek(week, totalWeeks);
  const p = progressionIndex(week, totalWeeks);
  const used = new Set<string>();
  const exercises: Exercise[] = [];
  const accessory = new Set<number>();

  const add = (ex: LibraryEntry, finisher: boolean, isAccessory: boolean) => {
    const kit = equipmentFor(ex, ctx);
    if (kit === null) return;
    const d = doseFor(ex, { style: template.style, level: base.level, constraints: base.constraints, progression: p, deload, week, finisher });
    const item: Exercise = {
      exerciseSlug: ex.slug,
      equipmentRef: kit === 'bodyweight' ? 'bodyweight' : kit.id,
      sets: d.sets,
      ...(d.reps !== undefined ? { reps: d.reps } : { durationSec: d.durationSec ?? 30 }),
      restSec: d.restSec,
      rpe: d.rpe,
      notes: ex.cue,
    };
    if (kit !== 'bodyweight') {
      const load = loadFor(kit, base.level);
      if (load !== undefined) item.loadKg = load;
    }
    if (isAccessory) accessory.add(exercises.length);
    exercises.push(item);
    used.add(ex.slug);
  };

  template.slots.forEach((slot, i) => {
    const ex = pickForSlot(slot, i, used, ctx);
    if (ex) add(ex, slot.finisher === true, slot.priority === 'accessory');
  });
  if (exercises.length === 0) {
    const fb = fallbackExercise(used, ctx);
    if (fb) add(fb, false, false);
  }

  const shape = routineShape(minutes);
  const session: Session = {
    day,
    focus: deload ? `${template.focus} (easier week)`.slice(0, 80) : template.focus,
    warmup: pickRoutine('warmup', shape.warm, ctx).map((w) => ({ exerciseSlug: w.slug, durationSec: shape.warmSec })),
    exercises,
    cooldown: pickRoutine('cooldown', shape.cool, ctx).map((c) => ({ exerciseSlug: c.slug, durationSec: shape.coolSec })),
  };
  return fitToBudget(session, accessory, minutes * 60);
}

/** Canonical string of everything that affects the plan (for the seed and fingerprint). */
function canonicalInputs(input: PlannerInput, constraints: TrainingConstraints): string {
  return JSON.stringify({
    v: GENERATOR_VERSION,
    level: input.profile.fitnessLevel,
    days: input.profile.daysPerWeek,
    minutes: input.profile.sessionMinutes,
    goal: input.goal.type,
    weeks: input.durationWeeks,
    constraints,
    kit: input.equipment.map((e) => [e.id, e.category, e.minLoadKg, e.maxLoadKg]),
    variant: input.variant,
  });
}

/** Generates a plan, or explains why it can't. Never returns a plan that fails the safety post-check. */
export function generatePlan(input: PlannerInput, library: LibraryEntry[] = EXERCISES): PlannerResult {
  try {
    assertReadyForGeneration({ profile: input.profile, health: input.health, goal: input.goal }, input.now);
  } catch (err) {
    if (err instanceof SafetyError) return { ok: false, code: err.code, message: err.message };
    throw err;
  }

  const weeks = Math.max(1, Math.min(16, Math.trunc(input.durationWeeks)));
  const constraints = deriveConstraints(input.profile, input.health);
  const eligible = eligibleExercises(library, input.profile.fitnessLevel, constraints, input.equipment) as LibraryEntry[];
  const canonical = canonicalInputs({ ...input, durationWeeks: weeks }, constraints);
  const seed = fnv1a(canonical);
  const inputHash = fingerprint(canonical);

  const days = DAYS_FOR[Math.max(1, Math.min(7, input.profile.daysPerWeek))] ?? [1, 3, 5];
  const templates = TEMPLATES[input.goal.type];
  const base = { eligible, equipment: input.equipment, level: input.profile.fitnessLevel, constraints, seed };

  const plan: PlanOutput = {
    title: `${weeks}-week ${GOAL_TITLE[input.goal.type]}`,
    weeks: Array.from({ length: weeks }, (_, wi) => ({
      week: wi + 1,
      sessions: days.map((day, si) =>
        buildSession(templates[si % templates.length]!, day, wi + 1, si, base, weeks, input.profile.sessionMinutes),
      ),
    })),
    progressionNotes: PROGRESSION_NOTES[input.goal.type] + (weeks >= 4 ? DELOAD_NOTE : ''),
    safetyNotes: SAFETY_NOTES + (constraints.reducedIntensity ? GENTLE_NOTE : ''),
  };

  const parsed = PlanOutputSchema.safeParse(plan);
  if (!parsed.success) {
    return {
      ok: false,
      code: 'GENERATION_FAILED',
      message: "Sorry, we couldn't build a plan for these settings. Try a different goal or plan length.",
      violations: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  }

  const violations = checkPlanAgainstRules(parsed.data, {
    durationWeeks: weeks,
    fitnessLevel: input.profile.fitnessLevel,
    constraints,
    library,
    equipment: input.equipment,
  });
  if (violations.length > 0) {
    return {
      ok: false,
      code: 'GENERATION_FAILED',
      message: "Sorry, we couldn't build a plan that passes our safety checks for these settings.",
      violations,
    };
  }

  return { ok: true, plan: parsed.data, seed, inputHash };
}

