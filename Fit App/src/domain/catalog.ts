/**
 * Built-in equipment list. People pick from this or describe their own items.
 * Slugs are stable identifiers stored in records; never rename an existing slug.
 */
import type { EquipmentCategory } from './validation/enums';

export type CatalogItem = { slug: string; name: string; category: EquipmentCategory };

export const CATALOG = [
  { slug: 'dumbbells-adjustable', name: 'Adjustable dumbbells', category: 'FREE_WEIGHTS' },
  { slug: 'dumbbells-fixed', name: 'Dumbbells (fixed weight)', category: 'FREE_WEIGHTS' },
  { slug: 'kettlebell', name: 'Kettlebell', category: 'FREE_WEIGHTS' },
  { slug: 'barbell-and-plates', name: 'Barbell and plates', category: 'FREE_WEIGHTS' },
  { slug: 'resistance-bands', name: 'Resistance bands', category: 'BANDS' },
  { slug: 'pull-up-bar', name: 'Pull-up bar', category: 'BODYWEIGHT_AID' },
  { slug: 'exercise-mat', name: 'Exercise mat', category: 'BODYWEIGHT_AID' },
  { slug: 'flat-bench', name: 'Flat bench or sturdy step', category: 'BODYWEIGHT_AID' },
  { slug: 'treadmill', name: 'Treadmill', category: 'CARDIO' },
  { slug: 'exercise-bike', name: 'Exercise bike', category: 'CARDIO' },
  { slug: 'rowing-machine', name: 'Rowing machine', category: 'CARDIO' },
  { slug: 'cross-trainer', name: 'Cross-trainer', category: 'CARDIO' },
  { slug: 'cable-machine', name: 'Cable machine', category: 'MACHINE' },
  { slug: 'leg-press', name: 'Leg press machine', category: 'MACHINE' },
] as const satisfies readonly CatalogItem[];

export type CatalogSlug = (typeof CATALOG)[number]['slug'];

export const CATALOG_SLUGS = CATALOG.map((c) => c.slug) as [CatalogSlug, ...CatalogSlug[]];

const BY_SLUG = new Map<string, CatalogItem>(CATALOG.map((c) => [c.slug, c]));

export function catalogItem(slug: string): CatalogItem | undefined {
  return BY_SLUG.get(slug);
}
