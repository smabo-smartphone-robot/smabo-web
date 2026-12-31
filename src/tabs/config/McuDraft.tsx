// Sections of smabo-mcu's settings that take effect with a Save button: the
// draft being edited, the fields that write to it, and the Save / Discard bar.
import React, { useEffect, useMemo, useState } from 'react';
import { useServer } from '../../store/useServer';
import { deepMerge } from '../../store/convert';
import { changed, typedNum, withoutGoneJoints, type FieldError, type Obj } from './mcuForm';
import { tr } from '../../i18n';

const small: React.CSSProperties = { fontSize: 'var(--t-xs)', whiteSpace: 'nowrap', flexShrink: 0 };

/** Save / Discard, and whether something is not saved yet or cannot be. */
export function SaveBar({ dirty, invalid, saving, onSave, onDiscard, children }: {
  dirty: boolean; invalid: boolean; saving: boolean; onSave: () => void; onDiscard: () => void; children?: React.ReactNode;
}) {
  return (
    <div style={{ margin: '8px 0 10px' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button style={small} disabled={saving} onClick={onSave}>{tr('Save')}</button>
        {dirty && <button style={small} disabled={saving} onClick={onDiscard}>{tr('Discard')}</button>}
        {(dirty || invalid) && <span style={{ fontSize: 'var(--t-xs)', color: invalid ? 'var(--accent)' : 'var(--orange)' }}>
          {invalid ? tr('Not saved: check the fields in red.') : tr('Not saved yet')}</span>}
      </div>
      {children}
    </div>
  );
}

export interface McuDraft {
  /** The config with the edits in it. */
  cfg: Obj;
  edit: (patch: Obj) => void;
  dirty: boolean;
  saving: boolean;
  /** The problems to show (after Save was pressed), and the one of a field. */
  shown: FieldError[];
  errorAt: (path: string) => string | undefined;
  save: () => void;
  discard: () => void;
}

export function useMcuDraft(saved: Obj, check: (cfg: Obj) => FieldError[]): McuDraft {
  const saveConfig = useServer(st => st.saveConfig);
  const addToast = useServer(st => st.addToast);
  const [draft, setDraft] = useState<Obj>({});
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const patch = useMemo(() => changed(saved, withoutGoneJoints(saved, draft)), [saved, draft]);
  const cfg = useMemo(() => deepMerge(saved, patch) as Obj, [saved, patch]);
  const errors = useMemo(() => check(cfg), [check, cfg]);
  const shown = showErrors ? errors : [];
  const discard = () => { setDraft({}); setShowErrors(false); };
  return {
    cfg, saving, shown, discard,
    dirty: Object.keys(patch).length > 0,
    edit: p => setDraft(d => deepMerge(d, p) as Obj),
    errorAt: path => {
      const e = shown.find(x => x.path === path);
      return e && tr(e.message);
    },
    save: () => {
      if (errors.length > 0) { setShowErrors(true); return; }
      if (Object.keys(patch).length === 0) { discard(); return; }
      setSaving(true);
      saveConfig(patch).then(() => { discard(); addToast(tr('Saved'), 'ok'); })
        .catch(() => addToast(tr('Failed to send config'), 'err'))   // the edits stay, to try again
        .finally(() => setSaving(false));
    },
  };
}

export function McuSaveBar({ d }: { d: McuDraft }) {
  return (
    <SaveBar dirty={d.dirty} invalid={d.shown.length > 0} saving={d.saving} onSave={d.save} onDiscard={d.discard}>
      {d.shown.length > 0 && <ul role="alert" style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 'var(--t-xs)', color: 'var(--accent)' }}>
        {d.shown.map(e => <li key={e.path + e.message}>{e.name}: {tr(e.message)}</li>)}
      </ul>}
    </SaveBar>
  );
}

/** Says in a section's heading that it holds edits, also when it is folded. */
export function UnsavedMark({ d }: { d: McuDraft }) {
  return d.dirty ? <span style={{ fontSize: 'var(--t-xs)', color: 'var(--orange)', marginRight: 8 }}>{tr('Not saved yet')}</span> : null;
}

const field = (err?: string): React.CSSProperties => ({
  fontSize: 'var(--t-xs)', padding: '3px 6px', background: 'transparent', boxSizing: 'border-box',
  border: `1px solid ${err ? 'var(--accent)' : 'var(--line)'}`, borderRadius: 3, color: 'var(--ink)',
});

/** A number in a draft: tells every keystroke (the text while it is no number). */
export function DraftNum({ value, def = 0, onChange, isInt, w = 50, err, label }: {
  value: unknown; def?: number; onChange: (v: number | string) => void; isInt?: boolean; w?: number | string; err?: string; label?: string;
}) {
  const now = typeof value === 'number' || typeof value === 'string' ? value : def;
  const [text, setText] = useState(String(now));
  // follow the value, but leave "1." or "0.50" alone while it is being typed
  useEffect(() => { setText(t => (typedNum(t, isInt) === now ? t : String(now))); }, [now, isInt]);
  return (
    <input type="text" inputMode={isInt ? 'numeric' : 'decimal'} value={text} aria-label={label} aria-invalid={!!err} title={err}
      style={{ ...field(err), width: w, textAlign: 'right' }}
      onChange={e => { setText(e.target.value); onChange(typedNum(e.target.value, isInt)); }} />
  );
}

export function DraftStr({ value, onChange, w = 120, err, label }: {
  value: string; onChange: (v: string) => void; w?: number; err?: string; label?: string;
}) {
  return <input type="text" value={value} aria-label={label} aria-invalid={!!err} title={err}
    style={{ ...field(err), width: w }} onChange={e => onChange(e.target.value)} />;
}
