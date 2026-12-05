// Storage layer: vault (passcode, encryption, lock-out), repository
// (validation, limits, duplicates, damaged records) and backups (untrusted
// import files). Runs against MemoryBackend, so no browser is needed.
//
// Mapping of the project's 400/401/403 rule to this offline app:
//   400 → VALIDATION_FAILED / IMPORT_INVALID
//   401 → LOCKED / WRONG_PASSCODE / IMPORT_NEEDS_PASSCODE
//   403 → TOO_MANY_ATTEMPTS / LIMIT_REACHED

import { describe, expect, it } from 'vitest';
import { exportBackup, MAX_BACKUP_BYTES, readBackup, restoreBackup } from '@/storage/backup';
import { MemoryBackend, type Backend, type BatchOp } from '@/storage/backend';
import { isStorageError, type StorageErrorCode } from '@/storage/errors';
import { Repository } from '@/storage/repository';
import { FREE_ATTEMPTS, Vault } from '@/storage/vault';
import { FIXED_NOW, validCustomEquipment, validHealth, validProfile } from '../fixtures';

const ITER = 100_000; // fast KDF for tests; production uses 600k

async function expectCode(p: Promise<unknown>, code: StorageErrorCode) {
  try {
    await p;
  } catch (err) {
    if (isStorageError(err) && err.code === code) return err;
    throw new Error(`expected ${code}, got ${isStorageError(err) ? err.code : String(err)}`);
  }
  throw new Error(`expected ${code}, but it resolved`);
}

function setup(clock = { t: FIXED_NOW.getTime() }) {
  const backend = new MemoryBackend();
  const now = () => new Date(clock.t);
  const vault = new Vault(backend, { iterations: ITER, now });
  const repo = new Repository(vault, now);
  return { backend, vault, repo, clock };
}

async function seeded() {
  const s = setup();
  await s.repo.saveProfile(validProfile());
  await s.repo.saveHealth({ ...validHealth(), injuries: [] });
  const goal = await s.repo.addGoal({ type: 'GENERAL_FITNESS' });
  await s.repo.addEquipment(validCustomEquipment());
  const res = await s.repo.generatePlanForGoal({ goalId: goal.id, durationWeeks: 4 });
  if (!res.ok) throw new Error(res.message);
  return { ...s, goal, plan: res.plan };
}

// ─────────────────────────────────────────────────────────────
// Vault
// ─────────────────────────────────────────────────────────────

