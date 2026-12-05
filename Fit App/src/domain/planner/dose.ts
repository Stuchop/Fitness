/**
 * How much of each exercise: sets, reps or time, rest and effort, by session
 * style and fitness level. Everything is capped by the person's constraints.
 */
import type { FitnessLevel, TrainingConstraints } from '../safety-rules';
import type { LibraryEntry } from '../exercises';
import type { Style } from './templates';
import { DELOAD_VOLUME, progressReps, progressSeconds } from './progression';

type Level = FitnessLevel;
const pick = <T>(level: Level, values: Record<Level, T>): T => values[level];

export type Dose = {
  sets: number;
  reps?: number;
  durationSec?: number;
  restSec: number;
  rpe: number;
};

type StyleDose = {
  sets: Record<Level, number>;
  repsBase: Record<Level, number>;
  repsMax: Record<Level, number>;
  holdBase: Record<Level, number>; // seconds, for timed holds/carries
  rest: Record<Level, number>;
  rpe: Record<Level, number>;
};

const STRENGTH: StyleDose = {
  sets: { BEGINNER: 3, INTERMEDIATE: 4, ADVANCED: 5 },
  repsBase: { BEGINNER: 8, INTERMEDIATE: 6, ADVANCED: 5 },
  repsMax: { BEGINNER: 10, INTERMEDIATE: 8, ADVANCED: 8 },
  holdBase: { BEGINNER: 20, INTERMEDIATE: 30, ADVANCED: 40 },
  rest: { BEGINNER: 90, INTERMEDIATE: 120, ADVANCED: 120 },
  rpe: { BEGINNER: 6, INTERMEDIATE: 7, ADVANCED: 8 },
};
const HYPERTROPHY: StyleDose = {
  sets: { BEGINNER: 2, INTERMEDIATE: 3, ADVANCED: 4 },
  repsBase: { BEGINNER: 10, INTERMEDIATE: 8, ADVANCED: 8 },
  repsMax: { BEGINNER: 12, INTERMEDIATE: 12, ADVANCED: 12 },
  holdBase: { BEGINNER: 20, INTERMEDIATE: 30, ADVANCED: 40 },
  rest: { BEGINNER: 60, INTERMEDIATE: 75, ADVANCED: 90 },
  rpe: { BEGINNER: 6, INTERMEDIATE: 7, ADVANCED: 8 },
};
const CIRCUIT: StyleDose = {
  sets: { BEGINNER: 2, INTERMEDIATE: 3, ADVANCED: 3 },
  repsBase: { BEGINNER: 10, INTERMEDIATE: 12, ADVANCED: 12 },
  repsMax: { BEGINNER: 15, INTERMEDIATE: 15, ADVANCED: 15 },
  holdBase: { BEGINNER: 20, INTERMEDIATE: 30, ADVANCED: 40 },
  rest: { BEGINNER: 45, INTERMEDIATE: 30, ADVANCED: 30 },
  rpe: { BEGINNER: 5, INTERMEDIATE: 6, ADVANCED: 7 },
};
const GENERAL: StyleDose = {
  sets: { BEGINNER: 2, INTERMEDIATE: 3, ADVANCED: 4 },
  repsBase: { BEGINNER: 10, INTERMEDIATE: 8, ADVANCED: 8 },
  repsMax: { BEGINNER: 12, INTERMEDIATE: 12, ADVANCED: 10 },
  holdBase: { BEGINNER: 20, INTERMEDIATE: 30, ADVANCED: 40 },
  rest: { BEGINNER: 60, INTERMEDIATE: 75, ADVANCED: 90 },
  rpe: { BEGINNER: 6, INTERMEDIATE: 7, ADVANCED: 7 },
};
const MOBILITY = {
  sets: { BEGINNER: 2, INTERMEDIATE: 3, ADVANCED: 3 } as Record<Level, number>,
  holdBase: { BEGINNER: 30, INTERMEDIATE: 40, ADVANCED: 45 } as Record<Level, number>,
  holdMax: 60,
  rest: 15,
  rpe: 3,
};
const CARDIO = {
  steadyMin: { BEGINNER: 15, INTERMEDIATE: 20, ADVANCED: 25 } as Record<Level, number>,
  steadyMaxMin: 60,
  steadyRpe: { BEGINNER: 4, INTERMEDIATE: 5, ADVANCED: 6 } as Record<Level, number>,
  intervalSets: { BEGINNER: 4, INTERMEDIATE: 6, ADVANCED: 8 } as Record<Level, number>,
  intervalWork: 60,
  intervalRest: { BEGINNER: 120, INTERMEDIATE: 90, ADVANCED: 60 } as Record<Level, number>,
  intervalRpe: 7,
  finisherMin: { BEGINNER: 10, INTERMEDIATE: 15, ADVANCED: 20 } as Record<Level, number>,
  finisherRpe: 5,
};

