/** Settings: passcode, backup and restore, storage, and delete everything. */
import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { exportBackup, MAX_BACKUP_BYTES, readBackup, restoreBackup, type BackupData, type BackupSummary } from '../../storage/backup';
import { isStorageError } from '../../storage/errors';
import { requestPersistentStorage } from '../../storage/idb-backend';
import { MIN_PASSCODE_LENGTH } from '../../storage/vault';
import { describeError } from '../errors';
import { useStore } from '../store';
import { ErrorNotice, Loading, Saved, useLoad } from '../ui';

function downloadText(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const value = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) ?? '');

function PasscodeSection() {
  const { vault, hasPasscode, refreshLock } = useStore();
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(e: FormEvent<HTMLFormElement>, fn: (form: HTMLFormElement) => Promise<string>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const next = value(form, 'next');
      if (form.elements.namedItem('confirm') && next !== value(form, 'confirm')) {
        throw new Error('MISMATCH');
      }
      setDone(await fn(form));
      form.reset();
      await refreshLock();
    } catch (err) {
      setError(err instanceof Error && err.message === 'MISMATCH' ? new MismatchError() : err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" id="passcode">
      <h2>Passcode</h2>
      <p>
        {hasPasscode
          ? 'Your information is encrypted on this device. The app locks after 10 minutes without use.'
          : 'Add a passcode so someone else using this device can’t see your information. Everything is then encrypted.'}
      </p>
      <p className="hint">There is no way to recover a forgotten passcode. Keep a backup.</p>
      {error !== null && (error instanceof MismatchError ? <p className="notice error" role="alert">The two new passcodes don&apos;t match.</p> : <ErrorNotice error={error} context="Passcode" />)}
      <Saved show={done !== null}>{done}</Saved>

      {!hasPasscode ? (
        <form onSubmit={(e) => run(e, async (f) => (await vault.setPasscode(value(f, 'next')), 'Passcode set.'))} noValidate>
          <NewPasscodeFields />
          <button type="submit" className="btn" disabled={busy}>Set passcode</button>
        </form>
      ) : (
        <>
          <form onSubmit={(e) => run(e, async (f) => (await vault.changePasscode(value(f, 'current'), value(f, 'next')), 'Passcode changed.'))} noValidate>
            <h3>Change passcode</h3>
            <CurrentPasscodeField id="current-change" />
            <NewPasscodeFields />
            <button type="submit" className="btn" disabled={busy}>Change passcode</button>
          </form>
          <form onSubmit={(e) => run(e, async (f) => (await vault.removePasscode(value(f, 'current')), 'Passcode removed. Your information is no longer encrypted.'))} noValidate>
            <h3>Remove passcode</h3>
            <CurrentPasscodeField id="current-remove" />
            <button type="submit" className="btn secondary" disabled={busy}>Remove passcode</button>
          </form>
        </>
      )}
    </section>
  );
}

class MismatchError extends Error {}

function CurrentPasscodeField({ id }: { id: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>Current passcode</label>
      <input id={id} name="current" type="password" autoComplete="current-password" />
    </div>
  );
}

function NewPasscodeFields() {
  return (
    <>
      <div className="field">
        <label htmlFor="next">New passcode</label>
        <input id="next" name="next" type="password" autoComplete="new-password" minLength={MIN_PASSCODE_LENGTH} />
        <p className="hint">At least {MIN_PASSCODE_LENGTH} characters. A short phrase works well.</p>
      </div>
      <div className="field">
        <label htmlFor="confirm">New passcode again</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" />
      </div>
    </>
  );
}

function BackupSection({ lastBackupAt }: { lastBackupAt: string | null }) {
  const { repo, vault, changed } = useStore();
  const [protect, setProtect] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const passcode = protect ? value(form, 'backupPasscode') : undefined;
      const text = await exportBackup(repo, vault, { passcode });
      downloadText(text, `fitness-backup-${new Date().toISOString().slice(0, 10)}.json`);
      form.reset();
      setDone(true);
      changed();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" id="backup">
      <h2>Save a backup</h2>
      <p>
        Downloads one file with everything in the app. Keep it somewhere safe, such as your own cloud storage. Use it to
        move to a new phone.
      </p>
      <p className="meta">{lastBackupAt ? `Last backup: ${lastBackupAt.slice(0, 10)}` : 'No backup saved yet.'}</p>
      <ErrorNotice error={error} context="Saving backup" />
      <Saved show={done}>Backup saved to your downloads.</Saved>
      <form onSubmit={onSubmit} noValidate>
        <div className="check">
          <input id="protect" type="checkbox" checked={protect} onChange={(e) => setProtect(e.target.checked)} />
          <label htmlFor="protect">Protect the file with a passcode (recommended, because it includes health answers)</label>
        </div>
        {protect && (
          <div className="field">
            <label htmlFor="backupPasscode">Passcode for this file</label>
            <input id="backupPasscode" name="backupPasscode" type="password" autoComplete="new-password" />
            <p className="hint">You&apos;ll need it to restore. It can be different from the app passcode.</p>
          </div>
        )}
        <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save backup'}</button>
      </form>
    </section>
  );
}