describe('vault', () => {
  it('stores plain records when no passcode is set', async () => {
    const { backend, repo } = setup();
    await repo.saveProfile(validProfile());
    const raw = (await backend.get('profile', 'me')) as Record<string, unknown>;
    expect(raw.heightCm).toBe(175);
  });

  it('encrypts every record once a passcode is set, and nothing readable is left', async () => {
    const { backend, vault } = await seeded();
    await vault.setPasscode('correct horse');
    for (const store of ['profile', 'health', 'goals', 'equipment', 'plans'] as const) {
      for (const { value } of await backend.getAll(store)) {
        expect(Object.keys(value as object).sort()).toEqual(['ct', 'enc', 'iv']);
        expect(JSON.stringify(value)).not.toMatch(/Sandbag|GENERAL_FITNESS|175/);
      }
    }
  });

  it('rejects short passcodes (400)', async () => {
    const { vault } = setup();
    await expectCode(vault.setPasscode('12345'), 'VALIDATION_FAILED');
  });

  it('refuses a second setPasscode', async () => {
    const { vault } = setup();
    await vault.setPasscode('correct horse');
    await expectCode(vault.setPasscode('another one'), 'PASSCODE_ALREADY_SET');
  });

  it('blocks reads and writes while locked (401) and allows them after unlock', async () => {
    const { vault, repo } = await seeded();
    await vault.setPasscode('correct horse');
    vault.lock();
    expect(await vault.isLocked()).toBe(true);
    await expectCode(repo.getProfile(), 'LOCKED');
    await expectCode(repo.listGoals(), 'LOCKED');
    await expectCode(repo.addGoal({ type: 'BUILD_STRENGTH' }), 'LOCKED');
    await vault.unlock('correct horse');
    expect((await repo.getProfile())?.heightCm).toBe(175);
  });

  it('rejects a wrong passcode (401)', async () => {
    const { vault } = setup();
    await vault.setPasscode('correct horse');
    vault.lock();
    await expectCode(vault.unlock('wrong horse'), 'WRONG_PASSCODE');
    expect(await vault.isLocked()).toBe(true);
  });

  it('locks out after repeated wrong passcodes (403), even for the right one, until the wait ends', async () => {
    const { vault, clock } = setup();
    await vault.setPasscode('correct horse');
    vault.lock();
    for (let i = 1; i < FREE_ATTEMPTS; i++) await expectCode(vault.unlock('nope nope'), 'WRONG_PASSCODE');
    await expectCode(vault.unlock('nope nope'), 'TOO_MANY_ATTEMPTS');
    await expectCode(vault.unlock('correct horse'), 'TOO_MANY_ATTEMPTS');
    clock.t += 31_000;
    await vault.unlock('correct horse');
    expect((await vault.getMeta()).failedUnlocks).toBe(0);
  });

  it('lock-out time grows and is capped at 15 minutes', async () => {
    const { vault, clock } = setup();
    await vault.setPasscode('correct horse');
    vault.lock();
    let longest = 0;
    for (let i = 0; i < 15; i++) {
      await vault.unlock('nope nope').catch(() => undefined);
      const until = (await vault.getMeta()).lockoutUntil;
      if (until) {
        const wait = new Date(until).getTime() - clock.t;
        expect(wait >= longest).toBe(true);
        longest = wait;
        clock.t += wait;
      }
    }
    expect(longest).toBe(15 * 60_000);
  });

  it('changes the passcode: old one stops working, data still readable', async () => {
    const { vault, repo } = await seeded();
    await vault.setPasscode('correct horse');
    await vault.changePasscode('correct horse', 'battery staple');
    vault.lock();
    await expectCode(vault.unlock('correct horse'), 'WRONG_PASSCODE');
    await vault.unlock('battery staple');
    expect((await repo.listEquipment()).length).toBe(1);
  });

  it('change and remove need the current passcode', async () => {
    const { vault } = setup();
    await vault.setPasscode('correct horse');
    await expectCode(vault.changePasscode('wrong horse', 'battery staple'), 'WRONG_PASSCODE');
    await expectCode(vault.removePasscode('wrong horse'), 'WRONG_PASSCODE');
  });

  it('removing the passcode decrypts everything', async () => {
    const { vault, backend, repo } = await seeded();
    await vault.setPasscode('correct horse');
    await vault.removePasscode('correct horse');
    expect(await vault.hasPasscode()).toBe(false);
    expect(((await backend.get('profile', 'me')) as { heightCm: number }).heightCm).toBe(175);
    expect((await repo.listPlans()).length).toBe(1);
  });

  it('re-keying is atomic: if the write fails, the old passcode and data still work', async () => {
    const inner = new MemoryBackend();
    let fail = false;
    const flaky: Backend = {
      get: (s, k) => inner.get(s, k),
      getAll: (s) => inner.getAll(s),
      batch: (ops: BatchOp[]) => (fail ? Promise.reject(new Error('disk full')) : inner.batch(ops)),
    };
    const vault = new Vault(flaky, { iterations: ITER, now: () => FIXED_NOW });
    const repo = new Repository(vault, () => FIXED_NOW);
    await repo.saveProfile(validProfile());
    await vault.setPasscode('correct horse');
    fail = true;
    let threw = false;
    await vault.changePasscode('correct horse', 'battery staple').catch(() => (threw = true));
    expect(threw).toBe(true);
    fail = false;
    vault.lock();
    await vault.unlock('correct horse');
    expect((await repo.getProfile())?.heightCm).toBe(175);
  });

  it('detects tampered ciphertext as damaged data', async () => {
    const { vault, backend, repo } = await seeded();
    await vault.setPasscode('correct horse');
    const ev = (await backend.get('profile', 'me')) as { enc: 1; iv: string; ct: string };
    const bytes = Buffer.from(ev.ct, 'base64');
    bytes[0] ^= 0xff;
    backend.rawPut('profile', 'me', { ...ev, ct: bytes.toString('base64') });
    await expectCode(repo.getProfile(), 'DAMAGED_DATA');
  });

  it('detects a record swapped between keys (AAD binds store and key)', async () => {
    const { vault, backend, repo, goal } = await seeded();
    const other = await repo.addGoal({ type: 'BUILD_STRENGTH' });
    await vault.setPasscode('correct horse');
    backend.rawPut('goals', other.id, await backend.get('goals', goal.id));
    const goals = await repo.listGoals();
    expect(goals.length).toBe(1);
    expect(await repo.damagedCount()).toBe(1);
  });

  it('erasing everything removes data and the passcode', async () => {
    const { vault, repo } = await seeded();
    await vault.setPasscode('correct horse');
    await vault.eraseEverything();
    expect(await vault.hasPasscode()).toBe(false);
    expect(await repo.getProfile()).toBeNull();
    expect((await repo.listPlans()).length).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────
// Repository
// ─────────────────────────────────────────────────────────────

describe('repository', () => {
  it('saves and reads back a profile (happy path)', async () => {
    const { repo } = setup();
    const p = await repo.saveProfile(validProfile());
    expect(p.updatedAt).toBe(FIXED_NOW.toISOString());
    expect((await repo.getProfile())?.daysPerWeek).toBe(3);
  });

  it.each([
    ['under 18', { birthYear: FIXED_NOW.getUTCFullYear() - 17 }],
    ['unknown field', { isAdmin: true }],
    ['string height', { heightCm: '175' }],
    ['script in units', { units: '<script>' }],
  ])('rejects an invalid profile: %s (400)', async (_label, patch) => {
    const { repo } = setup();
    const err = await expectCode(repo.saveProfile({ ...validProfile(), ...patch }), 'VALIDATION_FAILED');
    expect(Object.keys(err.fields ?? {}).length).toBeGreaterThan(0);
  });

  it('requires current health consent', async () => {
    const { repo } = setup();
    await expectCode(repo.saveHealth({ ...validHealth(), consent: { accepted: true, version: '2020-01-01' } }), 'VALIDATION_FAILED');
  });

  it('allows at most 5 active goals (403-equivalent)', async () => {
    const { repo } = setup();
    for (let i = 0; i < 5; i++) await repo.addGoal({ type: 'GENERAL_FITNESS' });
    await expectCode(repo.addGoal({ type: 'BUILD_STRENGTH' }), 'LIMIT_REACHED');
    const [first] = await repo.listGoals();
    await repo.archiveGoal(first.id);
    await repo.addGoal({ type: 'BUILD_STRENGTH' });
    await expectCode(repo.updateGoal(first.id, { status: 'ACTIVE' }), 'LIMIT_REACHED');
  });

  it('checks merged target value and unit on goal update', async () => {
    const { repo } = setup();
    const g = await repo.addGoal({ type: 'LOSE_WEIGHT', targetValue: 5, targetUnit: 'KG' });
    await expectCode(repo.updateGoal(g.id, { targetValue: null }), 'VALIDATION_FAILED');
    await expectCode(repo.updateGoal(g.id, { targetValue: 9999 }), 'VALIDATION_FAILED');
    expect((await repo.updateGoal(g.id, { targetValue: 7 })).targetValue).toBe(7);
  });

  it('returns NOT_FOUND for unknown ids', async () => {
    const { repo } = setup();
    const id = '00000000-0000-4000-8000-000000000000';
    await expectCode(repo.updateGoal(id, { priority: 2 }), 'NOT_FOUND');
    await expectCode(repo.getPlan(id), 'NOT_FOUND');
    await expectCode(repo.removeEquipment(id), 'NOT_FOUND');
  });

  it('rejects duplicate equipment in the same location, case-insensitively', async () => {
    const { repo } = setup();
    await repo.addEquipment(validCustomEquipment());
    await expectCode(repo.addEquipment({ ...validCustomEquipment(), customName: 'SANDBAG (20KG)' }), 'DUPLICATE');
    await repo.addEquipment({ ...validCustomEquipment(), location: 'GYM' });
    await repo.addEquipment({ source: 'catalog', catalogSlug: 'kettlebell', quantity: 1, location: 'HOME' });
    await expectCode(repo.addEquipment({ source: 'catalog', catalogSlug: 'kettlebell', quantity: 2, location: 'HOME' }), 'DUPLICATE');
  });

  it('caps equipment at 50 items', async () => {
    const { repo } = setup();
    for (let i = 0; i < 50; i++) await repo.addEquipment({ ...validCustomEquipment(), customName: `Item ${i}` });
    await expectCode(repo.addEquipment({ ...validCustomEquipment(), customName: 'One more' }), 'LIMIT_REACHED');
  });

  it("won't rename catalogue equipment, and checks load range on update", async () => {
    const { repo } = setup();
    const kb = await repo.addEquipment({ source: 'catalog', catalogSlug: 'kettlebell', quantity: 1, location: 'HOME', minLoadKg: 8, maxLoadKg: 16 });
    await expectCode(repo.updateEquipment(kb.id, { customName: 'Mine' }), 'VALIDATION_FAILED');
    await expectCode(repo.updateEquipment(kb.id, { minLoadKg: 20 }), 'VALIDATION_FAILED');
  });

  it('rejects unsafe custom equipment names', async () => {
    const { repo } = setup();
    for (const name of ['<img src=x onerror=alert(1)>', 'a\u0000b', "'; DROP TABLE x;--"]) {
      await expectCode(repo.addEquipment({ ...validCustomEquipment(), customName: name }), 'VALIDATION_FAILED');
    }
  });

  it('refuses to plan before onboarding is complete', async () => {
    const { repo } = setup();
    const g = await repo.addGoal({ type: 'GENERAL_FITNESS' });
    const res = await repo.generatePlanForGoal({ goalId: g.id, durationWeeks: 4 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('ONBOARDING_INCOMPLETE');
  });

  it('refuses to plan when screening needs a clinician (no plan saved)', async () => {
    const { repo } = setup();
    await repo.saveProfile(validProfile());
    await repo.saveHealth({ ...validHealth(), screening: { ...validHealth().screening, chestPain: true }, clinicianClearance: false });
    const g = await repo.addGoal({ type: 'GENERAL_FITNESS' });
    const res = await repo.generatePlanForGoal({ goalId: g.id, durationWeeks: 4 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('SAFETY_BLOCKED');
    expect((await repo.listPlans()).length).toBe(0);
  });

  it('generates, stores and re-reads a valid plan', async () => {
    const { repo, plan } = await seeded();
    expect(plan.content.weeks.length).toBe(4);
    expect((await repo.getPlan(plan.id)).seed).toBe(plan.seed);
    expect((await repo.onboarding())).toEqual({ profile: true, health: true, goals: true, equipment: true });
  });

  it('rejects out-of-range plan length (400)', async () => {
    const { repo, goal } = await seeded();
    await expectCode(repo.generatePlanForGoal({ goalId: goal.id, durationWeeks: 17 }), 'VALIDATION_FAILED');
    await expectCode(repo.generatePlanForGoal({ goalId: 'not-a-uuid', durationWeeks: 4 }), 'VALIDATION_FAILED');
  });

  it('records feedback only for sessions that exist, with a pain safety message', async () => {
    const { repo, plan } = await seeded();
    const ok = await repo.addFeedback(plan.id, { sessionRef: 'w1-s1', difficulty: 3, painReported: true, painArea: 'KNEE' });
    expect(ok.safetyMessage).toMatch(/doctor or physiotherapist/);
    await expectCode(repo.addFeedback(plan.id, { sessionRef: 'w9-s1', difficulty: 3, painReported: false }), 'VALIDATION_FAILED');
    await expectCode(repo.addFeedback(plan.id, { sessionRef: 'w1-s1', difficulty: 3, painReported: true }), 'VALIDATION_FAILED');
  });

  it('deleting a plan also deletes its feedback', async () => {
    const { repo, plan } = await seeded();
    await repo.addFeedback(plan.id, { sessionRef: 'w1-s1', difficulty: 2, painReported: false });
    await repo.deletePlan(plan.id);
    expect((await repo.listFeedback()).length).toBe(0);
  });

  it('skips damaged records instead of showing them, and counts them', async () => {
    const { repo, backend } = await seeded();
    backend.rawPut('goals', 'bad', { type: 'GENERAL_FITNESS', __proto__: { admin: true } });
    backend.rawPut('equipment', 'bad2', { source: 'custom', customName: '<script>' });
    expect((await repo.listGoals()).length).toBe(1);
    expect((await repo.listEquipment()).length).toBe(1);
    expect(await repo.damagedCount()).toBe(2);
  });
});

// ─────────────────────────────────────────────────────────────
// Backups
// ─────────────────────────────────────────────────────────────

describe('backup', () => {
  it('round-trips a plain backup to a fresh device', async () => {
    const src = await seeded();
    const text = await exportBackup(src.repo, src.vault, { now: FIXED_NOW });
    expect((await src.vault.getMeta()).lastBackupAt).toBe(FIXED_NOW.toISOString());
    const dest = setup();
    const { data, summary } = await readBackup(text);
    expect(summary).toEqual({
      exportedAt: FIXED_NOW.toISOString(), encrypted: false, hasProfile: true, hasHealth: true,
      goals: 1, equipment: 1, plans: 1, feedback: 0,
    });
    await restoreBackup(dest.vault, data);
    expect((await dest.repo.getPlan(src.plan.id)).title).toBe(src.plan.title);
  });

  it('round-trips a protected backup and hides its contents', async () => {
    const src = await seeded();
    const text = await exportBackup(src.repo, src.vault, { passcode: 'backup pass', iterations: ITER });
    expect(text).not.toMatch(/Sandbag|GENERAL_FITNESS/);
    await expectCode(readBackup(text), 'IMPORT_NEEDS_PASSCODE');
    await expectCode(readBackup(text, 'wrong pass'), 'WRONG_PASSCODE');
    expect((await readBackup(text, 'backup pass')).summary.encrypted).toBe(true);
  });

  it('restoring into a passcode-protected device encrypts the imported data', async () => {
    const src = await seeded();
    const text = await exportBackup(src.repo, src.vault);
    const dest = setup();
    await dest.vault.setPasscode('correct horse');
    await restoreBackup(dest.vault, (await readBackup(text)).data);
    const raw = await dest.backend.get('profile', 'me');
    expect(Object.keys(raw as object).sort()).toEqual(['ct', 'enc', 'iv']);
  });

  it('import replaces everything rather than merging', async () => {
    const src = await seeded();
    const text = await exportBackup(src.repo, src.vault);
    const dest = await seeded();
    await restoreBackup(dest.vault, (await readBackup(text)).data);
    expect((await dest.repo.listPlans()).map((p) => p.id)).toEqual([src.plan.id]);
  });

  async function plainFile() {
    const src = await seeded();
    return JSON.parse(await exportBackup(src.repo, src.vault));
  }

  it.each([
    ['not JSON', async () => '{nope'],
    ['wrong format', async () => JSON.stringify({ ...(await plainFile()), format: 'something-else' })],
    ['wrong version', async () => JSON.stringify({ ...(await plainFile()), version: 2 })],
    ['unknown top-level field', async () => JSON.stringify({ ...(await plainFile()), extra: 1 })],
    ['unknown record field', async () => {
      const f = await plainFile();
      f.data.goals[0].isAdmin = true;
      return JSON.stringify(f);
    }],
    ['__proto__ key', async () => {
      const f = JSON.stringify(await plainFile());
      expect(f.includes('"goals":[')).toBe(true);
      return f.replace('"goals":[', '"__proto__":{"polluted":true},"goals":[');
    }],
    ['script in a custom name', async () => {
      const f = await plainFile();
      f.data.equipment[0].customName = '<script>alert(1)</script>';
      return JSON.stringify(f);
    }],
    ['feedback for a missing plan', async () => {
      const f = await plainFile();
      f.data.feedback.push({ id: '11111111-1111-4111-8111-111111111111', planId: '22222222-2222-4222-8222-222222222222', sessionRef: 'w1-s1', difficulty: 3, painReported: false, painArea: null, createdAt: FIXED_NOW.toISOString() });
      return JSON.stringify(f);
    }],
    ['duplicate ids', async () => {
      const f = await plainFile();
      f.data.goals.push(f.data.goals[0]);
      return JSON.stringify(f);
    }],
  ])('rejects a bad backup: %s (400)', async (_label, make) => {
    await expectCode(readBackup(await make()), 'IMPORT_INVALID');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects files over 2 MB before parsing', async () => {
    await expectCode(readBackup(' '.repeat(MAX_BACKUP_BYTES + 1)), 'IMPORT_INVALID');
  });

  it('a rejected import leaves existing data untouched', async () => {
    const dest = await seeded();
    await readBackup('{"format":"personal-fitness-planner-backup"}').catch(() => undefined);
    expect((await dest.repo.listPlans()).length).toBe(1);
  });
});
