/**
 * App-wide access to the device's storage. Opens IndexedDB once, tracks
 * whether the app is locked, and locks automatically after 10 minutes
 * without interaction (only when a passcode is set).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Backend } from '../storage/backend';
import { openIdbBackend } from '../storage/idb-backend';
import { Repository } from '../storage/repository';
import { Vault } from '../storage/vault';
import { describeError } from './errors';

export const IDLE_LOCK_MS = 10 * 60 * 1000;

type Status =
  | { kind: 'loading' }
  | { kind: 'unavailable'; message: string }
  | { kind: 'locked' }
  | { kind: 'ready' };

type StoreValue = {
  vault: Vault;
  repo: Repository;
  hasPasscode: boolean;
  /** Bumped after any change so screens can reload what they show. */
  version: number;
  changed: () => void;
  unlock: (passcode: string) => Promise<void>;
  lockNow: () => void;
  /** Re-reads lock state, e.g. after setting or removing a passcode. */
  refreshLock: () => Promise<void>;
};

const StoreContext = createContext<StoreValue | null>(null);

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside <StoreProvider>');
  return value;
}

export function StoreProvider({
  children,
  openBackend = openIdbBackend,
  renderLocked,
  renderLoading,
}: {
  children: ReactNode;
  openBackend?: () => Promise<Backend>;
  renderLocked: () => ReactNode;
  renderLoading: (status: { kind: 'loading' } | { kind: 'unavailable'; message: string }) => ReactNode;
}) {
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [store, setStore] = useState<{ vault: Vault; repo: Repository } | null>(null);
  const [hasPasscode, setHasPasscode] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    openBackend()
      .then(async (backend) => {
        const vault = new Vault(backend);
        const repo = new Repository(vault);
        const passcode = await vault.hasPasscode();
        if (cancelled) return;
        setStore({ vault, repo });
        setHasPasscode(passcode);
        setStatus(passcode ? { kind: 'locked' } : { kind: 'ready' });
      })
      .catch((err: unknown) => {
        if (!cancelled) setStatus({ kind: 'unavailable', message: describeError(err, 'Opening storage') });
      });
    return () => {
      cancelled = true;
    };
  }, [openBackend]);

  const lockNow = useCallback(() => {
    if (!store) return;
    store.vault.lock();
    setStatus((s) => (s.kind === 'ready' && hasPasscode ? { kind: 'locked' } : s));
  }, [store, hasPasscode]);

  const refreshLock = useCallback(async () => {
    if (!store) return;
    const passcode = await store.vault.hasPasscode();
    setHasPasscode(passcode);
    setStatus(passcode && (await store.vault.isLocked()) ? { kind: 'locked' } : { kind: 'ready' });
    setVersion((v) => v + 1);
  }, [store]);

  const unlock = useCallback(
    async (passcode: string) => {
      if (!store) return;
      await store.vault.unlock(passcode);
      setStatus({ kind: 'ready' });
      setVersion((v) => v + 1);
    },
    [store],
  );

  // Idle auto-lock.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!hasPasscode || status.kind !== 'ready') return;
    const reset = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(lockNow, IDLE_LOCK_MS);
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      events.forEach((e) => window.removeEventListener(e, reset));
      if (timer.current) clearTimeout(timer.current);
    };
  }, [hasPasscode, status.kind, lockNow]);

  const value = useMemo<StoreValue | null>(
    () =>
      store && {
        ...store,
        hasPasscode,
        version,
        changed: () => setVersion((v) => v + 1),
        unlock,
        lockNow,
        refreshLock,
      },
    [store, hasPasscode, version, unlock, lockNow, refreshLock],
  );

  if (status.kind === 'loading' || status.kind === 'unavailable') return <>{renderLoading(status)}</>;
  if (!value) return null;
  return <StoreContext.Provider value={value}>{status.kind === 'locked' ? renderLocked() : children}</StoreContext.Provider>;
}
