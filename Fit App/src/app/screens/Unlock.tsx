/** Passcode entry when the app is locked. */
import { useState, type FormEvent } from 'react';
import { useStore } from '../store';
import { ErrorNotice } from '../ui';

export function Unlock() {
  const { unlock } = useStore();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const passcode = String(new FormData(form).get('passcode') ?? '');
    setBusy(true);
    setError(null);
    try {
      await unlock(passcode);
    } catch (err) {
      setError(err);
      form.reset();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell narrow">
      <h1>Unlock</h1>
      <p>Enter your passcode to see your plans.</p>
      <form onSubmit={onSubmit} className="panel" noValidate>
        <ErrorNotice error={error} context="Unlock" />
        <div className="field">
          <label htmlFor="passcode">Passcode</label>
          <input id="passcode" name="passcode" type="password" autoComplete="current-password" required autoFocus />
        </div>
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Checking…' : 'Unlock'}
        </button>
      </form>
      <p className="hint">
        Forgotten it? The passcode can&apos;t be recovered. You can restore a backup after deleting everything from this
        browser&apos;s site settings.
      </p>
    </main>
  );
}
