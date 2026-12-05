import { z } from 'zod';

// Fixed option lists. Values are stored in records and backups, so never
// rename or remove one; add new values at the end.

export const SEX = ['FEMALE', 'MALE', 'PREFER_NOT_TO_SAY'] as const;
export const FITNESS_LEVEL = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export const ACTIVITY_LEVEL = ['SEDENTARY', 'LIGHT', 'MODERATE', 'HIGH'] as const;
export const UNIT_SYSTEM = ['METRIC', 'IMPERIAL'] as const;
export const GOAL_TYPE = [
  'LOSE_WEIGHT',
  'BUILD_CARDIO',
  'BUILD_STRENGTH',
  'GAIN_MUSCLE',
  'MOBILITY',
  'GENERAL_FITNESS',
] as const;
export const GOAL_UNIT = ['KG', 'KM', 'MINUTES'] as const;
export const GOAL_STATUS = ['ACTIVE', 'ACHIEVED', 'ARCHIVED'] as const;
export const EQUIPMENT_CATEGORY = [
  'FREE_WEIGHTS',
  'MACHINE',
  'CARDIO',
  'BANDS',
  'BODYWEIGHT_AID',
  'OTHER',
] as const;
export const EQUIPMENT_LOCATION = ['HOME', 'GYM', 'OUTDOOR'] as const;
export const BODY_AREA = [
  'NECK',
  'SHOULDER',
  'ELBOW',
  'WRIST',
  'UPPER_BACK',
  'LOWER_BACK',
  'CHEST',
  'ABDOMEN',
  'HIP',
  'KNEE',
  'ANKLE',
] as const;
export const PLAN_STATUS = ['ACTIVE', 'ARCHIVED'] as const;

// Health-related enums
export const HEALTH_CONDITION = [
  'ASTHMA',
  'HYPERTENSION',
  'HEART_DISEASE',
  'TYPE_1_DIABETES',
  'TYPE_2_DIABETES',
  'ARTHRITIS',
  'OSTEOPOROSIS',
  'EPILEPSY',
  'COPD',
  'PREGNANT',
  'POSTNATAL',
] as const;
export const INJURY_SEVERITY = ['MILD', 'MODERATE', 'SEVERE'] as const;

export const SexSchema = z.enum(SEX);
export const FitnessLevelSchema = z.enum(FITNESS_LEVEL);
export const ActivityLevelSchema = z.enum(ACTIVITY_LEVEL);
export const UnitSystemSchema = z.enum(UNIT_SYSTEM);
export const GoalTypeSchema = z.enum(GOAL_TYPE);
export const GoalUnitSchema = z.enum(GOAL_UNIT);
export const GoalStatusSchema = z.enum(GOAL_STATUS);
export const EquipmentCategorySchema = z.enum(EQUIPMENT_CATEGORY);
export type EquipmentCategory = z.infer<typeof EquipmentCategorySchema>;
export const EquipmentLocationSchema = z.enum(EQUIPMENT_LOCATION);
export const BodyAreaSchema = z.enum(BODY_AREA);
export const PlanStatusSchema = z.enum(PLAN_STATUS);
export const HealthConditionSchema = z.enum(HEALTH_CONDITION);
export const InjurySeveritySchema = z.enum(INJURY_SEVERITY);

export type GoalType = z.infer<typeof GoalTypeSchema>;
export type GoalUnit = z.infer<typeof GoalUnitSchema>;
