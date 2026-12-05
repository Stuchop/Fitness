/**
 * Session templates per goal. Each template is a list of slots; the planner
 * fills each slot with one eligible exercise. "core" slots are kept when a
 * session has to be shortened; "accessory" slots are dropped first.
 */
import type { MovementPattern } from '../exercises';
import type { GoalType } from '../validation/enums';

export type Style = 'strength' | 'hypertrophy' | 'circuit' | 'cardio' | 'mobility' | 'general';

export type Slot = {
  patterns: MovementPattern[];
  priority: 'core' | 'accessory';
  /** Prefer equipment-based options when the person owns suitable kit. */
  preferLoaded?: boolean;
  /** Fill from mobility/cool-down stretches rather than main exercises. */
  mobility?: boolean;
  /** Steady cardio finisher in a circuit session. */
  finisher?: boolean;
};

export type SessionTemplate = { focus: string; style: Style; slots: Slot[] };

const core = (patterns: MovementPattern[], preferLoaded = true): Slot => ({ patterns, priority: 'core', preferLoaded });
const extra = (patterns: MovementPattern[], preferLoaded = true): Slot => ({ patterns, priority: 'accessory', preferLoaded });
const stretch = (priority: Slot['priority'] = 'core'): Slot => ({ patterns: ['MOBILITY'], priority, mobility: true });

const STRENGTH_A: SessionTemplate = {
  focus: 'Strength: squat, push and pull',
  style: 'strength',
  slots: [core(['SQUAT']), core(['PUSH']), core(['PULL']), extra(['CORE'], false)],
};
const STRENGTH_B: SessionTemplate = {
  focus: 'Strength: hinge, lunge and carry',
  style: 'strength',
  slots: [core(['HINGE']), core(['LUNGE', 'SQUAT']), core(['PULL', 'PUSH']), extra(['CARRY', 'CORE'])],
};

const MUSCLE_A: SessionTemplate = {
  focus: 'Muscle: full body A',
  style: 'hypertrophy',
  slots: [core(['SQUAT']), core(['PUSH']), core(['PULL']), extra(['HINGE']), extra(['CORE'], false)],
};
const MUSCLE_B: SessionTemplate = {
  focus: 'Muscle: full body B',
  style: 'hypertrophy',
  slots: [core(['LUNGE', 'SQUAT']), core(['PULL']), core(['PUSH']), extra(['CARRY', 'HINGE']), extra(['CORE'], false)],
};

const CIRCUIT: SessionTemplate = {
  focus: 'Full-body circuit and steady cardio',
  style: 'circuit',
  slots: [
    core(['SQUAT', 'LUNGE']),
    core(['PUSH']),
    core(['HINGE']),
    extra(['PULL']),
    extra(['CORE'], false),
    { patterns: ['CARDIO'], priority: 'core', finisher: true, preferLoaded: true },
  ],
};

const CARDIO: SessionTemplate = {
  focus: 'Cardio: build your engine',
  style: 'cardio',
  slots: [core(['CARDIO']), extra(['CORE'], false)],
};

const MOBILITY: SessionTemplate = {
  focus: 'Mobility and stretching',
  style: 'mobility',
  slots: [stretch(), stretch(), stretch('accessory'), stretch('accessory')],
};

const GENERAL_STRENGTH: SessionTemplate = {
  focus: 'All-round strength',
  style: 'general',
  slots: [core(['SQUAT', 'LUNGE']), core(['PUSH']), core(['PULL', 'HINGE']), extra(['CORE'], false)],
};
const GENERAL_CARDIO: SessionTemplate = { ...CARDIO, focus: 'All-round cardio' };

/** Templates rotate through the week in this order. */
export const TEMPLATES: Record<GoalType, SessionTemplate[]> = {
  BUILD_STRENGTH: [STRENGTH_A, STRENGTH_B],
  GAIN_MUSCLE: [MUSCLE_A, MUSCLE_B],
  LOSE_WEIGHT: [CIRCUIT],
  BUILD_CARDIO: [CARDIO],
  MOBILITY: [MOBILITY],
  GENERAL_FITNESS: [GENERAL_STRENGTH, GENERAL_CARDIO],
};

export const GOAL_TITLE: Record<GoalType, string> = {
  BUILD_STRENGTH: 'strength builder',
  GAIN_MUSCLE: 'muscle builder',
  LOSE_WEIGHT: 'fat-loss training plan',
  BUILD_CARDIO: 'cardio builder',
  MOBILITY: 'mobility plan',
  GENERAL_FITNESS: 'all-round fitness plan',
};

/** Training days (1 = Monday) for each number of sessions per week, spread out for recovery. */
export const DAYS_FOR: Record<number, number[]> = {
  1: [3],
  2: [2, 5],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 5, 6],
  6: [1, 2, 3, 4, 5, 6],
  7: [1, 2, 3, 4, 5, 6, 7],
};
