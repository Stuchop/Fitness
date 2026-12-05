/**
 * Typed access to the person's data. Every write is validated with the
 * domain schemas; every read is re-validated, so damaged or tampered records
 * are never shown or used. Limits and duplicate rules live here.
 */
import { z } from 'zod';
import { catalogItem } from '../domain/catalog';
import { generatePlan, GENERATOR_VERSION } from '../domain/planner/generate';
import type { PlannerEquipment } from '../domain/planner/select';
import {
  ALLOWED_UNITS,
  CURRENT_HEALTH_CONSENT_VERSION,
  EquipmentCreateSchema,
  EquipmentRecordSchema,
  EquipmentUpdateSchema,
  FeedbackRecordSchema,
  GoalRecordSchema,
  HealthInputSchema,
  HealthRecordSchema,
  MAX_ACTIVE_GOALS,
  MAX_EQUIPMENT_ITEMS,
  PlanFeedbackSchema,
  PlanGenerateRequestSchema,
  PlanRecordSchema,
  PlanStatusSchema,
  ProfileRecordSchema,
  UNIT_MAX,
  makeGoalCreateSchema,
  makeGoalUpdateSchema,
  makeProfileInputSchema,
  toCustomNameKey,
  toFieldErrors,
  type EquipmentRecord,
  type FeedbackRecord,
  type GoalRecord,
  type HealthRecord,
  type PlanRecord,
  type ProfileRecord,
} from '../domain/validation';
import type { DataStore } from './backend';
import { StorageError } from './errors';
import type { Vault } from './vault';

/** Kept for the whole profile, so feedback history isn't unbounded. */
export const MAX_PLANS = 200;
export const MAX_FEEDBACK = 5000;

const PAIN_MESSAGE =
  'Thanks for telling us. Stop any exercise that causes pain. If the pain is sharp, lasts or comes with swelling, ' +
  'please speak to a doctor or physiotherapist before training that area again.';

export type GenerateResult =
  | { ok: true; plan: PlanRecord }
  | { ok: false; code: 'ONBOARDING_INCOMPLETE' | 'SAFETY_BLOCKED' | 'GENERATION_FAILED'; message: string };

export type Onboarding = { profile: boolean; health: boolean; goals: boolean; equipment: boolean };

function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new StorageError('VALIDATION_FAILED', { fields: toFieldErrors(result.error) });
  return result.data;
}

/** Display name for an equipment record (catalogue name or the person's own name). */
export function equipmentName(e: EquipmentRecord): string {
  return e.source === 'catalog' ? (catalogItem(e.catalogSlug)?.name ?? 'Equipment') : e.customName;
}

export function equipmentCategory(e: EquipmentRecord) {
  return e.source === 'catalog' ? (catalogItem(e.catalogSlug)?.category ?? 'OTHER') : e.customCategory;
}

