/** Kit: equipment from the built-in list or described by the person. */
import { useState, type FormEvent } from 'react';
import { CATALOG } from '../../domain/catalog';
import { EQUIPMENT_CATEGORY, EQUIPMENT_LOCATION, MAX_EQUIPMENT_ITEMS } from '../../domain/validation';
import { equipmentName } from '../../storage/repository';
import { CATEGORY_LABEL, LOCATION_LABEL } from '../labels';
import { useStore } from '../store';
import { ErrorNotice, FieldError, Loading, useLoad } from '../ui';

const num = (v: FormDataEntryValue | null) => (v === null || v === '' ? undefined : Number(v));

export function Kit() {
  const { repo, changed } = useStore();
  const { data, error: loadError } = useLoad(() => repo.listEquipment(), 'Loading kit');
  const [source, setSource] = useState<'catalog' | 'custom'>('catalog');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const shared = {
      quantity: num(f.get('quantity')) ?? 1,
      location: f.get('location'),
      minLoadKg: num(f.get('minLoadKg')),
      maxLoadKg: num(f.get('maxLoadKg')),
    };
    setBusy(true);
    setError(null);
    try {
      await repo.addEquipment(
        source === 'catalog'
          ? { source, catalogSlug: f.get('catalogSlug'), ...shared }
          : { source, customName: f.get('customName'), customCategory: f.get('customCategory'), ...shared },
      );
      form.reset();
      changed();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      await repo.removeEquipment(id);
      changed();
    } catch (err) {
      setError(err);
    }
  }

  if (loadError) return <ErrorNotice error={loadError} context="Loading kit" />;
  if (!data) return <Loading />;

  return (
    <div className="stack">
      <h1>Your kit</h1>
      <p>Plans only use what&apos;s listed here. With nothing listed, you get bodyweight plans.</p>
      <ErrorNotice error={error} context="Updating kit" />

      {data.length > 0 && (
        <ul className="list">
          {data.map((e) => (
            <li key={e.id}>
              <div>
                {/* Custom names are rendered as text by React, never as HTML. */}
                <strong>{equipmentName(e)}</strong>
                <p className="meta">
                  {LOCATION_LABEL[e.location]}
                  {e.quantity > 1 ? `, ${e.quantity} of them` : ''}
                  {e.minLoadKg !== null || e.maxLoadKg !== null ? `, ${e.minLoadKg ?? '?'}–${e.maxLoadKg ?? '?'} kg` : ''}
                </p>
              </div>
              <button type="button" className="btn link" onClick={() => remove(e.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {data.length < MAX_EQUIPMENT_ITEMS && (
        <form onSubmit={onAdd} className="panel" noValidate>
          <h2>Add kit</h2>
          <fieldset className="segmented">
            <legend className="visually-hidden">Where is it from?</legend>
            <label>
              <input type="radio" name="source" checked={source === 'catalog'} onChange={() => setSource('catalog')} /> From the list
            </label>
            <label>
              <input type="radio" name="source" checked={source === 'custom'} onChange={() => setSource('custom')} /> Something else
            </label>
          </fieldset>

          {source === 'catalog' ? (
            <div className="field">
              <label htmlFor="catalogSlug">Item</label>
              <select id="catalogSlug" name="catalogSlug">
                {CATALOG.map((c) => (
                  <option key={c.slug} value={c.slug}>{c.name}</option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <div className="field">
                <label htmlFor="customName">What is it?</label>
                <input id="customName" name="customName" type="text" maxLength={60} autoComplete="off" />
                <p className="hint">Letters, numbers, spaces and simple punctuation, up to 60 characters.</p>
                <FieldError error={error} name="customName" />
              </div>
              <div className="field">
                <label htmlFor="customCategory">Closest type</label>
                <select id="customCategory" name="customCategory">
                  {EQUIPMENT_CATEGORY.map((c) => (
                    <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="row">
            <div className="field compact">
              <label htmlFor="location">Where</label>
              <select id="location" name="location">
                {EQUIPMENT_LOCATION.map((l) => (
                  <option key={l} value={l}>{LOCATION_LABEL[l]}</option>
                ))}
              </select>
            </div>
            <div className="field compact">
              <label htmlFor="quantity">How many</label>
              <input id="quantity" name="quantity" type="number" min={1} max={20} defaultValue={1} />
              <FieldError error={error} name="quantity" />
            </div>
          </div>
          <div className="row">
            <div className="field compact">
              <label htmlFor="minLoadKg">Lightest (kg, optional)</label>
              <input id="minLoadKg" name="minLoadKg" type="number" step="0.5" min={0} />
            </div>
            <div className="field compact">
              <label htmlFor="maxLoadKg">Heaviest (kg, optional)</label>
              <input id="maxLoadKg" name="maxLoadKg" type="number" step="0.5" min={0} />
              <FieldError error={error} name="maxLoadKg" />
            </div>
          </div>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Adding…' : 'Add to kit'}</button>
        </form>
      )}
    </div>
  );
}
