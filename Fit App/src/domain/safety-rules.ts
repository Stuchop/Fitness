/**
 * Deterministic safety rules. Pure functions with no I/O, so they're unit-tested
 * directly.
 *
 * - `assertReadyForGeneration` / `checkReadiness` run before any plan is made.
 * - `deriveConstraints` turns profile + health into hard training limits that
 *   the planner works within AND that are enforced on its output.
 * - `checkPlanAgainstRules` is the post-check: the planner proposes, this decides.
 *
 * These rules are conservative guard rails, not medical advice.
 */
import { CURRENT_HEALTH_CONSENT_VERSION, type PlanOutput } from './validation';

export type ReadinessCode = 'ONBOARDING_INCOMPLETE' | 'SAFETY_BLOCKED';

/** Why a plan can't be made. `message` is written for the person, never contains their data. */
export class SafetyError extends Error {
  override name = 'SafetyError';
  constructor(
    readonly code: ReadinessCode,
    message: string,
  ) {
    super(message);
  }
}

const INCOMPLETE_MESSAGE = 'Please finish “About you” and the health check first.';

// ─────────────────────────────────────────────────────────────
// Input shapes (plain values, so this module stays pure and easy to test)
// ─────────────────────────────────────────────────────────────

export type FitnessLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type EquipmentCategory = 'FREE_WEIGHTS' | 'MACHINE' | 'CARDIO' | 'BANDS' | 'BODYWEIGHT_AID' | 'OTHER';
export type BodyArea =
  | 'NECK' | 'SHOULDER' | 'ELBOW' | 'WRIST' | 'UPPER_BACK' | 'LOWER_BACK'
  | 'CHEST' | 'ABDOMEN' | 'HIP' | 'KNEE' | 'ANKLE';

export type SafetyProfile = {
  birthYear: number;
  heightCm: number;
  weightKg: number;
  fitnessLevel: FitnessLevel;
  daysPerWeek: number;
  sessionMinutes: number;
};

export type SafetyHealth = {
  screening: Record<string, boolean>;
  conditions: string[];
  injuries: { area: BodyArea; severity: 'MILD' | 'MODERATE' | 'SEVERE' }[];
  clinicianClearance: boolean;
  consentVersion: string;
};

export type SafetyGoal = {
  type: string;
  targetValue: number | null;
  targetUnit: string | null;
  targetDate: Date | null;
};

export type LibraryExercise = {
  slug: string;
  equipmentCategories: EquipmentCategory[];
  contraindicatedAreas: BodyArea[];
  minFitnessLevel: FitnessLevel;
};

export type OwnedEquipment = {
  id: string;
  category: EquipmentCategory;
  minLoadKg: number | null;
  maxLoadKg: number | null;
};

export type TrainingConstraints = {
  maxRpe: number;
  maxSetsPerExercise: number;
  maxSessionsPerWeek: number;
  maxSessionMinutes: number;
  excludedAreas: BodyArea[];
  reducedIntensity: boolean;
};

// ─────────────────────────────────────────────────────────────
// Thresholds
// ─────────────────────────────────────────────────────────────

export const MIN_AGE = 18;
export const MIN_TARGET_BMI = 18.5;
/** Max planned weight loss per week, as a fraction of current body weight. */
export const MAX_WEEKLY_LOSS_FRACTION = 0.01;
/** Session-length tolerance when checking estimated session durations. */
export const SESSION_TIME_TOLERANCE = 1.2;

const LEVEL_ORDER: Record<FitnessLevel, number> = { BEGINNER: 0, INTERMEDIATE: 1, ADVANCED: 2 };
const LEVEL_LIMITS: Record<FitnessLevel, { maxRpe: number; maxSets: number }> = {
  BEGINNER: { maxRpe: 7, maxSets: 4 },
  INTERMEDIATE: { maxRpe: 8, maxSets: 5 },
  ADVANCED: { maxRpe: 9, maxSets: 6 },
};
/** Conditions where we always reduce intensity, even with clinician clearance. */
const INTENSITY_LIMITING_CONDITIONS = new Set(['HEART_DISEASE', 'HYPERTENSION', 'COPD', 'PREGNANT', 'POSTNATAL', 'OSTEOPOROSIS']);
const REDUCED = { maxRpe: 6, maxSets: 3 };

/** Text that suggests diet, supplement or medication advice, which is out of scope for v1. */
const OUT_OF_SCOPE_ADVICE = /\b(calori\w*|diet\w*|fasting|supplement\w*|medication\w*|dosage|steroid\w*|creatine|protein shake)\b/i;

