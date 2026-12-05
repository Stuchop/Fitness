/**
 * One plan, laid out like a gym whiteboard. Each session can be marked with
 * how it went. Printing hides health-related wording and app controls.
 */
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { exerciseBySlug } from '../../domain/exercises';
import { GENTLE_NOTE } from '../../domain/planner/generate';
import { BODY_AREA, type PlanRecord } from '../../domain/validation';
import { equipmentName } from '../../storage/repository';
import { AREA_LABEL, DAY_NAMES, formatDuration, formatLoad } from '../labels';
import { useStore } from '../store';
import { ErrorNotice, Loading, useLoad } from '../ui';

type Session = PlanRecord['content']['weeks'][number]['sessions'][number];
type Units = 'METRIC' | 'IMPERIAL';

const nameOf = (slug: string) => exerciseBySlug(slug)?.name ?? slug;

function FeedbackForm({ planId, sessionRef, done }: { planId: string; sessionRef: string; done: boolean }) {
  const { repo, changed } = useStore();
  const [pain, setPain] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    try {
      const res = await repo.addFeedback(planId, {
        sessionRef,
        difficulty: Number(f.get('difficulty')),
        painReported: pain,
        painArea: pain ? f.get('painArea') : undefined,
      });
      setMessage(res.safetyMessage ?? 'Logged. Nice work.');
      changed();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <details className="feedback no-print">
      <summary>{done ? 'Done. Log again' : 'Log this session'}</summary>
      <form onSubmit={onSubmit} noValidate>
        <ErrorNotice error={error} context="Logging session" />
        {message && <p className={pain ? 'notice safety' : 'notice ok'} role="status">{message}</p>}
        <fieldset>
          <legend>How hard was it?</legend>
          <div className="scale">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n}>
                <input type="radio" name="difficulty" value={n} defaultChecked={n === 3} />
                {n === 1 ? '1 Easy' : n === 5 ? '5 Too hard' : n}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="check">
          <input id={`pain-${sessionRef}`} type="checkbox" checked={pain} onChange={(e) => setPain(e.target.checked)} />
          <label htmlFor={`pain-${sessionRef}`}>Something hurt</label>
        </div>
        {pain && (
          <div className="field compact">
            <label htmlFor={`area-${sessionRef}`}>Where?</label>
            <select id={`area-${sessionRef}`} name="painArea">
              {BODY_AREA.map((a) => (
                <option key={a} value={a}>{AREA_LABEL[a]}</option>
              ))}
            </select>
          </div>
        )}
        <button type="submit" className="btn secondary">Save</button>
      </form>
    </details>
  );
}

