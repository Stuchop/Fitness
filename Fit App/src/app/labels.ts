/** Plain-English labels for stored option values. */

export const GOAL_LABEL: Record<string, string> = {
  LOSE_WEIGHT: 'Lose weight',
  BUILD_CARDIO: 'Build fitness (cardio)',
  BUILD_STRENGTH: 'Get stronger',
  GAIN_MUSCLE: 'Build muscle',
  MOBILITY: 'Move more freely',
  GENERAL_FITNESS: 'General fitness',
};

export const UNIT_LABEL: Record<string, string> = { KG: 'kg', KM: 'km', MINUTES: 'minutes' };

export const LEVEL_LABEL: Record<string, string> = {
  BEGINNER: 'Beginner: new to exercise or returning after a long break',
  INTERMEDIATE: 'Intermediate: train fairly regularly',
  ADVANCED: 'Advanced: train hard most weeks',
};

export const ACTIVITY_LABEL: Record<string, string> = {
  SEDENTARY: 'Mostly sitting',
  LIGHT: 'Some walking most days',
  MODERATE: 'On my feet a lot, or active hobbies',
  HIGH: 'Physical job or very active',
};

export const SEX_LABEL: Record<string, string> = { FEMALE: 'Female', MALE: 'Male', PREFER_NOT_TO_SAY: 'Prefer not to say' };

export const LOCATION_LABEL: Record<string, string> = { HOME: 'Home', GYM: 'Gym', OUTDOOR: 'Outdoors' };

export const CATEGORY_LABEL: Record<string, string> = {
  FREE_WEIGHTS: 'Free weights',
  MACHINE: 'Gym machine',
  CARDIO: 'Cardio machine',
  BANDS: 'Bands',
  BODYWEIGHT_AID: 'Mat, bar, bench or similar',
  OTHER: 'Something else',
};

export const AREA_LABEL: Record<string, string> = {
  NECK: 'Neck', SHOULDER: 'Shoulder', ELBOW: 'Elbow', WRIST: 'Wrist', UPPER_BACK: 'Upper back',
  LOWER_BACK: 'Lower back', CHEST: 'Chest', ABDOMEN: 'Stomach', HIP: 'Hip', KNEE: 'Knee', ANKLE: 'Ankle',
};

export const CONDITION_LABEL: Record<string, string> = {
  ASTHMA: 'Asthma', HYPERTENSION: 'High blood pressure', HEART_DISEASE: 'Heart disease',
  TYPE_1_DIABETES: 'Type 1 diabetes', TYPE_2_DIABETES: 'Type 2 diabetes', ARTHRITIS: 'Arthritis',
  OSTEOPOROSIS: 'Osteoporosis', EPILEPSY: 'Epilepsy', COPD: 'COPD', PREGNANT: 'Pregnant',
  POSTNATAL: 'Had a baby in the last year',
};

export const SEVERITY_LABEL: Record<string, string> = { MILD: 'Mild', MODERATE: 'Moderate', SEVERE: 'Severe' };

export const SCREENING_QUESTIONS: { key: string; text: string }[] = [
  { key: 'heartConditionOrHighBloodPressure', text: 'Has a doctor ever said you have a heart condition or high blood pressure?' },
  { key: 'chestPain', text: 'Do you get chest pain at rest, in daily life, or when you exercise?' },
  { key: 'dizzinessOrFainting', text: 'Have you lost your balance from dizziness, or passed out, in the last year?' },
  { key: 'otherChronicCondition', text: 'Have you been diagnosed with another long-term medical condition?' },
  { key: 'prescribedMedication', text: 'Do you take prescribed medicine for a long-term condition?' },
  { key: 'boneJointOrSoftTissueProblem', text: 'Do you have a bone, joint or muscle problem that exercise could make worse?' },
  { key: 'medicallySupervisedOnly', text: 'Has a doctor said you should only exercise under medical supervision?' },
];

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const KG_PER_LB = 0.45359237;

export function formatLoad(kg: number, units: 'METRIC' | 'IMPERIAL'): string {
  return units === 'IMPERIAL' ? `${Math.round(kg / KG_PER_LB)} lb` : `${kg} kg`;
}

export function formatDuration(sec: number): string {
  if (sec < 60) return `${sec} s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m} min ${s} s` : `${m} min`;
}