export class Repository {
  constructor(
    private readonly vault: Vault,
    private readonly now: () => Date = () => new Date(),
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  private stamp() {
    return this.now().toISOString();
  }

  private async getOne<S extends z.ZodType>(store: DataStore, key: string, schema: S): Promise<z.output<S> | null> {
    const raw = await this.vault.read(store, key);
    if (raw === undefined) return null;
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new StorageError('DAMAGED_DATA', { cause: parsed.error });
    return parsed.data;
  }

  private async getMany<S extends z.ZodType>(store: DataStore, schema: S): Promise<{ items: z.output<S>[]; damaged: number }> {
    const { items, damaged } = await this.vault.readAll(store);
    const out: z.output<S>[] = [];
    let bad = damaged;
    for (const { value } of items) {
      const parsed = schema.safeParse(value);
      if (parsed.success) out.push(parsed.data);
      else bad++;
    }
    return { items: out, damaged: bad };
  }

  private async put(store: DataStore, key: string, value: unknown) {
    await this.vault.write([{ type: 'put', store, key, value }]);
  }

  // ── Profile ─────────────────────────────────────────────────

  getProfile(): Promise<ProfileRecord | null> {
    return this.getOne('profile', 'me', ProfileRecordSchema);
  }

  async saveProfile(input: unknown): Promise<ProfileRecord> {
    const v = parseInput(makeProfileInputSchema(this.now()), input);
    const record = ProfileRecordSchema.parse({
      birthYear: v.birthYear,
      sex: v.sex ?? null,
      heightCm: v.heightCm,
      weightKg: v.weightKg,
      fitnessLevel: v.fitnessLevel,
      activityLevel: v.activityLevel,
      daysPerWeek: v.daysPerWeek,
      sessionMinutes: v.sessionMinutes,
      units: v.units,
      updatedAt: this.stamp(),
    });
    await this.put('profile', 'me', record);
    return record;
  }

  // ── Health ──────────────────────────────────────────────────

  getHealth(): Promise<HealthRecord | null> {
    return this.getOne('health', 'me', HealthRecordSchema);
  }

  async saveHealth(input: unknown): Promise<HealthRecord> {
    const v = parseInput(HealthInputSchema, input);
    const now = this.stamp();
    const record = HealthRecordSchema.parse({
      screening: v.screening,
      conditions: v.conditions,
      injuries: v.injuries,
      clinicianClearance: v.clinicianClearance,
      consentVersion: v.consent.version,
      consentAt: now,
      updatedAt: now,
    });
    await this.put('health', 'me', record);
    return record;
  }

  // ── Goals ───────────────────────────────────────────────────

  async listGoals(): Promise<GoalRecord[]> {
    const { items } = await this.getMany('goals', GoalRecordSchema);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private async getGoal(id: string): Promise<GoalRecord> {
    const goal = await this.getOne('goals', id, GoalRecordSchema);
    if (!goal) throw new StorageError('NOT_FOUND');
    return goal;
  }

  async addGoal(input: unknown): Promise<GoalRecord> {
    const v = parseInput(makeGoalCreateSchema(this.now()), input);
    const active = (await this.listGoals()).filter((g) => g.status === 'ACTIVE').length;
    if (active >= MAX_ACTIVE_GOALS) {
      throw new StorageError('LIMIT_REACHED', { message: `You can have up to ${MAX_ACTIVE_GOALS} active goals.` });
    }
    const now = this.stamp();
    const record = GoalRecordSchema.parse({
      id: this.newId(),
      type: v.type,
      targetValue: v.targetValue ?? null,
      targetUnit: v.targetUnit ?? null,
      targetDate: v.targetDate ?? null,
      priority: v.priority,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    });
    await this.put('goals', record.id, record);
    return record;
  }

  async updateGoal(id: string, patch: unknown): Promise<GoalRecord> {
    const v = parseInput(makeGoalUpdateSchema(this.now()), patch);
    const goal = await this.getGoal(id);
    const value = v.targetValue !== undefined ? v.targetValue : goal.targetValue;
    const unit = v.targetUnit !== undefined ? v.targetUnit : goal.targetUnit;
    if ((value === null) !== (unit === null)) {
      throw new StorageError('VALIDATION_FAILED', {
        fields: { [value === null ? 'targetValue' : 'targetUnit']: ['Target value and unit must be given together'] },
      });
    }
    if (unit !== null && !ALLOWED_UNITS[goal.type].includes(unit)) {
      throw new StorageError('VALIDATION_FAILED', { fields: { targetUnit: [`This unit can't be used for this goal`] } });
    }
    if (unit !== null && value !== null && value > UNIT_MAX[unit]) {
      throw new StorageError('VALIDATION_FAILED', { fields: { targetValue: [`Must be at most ${UNIT_MAX[unit]}`] } });
    }
    if (v.status === 'ACTIVE' && goal.status !== 'ACTIVE') {
      const active = (await this.listGoals()).filter((g) => g.status === 'ACTIVE').length;
      if (active >= MAX_ACTIVE_GOALS) throw new StorageError('LIMIT_REACHED');
    }
    const record = GoalRecordSchema.parse({
      ...goal,
      targetValue: value,
      targetUnit: unit,
      targetDate: v.targetDate !== undefined ? v.targetDate : goal.targetDate,
      priority: v.priority ?? goal.priority,
      status: v.status ?? goal.status,
      updatedAt: this.stamp(),
    });
    await this.put('goals', id, record);
    return record;
  }

  archiveGoal(id: string): Promise<GoalRecord> {
    return this.updateGoal(id, { status: 'ARCHIVED' });
  }

  // ── Equipment ───────────────────────────────────────────────

  async listEquipment(): Promise<EquipmentRecord[]> {
    const { items } = await this.getMany('equipment', EquipmentRecordSchema);
    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private isDuplicate(list: EquipmentRecord[], candidate: EquipmentRecord): boolean {
    return list.some(
      (e) =>
        e.id !== candidate.id &&
        e.location === candidate.location &&
        (e.source === 'catalog' && candidate.source === 'catalog'
          ? e.catalogSlug === candidate.catalogSlug
          : e.source === 'custom' && candidate.source === 'custom'
            ? toCustomNameKey(e.customName) === toCustomNameKey(candidate.customName)
            : false),
    );
  }

  async addEquipment(input: unknown): Promise<EquipmentRecord> {
    const v = parseInput(EquipmentCreateSchema, input);
    const list = await this.listEquipment();
    if (list.length >= MAX_EQUIPMENT_ITEMS) {
      throw new StorageError('LIMIT_REACHED', { message: `You can save up to ${MAX_EQUIPMENT_ITEMS} equipment items.` });
    }
    const now = this.stamp();
    const shared = {
      id: this.newId(),
      quantity: v.quantity,
      location: v.location,
      minLoadKg: v.minLoadKg ?? null,
      maxLoadKg: v.maxLoadKg ?? null,
      createdAt: now,
      updatedAt: now,
    };
    const record = EquipmentRecordSchema.parse(
      v.source === 'catalog'
        ? { source: 'catalog', catalogSlug: v.catalogSlug, ...shared }
        : { source: 'custom', customName: v.customName, customCategory: v.customCategory, ...shared },
    );
    if (this.isDuplicate(list, record)) {
      throw new StorageError('DUPLICATE', { message: 'You already have this item in that location.' });
    }
    await this.put('equipment', record.id, record);
    return record;
  }

  async updateEquipment(id: string, patch: unknown): Promise<EquipmentRecord> {
    const v = parseInput(EquipmentUpdateSchema, patch);
    const list = await this.listEquipment();
    const item = list.find((e) => e.id === id);
    if (!item) throw new StorageError('NOT_FOUND');
    if (item.source === 'catalog' && (v.customName !== undefined || v.customCategory !== undefined)) {
      throw new StorageError('VALIDATION_FAILED', { fields: { customName: ["Items from the list can't be renamed"] } });
    }
    const minLoadKg = v.minLoadKg !== undefined ? v.minLoadKg : item.minLoadKg;
    const maxLoadKg = v.maxLoadKg !== undefined ? v.maxLoadKg : item.maxLoadKg;
    if (minLoadKg !== null && maxLoadKg !== null && minLoadKg > maxLoadKg) {
      throw new StorageError('VALIDATION_FAILED', { fields: { maxLoadKg: ['Max load must be at least min load'] } });
    }
    const record = EquipmentRecordSchema.parse({
      ...item,
      ...(item.source === 'custom'
        ? { customName: v.customName ?? item.customName, customCategory: v.customCategory ?? item.customCategory }
        : {}),
      quantity: v.quantity ?? item.quantity,
      location: v.location ?? item.location,
      minLoadKg,
      maxLoadKg,
      updatedAt: this.stamp(),
    });
    if (this.isDuplicate(list, record)) throw new StorageError('DUPLICATE');
    await this.put('equipment', id, record);
    return record;
  }

  async removeEquipment(id: string): Promise<void> {
    if (!(await this.vault.read('equipment', id))) throw new StorageError('NOT_FOUND');
    await this.vault.write([{ type: 'delete', store: 'equipment', key: id }]);
  }

  // ── Plans ───────────────────────────────────────────────────

  async listPlans(): Promise<PlanRecord[]> {
    const { items } = await this.getMany('plans', PlanRecordSchema);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getPlan(id: string): Promise<PlanRecord> {
    const plan = await this.getOne('plans', id, PlanRecordSchema);
    if (!plan) throw new StorageError('NOT_FOUND');
    return plan;
  }

  /** Equipment in the shape the planner needs. */
  async plannerEquipment(): Promise<PlannerEquipment[]> {
    return (await this.listEquipment()).map((e) => ({
      id: e.id,
      name: equipmentName(e),
      category: equipmentCategory(e),
      minLoadKg: e.minLoadKg,
      maxLoadKg: e.maxLoadKg,
    }));
  }

  /** Generates and saves a plan for one of the person's goals. Safety refusals are returned, not thrown. */
  async generatePlanForGoal(input: unknown): Promise<GenerateResult> {
    const req = parseInput(PlanGenerateRequestSchema.extend({ variant: z.int().min(0).max(1000).default(0) }), input);
    const goal = await this.getGoal(req.goalId);
    if (goal.status !== 'ACTIVE') throw new StorageError('NOT_FOUND', { message: 'That goal is archived.' });
    if ((await this.listPlans()).length >= MAX_PLANS) {
      throw new StorageError('LIMIT_REACHED', { message: `You can keep up to ${MAX_PLANS} plans. Delete some old ones first.` });
    }

    const [profile, health, equipment] = await Promise.all([this.getProfile(), this.getHealth(), this.plannerEquipment()]);
    const result = generatePlan({
      profile: profile && {
        birthYear: profile.birthYear,
        heightCm: profile.heightCm,
        weightKg: profile.weightKg,
        fitnessLevel: profile.fitnessLevel,
        daysPerWeek: profile.daysPerWeek,
        sessionMinutes: profile.sessionMinutes,
      },
      health: health && {
        screening: health.screening,
        conditions: health.conditions,
        injuries: health.injuries,
        clinicianClearance: health.clinicianClearance,
        consentVersion: health.consentVersion,
      },
      goal: {
        type: goal.type,
        targetValue: goal.targetValue,
        targetUnit: goal.targetUnit,
        targetDate: goal.targetDate ? new Date(`${goal.targetDate}T00:00:00Z`) : null,
      },
      equipment,
      durationWeeks: req.durationWeeks,
      variant: req.variant,
      now: this.now(),
    } as Parameters<typeof generatePlan>[0]);

    if (!result.ok) {
      if (result.violations) console.warn('Planner produced an unsafe plan; refused', { count: result.violations.length });
      return { ok: false, code: result.code, message: result.message };
    }

    const now = this.stamp();
    const record = PlanRecordSchema.parse({
      id: this.newId(),
      goalId: goal.id,
      title: result.plan.title,
      durationWeeks: result.plan.weeks.length,
      content: result.plan,
      status: 'ACTIVE',
      generatorVersion: GENERATOR_VERSION,
      seed: result.seed,
      inputHash: result.inputHash,
      createdAt: now,
      updatedAt: now,
    });
    await this.put('plans', record.id, record);
    return { ok: true, plan: record };
  }

  async setPlanStatus(id: string, status: unknown): Promise<PlanRecord> {
    const s = parseInput(PlanStatusSchema, status);
    const plan = await this.getPlan(id);
    const record = PlanRecordSchema.parse({ ...plan, status: s, updatedAt: this.stamp() });
    await this.put('plans', id, record);
    return record;
  }

  /** Deletes a plan and its feedback together. */
  async deletePlan(id: string): Promise<void> {
    await this.getPlan(id);
    const feedback = await this.listFeedback(id);
    await this.vault.write([
      { type: 'delete', store: 'plans', key: id },
      ...feedback.map((f) => ({ type: 'delete' as const, store: 'feedback' as const, key: f.id })),
    ]);
  }

  // ── Feedback ────────────────────────────────────────────────

  async listFeedback(planId?: string): Promise<FeedbackRecord[]> {
    const { items } = await this.getMany('feedback', FeedbackRecordSchema);
    return items.filter((f) => planId === undefined || f.planId === planId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  /** Records how a session went. `wN-sM` must be the Mth session of week N in this plan. */
  async addFeedback(planId: string, input: unknown): Promise<{ record: FeedbackRecord; safetyMessage?: string }> {
    const v = parseInput(PlanFeedbackSchema, input);
    const plan = await this.getPlan(planId);
    const [, week, session] = /^w(\d+)-s(\d+)$/.exec(v.sessionRef) ?? [];
    if (!plan.content.weeks[Number(week) - 1]?.sessions[Number(session) - 1]) {
      throw new StorageError('VALIDATION_FAILED', { fields: { sessionRef: ["That session isn't in this plan"] } });
    }
    if ((await this.listFeedback()).length >= MAX_FEEDBACK) throw new StorageError('LIMIT_REACHED');
    const record = FeedbackRecordSchema.parse({
      id: this.newId(),
      planId,
      sessionRef: v.sessionRef,
      difficulty: v.difficulty,
      painReported: v.painReported,
      painArea: v.painArea ?? null,
      createdAt: this.stamp(),
    });
    await this.put('feedback', record.id, record);
    return record.painReported ? { record, safetyMessage: PAIN_MESSAGE } : { record };
  }

  // ── Overview ────────────────────────────────────────────────

  async onboarding(): Promise<Onboarding> {
    const [profile, health, goals, equipment] = await Promise.all([
      this.getProfile(),
      this.getHealth(),
      this.listGoals(),
      this.listEquipment(),
    ]);
    return {
      profile: profile !== null,
      health: health?.consentVersion === CURRENT_HEALTH_CONSENT_VERSION,
      goals: goals.some((g) => g.status === 'ACTIVE'),
      equipment: equipment.length > 0,
    };
  }

  /** Number of stored records that failed decryption or validation (shown in Settings). */
  async damagedCount(): Promise<number> {
    const counts = await Promise.all([
      this.getMany('goals', GoalRecordSchema),
      this.getMany('equipment', EquipmentRecordSchema),
      this.getMany('plans', PlanRecordSchema),
      this.getMany('feedback', FeedbackRecordSchema),
    ]);
    let total = counts.reduce((t, c) => t + c.damaged, 0);
    for (const [store, schema] of [['profile', ProfileRecordSchema], ['health', HealthRecordSchema]] as const) {
      try {
        await this.getOne(store, 'me', schema);
      } catch (err) {
        if (err instanceof StorageError && err.code === 'DAMAGED_DATA') total++;
        else throw err;
      }
    }
    return total;
  }
}
