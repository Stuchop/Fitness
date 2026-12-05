// Shared, valid test fixtures. Each helper returns a fresh object so tests can
// mutate their copy safely. No real personal data.

import { CURRENT_HEALTH_CONSENT_VERSION } from '@/domain/validation';

/** Fixed clock for deterministic date/age validation. */
export const FIXED_NOW = new Date('2026-06-15T12:00:00Z');

export const validProfile = (now: Date = FIXED_NOW) => ({
  birthYear: now.getUTCFullYear() - 30,
  confirmedAdult: true as const,
  sex: 'PREFER_NOT_TO_SAY' as const,
  heightCm: 175,
  weightKg: 80,
  fitnessLevel: 'BEGINNER' as const,
  activityLevel: 'LIGHT' as const,
  daysPerWeek: 3,
  sessionMinutes: 45,
  units: 'METRIC' as const,
});

export const clearScreening = () => ({
  heartConditionOrHighBloodPressure: false,
  chestPain: false,
  dizzinessOrFainting: false,
  otherChronicCondition: false,
  prescribedMedication: false,
  boneJointOrSoftTissueProblem: false,
  medicallySupervisedOnly: false,
});

export const validHealth = () => ({
  screening: clearScreening(),
  conditions: ['ASTHMA'],
  injuries: [{ area: 'KNEE', severity: 'MILD' }],
  clinicianClearance: false,
  consent: { accepted: true as const, version: CURRENT_HEALTH_CONSENT_VERSION },
});

export const validCustomEquipment = () => ({
  source: 'custom' as const,
  customName: 'Sandbag (20kg)',
  customCategory: 'FREE_WEIGHTS' as const,
  quantity: 1,
  location: 'HOME' as const,
  minLoadKg: 20,
  maxLoadKg: 20,
});

export const validPlanContent = () => ({
  title: '4-week beginner cardio base',
  weeks: [
    {
      week: 1,
      sessions: [
        {
          day: 1,
          focus: 'Easy aerobic conditioning',
          warmup: [{ exerciseSlug: 'marching-in-place', durationSec: 300 }],
          exercises: [
            {
              exerciseSlug: 'bodyweight-squat',
              equipmentRef: 'bodyweight',
              sets: 3,
              reps: 10,
              restSec: 60,
              rpe: 5,
              notes: 'Keep heels down; stop if your knee hurts.',
            },
            {
              exerciseSlug: 'brisk-walk',
              equipmentRef: 'bodyweight',
              sets: 1,
              durationSec: 1200,
              restSec: 0,
              rpe: 4,
            },
          ],
          cooldown: [{ exerciseSlug: 'standing-hamstring-stretch', durationSec: 120 }],
        },
      ],
    },
  ],
  progressionNotes: 'Add five minutes of walking each week if sessions feel easy.',
  safetyNotes: 'Stop and seek medical advice if you feel chest pain, dizziness or unusual breathlessness.',
});
