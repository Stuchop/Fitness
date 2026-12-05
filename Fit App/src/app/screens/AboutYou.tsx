/** About you: age, body measurements, fitness level and how much time per week. */
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ACTIVITY_LEVEL, FITNESS_LEVEL, SEX, UNIT_SYSTEM } from '../../domain/validation';
import { fieldErrors } from '../errors';
import { ACTIVITY_LABEL, LEVEL_LABEL, SEX_LABEL } from '../labels';
import { useStore } from '../store';
import { ErrorNotice, FieldError, Loading, useLoad } from '../ui';

const num = (v: FormDataEntryValue | null) => (v === null || v === '' ? undefined : Number(v));

export function AboutYou() {
  const { repo, changed } = useStore();
  const navigate = useNavigate();
  const { data, error: loadError } = useLoad(() => repo.getProfile(), 'Loading profile');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await repo.saveProfile({
        birthYear: num(f.get('birthYear')),
        confirmedAdult: f.get('confirmedAdult') === 'on' ? true : undefined,
        sex: f.get('sex') || undefined,
        heightCm: num(f.get('heightCm')),
        weightKg: num(f.get('weightKg')),
        fitnessLevel: f.get('fitnessLevel'),
        activityLevel: f.get('activityLevel'),
        daysPerWeek: num(f.get('daysPerWeek')),
        sessionMinutes: num(f.get('sessionMinutes')),
        units: f.get('units'),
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

  if (loadError) return <ErrorNotice error={loadError} context="Loading profile" />;
  if (data === undefined) return <Loading />;
  const p = data;
  const invalid = (name: string) => (fieldErrors(error)[name] ? true : undefined);

  return (
    <>
      <h1>About you</h1>
      <p>This shapes how hard and how long your sessions are.</p>
      <form onSubmit={onSubmit} className="panel" noValidate>
        <ErrorNotice error={error} context="Saving profile" />

        <div className="field">
          <label htmlFor="birthYear">Year you were born</label>
          <input id="birthYear" name="birthYear" type="number" inputMode="numeric" defaultValue={p?.birthYear} aria-invalid={invalid('birthYear')} required />
          <FieldError error={error} name="birthYear" />
        </div>
        <div className="check">
          <input id="confirmedAdult" name="confirmedAdult" type="checkbox" defaultChecked={p !== null} />
          <label htmlFor="confirmedAdult">I am 18 or over</label>
        </div>
        <FieldError error={error} name="confirmedAdult" />

        <div className="field">
          <label htmlFor="sex">Sex (optional)</label>
          <select id="sex" name="sex" defaultValue={p?.sex ?? ''}>
            <option value="">Not given</option>
            {SEX.map((s) => (
              <option key={s} value={s}>{SEX_LABEL[s]}</option>
            ))}
          </select>
        </div>

        <div className="row">
          <div className="field">
            <label htmlFor="heightCm">Height (cm)</label>
            <input id="heightCm" name="heightCm" type="number" inputMode="decimal" step="0.1" defaultValue={p?.heightCm} aria-invalid={invalid('heightCm')} />
            <FieldError error={error} name="heightCm" />
          </div>
          <div className="field">
            <label htmlFor="weightKg">Weight (kg)</label>
            <input id="weightKg" name="weightKg" type="number" inputMode="decimal" step="0.1" defaultValue={p?.weightKg} aria-invalid={invalid('weightKg')} />
            <FieldError error={error} name="weightKg" />
          </div>
        </div>

        <fieldset>
          <legend>How fit are you now?</legend>
          {FITNESS_LEVEL.map((l) => (
            <div className="check" key={l}>
              <input id={`lvl-${l}`} name="fitnessLevel" type="radio" value={l} defaultChecked={(p?.fitnessLevel ?? 'BEGINNER') === l} />
              <label htmlFor={`lvl-${l}`}>{LEVEL_LABEL[l]}</label>
            </div>
          ))}
        </fieldset>

        <div className="field">
          <label htmlFor="activityLevel">A normal day</label>
          <select id="activityLevel" name="activityLevel" defaultValue={p?.activityLevel ?? 'LIGHT'}>
            {ACTIVITY_LEVEL.map((a) => (
              <option key={a} value={a}>{ACTIVITY_LABEL[a]}</option>
            ))}
          </select>
        </div>

        <div className="row">
          <div className="field">
            <label htmlFor="daysPerWeek">Days a week to train</label>
            <input id="daysPerWeek" name="daysPerWeek" type="number" min={1} max={7} defaultValue={p?.daysPerWeek ?? 3} aria-invalid={invalid('daysPerWeek')} />
            <FieldError error={error} name="daysPerWeek" />
          </div>
          <div className="field">
            <label htmlFor="sessionMinutes">Minutes per session</label>
            <input id="sessionMinutes" name="sessionMinutes" type="number" min={10} max={120} step={5} defaultValue={p?.sessionMinutes ?? 30} aria-invalid={invalid('sessionMinutes')} />
            <FieldError error={error} name="sessionMinutes" />
          </div>
        </div>

        <div className="field">
          <label htmlFor="units">Show weights in</label>
          <select id="units" name="units" defaultValue={p?.units ?? 'METRIC'}>
            {UNIT_SYSTEM.map((u) => (
              <option key={u} value={u}>{u === 'METRIC' ? 'Kilograms' : 'Pounds'}</option>
            ))}
          </select>
        </div>

        <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </>
  );
}
