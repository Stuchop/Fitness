import { z } from 'zod';
import { CATALOG_SLUGS } from '../catalog';
import { SAFE_NAME_PATTERN, decimal1, nonEmptyPatch } from './common';
import { EquipmentCategorySchema, EquipmentLocationSchema } from './enums';

export const MAX_EQUIPMENT_ITEMS = 50;

/**
 * A person's own equipment name, the only free text in the app. It's
 * normalised (NFKC folds look-alike characters such as full-width "＜"),
 * trimmed, length-capped and limited to a safe character set. It is only ever
 * displayed as escaped text; the planner uses the item's category, not its name.
 */
export const CustomEquipmentNameSchema = z
  .string({ error: 'Name is required' })
  .normalize('NFKC')
  .trim()
  .min(2, { error: 'Name must be at least 2 characters' })
  .max(60, { error: 'Name must be at most 60 characters' })
  .regex(SAFE_NAME_PATTERN, {
    error: "Use letters, numbers, spaces and . , ' ( ) - only",
  })
  .transform((s) => s.replace(/ {2,}/g, ' '));

/** Lower-cased key used for case-insensitive uniqueness (stored as customNameKey). */
export const toCustomNameKey = (name: string) => name.toLocaleLowerCase('en-GB');

const quantity = z
  .int({ error: 'Must be a whole number' })
  .min(1, { error: 'At least 1' })
  .max(20, { error: 'At most 20' });

const loadKg = decimal1(0, 500);

const sharedFields = {
  quantity: quantity.default(1),
  location: EquipmentLocationSchema,
  minLoadKg: loadKg.optional(),
  maxLoadKg: loadKg.optional(),
};

function checkLoadRange(
  value: { minLoadKg?: number | null; maxLoadKg?: number | null },
  ctx: z.RefinementCtx,
) {
  if (value.minLoadKg != null && value.maxLoadKg != null && value.minLoadKg > value.maxLoadKg) {
    ctx.addIssue({ code: 'custom', path: ['maxLoadKg'], message: 'Max load must be at least min load' });
  }
}

/** New equipment: a catalogue item or the person's own custom item. */
export const EquipmentCreateSchema = z
  .discriminatedUnion('source', [
    z.strictObject({
      source: z.literal('catalog'),
      catalogSlug: z.enum(CATALOG_SLUGS, { error: 'Choose an item from the list' }),
      ...sharedFields,
    }),
    z.strictObject({
      source: z.literal('custom'),
      customName: CustomEquipmentNameSchema,
      customCategory: EquipmentCategorySchema,
      ...sharedFields,
    }),
  ])
  .superRefine(checkLoadRange);

/**
 * Partial update of one item. Renaming a catalogue item is rejected by the
 * repository (it has no custom name).
 */
export const EquipmentUpdateSchema = z
  .strictObject({
    customName: CustomEquipmentNameSchema.optional(),
    customCategory: EquipmentCategorySchema.optional(),
    quantity: quantity.optional(),
    location: EquipmentLocationSchema.optional(),
    minLoadKg: loadKg.nullable().optional(),
    maxLoadKg: loadKg.nullable().optional(),
  })
  .refine(nonEmptyPatch, { error: 'Provide at least one field to update' })
  .superRefine(checkLoadRange);

export type EquipmentCreateInput = z.infer<typeof EquipmentCreateSchema>;
export type EquipmentUpdateInput = z.infer<typeof EquipmentUpdateSchema>;
