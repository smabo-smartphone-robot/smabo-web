// Settings typed first and sent with Save (the server's LLM and speech recognition).
import React, { useState } from 'react';
import { SaveBar } from './McuDraft';
import type { Errors } from './llmForm';
import { tr } from '../../i18n';

export const small: React.CSSProperties = { fontSize: 'var(--t-xs)', whiteSpace: 'nowrap', flexShrink: 0 };
export const input = (w: number): React.CSSProperties =>
  ({ width: w, maxWidth: '100%', fontSize: 'var(--t-xs)', padding: '3px 6px' });

/** A section's fields as typed: the saved ones until something is edited. */
export function useDraft<F extends object>(saved: F) {
  const [edits, setEdits] = useState<Partial<F>>({});
  const [showErrors, setShowErrors] = useState(false);
  const form = { ...saved, ...edits };
  const dirty = (Object.keys(edits) as (keyof F)[]).some(k => edits[k] !== saved[k]);
  return {
    form, dirty, showErrors, setShowErrors,
    set: (p: Partial<F>) => setEdits(e => ({ ...e, ...p })),
    reset: () => { setEdits({}); setShowErrors(false); },
  };
}

export type DraftState = { dirty: boolean; showErrors: boolean; setShowErrors: (v: boolean) => void; reset: () => void };

/** One setting: the label on the left, the control on the right, an error and a note below. */
export const row = (label: string, control: React.ReactNode, hint?: React.ReactNode, err?: string) => (
  <div key={label} className="phone-row">
    <div className="config-field">
      <label>{label}</label>
      {control}
    </div>
    {err && <div role="alert" className="phone-note" style={{ fontSize: 'var(--t-xs)', color: 'var(--accent)' }}>{err}</div>}
    {hint && <div className="expr-hint phone-note">{hint}</div>}
  </div>
);
export const required = (label: string) => `${label}${tr(' (required)')}`;
export const shown = (d: DraftState, e: Errors, k: string) => (d.showErrors && e[k] ? tr(e[k]) : undefined);

/** An API key: write-only; whether one is set, and its last 4 characters. */
export function KeyInput({ label, value, onChange, isSet, hint, disabled, onRemove }: {
  label: string; value: string; onChange: (v: string) => void; isSet: boolean; hint: string; disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <input type="password" aria-label={label} value={value} autoComplete="off"
        placeholder={isSet ? tr('set') + (hint ? ` (…${hint})` : '') : tr('not set')}
        style={input(200)} onChange={e => onChange(e.target.value)} />
      {isSet && <button style={small} disabled={disabled}
        onClick={() => { if (confirm(tr('Remove the saved API key?'))) onRemove(); }}>{tr('Remove')}</button>}
    </span>
  );
}

export const KeyDropped = () => <div style={{ color: 'var(--orange)' }}>
  {tr('The address is another server\'s, so the saved key will be removed. Enter the key for the new one.')}</div>;

/** Save / Discard under a section; Save with something missing shows what. */
export function DraftBar({ draft, errors, saving, onSave }: {
  draft: DraftState; errors: Errors; saving: boolean; onSave: () => void;
}) {
  const bad = Object.keys(errors).length > 0;
  return <SaveBar dirty={draft.dirty} invalid={bad && draft.showErrors} saving={saving} onDiscard={draft.reset}
    onSave={() => { if (bad) draft.setShowErrors(true); else onSave(); }} />;
}
