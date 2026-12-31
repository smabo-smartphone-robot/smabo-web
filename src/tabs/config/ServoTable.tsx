import React from 'react';
import { arr, b, rec, s } from './fields';
import { DraftNum } from './McuDraft';
import { ItemField } from './DriverSettings';
import type { SchemaItem } from './driverSchema';
import { tr } from '../../i18n';

// ── ServoTable ────────────────────────────────────────────────
// Inline-editable table: one row per servo, all fields always visible. The
// range each joint may move (min_angle / max_angle) is the user's, set in the
// Servo tab; here are the servo's own settings.
// Edits go to the section's draft (its Save button sends them); only turning a
// servo on or off, its order, and adding or deleting one take effect at once.
// The columns of each servo's driver (channel, pulse widths and how far the
// servo turns over them, actuation_range, for a PCA9685)
// come from smabo-mcu's /config/schema when it tells them ([jointItems]).

const FIXED: SchemaItem[] = [
  { key: 'channel', type: 'int', min: 0, max: 15 },
  { key: 'min_us', type: 'int', unit: 'µs' },
  { key: 'max_us', type: 'int', unit: 'µs' },
  { key: 'actuation_range', type: 'float', unit: '°', help: 'How far the servo turns from min_us to max_us (default 180)' },
];
const HEAD: Record<string, string> = { channel: 'ch', min_us: 'min µs', max_us: 'max µs', actuation_range: 'range°' };

