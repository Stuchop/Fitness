// Rules-based planner: property tests over thousands of random people, plus specific behaviour.
import { describe, it, expect } from 'vitest';
import { CATALOG } from '@/domain/catalog';
import { EXERCISES, exerciseBySlug } from '@/domain/exercises';
import { generatePlan, type PlannerInput } from '@/domain/planner/generate';
import { isDeloadWeek, progressionIndex } from '@/domain/planner/progression';
import { mulberry32 } from '@/domain/planner/rng';
import { loadFor } from '@/domain/planner/select';
import { checkPlanAgainstRules, deriveConstraints, type BodyArea } from '@/domain/safety-rules';
import {
  BODY_AREA,
  CURRENT_HEALTH_CONSENT_VERSION,
  EQUIPMENT_CATEGORY,
  FITNESS_LEVEL,
  GOAL_TYPE,
  HEALTH_CONDITION,
  PlanOutputSchema,
} from '@/domain/validation';
import { FIXED_NOW, clearScreening } from '../fixtures';

type Rand = () => number;
const pick = <T>(r: Rand, items: readonly T[]): T => items[Math.floor(r() * items.length)]!;
const int = (r: Rand, min: number, max: number) => min + Math.floor(r() * (max - min + 1));
const uuid = (r: Rand) =>
  '0190a8f0-xxxx-7xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(r() * 16).toString(16));

/** A random but always-eligible person (adult, consented, cleared if any screening "yes"). */
function randomInput(seed: number): PlannerInput {
  const r = mulberry32(seed);
  const heightCm = int(r, 150, 200);
  const weightKg = int(r, 50, 130);
  const screening = Object.fromEntries(Object.keys(clearScreening()).map((k) => [k, k !== 'medicallySupervisedOnly' && r() < 0.1]));
  const injuries = BODY_AREA.filter(() => r() < 0.15).map((area) => ({ area: area as BodyArea, severity: pick(r, ['MILD', 'MODERATE', 'SEVERE'] as const) }));
  const conditions = HEALTH_CONDITION.filter(() => r() < 0.08) as string[];

  const kitCount = int(r, 0, 6);
  const equipment = Array.from({ length: kitCount }, () => {
    const custom = r() < 0.3;
    const category = custom ? pick(r, EQUIPMENT_CATEGORY) : pick(r, CATALOG).category;
    const hasLoad = r() < 0.6;
    const min = hasLoad && r() < 0.7 ? int(r, 0, 20) : null;
    const max = hasLoad ? (min ?? 0) + int(r, 0, 30) : null;
    return { id: uuid(r), name: custom ? 'My own item' : 'Catalogue item', category, minLoadKg: min, maxLoadKg: max };
  });

  const type = pick(r, GOAL_TYPE);
  const minHealthyKg = Math.ceil(18.6 * (heightCm / 100) ** 2);
  const goal =
    type === 'LOSE_WEIGHT' && r() < 0.5
      ? { type, targetValue: Math.max(minHealthyKg, weightKg - int(r, 1, 10)), targetUnit: 'KG', targetDate: null }
      : { type, targetValue: null, targetUnit: null, targetDate: null };

  return {
    profile: {
      birthYear: FIXED_NOW.getUTCFullYear() - int(r, 18, 85),
      heightCm,
      weightKg,
      fitnessLevel: pick(r, FITNESS_LEVEL),
      daysPerWeek: int(r, 1, 7),
      sessionMinutes: pick(r, [10, 15, 20, 30, 45, 60, 90, 120]),
    },
    health: {
      screening,
      conditions,
      injuries,
      clinicianClearance: true,
      consentVersion: CURRENT_HEALTH_CONSENT_VERSION,
    },
    goal,
    equipment,
    durationWeeks: int(r, 1, 16),
    variant: int(r, 0, 3),
    now: FIXED_NOW,
  };
}

const RUNS = 2000;

