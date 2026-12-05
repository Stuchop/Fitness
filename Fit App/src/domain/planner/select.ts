/**
 * Picks exercises for slots and the kit to use for each one.
 * Only exercises from the eligible list (right level, no injured areas, kit
 * available) are ever considered.
 */
import type { LibraryEntry, MovementPattern } from '../exercises';
import type { FitnessLevel, OwnedEquipment, TrainingConstraints } from '../safety-rules';
import { mulberry32, shuffled } from './rng';
import type { Slot, Style } from './templates';

export type PlannerEquipment = OwnedEquipment & { name: string };

export type SelectionContext = {
  eligible: LibraryEntry[];
  equipment: PlannerEquipment[];
  level: FitnessLevel;
  constraints: TrainingConstraints;
  seed: number;
  week: number;
  sessionIndex: number;
  style: Style;
};

const usesKit = (e: LibraryEntry) => e.equipmentCategories.length > 0;

/**
 * Similar movement patterns to try when none of a slot's own patterns has an
 * eligible exercise (for example, a knee injury rules out every squat).
 */
const ALTERNATES: Partial<Record<MovementPattern, MovementPattern[]>> = {
  SQUAT: ['LUNGE', 'HINGE'],
  LUNGE: ['SQUAT', 'HINGE'],
  HINGE: ['SQUAT', 'LUNGE'],
  CARRY: ['CORE'],
};

/** Exercises rotate every two weeks so people can get used to them. */
const rotation = (week: number) => Math.floor((week - 1) / 2);

function candidatesFor(slot: Slot, ctx: SelectionContext): LibraryEntry[] {
  if (slot.mobility) {
    const mob = ctx.eligible.filter((e) => e.roles.includes('mobility'));
    return mob.length > 0 ? mob : ctx.eligible.filter((e) => e.roles.includes('cooldown'));
  }

  let list = ctx.eligible.filter((e) => e.roles.includes('main') && slot.patterns.includes(e.movementPattern));

  if (slot.patterns.includes('CARDIO')) {
    // Intervals only for intermediate+ from week 3, never with reduced intensity or as a finisher.
    const intervalsOk =
      !slot.finisher && ctx.level !== 'BEGINNER' && ctx.week >= 3 && !ctx.constraints.reducedIntensity;
    if (!intervalsOk) list = list.filter((e) => e.slug !== 'cardio-machine-intervals');
  }

  if (slot.preferLoaded) {
    const loaded = list.filter(usesKit);
    if (loaded.length > 0) return loaded;
  }
  return list;
}

/** Chooses one exercise for a slot, avoiding ones already used in this session. */
export function pickForSlot(slot: Slot, slotIndex: number, used: Set<string>, ctx: SelectionContext): LibraryEntry | null {
  let options = candidatesFor(slot, ctx).filter((e) => !used.has(e.slug));
  if (options.length === 0 && !slot.mobility) {
    const alternates = [...new Set(slot.patterns.flatMap((p) => ALTERNATES[p] ?? []))];
    if (alternates.length > 0) {
      options = candidatesFor({ ...slot, patterns: alternates }, ctx).filter((e) => !used.has(e.slug));
    }
  }
  if (options.length === 0) return null;
  const order = shuffled(options, mulberry32(ctx.seed ^ (slotIndex * 7919) ^ (ctx.sessionIndex * 104729)));
  return order[rotation(ctx.week) % order.length] ?? null;
}

/** Last-resort exercise so a session is never empty. */
export function fallbackExercise(used: Set<string>, ctx: SelectionContext): LibraryEntry | null {
  const pool = ctx.eligible.filter((e) => (e.roles.includes('main') || e.roles.includes('cooldown')) && !used.has(e.slug));
  return pool.find((e) => !usesKit(e)) ?? pool[0] ?? null;
}

/** Warm-up or cool-down items for a session (bodyweight only). */
export function pickRoutine(role: 'warmup' | 'cooldown', count: number, ctx: SelectionContext): LibraryEntry[] {
  const pool = ctx.eligible.filter((e) => e.roles.includes(role) && !usesKit(e));
  const order = shuffled(pool, mulberry32(ctx.seed ^ (role === 'warmup' ? 0x5a5a : 0xa5a5) ^ ctx.sessionIndex));
  return order.slice(0, count);
}

/** The owned item to use for an exercise, or 'bodyweight'. */
export function equipmentFor(ex: LibraryEntry, ctx: SelectionContext): PlannerEquipment | 'bodyweight' | null {
  if (!usesKit(ex)) return 'bodyweight';
  const matching = ctx.equipment.filter((item) => ex.equipmentCategories.includes(item.category));
  if (matching.length === 0) return null;
  return matching[(ctx.sessionIndex + rotation(ctx.week)) % matching.length] ?? null;
}

const LOAD_FRACTION: Record<FitnessLevel, number> = { BEGINNER: 0.25, INTERMEDIATE: 0.5, ADVANCED: 0.75 };

/** A load within the item's range, or undefined if the item has no weights recorded. */
export function loadFor(item: PlannerEquipment, level: FitnessLevel): number | undefined {
  const { minLoadKg: min, maxLoadKg: max } = item;
  if (min === null && max === null) return undefined;
  if (min !== null && max === null) return min;
  const hi = max as number;
  const lo = min ?? 0;
  const raw = lo + (hi - lo) * LOAD_FRACTION[level];
  const rounded = Math.round(raw * 2) / 2;
  return Math.min(hi, Math.max(lo, rounded));
}
