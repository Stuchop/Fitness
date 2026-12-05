/**
 * Offers a new version when one has been downloaded. Updates never apply on
 * their own, so a workout in progress isn't interrupted.
 */
import { useRegisterSW } from 'virtual:pwa-register/react';

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(err: unknown) {
      console.error('Offline support could not start', err instanceof Error ? err.name : 'unknown');
    },
  });

  if (!needRefresh && !offlineReady) return null;
  return (
    <div className="toast no-print" role="status">
      {needRefresh ? (
        <>
          <span>A new version is ready.</span>
          <button type="button" className="btn" onClick={() => void updateServiceWorker(true)}>
            Update now
          </button>
          <button type="button" className="btn secondary" onClick={() => setNeedRefresh(false)}>
            Later
          </button>
        </>
      ) : (
        <>
          <span>The app now works offline.</span>
          <button type="button" className="btn secondary" onClick={() => setOfflineReady(false)}>
            OK
          </button>
        </>
      )}
    </div>
  );
}