function RestoreSection() {
  const { vault, changed } = useStore();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [needsPasscode, setNeedsPasscode] = useState(false);
  const [pending, setPending] = useState<{ data: BackupData; summary: BackupSummary } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function check(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    setPending(null);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setError(new Error('TOO_BIG'));
      return;
    }
    setBusy(true);
    try {
      const passcode = needsPasscode ? value(form, 'restorePasscode') : undefined;
      setPending(await readBackup(await file.text(), passcode));
    } catch (err) {
      if (isStorageError(err) && err.code === 'IMPORT_NEEDS_PASSCODE') setNeedsPasscode(true);
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      await restoreBackup(vault, pending.data);
      changed();
      navigate('/');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const s = pending?.summary;
  return (
    <section className="panel" id="restore">
      <h2>Restore a backup</h2>
      <p>Replaces everything in the app on this device with the backup&apos;s contents.</p>
      {error instanceof Error && error.message === 'TOO_BIG' ? (
        <p className="notice error" role="alert">That file is too large to be a backup from this app.</p>
      ) : (
        <ErrorNotice error={error} context="Reading backup" />
      )}
      <form onSubmit={check} noValidate>
        <div className="field">
          <label htmlFor="backupFile">Backup file</label>
          <input
            id="backupFile"
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPending(null);
              setNeedsPasscode(false);
              setError(null);
            }}
          />
        </div>
        {needsPasscode && (
          <div className="field">
            <label htmlFor="restorePasscode">Passcode for this file</label>
            <input id="restorePasscode" name="restorePasscode" type="password" autoComplete="off" />
          </div>
        )}
        <button type="submit" className="btn secondary" disabled={!file || busy}>Check file</button>
      </form>
      {s && (
        <div className="notice safety" role="status">
          <p>
            Backup from {s.exportedAt.slice(0, 10)}: {s.hasProfile ? 'your details, ' : ''}
            {s.hasHealth ? 'health check, ' : ''}
            {s.goals} goals, {s.equipment} kit items, {s.plans} plans and {s.feedback} logged sessions.
          </p>
          <p>Everything currently in the app on this device will be replaced.</p>
          <button type="button" className="btn" onClick={confirm} disabled={busy}>Replace with this backup</button>
        </div>
      )}
    </section>
  );
}

function DeviceSection({ damaged }: { damaged: number }) {
  const { vault, refreshLock } = useStore();
  const navigate = useNavigate();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<unknown>(null);

  async function persist() {
    setPersisted(await requestPersistentStorage());
  }

  async function erase() {
    setError(null);
    try {
      await vault.eraseEverything();
      await refreshLock();
      navigate('/');
    } catch (err) {
      setError(err);
    }
  }

  return (
    <>
      <section className="panel">
        <h2>Storage on this device</h2>
        <p>Ask the browser to keep the app&apos;s data even when the device is low on space.</p>
        <button type="button" className="btn secondary" onClick={persist}>Keep my data</button>
        {persisted !== null && (
          <p className={persisted ? 'notice ok' : 'notice safety'} role="status">
            {persisted
              ? 'Done. The browser will keep your data.'
              : 'The browser said no. On iPhone and iPad, adding the app to your Home Screen helps. Keep backups either way.'}
          </p>
        )}
        {damaged > 0 && (
          <p className="notice error">
            {damaged} saved item{damaged === 1 ? '' : 's'} couldn&apos;t be read and {damaged === 1 ? 'is' : 'are'} hidden.
            Restoring a recent backup will fix this.
          </p>
        )}
      </section>

      <section className="panel danger-zone">
        <h2>Delete everything</h2>
        <p>Removes all your information and the passcode from this device. Backups you&apos;ve saved are not affected.</p>
        <ErrorNotice error={error} context="Deleting everything" />
        <div className="field">
          <label htmlFor="confirmDelete">Type DELETE to confirm</label>
          <input id="confirmDelete" type="text" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
        </div>
        <button type="button" className="btn danger" disabled={confirmText !== 'DELETE'} onClick={erase}>
          Delete everything
        </button>
      </section>
    </>
  );
}

export function Settings() {
  const { vault, repo } = useStore();
  const location = useLocation();
  const { data, error } = useLoad(async () => ({ meta: await vault.getMeta(), damaged: await repo.damagedCount() }), 'Loading settings');

  useEffect(() => {
    if (location.hash && data) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [location.hash, data]);

  if (error) return <p className="notice error" role="alert">{describeError(error, 'Loading settings')}</p>;
  if (!data) return <Loading />;
  return (
    <div className="stack">
      <h1>Settings</h1>
      <PasscodeSection />
      <BackupSection lastBackupAt={data.meta.lastBackupAt} />
      <RestoreSection />
      <DeviceSection damaged={data.damaged} />
      <p className="meta">Everything stays on this device. The app makes no network requests after it has loaded.</p>
    </div>
  );
}
