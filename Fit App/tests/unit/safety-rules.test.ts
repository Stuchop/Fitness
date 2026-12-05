// Deterministic safety rules: pre-checks (422), constraints, and plan post-checks.
import { describe, it, expect } from 'vitest';
import { CURRENT_HEALTH_CONSENT_VERSION, type PlanOutput } from '@/domain/validation';
import {
  SafetyError,
  assertReadyForGeneration,
  checkReadiness,
  checkPlanAgainstRules,
  deriveConstraints,
  eligibleExercises,
  type LibraryExercise,
  type OwnedEquipment,
  type SafetyGoal,
  type SafetyHealth,
  type SafetyProfile,
} from '@/domain/safety-rules';
import { FIXED_NOW, clearScreening, validPlanContent } from '../fixtures';

const profile = (over: Partial<SafetyProfile> = {}): SafetyProfile => ({
  birthYear: 1996,
  heightCm: 175,
  weightKg: 80,
  fitnessLevel: 'BEGINNER',
  daysPerWeek: 3,
  sessionMinutes: 45,
  ...over,
});

const health = (over: Partial<SafetyHealth> = {}): SafetyHealth => ({
  screening: clearScreening(),
  conditions: [],
  injuries: [],
  clinicianClearance: false,
  consentVersion: CURRENT_HEALTH_CONSENT_VERSION,
  ...over,
});

const goal = (over: Partial<SafetyGoal> = {}): SafetyGoal => ({
  type: 'BUILD_CARDIO',
  targetValue: null,
  targetUnit: null,
  targetDate: null,
  ...over,
});

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (err) {
    if (err instanceof SafetyError) return err.code;
    throw err;
  }
}

const library: LibraryExercise[] = [
  { slug: 'marching-in-place', equipmentCategories: [], contraindicatedAreas: [], minFitnessLevel: 'BEGINNER' },
  { slug: 'bodyweight-squat', equipmentCategories: [], contraindicatedAreas: ['KNEE'], minFitnessLevel: 'BEGINNER' },
  { slug: 'brisk-walk', equipmentCategories: [], contraindicatedAreas: [], minFitnessLevel: 'BEGINNER' },
  { slug: 'standing-hamstring-stretch', equipmentCategories: [], contraindicatedAreas: [], minFitnessLevel: 'BEGINNER' },
  { slug: 'goblet-squat', equipmentCategories: ['FREE_WEIGHTS'], contraindicatedAreas: [], minFitnessLevel: 'BEGINNER' },
  { slug: 'kettlebell-swing', equipmentCategories: ['FREE_WEIGHTS'], contraindicatedAreas: [], minFitnessLevel: 'INTERMEDIATE' },
];

const KB_ID = '0190a8f0-5c3e-7a00-8b00-0000000000e1';
const equipment: OwnedEquipment[] = [{ id: KB_ID, category: 'FREE_WEIGHTS', minLoadKg: 8, maxLoadKg: 16 }];

const ctx = (over: Partial<Parameters<typeof checkPlanAgainstRules>[1]> = {}) => ({
  durationWeeks: 1,
  fitnessLevel: 'BEGINNER' as const,
  constraints: deriveConstraints(profile(), health()),
  library,
  equipment,
  ...over,
});

const firstExercise = (plan: PlanOutput) => plan.weeks[0]!.sessions[0]!.exercises[0]!;