describe('generatePlan — properties over random people', () => {
  it(`always produces a plan that passes schema and safety checks (${RUNS} runs)`, () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const input = randomInput(seed);
      const result = generatePlan(input);
      if (!result.ok) throw new Error(`seed ${seed}: ${result.message} ${(result.violations ?? []).join('; ')}`);

      expect(PlanOutputSchema.safeParse(result.plan).success).toBe(true);
      const violations = checkPlanAgainstRules(result.plan, {
        durationWeeks: input.durationWeeks,
        fitnessLevel: input.profile.fitnessLevel,
        constraints: deriveConstraints(input.profile, input.health),
        library: EXERCISES,
        equipment: input.equipment,
      });
      if (violations.length) throw new Error(`seed ${seed}: ${violations.join('; ')}`);
    }
  });

  it('only uses owned kit, avoids injured areas, and every session has at least one exercise', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const input = randomInput(seed);
      const result = generatePlan(input);
      if (!result.ok) throw new Error(result.message);
      const owned = new Set(input.equipment.map((e) => e.id));
      const injured = new Set(input.health.injuries.map((i) => i.area));
      for (const week of result.plan.weeks) {
        expect(week.sessions.length).toBe(input.profile.daysPerWeek);
        for (const s of week.sessions) {
          expect(s.exercises.length > 0).toBe(true);
          for (const e of s.exercises) {
            expect(e.equipmentRef === 'bodyweight' || owned.has(e.equipmentRef)).toBe(true);
            const lib = exerciseBySlug(e.exerciseSlug)!;
            expect(lib.contraindicatedAreas.some((a) => injured.has(a))).toBe(false);
          }
        }
      }
    }
  });

  it('is deterministic for the same inputs, and "shuffle" (variant) changes the seed', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const input = randomInput(seed);
      const a = generatePlan(input);
      const b = generatePlan(structuredClone(input));
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      const c = generatePlan({ ...input, variant: input.variant + 1 });
      if (a.ok && c.ok) expect(a.seed === c.seed).toBe(false);
    }
  });
});

const baseInput = (over: Partial<PlannerInput> = {}): PlannerInput => ({
  profile: { birthYear: 1990, heightCm: 175, weightKg: 80, fitnessLevel: 'BEGINNER', daysPerWeek: 3, sessionMinutes: 45 },
  health: { screening: clearScreening(), conditions: [], injuries: [], clinicianClearance: false, consentVersion: CURRENT_HEALTH_CONSENT_VERSION },
  goal: { type: 'BUILD_STRENGTH', targetValue: null, targetUnit: null, targetDate: null },
  equipment: [],
  durationWeeks: 8,
  variant: 0,
  now: FIXED_NOW,
  ...over,
});