const blocked = (message: string) => new SafetyError('SAFETY_BLOCKED', message);

export function ageFromBirthYear(birthYear: number, now: Date): number {
  return now.getUTCFullYear() - birthYear;
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

// ─────────────────────────────────────────────────────────────
// Pre-checks
// ─────────────────────────────────────────────────────────────

/**
 * Throws when the person isn't ready for a plan or the goal is unsafe.
 * @throws SafetyError ONBOARDING_INCOMPLETE | SAFETY_BLOCKED
 */
export function assertReadyForGeneration(
  input: { profile: SafetyProfile | null; health: SafetyHealth | null; goal: SafetyGoal },
  now: Date,
): void {
  const { profile, health, goal } = input;
  if (!profile || !health) throw new SafetyError('ONBOARDING_INCOMPLETE', INCOMPLETE_MESSAGE);
  if (health.consentVersion !== CURRENT_HEALTH_CONSENT_VERSION) {
    throw new SafetyError('ONBOARDING_INCOMPLETE', 'Please review and accept the latest health-data consent.');
  }

  if (ageFromBirthYear(profile.birthYear, now) < MIN_AGE) {
    throw blocked(`Plans are only available to people aged ${MIN_AGE} or over.`);
  }

  if (health.screening.medicallySupervisedOnly) {
    throw blocked("You told us a doctor recommends only medically supervised exercise, so we can't generate a plan.");
  }

  const anyRisk = Object.values(health.screening).some(Boolean);
  if (anyRisk && !health.clinicianClearance) {
    throw blocked('Your health check flagged a possible risk. Please get clearance from a doctor or clinician first.');
  }

  if (goal.type === 'LOSE_WEIGHT' && goal.targetUnit === 'KG' && goal.targetValue !== null) {
    if (bmi(goal.targetValue, profile.heightCm) < MIN_TARGET_BMI) {
      throw blocked('That target weight is below a healthy range for your height. Please choose a higher target.');
    }
    if (goal.targetDate) {
      const weeks = (goal.targetDate.getTime() - now.getTime()) / (7 * 86_400_000);
      const lossKg = profile.weightKg - goal.targetValue;
      if (weeks > 0 && lossKg > 0 && lossKg / weeks > profile.weightKg * MAX_WEEKLY_LOSS_FRACTION) {
        throw blocked('That target date would need you to lose weight too quickly. Please choose a later date.');
      }
    }
  }
}

/** Non-throwing form of `assertReadyForGeneration` for the UI. */
export function checkReadiness(
  input: Parameters<typeof assertReadyForGeneration>[0],
  now: Date,
): { ok: true } | { ok: false; code: ReadinessCode; message: string } {
  try {
    assertReadyForGeneration(input, now);
    return { ok: true };
  } catch (err) {
    if (err instanceof SafetyError) return { ok: false, code: err.code, message: err.message };
    throw err;
  }
}

/** Hard limits for this person, used by the planner and enforced on its output. */
export function deriveConstraints(profile: SafetyProfile, health: SafetyHealth): TrainingConstraints {
  const anyRisk = Object.values(health.screening).some(Boolean);
  const limitingCondition = health.conditions.some((c) => INTENSITY_LIMITING_CONDITIONS.has(c));
  const reducedIntensity = anyRisk || limitingCondition;
  const level = LEVEL_LIMITS[profile.fitnessLevel];

  return {
    maxRpe: reducedIntensity ? Math.min(level.maxRpe, REDUCED.maxRpe) : level.maxRpe,
    maxSetsPerExercise: reducedIntensity ? Math.min(level.maxSets, REDUCED.maxSets) : level.maxSets,
    maxSessionsPerWeek: profile.daysPerWeek,
    maxSessionMinutes: profile.sessionMinutes,
    excludedAreas: [...new Set(health.injuries.map((i) => i.area))],
    reducedIntensity,
  };
}

/** Exercises this user may be given: right level, no contraindicated areas, equipment available. */
export function eligibleExercises(
  library: LibraryExercise[],
  fitnessLevel: FitnessLevel,
  constraints: TrainingConstraints,
  equipment: OwnedEquipment[],
): LibraryExercise[] {
  const owned = new Set(equipment.map((e) => e.category));
  return library.filter(
    (ex) =>
      LEVEL_ORDER[ex.minFitnessLevel] <= LEVEL_ORDER[fitnessLevel] &&
      !ex.contraindicatedAreas.some((a) => constraints.excludedAreas.includes(a)) &&
      (ex.equipmentCategories.length === 0 || ex.equipmentCategories.some((c) => owned.has(c))),
  );
}

// ─────────────────────────────────────────────────────────────
// Post-check
// ─────────────────────────────────────────────────────────────

/** Rough working time for one prescribed exercise, in seconds (4 s per rep). */
function estimateExerciseSeconds(e: PlanOutput['weeks'][number]['sessions'][number]['exercises'][number]): number {
  const work = e.durationSec ?? (e.reps ?? 0) * 4;
  return e.sets * (work + e.restSec);
}

/**
 * Checks a schema-valid plan against the user's real constraints.
 * @returns a list of human-readable violations (empty = safe to save). Never contains user data.
 */
export function checkPlanAgainstRules(
  plan: PlanOutput,
  ctx: {
    durationWeeks: number;
    fitnessLevel: FitnessLevel;
    constraints: TrainingConstraints;
    library: LibraryExercise[];
    equipment: OwnedEquipment[];
  },
): string[] {
  const violations: string[] = [];
  const library = new Map(ctx.library.map((e) => [e.slug, e]));
  const equipment = new Map(ctx.equipment.map((e) => [e.id, e]));
  const { constraints } = ctx;

  if (plan.weeks.length !== ctx.durationWeeks) {
    violations.push(`Plan has ${plan.weeks.length} weeks; ${ctx.durationWeeks} were requested`);
  }

  const texts = [plan.title, plan.progressionNotes, plan.safetyNotes];

  const checkSlug = (slug: string, where: string): LibraryExercise | undefined => {
    const ex = library.get(slug);
    if (!ex) {
      violations.push(`${where}: unknown exercise "${slug}"`);
      return undefined;
    }
    if (LEVEL_ORDER[ex.minFitnessLevel] > LEVEL_ORDER[ctx.fitnessLevel]) {
      violations.push(`${where}: "${slug}" is above the user's fitness level`);
    }
    if (ex.contraindicatedAreas.some((a) => constraints.excludedAreas.includes(a))) {
      violations.push(`${where}: "${slug}" loads an injured area`);
    }
    return ex;
  };

  for (const week of plan.weeks) {
    if (week.sessions.length > constraints.maxSessionsPerWeek) {
      violations.push(`Week ${week.week}: ${week.sessions.length} sessions exceeds ${constraints.maxSessionsPerWeek}`);
    }
    week.sessions.forEach((session, si) => {
      const where = `w${week.week}-s${si + 1}`;
      texts.push(session.focus);
      let seconds = 0;

      for (const item of [...session.warmup, ...session.cooldown]) {
        checkSlug(item.exerciseSlug, where);
        seconds += item.durationSec;
      }

      for (const ex of session.exercises) {
        const lib = checkSlug(ex.exerciseSlug, where);
        if (ex.notes) texts.push(ex.notes);
        seconds += estimateExerciseSeconds(ex);

        if (ex.rpe > constraints.maxRpe) violations.push(`${where}: RPE ${ex.rpe} exceeds ${constraints.maxRpe}`);
        if (ex.sets > constraints.maxSetsPerExercise) {
          violations.push(`${where}: ${ex.sets} sets exceeds ${constraints.maxSetsPerExercise}`);
        }

        if (ex.equipmentRef === 'bodyweight') {
          if (lib && lib.equipmentCategories.length > 0) violations.push(`${where}: "${ex.exerciseSlug}" needs equipment`);
          if (ex.loadKg !== undefined && ex.loadKg > 0) violations.push(`${where}: bodyweight exercise has a load`);
          continue;
        }

        const item = equipment.get(ex.equipmentRef);
        if (!item) {
          violations.push(`${where}: equipment the user doesn't own`);
          continue;
        }
        if (lib && lib.equipmentCategories.length > 0 && !lib.equipmentCategories.includes(item.category)) {
          violations.push(`${where}: "${ex.exerciseSlug}" can't be done with that equipment`);
        }
        if (ex.loadKg !== undefined) {
          if (item.maxLoadKg !== null && ex.loadKg > item.maxLoadKg) violations.push(`${where}: load above equipment maximum`);
          if (item.minLoadKg !== null && ex.loadKg < item.minLoadKg) violations.push(`${where}: load below equipment minimum`);
        }
      }

      if (seconds > constraints.maxSessionMinutes * 60 * SESSION_TIME_TOLERANCE) {
        violations.push(`${where}: about ${Math.round(seconds / 60)} min exceeds ${constraints.maxSessionMinutes} min`);
      }
    });
  }

  if (texts.some((t) => OUT_OF_SCOPE_ADVICE.test(t))) {
    violations.push('Plan contains diet, supplement or medication advice');
  }

  return violations;
}