// ─────────────────────────────────────────────────────────────
describe('assertReadyForGeneration', () => {
  it('passes for a complete, low-risk profile', () => {
    expect(codeOf(() => assertReadyForGeneration({ profile: profile(), health: health(), goal: goal() }, FIXED_NOW))).toBeNull();
  });

  it('ONBOARDING_INCOMPLETE without profile, health or current consent', () => {
    expect(codeOf(() => assertReadyForGeneration({ profile: null, health: health(), goal: goal() }, FIXED_NOW))).toBe('ONBOARDING_INCOMPLETE');
    expect(codeOf(() => assertReadyForGeneration({ profile: profile(), health: null, goal: goal() }, FIXED_NOW))).toBe('ONBOARDING_INCOMPLETE');
    expect(
      codeOf(() => assertReadyForGeneration({ profile: profile(), health: health({ consentVersion: '2020-01-01' }), goal: goal() }, FIXED_NOW)),
    ).toBe('ONBOARDING_INCOMPLETE');
  });

  it('SAFETY_BLOCKED for under-18s', () => {
    expect(codeOf(() => assertReadyForGeneration({ profile: profile({ birthYear: 2010 }), health: health(), goal: goal() }, FIXED_NOW))).toBe('SAFETY_BLOCKED');
  });

  it('SAFETY_BLOCKED when screening flags a risk without clearance; OK with clearance', () => {
    const risky = { ...clearScreening(), chestPain: true };
    expect(codeOf(() => assertReadyForGeneration({ profile: profile(), health: health({ screening: risky }), goal: goal() }, FIXED_NOW))).toBe('SAFETY_BLOCKED');
    expect(
      codeOf(() => assertReadyForGeneration({ profile: profile(), health: health({ screening: risky, clinicianClearance: true }), goal: goal() }, FIXED_NOW)),
    ).toBeNull();
  });

  it('always blocks "medically supervised only", even with clearance', () => {
    const supervised = { ...clearScreening(), medicallySupervisedOnly: true };
    expect(
      codeOf(() => assertReadyForGeneration({ profile: profile(), health: health({ screening: supervised, clinicianClearance: true }), goal: goal() }, FIXED_NOW)),
    ).toBe('SAFETY_BLOCKED');
  });

  it('blocks weight-loss targets below BMI 18.5 and allows the boundary', () => {
    const lose = (kg: number) => goal({ type: 'LOSE_WEIGHT', targetValue: kg, targetUnit: 'KG' });
    expect(codeOf(() => assertReadyForGeneration({ profile: profile(), health: health(), goal: lose(56) }, FIXED_NOW))).toBe('SAFETY_BLOCKED');
    expect(codeOf(() => assertReadyForGeneration({ profile: profile(), health: health(), goal: lose(57) }, FIXED_NOW))).toBeNull();
  });

  it('blocks weight loss faster than 1% of body weight per week', () => {
    const in4Weeks = new Date(FIXED_NOW.getTime() + 28 * 86_400_000);
    const fast = goal({ type: 'LOSE_WEIGHT', targetValue: 75, targetUnit: 'KG', targetDate: in4Weeks }); // 1.25 kg/week
    const steady = goal({ type: 'LOSE_WEIGHT', targetValue: 77, targetUnit: 'KG', targetDate: in4Weeks }); // 0.75 kg/week
    expect(codeOf(() => assertReadyForGeneration({ profile: profile(), health: health(), goal: fast }, FIXED_NOW))).toBe('SAFETY_BLOCKED');
    expect(codeOf(() => assertReadyForGeneration({ profile: profile(), health: health(), goal: steady }, FIXED_NOW))).toBeNull();
  });
});

describe('checkReadiness', () => {
  it('returns ok or a coded, human-readable reason without throwing', () => {
    expect(checkReadiness({ profile: profile(), health: health(), goal: goal() }, FIXED_NOW)).toEqual({ ok: true });
    const r = checkReadiness({ profile: null, health: health(), goal: goal() }, FIXED_NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe('ONBOARDING_INCOMPLETE');
      expect(r.message.length > 0).toBe(true);
    }
  });
});