const STYLE_DOSE: Record<Exclude<Style, 'cardio' | 'mobility'>, StyleDose> = {
  strength: STRENGTH,
  hypertrophy: HYPERTROPHY,
  circuit: CIRCUIT,
  general: GENERAL,
};

function capped(d: Dose, constraints: TrainingConstraints, deload: boolean): Dose {
  let sets = Math.min(d.sets, constraints.maxSetsPerExercise);
  let rpe = Math.min(d.rpe, constraints.maxRpe);
  let durationSec = d.durationSec;
  if (deload) {
    sets = Math.max(1, Math.round(sets * DELOAD_VOLUME));
    rpe = Math.max(1, rpe - 1);
    if (durationSec !== undefined) durationSec = Math.max(10, Math.round((durationSec * DELOAD_VOLUME) / 5) * 5);
  }
  return {
    sets: Math.max(1, Math.min(10, sets)),
    reps: d.reps === undefined ? undefined : Math.max(1, Math.min(50, d.reps)),
    durationSec: durationSec === undefined ? undefined : Math.max(10, Math.min(3600, durationSec)),
    restSec: Math.max(0, Math.min(600, d.restSec)),
    rpe: Math.max(1, Math.min(10, rpe)),
  };
}

export type DoseContext = {
  style: Style;
  level: Level;
  constraints: TrainingConstraints;
  progression: number;
  deload: boolean;
  /** Week number (1-based). */
  week: number;
  finisher?: boolean;
};

/** Dose for one exercise in one session. */
export function doseFor(ex: LibraryEntry, ctx: DoseContext): Dose {
  const { style, level, constraints, progression: p, deload } = ctx;

  if (ex.movementPattern === 'CARDIO' && ex.mode === 'time') {
    if (ctx.finisher) {
      const secs = progressSeconds(pick(level, CARDIO.finisherMin) * 60, 30 * 60, p);
      return capped({ sets: 1, durationSec: secs, restSec: 0, rpe: CARDIO.finisherRpe }, constraints, deload);
    }
    if (ex.slug === 'cardio-machine-intervals') {
      return capped(
        {
          sets: pick(level, CARDIO.intervalSets) + Math.min(p, 4),
          durationSec: CARDIO.intervalWork,
          restSec: pick(level, CARDIO.intervalRest),
          rpe: CARDIO.intervalRpe,
        },
        constraints,
        deload,
      );
    }
    const secs = progressSeconds(pick(level, CARDIO.steadyMin) * 60, CARDIO.steadyMaxMin * 60, p);
    return capped({ sets: 1, durationSec: secs, restSec: 0, rpe: pick(level, CARDIO.steadyRpe) }, constraints, deload);
  }

  if (style === 'mobility' || ex.movementPattern === 'MOBILITY') {
    const secs = progressSeconds(pick(level, MOBILITY.holdBase), MOBILITY.holdMax, p);
    return capped({ sets: pick(level, MOBILITY.sets), durationSec: secs, restSec: MOBILITY.rest, rpe: MOBILITY.rpe }, constraints, deload);
  }

  const sd = STYLE_DOSE[style === 'cardio' ? 'general' : style];
  if (ex.movementPattern === 'CORE') {
    // Core work is supporting work: fewer sets and shorter rests than the main lifts.
    const sets = Math.min(pick(level, sd.sets), 3);
    const rest = Math.min(pick(level, sd.rest), 60);
    const rpe = Math.min(pick(level, sd.rpe), 6);
    if (ex.mode === 'time') {
      return capped({ sets, durationSec: progressSeconds(pick(level, sd.holdBase), 60, p), restSec: rest, rpe }, constraints, deload);
    }
    return capped({ sets, reps: progressReps(10, 15, p), restSec: rest, rpe }, constraints, deload);
  }
  if (ex.mode === 'time') {
    const secs = progressSeconds(pick(level, sd.holdBase), 90, p);
    return capped({ sets: pick(level, sd.sets), durationSec: secs, restSec: pick(level, sd.rest), rpe: pick(level, sd.rpe) }, constraints, deload);
  }
  const reps = progressReps(pick(level, sd.repsBase), pick(level, sd.repsMax), p);
  return capped({ sets: pick(level, sd.sets), reps, restSec: pick(level, sd.rest), rpe: pick(level, sd.rpe) }, constraints, deload);
}