export function ServoTable({ joints, rgroups, sorted, patch, errorAt, removeConfig, setServoEnabled, handleProps, dropProps, jointItems }: {
  joints: Record<string, unknown>;
  rgroups: Record<string, unknown>[];
  sorted: string[];
  patch: (v: Record<string, unknown>) => void;
  errorAt: (path: string) => string | undefined;
  removeConfig: (v: Record<string, unknown>) => void;
  setServoEnabled: (name: string, enabled: boolean) => void;
  handleProps: (name: string) => Record<string, unknown>;
  dropProps: (name: string, allNames: string[]) => Record<string, unknown>;
  /** joint → the settings its driver keeps in its entry; undefined: not told (the PCA9685 columns are shown). */
  jointItems?: Record<string, SchemaItem[]>;
}) {
  const allNames = Object.keys(joints);
  // the driver's columns: every key any servo's driver has, in order
  const cols: SchemaItem[] = [];
  for (const it of jointItems ? Object.values(jointItems).flat() : FIXED) {
    if (!cols.some(c => c.key === it.key)) cols.push(it);
  }
  const has = (name: string, key: string) => !jointItems || (jointItems[name] ?? []).some(i => i.key === key);

  const behaviorFor = (groups: Record<string, unknown>[]) =>
    groups.some(g => arr<string>(g['joints']).length > 0) ? 'random' : 'manual';

  const without = (name: string): Record<string, unknown>[] =>
    rgroups.map(g => ({ ...g, joints: arr<string>(g['joints']).filter(j => j !== name) }));

  const setMode = (name: string, val: 'manual' | 'random') => {
    const w = without(name);
    if (val === 'manual') {
      patch({ servos: { behavior: behaviorFor(w), random_groups: w } });
    } else {
      // assign to first group when switching to random
      const first = rgroups[0] ? s(rgroups[0]['name']) : null;
      if (!first) return;
      const updated = w.map(g => s(g['name']) === first ? { ...g, joints: [...arr<string>(g['joints']), name] } : g);
      patch({ servos: { behavior: 'random', random_groups: updated } });
    }
  };

  const setGroup = (name: string, groupName: string) => {
    const w = without(name);
    const updated = w.map(g => s(g['name']) === groupName ? { ...g, joints: [...arr<string>(g['joints']), name] } : g);
    patch({ servos: { behavior: 'random', random_groups: updated } });
  };

  // th padding-right=5px aligns header text with input digits (input: padding-right 4px + border 1px)
  const th: React.CSSProperties = {
    fontSize: 'var(--t-xs)', color: 'var(--dim)', fontWeight: 600,
    padding: '2px 5px 6px 6px', whiteSpace: 'nowrap', textAlign: 'right',
  };
  const td: React.CSSProperties = { padding: '2px 0 2px 6px' };
  const selStyle: React.CSSProperties = { fontSize: 'var(--t-xs)', padding: '1px 2px', background: 'transparent',
                                           border: '1px solid var(--line)', borderRadius: 3, color: 'var(--ink)',
                                           textAlign: 'right' };

  const numTh: React.CSSProperties = { ...th, minWidth: 56, width: 56 };

  return (
    <div style={{ overflowX: 'auto', marginBottom: 4 }}>
      <table style={{ borderCollapse: 'collapse', tableLayout: 'auto', fontSize: 'var(--t-xs)' }}>
        <thead>
          <tr>
            <th style={{ ...th, padding: '2px 6px 6px 0', width: 20 }}></th>
            <th style={{ ...th, textAlign: 'center', width: 28 }}></th>
            <th style={{ ...th, textAlign: 'left', width: 100 }}>{tr('name')}</th>
            <th style={numTh}>{tr('default°')}</th>
            <th style={numTh}>{tr('speed')}</th>
            {cols.map(c => <th key={c.key} style={numTh} title={c.help}>{tr(HEAD[c.key] ?? c.key)}</th>)}
            <th style={{ ...th, textAlign: 'center', width: 44 }}>{tr('invert')}</th>
            <th style={{ ...th, whiteSpace: 'nowrap' }}>{tr('mode')}</th>
            <th style={th}>{tr('group')}</th>
            <th style={{ ...th, width: 26 }}></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map(name => {
            const jv = joints[name];
            if (!jv) return null;
            const j = rec(jv);
            const enabled = j['enabled'] !== false;
            const inGroup = rgroups.find(g => arr<string>(g['joints']).includes(name));
            const jp = (f: string, v: unknown) => patch({ servos: { joints: { [name]: { [f]: v } } } });
            const num = (f: string, def: number, isInt?: boolean) => (
              <DraftNum value={j[f]} def={def} isInt={isInt} w="100%" label={`${name} ${f}`}
                err={errorAt(`servos.joints.${name}.${f}`)} onChange={v => jp(f, v)} />);
            return (
              <tr key={name} {...dropProps(name, allNames)}>
                <td style={{ ...td, padding: '2px 6px 2px 0', cursor: 'grab', color: 'var(--muted)' }}
                  {...handleProps(name)}>⠿</td>
                <td style={{ ...td, textAlign: 'center' }}>
                  <input type="checkbox" checked={enabled}
                    onChange={() => setServoEnabled(name, !enabled)} />
                </td>
                <td style={{ ...td, fontSize: 'var(--t-xs)', color: enabled ? 'var(--ink)' : 'var(--muted)',
                             maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {name}
                </td>
                <td style={td}>{num('init_angle', 0)}</td>
                <td style={td}>{num('max_speed', 90)}</td>
                {cols.map(c => (
                  <td key={c.key} style={td}>
                    {has(name, c.key)
                      ? <ItemField item={c} value={j[c.key]} label={`${name} ${c.key}`} w="100%"
                          err={errorAt(`servos.joints.${name}.${c.key}`)} edit={v => jp(c.key, v)} />
                      : <span style={{ color: 'var(--muted)', paddingLeft: 6 }}>—</span>}
                  </td>
                ))}
                <td style={{ ...td, textAlign: 'center' }}>
                  <input type="checkbox" checked={b(j['invert'])}
                    onChange={e => jp('invert', e.target.checked)} />
                </td>
                <td style={td}>
                  <select value={inGroup ? 'random' : 'manual'}
                    style={{ ...selStyle, width: '100%' }}
                    onChange={e => setMode(name, e.target.value as 'manual' | 'random')}>
                    <option value="manual">{tr('manual')}</option>
                    <option value="random" disabled={rgroups.length === 0}>{tr('random')}</option>
                  </select>
                </td>
                <td style={td}>
                  <select value={inGroup ? s(inGroup['name']) : ''}
                    disabled={!inGroup}
                    style={{ ...selStyle, width: '100%', color: inGroup ? 'var(--orange)' : 'var(--muted)' }}
                    onChange={e => setGroup(name, e.target.value)}>
                    {!inGroup && <option value="">—</option>}
                    {rgroups.map(g => <option key={s(g['name'])} value={s(g['name'])}>{s(g['name'])}</option>)}
                  </select>
                </td>
                <td style={{ ...td, paddingLeft: 4 }}>
                  <button
                    style={{ fontSize: 'var(--t-xs)', padding: '0 4px', lineHeight: '18px',
                             background: 'transparent', border: '1px solid var(--line)',
                             borderRadius: 3, color: 'var(--muted)', cursor: 'pointer' }}
                    onClick={() => { if (confirm(tr('Delete "{name}"?', { name }))) removeConfig({ servos: { joints: { [name]: null } } }); }}>×</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ fontSize: 'var(--t-xs)', color: 'var(--muted)', marginTop: 4 }}>
        {tr('The range each joint may move is set in the Servo tab, within range°.')}
      </div>
    </div>
  );
}