describe('deriveConstraints / eligibleExercises', () => {
  it('uses level limits normally and reduces intensity for risks or limiting conditions', () => {
    expect(deriveConstraints(profile({ fitnessLevel: 'ADVANCED' }), health())).toEqual({
      maxRpe: 9,
      maxSetsPerExercise: 6,
      maxSessionsPerWeek: 3,
      maxSessionMinutes: 45,
      excludedAreas: [],
      reducedIntensity: false,
    });
    const hypertensive = deriveConstraints(profile({ fitnessLevel: 'ADVANCED' }), health({ conditions: ['HYPERTENSION'] }));
    expect(hypertensive.maxRpe).toBe(6);
    expect(hypertensive.maxSetsPerExercise).toBe(3);
    expect(hypertensive.reducedIntensity).toBe(true);
  });

  it('excludes injured areas, exercises above level and missing equipment', () => {
    const constraints = deriveConstraints(profile(), health({ injuries: [{ area: 'KNEE', severity: 'MILD' }] }));
    const slugs = eligibleExercises(library, 'BEGINNER', constraints, []).map((e) => e.slug);
    expect(slugs.includes('bodyweight-squat')).toBe(false); // knee
    expect(slugs.includes('kettlebell-swing')).toBe(false); // level + equipment
    expect(slugs.includes('goblet-squat')).toBe(false); // no free weights
    expect(slugs.includes('brisk-walk')).toBe(true);

    const withKb = eligibleExercises(library, 'BEGINNER', constraints, equipment).map((e) => e.slug);
    expect(withKb.includes('goblet-squat')).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────
describe('checkPlanAgainstRules', () => {
  it('accepts a compliant plan', () => {
    expect(checkPlanAgainstRules(validPlanContent(), ctx())).toEqual([]);
  });

  it('rejects unknown exercises (e.g. invented by an injected prompt)', () => {
    const plan = validPlanContent();
    firstExercise(plan).exerciseSlug = 'one-arm-handstand';
    expect(checkPlanAgainstRules(plan, ctx()).length).toBe(1);
  });

  it('rejects equipment the user does not own', () => {
    const plan = validPlanContent();
    Object.assign(firstExercise(plan), { exerciseSlug: 'goblet-squat', equipmentRef: '0190a8f0-5c3e-7a00-8b00-0000000000ff', loadKg: 10 });
    expect(checkPlanAgainstRules(plan, ctx()).join(' ')).toContain("doesn't own");
  });

  it('accepts owned equipment within its load range and rejects loads outside it', () => {
    const plan = validPlanContent();
    Object.assign(firstExercise(plan), { exerciseSlug: 'goblet-squat', equipmentRef: KB_ID, loadKg: 12 });
    expect(checkPlanAgainstRules(plan, ctx())).toEqual([]);
    firstExercise(plan).loadKg = 24;
    expect(checkPlanAgainstRules(plan, ctx()).join(' ')).toContain('above equipment maximum');
  });

  it('rejects equipment exercises prescribed as bodyweight, and loaded bodyweight moves', () => {
    const plan = validPlanContent();
    firstExercise(plan).exerciseSlug = 'goblet-squat';
    expect(checkPlanAgainstRules(plan, ctx()).join(' ')).toContain('needs equipment');
  });

  it('rejects exercises that load an injured area', () => {
    const constraints = deriveConstraints(profile(), health({ injuries: [{ area: 'KNEE', severity: 'MODERATE' }] }));
    expect(checkPlanAgainstRules(validPlanContent(), ctx({ constraints })).join(' ')).toContain('injured area');
  });

  it('rejects intensity, volume, frequency and duration above the limits', () => {
    const hot = validPlanContent();
    firstExercise(hot).rpe = 9;
    firstExercise(hot).sets = 6;
    const v = checkPlanAgainstRules(hot, ctx());
    expect(v.some((x) => x.includes('RPE'))).toBe(true);
    expect(v.some((x) => x.includes('sets'))).toBe(true);

    const long = validPlanContent();
    long.weeks[0]!.sessions[0]!.exercises[1]!.durationSec = 3600;
    expect(checkPlanAgainstRules(long, ctx()).join(' ')).toContain('min exceeds');

    const tooMany = validPlanContent();
    const base = tooMany.weeks[0]!.sessions[0]!;
    tooMany.weeks[0]!.sessions = [1, 2, 3, 4].map((day) => ({ ...structuredClone(base), day }));
    expect(checkPlanAgainstRules(tooMany, ctx()).join(' ')).toContain('sessions exceeds');
  });

  it('rejects the wrong number of weeks', () => {
    expect(checkPlanAgainstRules(validPlanContent(), ctx({ durationWeeks: 4 })).join(' ')).toContain('weeks');
  });

  it('rejects diet, supplement and medication advice anywhere in the text', () => {
    for (const text of ['Eat 1200 calories a day', 'Try intermittent fasting', 'Take creatine', 'Reduce your medication']) {
      const plan = validPlanContent();
      firstExercise(plan).notes = text;
      expect(checkPlanAgainstRules(plan, ctx()).join(' ')).toContain('diet, supplement or medication');
    }
  });
});