describe('generatePlan — behaviour', () => {
  it('refuses with a reason when the safety pre-checks fail, and returns no plan', () => {
    const risky = generatePlan(baseInput({ health: { ...baseInput().health, screening: { ...clearScreening(), chestPain: true } } }));
    expect(risky.ok).toBe(false);
    if (!risky.ok) expect(risky.code).toBe('SAFETY_BLOCKED');

    const lowTarget = generatePlan(baseInput({ goal: { type: 'LOSE_WEIGHT', targetValue: 50, targetUnit: 'KG', targetDate: null } }));
    expect(lowTarget.ok).toBe(false);

    const noConsent = generatePlan(baseInput({ health: { ...baseInput().health, consentVersion: 'old' } }));
    expect(noConsent.ok).toBe(false);
    if (!noConsent.ok) expect(noConsent.code).toBe('ONBOARDING_INCOMPLETE');
  });

  it('uses owned kit when available and bodyweight otherwise', () => {
    const none = generatePlan(baseInput());
    expect(none.ok && none.plan.weeks.every((w) => w.sessions.every((s) => s.exercises.every((e) => e.equipmentRef === 'bodyweight')))).toBe(true);

    const kbId = '0190a8f0-5c3e-7a00-8b00-0000000000e1';
    const withKit = generatePlan(baseInput({ equipment: [{ id: kbId, name: 'Sandbag (20kg)', category: 'FREE_WEIGHTS', minLoadKg: 20, maxLoadKg: 20 }] }));
    expect(withKit.ok).toBe(true);
    if (withKit.ok) {
      const refs = withKit.plan.weeks.flatMap((w) => w.sessions.flatMap((s) => s.exercises.filter((e) => e.equipmentRef === kbId)));
      expect(refs.length > 0).toBe(true);
      expect(refs.every((e) => e.loadKg === undefined || e.loadKg === 20)).toBe(true);
    }
  });

  it('makes every 4th week an easier week with fewer or equal sets', () => {
    const r = generatePlan(baseInput({ durationWeeks: 8, profile: { ...baseInput().profile, fitnessLevel: 'ADVANCED' } }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sets = (w: number) => r.plan.weeks[w - 1]!.sessions.flatMap((s) => s.exercises).reduce((t, e) => t + e.sets, 0);
    expect(sets(4) <= sets(3)).toBe(true);
    expect(r.plan.weeks[3]!.sessions[0]!.focus).toContain('easier week');
    expect(isDeloadWeek(4, 8)).toBe(true);
    expect(isDeloadWeek(4, 3)).toBe(false);
    expect(progressionIndex(5, 8)).toBe(3);
  });

  it('keeps reps rising week to week (until the top of the range)', () => {
    const r = generatePlan(baseInput({ goal: { type: 'GAIN_MUSCLE', targetValue: null, targetUnit: null, targetDate: null }, durationWeeks: 3 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const firstReps = (w: number) => r.plan.weeks[w - 1]!.sessions[0]!.exercises.find((e) => e.reps !== undefined)?.reps ?? 0;
    expect(firstReps(2) >= firstReps(1)).toBe(true);
    expect(firstReps(3) >= firstReps(2)).toBe(true);
  });

  it('never uses intervals for beginners, in weeks 1–2, or with reduced intensity', () => {
    const cardio = { type: 'BUILD_CARDIO' as const, targetValue: null, targetUnit: null, targetDate: null };
    const kit = [{ id: '0190a8f0-5c3e-7a00-8b00-0000000000c1', name: 'Exercise bike', category: 'CARDIO' as const, minLoadKg: null, maxLoadKg: null }];
    const slugsIn = (r: ReturnType<typeof generatePlan>, weeks: number[]) =>
      r.ok ? weeks.flatMap((w) => r.plan.weeks[w - 1]!.sessions.flatMap((s) => s.exercises.map((e) => e.exerciseSlug))) : [];

    const beginner = generatePlan(baseInput({ goal: cardio, equipment: kit, durationWeeks: 6 }));
    expect(slugsIn(beginner, [1, 2, 3, 4, 5, 6]).includes('cardio-machine-intervals')).toBe(false);

    const gentle = generatePlan(baseInput({
      goal: cardio, equipment: kit, durationWeeks: 6,
      profile: { ...baseInput().profile, fitnessLevel: 'ADVANCED' },
      health: { ...baseInput().health, conditions: ['HYPERTENSION'] },
    }));
    expect(slugsIn(gentle, [1, 2, 3, 4, 5, 6]).includes('cardio-machine-intervals')).toBe(false);

    const advanced = generatePlan(baseInput({ goal: cardio, equipment: kit, durationWeeks: 6, profile: { ...baseInput().profile, fitnessLevel: 'ADVANCED' } }));
    expect(slugsIn(advanced, [1, 2]).includes('cardio-machine-intervals')).toBe(false);
  });

  it('fits very short sessions within the time limit', () => {
    for (const goal of GOAL_TYPE) {
      const r = generatePlan(baseInput({ goal: { type: goal, targetValue: null, targetUnit: null, targetDate: null }, profile: { ...baseInput().profile, sessionMinutes: 10, fitnessLevel: 'ADVANCED' } }));
      expect(r.ok).toBe(true);
    }
  });

  it('writes no diet, supplement or medication advice and no user data into the plan', () => {
    const r = generatePlan(baseInput({ equipment: [{ id: '0190a8f0-5c3e-7a00-8b00-0000000000e2', name: 'Secret name 123', category: 'BANDS', minLoadKg: null, maxLoadKg: null }] }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const text = JSON.stringify(r.plan);
      expect(/calori|diet|fasting|supplement|medication|creatine/i.test(text)).toBe(false);
      expect(text.includes('Secret name 123')).toBe(false); // names stay in storage; the plan stores IDs
    }
  });
});

describe('loadFor', () => {
  const item = (min: number | null, max: number | null) => ({ id: 'x', name: 'x', category: 'FREE_WEIGHTS' as const, minLoadKg: min, maxLoadKg: max });

  it('stays inside the item range and scales with level', () => {
    expect(loadFor(item(4, 24), 'BEGINNER')).toBe(9);
    expect(loadFor(item(4, 24), 'INTERMEDIATE')).toBe(14);
    expect(loadFor(item(4, 24), 'ADVANCED')).toBe(19);
    expect(loadFor(item(16, 16), 'ADVANCED')).toBe(16);
    expect(loadFor(item(8, null), 'BEGINNER')).toBe(8);
    expect(loadFor(item(null, 10), 'BEGINNER')).toBe(2.5);
    expect(loadFor(item(null, null), 'BEGINNER')).toBeUndefined();
  });
});

describe('exercise library', () => {
  it('has unique kebab-case slugs and short cues with no out-of-scope advice', () => {
    const slugs = EXERCISES.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const e of EXERCISES) {
      expect(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.slug)).toBe(true);
      expect(e.cue.length <= 200).toBe(true);
      expect(/calori|diet|fasting|supplement|medication|dosage|steroid|creatine|protein shake/i.test(e.cue)).toBe(false);
    }
  });

  it('always has a bodyweight, injury-free option for warm-up, cool-down and main work', () => {
    for (const role of ['warmup', 'cooldown', 'main'] as const) {
      expect(EXERCISES.some((e) => e.roles.includes(role) && e.equipmentCategories.length === 0 && e.contraindicatedAreas.length === 0 && e.minFitnessLevel === 'BEGINNER')).toBe(true);
    }
  });

  it('includes every exercise used in the test fixtures', () => {
    for (const slug of ['marching-in-place', 'bodyweight-squat', 'brisk-walk', 'standing-hamstring-stretch']) {
      expect(exerciseBySlug(slug) !== undefined).toBe(true);
    }
  });
});
