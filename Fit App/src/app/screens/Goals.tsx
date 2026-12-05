/** Goals: add, archive, and make a plan for one. Safety refusals are shown with their reason. */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ALLOWED_UNITS, GOAL_TYPE, MAX_ACTIVE_GOALS, MAX_PLAN_WEEKS, type GoalRecord } from '../../domain/validation';
import { GOAL_LABEL, UNIT_LABEL } from '../labels';
import { useStore } from '../store';
import { ErrorNotice, FieldError, Loading, useLoad } from '../ui';

function MakePlan({ goal }: { goal: GoalRecord }) {
  const { repo, changed } = useStore();
  const navigate = useNavigate();
  const [weeks, setWeeks] = useState(6);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [refusal, setRefusal] = useState<{ code: string; message: string } | null>(null);

  async function make() {
    setBusy(true);
    setError(null);
    setRefusal(null);
    try {
      const res = await repo.generatePlanForGoal({ goalId: goal.id, durationWeeks: weeks });
      if (res.ok) {
        changed();
        navigate(`/plans/${res.plan.id}`);
      } else {
        setRefusal(res);
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="make-plan">
      <ErrorNotice error={error} context="Making plan" />
      {refusal && (
        <div className="notice safety" role="alert">
          <p>{refusal.message}</p>
          {refusal.code === 'ONBOARDING_INCOMPLETE' && (
            <p>
              <Link to="/">See what&apos;s left to set up</Link>
            </p>
          )}
          {refusal.code === 'SAFETY_BLOCKED' && (
            <p>
              <Link to="/health">Review your health check</Link>
            </p>
          )}
        </div>
      )}
      <div className="row">
        <div className="field compact">
          <label htmlFor={`weeks-${goal.id}`}>Weeks</label>
          <select id={`weeks-${goal.id}`} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {Array.from({ length: MAX_PLAN_WEEKS }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </div>
        <button type="button" className="btn" onClick={make} disabled={busy}>
          {busy ? 'Making…' : 'Make a plan'}
        </button>
      </div>
    </div>
  );
}

export function Goals() {
  const { repo, changed } = useStore();
  const { data, error: loadError } = useLoad(() => repo.listGoals(), 'Loading goals');
  const [type, setType] = useState<(typeof GOAL_TYPE)[number]>('GENERAL_FITNESS');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const value = f.get('targetValue');
    setBusy(true);
    setError(null);
    try {
      await repo.addGoal({
        type,
        targetValue: value ? Number(value) : undefined,
        targetUnit: value ? f.get('targetUnit') || undefined : undefined,
        targetDate: f.get('targetDate') || undefined,
      });
      form.reset();
      changed();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function archive(id: string) {
    setError(null);
    try {
      await repo.archiveGoal(id);
      changed();
    } catch (err) {
      setError(err);
    }
  }

  if (loadError) return <ErrorNotice error={loadError} context="Loading goals" />;
  if (!data) return <Loading />;
  const active = data.filter((g) => g.status === 'ACTIVE');
  const units = ALLOWED_UNITS[type];

  return (
    <div className="stack">
      <h1>Goals</h1>
      <ErrorNotice error={error} context="Updating goals" />

      {active.length === 0 ? (
        <p>Add a goal below, then make a plan for it.</p>
      ) : (
        <ul className="list">
          {active.map((g) => (
            <li key={g.id} className="goal">
              <div>
                <h2 className="h3">{GOAL_LABEL[g.type]}</h2>
                <p className="meta">
                  {g.targetValue !== null && g.targetUnit ? `Target ${g.targetValue} ${UNIT_LABEL[g.targetUnit]}` : 'No target set'}
                  {g.targetDate ? ` by ${g.targetDate}` : ''}
                </p>
                <MakePlan goal={g} />
              </div>
              <button type="button" className="btn link" onClick={() => archive(g.id)}>
                Archive
              </button>
            </li>
          ))}
        </ul>
      )}

      {active.length < MAX_ACTIVE_GOALS && (
        <form onSubmit={onAdd} className="panel" noValidate>
          <h2>Add a goal</h2>
          <div className="field">
            <label htmlFor="type">What do you want?</label>
            <select id="type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
              {GOAL_TYPE.map((t) => (
                <option key={t} value={t}>{GOAL_LABEL[t]}</option>
              ))}
            </select>
          </div>
          {units.length > 0 && (
            <div className="row">
              <div className="field">
                <label htmlFor="targetValue">Target (optional)</label>
                <input id="targetValue" name="targetValue" type="number" inputMode="decimal" step="0.1" min="0" />
                <FieldError error={error} name="targetValue" />
              </div>
              <div className="field compact">
                <label htmlFor="targetUnit">Unit</label>
                <select id="targetUnit" name="targetUnit">
                  {units.map((u) => (
                    <option key={u} value={u}>{UNIT_LABEL[u]}</option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <div className="field">
            <label htmlFor="targetDate">By when (optional)</label>
            <input id="targetDate" name="targetDate" type="date" />
            <FieldError error={error} name="targetDate" />
          </div>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Adding…' : 'Add goal'}</button>
        </form>
      )}
    </div>
  );
}
