/** Health questions, conditions, injuries and consent. Drives what the planner leaves out. */
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { BODY_AREA, CURRENT_HEALTH_CONSENT_VERSION, HEALTH_CONDITION, INJURY_SEVERITY } from '../../domain/validation';
import { AREA_LABEL, CONDITION_LABEL, SCREENING_QUESTIONS, SEVERITY_LABEL } from '../labels';
import { useStore } from '../store';
import { ErrorNotice, Loading, useLoad } from '../ui';

export function HealthCheck() {
  const { repo, changed, hasPasscode } = useStore();
  const navigate = useNavigate();
  const { data, error: loadError } = useLoad(() => repo.getHealth(), 'Loading health check');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [screening, setScreening] = useState<Record<string, boolean> | null>(null);

  if (loadError) return <ErrorNotice error={loadError} context="Loading health check" />;
  if (data === undefined) return <Loading />;

  const answers: Record<string, boolean> =
    screening ?? data?.screening ?? Object.fromEntries(SCREENING_QUESTIONS.map((q) => [q.key, false]));
  const anyYes = Object.values(answers).some(Boolean);
  const consentCurrent = data?.consentVersion === CURRENT_HEALTH_CONSENT_VERSION;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await repo.saveHealth({
        screening: answers,
        conditions: f.getAll('conditions'),
        injuries: BODY_AREA.flatMap((area) => {
          const severity = f.get(`injury-${area}`);
          return severity ? [{ area, severity }] : [];
        }),
        clinicianClearance: f.get('clinicianClearance') === 'on',
        consent: { accepted: f.get('consent') === 'on' ? true : false, version: CURRENT_HEALTH_CONSENT_VERSION },
      });
      changed();
      navigate('/');
    } catch (err) {
      setError(err);
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Health check</h1>
      <form onSubmit={onSubmit} className="panel" noValidate>
        <ErrorNotice error={error} context="Saving health check" />
        {data && !consentCurrent && (
          <p className="notice safety">The consent wording has changed. Please read it and tick the box again.</p>
        )}

        <fieldset>
          <legend><h2>Quick health questions</h2></legend>
          {SCREENING_QUESTIONS.map((q) => (
            <div className="check" key={q.key}>
              <input
                id={q.key}
                type="checkbox"
                checked={answers[q.key] ?? false}
                onChange={(ev) => setScreening({ ...answers, [q.key]: ev.target.checked })}
              />
              <label htmlFor={q.key}>{q.text}</label>
            </div>
          ))}
          <p className="hint">Tick any that apply. Leave unticked for “no”.</p>
        </fieldset>

        {anyYes && (
          <div className="notice safety">
            <div className="check flush">
              <input id="clinicianClearance" name="clinicianClearance" type="checkbox" defaultChecked={data?.clinicianClearance ?? false} />
              <label htmlFor="clinicianClearance">
                A doctor or other clinician has told me it&apos;s OK to start exercising. Without this, the app won&apos;t
                make you a plan.
              </label>
            </div>
          </div>
        )}

        <fieldset>
          <legend><h2>Conditions</h2></legend>
          <p className="hint">Some exercises are swapped or eased off for these.</p>
          {HEALTH_CONDITION.map((c) => (
            <div className="check" key={c}>
              <input id={`c-${c}`} name="conditions" type="checkbox" value={c} defaultChecked={data?.conditions.includes(c)} />
              <label htmlFor={`c-${c}`}>{CONDITION_LABEL[c]}</label>
            </div>
          ))}
        </fieldset>

        <fieldset>
          <legend><h2>Injuries or sore spots</h2></legend>
          <p className="hint">Exercises that load these areas are left out of your plans.</p>
          <div className="grid-2">
            {BODY_AREA.map((area) => (
              <div className="field compact" key={area}>
                <label htmlFor={`injury-${area}`}>{AREA_LABEL[area]}</label>
                <select id={`injury-${area}`} name={`injury-${area}`} defaultValue={data?.injuries.find((i) => i.area === area)?.severity ?? ''}>
                  <option value="">No problem</option>
                  {INJURY_SEVERITY.map((s) => (
                    <option key={s} value={s}>{SEVERITY_LABEL[s]}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend><h2>Your consent</h2></legend>
          <p>
            Your answers are health information. They are stored only in this browser on this device and are never sent
            anywhere. {hasPasscode ? 'Your passcode keeps them encrypted.' : 'Set a passcode in Settings to encrypt them.'}{' '}
            The app uses them only to decide which exercises are safe to include. You can delete everything from Settings
            at any time.
          </p>
          <div className="check">
            <input id="consent" name="consent" type="checkbox" defaultChecked={consentCurrent} />
            <label htmlFor="consent">I agree to my health information being stored and used this way.</label>
          </div>
          <p className="hint">This app gives general exercise ideas, not medical advice.</p>
        </fieldset>

        <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save health check'}</button>
      </form>
    </>
  );
}
