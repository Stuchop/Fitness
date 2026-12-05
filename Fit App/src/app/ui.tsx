/** Small shared pieces: notices, field errors and a data-loading hook. */
import { useEffect, useState, type ReactNode } from 'react';
import { describeError, fieldErrors } from './errors';
import { useStore } from './store';

export function ErrorNotice({ error, context }: { error: unknown; context: string }) {
  if (error === null || error === undefined) return null;
  const fields = fieldErrors(error);
  const list = Object.values(fields).flat();
  return (
    <div className="notice error" role="alert">
      <p className="notice-title">{describeError(error, context)}</p>
      {list.length > 0 && (
        <ul>
          {list.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function FieldError({ error, name }: { error: unknown; name: string }) {
  const messages = fieldErrors(error)[name];
  if (!messages?.length) return null;
  return (
    <p className="field-error" id={`${name}-error`}>
      {messages[0]}
    </p>
  );
}

export function Saved({ show, children = 'Saved.' }: { show: boolean; children?: ReactNode }) {
  return show ? (
    <p className="notice ok" role="status">
      {children}
    </p>
  ) : null;
}

/** Loads data from storage and reloads whenever the store reports a change. */
export function useLoad<T>(load: () => Promise<T>, context: string): { data: T | undefined; error: unknown } {
  const { version } = useStore();
  const [state, setState] = useState<{ data: T | undefined; error: unknown }>({ data: undefined, error: null });
  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => !cancelled && setState({ data, error: null }))
      .catch((error: unknown) => {
        if (!cancelled) {
          describeError(error, context);
          setState({ data: undefined, error });
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on store changes only
  }, [version]);
  return state;
}

export function Loading() {
  return <p className="meta" role="status">Loading…</p>;
}