function SessionBlock({
  session, weekNo, index, planId, kit, units, done,
}: {
  session: Session; weekNo: number; index: number; planId: string; kit: Map<string, string>; units: Units; done: boolean;
}) {
  const ref = `w${weekNo}-s${index + 1}`;
  return (
    <article className={done ? 'session done' : 'session'} aria-labelledby={`h-${ref}`}>
      <div className="session-day" aria-hidden="true">
        <span>Day</span>
        <strong>{session.day}</strong>
      </div>
      <div>
        <h3 id={`h-${ref}`}>
          <span className="visually-hidden">{DAY_NAMES[session.day - 1]}: </span>
          {session.focus}
        </h3>
        {session.warmup.length > 0 && (
          <p className="warm">Warm up: {session.warmup.map((w) => `${nameOf(w.exerciseSlug)} ${formatDuration(w.durationSec)}`).join(', ')}</p>
        )}
        {session.exercises.map((ex, i) => {
          const lib = exerciseBySlug(ex.exerciseSlug);
          const dose = ex.reps !== undefined ? `${ex.sets} × ${ex.reps}` : `${ex.sets} × ${formatDuration(ex.durationSec ?? 0)}`;
          const kitName = ex.equipmentRef === 'bodyweight' ? null : kit.get(ex.equipmentRef) ?? 'your kit';
          return (
            <div className="drill" key={i}>
              <span className="drill-name">{lib?.name ?? ex.exerciseSlug}</span>
              <span className="drill-dose">{dose}</span>
              <span className="drill-detail">
                {[
                  kitName && `${kitName}${ex.loadKg !== undefined ? `, ${formatLoad(ex.loadKg, units)}` : ''}`,
                  `rest ${formatDuration(ex.restSec)}`,
                  `effort ${ex.rpe}/10`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                {lib?.cue ? <span className="cue">{lib.cue}</span> : null}
              </span>
            </div>
          );
        })}
        {session.cooldown.length > 0 && (
          <p className="warm">Cool down: {session.cooldown.map((w) => `${nameOf(w.exerciseSlug)} ${formatDuration(w.durationSec)}`).join(', ')}</p>
        )}
        <FeedbackForm planId={planId} sessionRef={ref} done={done} />
      </div>
    </article>
  );
}

export function PlanView() {
  const { id = '' } = useParams();
  const { repo, changed } = useStore();
  const navigate = useNavigate();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const { data, error: loadError } = useLoad(async () => {
    const [plan, equipment, feedback, profile] = await Promise.all([
      repo.getPlan(id),
      repo.listEquipment(),
      repo.listFeedback(id),
      repo.getProfile(),
    ]);
    return {
      plan,
      kit: new Map(equipment.map((e) => [e.id, equipmentName(e)])),
      done: new Set(feedback.map((f) => f.sessionRef)),
      units: (profile?.units ?? 'METRIC') as Units,
    };
  }, 'Loading plan');

  if (loadError) {
    return (
      <>
        <ErrorNotice error={loadError} context="Loading plan" />
        <Link to="/plans">Back to plans</Link>
      </>
    );
  }
  if (!data) return <Loading />;
  const { plan, kit, done, units } = data;

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const shuffle = () =>
    act(async () => {
      if (!plan.goalId) return;
      const variant = crypto.getRandomValues(new Uint16Array(1))[0] % 1000 + 1;
      const res = await repo.generatePlanForGoal({ goalId: plan.goalId, durationWeeks: plan.durationWeeks, variant });
      if (!res.ok) {
        setNotice(res.message);
        return;
      }
      await repo.setPlanStatus(plan.id, 'ARCHIVED');
      changed();
      navigate(`/plans/${res.plan.id}`, { replace: true });
    });

  const setStatus = (status: 'ACTIVE' | 'ARCHIVED') =>
    act(async () => {
      await repo.setPlanStatus(plan.id, status);
      changed();
    });

  const remove = () =>
    act(async () => {
      if (!window.confirm('Delete this plan and its session log? This cannot be undone.')) return;
      await repo.deletePlan(plan.id);
      changed();
      navigate('/plans', { replace: true });
    });

  const safety = plan.content.safetyNotes;
  const gentle = safety.endsWith(GENTLE_NOTE);

  return (
    <div className="plan">
      <h1>{plan.title}</h1>
      <ErrorNotice error={error} context="Updating plan" />
      {notice && <p className="notice safety" role="alert">{notice}</p>}

      <div className="row no-print">
        <button type="button" className="btn" onClick={() => window.print()}>Print</button>
        {plan.goalId && plan.status === 'ACTIVE' && (
          <button type="button" className="btn secondary" onClick={shuffle} disabled={busy}>Shuffle exercises</button>
        )}
        {plan.status === 'ACTIVE' ? (
          <button type="button" className="btn secondary" onClick={() => setStatus('ARCHIVED')} disabled={busy}>Archive</button>
        ) : (
          <button type="button" className="btn secondary" onClick={() => setStatus('ACTIVE')} disabled={busy}>Restore</button>
        )}
        <button type="button" className="btn link" onClick={remove} disabled={busy}>Delete</button>
      </div>

      <p className="notice safety">
        {gentle ? safety.slice(0, -GENTLE_NOTE.length) : safety}
        {gentle && <span className="no-print">{GENTLE_NOTE}</span>}
      </p>

      {plan.content.weeks.map((w) => (
        <section className="week" key={w.week} aria-labelledby={`week-${w.week}`}>
          <h2 id={`week-${w.week}`}>Week {w.week}</h2>
          {w.sessions.map((s, i) => (
            <SessionBlock
              key={s.day}
              session={s}
              weekNo={w.week}
              index={i}
              planId={plan.id}
              kit={kit}
              units={units}
              done={done.has(`w${w.week}-s${i + 1}`)}
            />
          ))}
        </section>
      ))}

      <section className="notes">
        <h2>How it progresses</h2>
        <p>{plan.content.progressionNotes}</p>
      </section>
    </div>
  );
}
