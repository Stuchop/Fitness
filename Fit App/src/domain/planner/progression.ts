/**
 * Week-to-week progression. Every 4th week is an easier "recovery" week, as
 * long as the plan is at least 4 weeks long.
 */

export const DELOAD_EVERY = 4;
export const DELOAD_VOLUME = 0.7;
export const TIME_STEP = 0.1;

export function isDeloadWeek(week: number, totalWeeks: number): boolean {
  return totalWeeks >= DELOAD_EVERY && week % DELOAD_EVERY === 0;
}

/** Number of normal (non-recovery) weeks before `week`; 0 in week 1. */
export function progressionIndex(week: number, totalWeeks: number): number {
  let p = 0;
  for (let w = 1; w < week; w++) if (!isDeloadWeek(w, totalWeeks)) p++;
  return p;
}

/** Reps grow by one per normal week, up to the style's maximum. */
export function progressReps(base: number, max: number, p: number): number {
  return Math.min(max, base + p);
}

/** Time grows 10% per normal week, up to `max` seconds. */
export function progressSeconds(base: number, max: number, p: number): number {
  return Math.min(max, Math.round((base * (1 + TIME_STEP * p)) / 5) * 5);
}
