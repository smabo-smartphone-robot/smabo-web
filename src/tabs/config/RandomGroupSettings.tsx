import React from 'react';
import { arr, rec, s, SectionHeader } from './fields';
import { typedNum } from './mcuForm';
import { DraftNum } from './McuDraft';
import { tr } from '../../i18n';

// ── RandomGroupSettings ──────────────────────────────────────

/** A number that may be left empty (the setting is then not used). */
function OptNum({ value, onChange, err, label }: {
  value: unknown; onChange: (v: number | string) => void; err?: string; label: string;
}) {
  const now = typeof value === 'number' || typeof value === 'string' ? String(value) : '';
  const [text, setText] = React.useState(now);
  React.useEffect(() => { setText(t => (String(typedNum(t)) === now ? t : now)); }, [now]);
  return (
    <input type="text" inputMode="decimal" value={text} aria-label={label} aria-invalid={!!err} title={err}
      style={{ width: 46, textAlign: 'right', fontSize: 'var(--t-xs)', ...(err ? { borderColor: 'var(--accent)' } : {}) }}
      onChange={e => { setText(e.target.value); onChange(e.target.value.trim() === '' ? '' : typedNum(e.target.value)); }} />
  );
}

export function RandomGroupSettings({ rgroups, patch, errorAt }: {
  rgroups: Record<string, unknown>[];
  patch: (v: Record<string, unknown>) => void;
  errorAt: (path: string) => string | undefined;
}) {
  const behaviorFor = (groups: Record<string, unknown>[]) =>
    groups.some(g => arr<string>(g['joints']).length > 0) ? 'random' : 'manual';

  const updGroup = (name: string, fields: Record<string, unknown>) => {
    const updated = rgroups.map(g =>
      s(g['name']) === name ? { ...g, ...fields } : g
    );
    patch({ servos: { behavior: 'random', random_groups: updated } });
  };

  const deleteGroup = (name: string) => {
    if (!confirm(tr('Delete group "{name}"?', { name }))) return;
    const updated = rgroups.filter(g => s(g['name']) !== name);
    patch({ servos: { behavior: behaviorFor(updated), random_groups: updated } });
  };

  const th: React.CSSProperties = {
    fontSize: 'var(--t-xs)', color: 'var(--dim)', fontWeight: 600,
    padding: '2px 5px 6px 6px', whiteSpace: 'nowrap', textAlign: 'right',
  };
  const td: React.CSSProperties = { padding: '2px 0 2px 6px' };

  const numTh: React.CSSProperties = { ...th, width: 88 };

  return (
    <>
      <SectionHeader>{tr('Random groups')}</SectionHeader>
      {/* with no group yet only the button shows: the first one is made here too */}
      {rgroups.length > 0 && <div style={{ overflowX: 'auto', marginBottom: 4 }}>
        <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: 'var(--t-xs)' }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign: 'left', paddingLeft: 0 }}>{tr('name')}</th>
              <th style={{ ...th, textAlign: 'left' }}>{tr('joints')}</th>
              <th style={numTh}>{tr('interval min')}</th>
              <th style={numTh}>{tr('interval max')}</th>
              <th style={numTh}>{tr('saccade')}</th>
              <th style={numTh}>{tr('drift')}</th>
              <th style={numTh}>{tr('center pull')}</th>
              <th style={numTh}>{tr('drift speed')}</th>
              <th style={numTh}>{tr('long pause')}</th>
              <th style={numTh} title={tr('How much of the range a glance may look over (0-1)')}>{tr('glance spread')}</th>
              <th style={{ ...th, textAlign: 'left' }} title={tr('Degrees one move goes, smallest ~ largest (empty: any)')}>{tr('one move °')}</th>
              <th style={{ ...th, textAlign: 'left' }} title={tr('Peak speed a + b × degrees (deg/s), speeding up and slowing down like a head (empty: constant speed)')}>{tr('speed (a + b × angle)')}</th>
              <th style={{ ...th, width: 26 }}></th>
            </tr>
          </thead>
          <tbody>
            {rgroups.map(g => {
              const gn  = s(g['name']);
              const iv  = arr<unknown>(g['interval']);
              const jts = arr<string>(g['joints']);
              const num = (f: string, value: unknown, def: number, to: (v: number | string) => Record<string, unknown>) => (
                <DraftNum value={value} def={def} w="100%" label={`${gn} ${f}`}
                  err={errorAt(`servos.random_groups.${gn}.${f}`)} onChange={v => updGroup(gn, to(v))} />);
              return (
                <tr key={gn}>
                  <td style={{ ...td, paddingLeft: 0, fontSize: 'var(--t-xs)', color: 'var(--orange)',
                               overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{gn}</td>
                  <td style={{ ...td, fontSize: 'var(--t-xs)', color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                    {jts.length > 0 ? jts.join(', ') : '—'}
                  </td>
                  <td style={td}>{num('interval min', iv[0], 1, v => ({ interval: [v, iv[1] ?? 3] }))}</td>
                  <td style={td}>{num('interval max', iv[1], 3, v => ({ interval: [iv[0] ?? 1, v] }))}</td>
                  <td style={td}>{num('saccade_prob', g['saccade_prob'], 0.18, v => ({ saccade_prob: v }))}</td>
                  <td style={td}>{num('drift', g['drift'], 0.07, v => ({ drift: v }))}</td>
                  <td style={td}>{num('center_pull', g['center_pull'], 0.12, v => ({ center_pull: v }))}</td>
                  <td style={td}>{num('drift_speed', g['drift_speed'], 0.40, v => ({ drift_speed: v }))}</td>
                  <td style={td}>{num('long_pause_prob', g['long_pause_prob'], 0.22, v => ({ long_pause_prob: v }))}</td>
                  <td style={td}>{num('saccade_spread', g['saccade_spread'], 0.76, v => ({ saccade_spread: v }))}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    {jts.length === 0 ? <span style={{ color: 'var(--muted)' }}>—</span> : jts.map(j => {
                      const st = rec(g['step']);
                      const pair = arr<unknown>(st[j]);
                      const setPair = (i: number, v: unknown) => {
                        const next: unknown[] = [pair[0] ?? '', pair[1] ?? ''];
                        next[i] = v;
                        const rest = Object.fromEntries(Object.entries(st).filter(([k]) => k !== j));
                        // both empty: no limit for this joint
                        updGroup(gn, { step: next.every(x => x === '') ? rest : { ...rest, [j]: next } });
                      };
                      return (
                        <div key={j} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                          <span style={{ fontSize: 'var(--t-xs)', color: 'var(--muted)', minWidth: 60 }}>{j}</span>
                          <OptNum value={pair[0]} label={`${gn} step ${j} min`} err={errorAt(`servos.random_groups.${gn}.step.${j}`)} onChange={v => setPair(0, v)} />
                          <span>~</span>
                          <OptNum value={pair[1]} label={`${gn} step ${j} max`} err={errorAt(`servos.random_groups.${gn}.step.${j}`)} onChange={v => setPair(1, v)} />
                        </div>
                      );
                    })}
                  </td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    {(() => {
                      const ms = arr<unknown>(g['main_sequence']);
                      const setMs = (i: number, v: unknown) => {
                        const next: unknown[] = [ms[0] ?? '', ms[1] ?? ''];
                        next[i] = v;
                        if (next.every(x => x === '')) {
                          const { main_sequence: _drop, ...rest } = g;
                          void _drop;
                          patch({ servos: { behavior: 'random', random_groups: rgroups.map(o => (s(o['name']) === gn ? rest : o)) } });
                        } else updGroup(gn, { main_sequence: next });
                      };
                      const err = errorAt(`servos.random_groups.${gn}.main_sequence`);
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                          <OptNum value={ms[0]} label={`${gn} main_sequence a`} err={err} onChange={v => setMs(0, v)} />
                          <span>+</span>
                          <OptNum value={ms[1]} label={`${gn} main_sequence b`} err={err} onChange={v => setMs(1, v)} />
                          <span>×°</span>
                        </div>
                      );
                    })()}
                  </td>
                  <td style={{ ...td, paddingLeft: 4 }}>
                    <button
                      style={{ fontSize: 'var(--t-xs)', padding: '0 4px', lineHeight: '18px',
                               background: 'transparent', border: '1px solid var(--line)',
                               borderRadius: 3, color: 'var(--muted)', cursor: 'pointer' }}
                      onClick={() => deleteGroup(gn)}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>}
      <button style={{ fontSize: 'var(--t-xs)', marginTop: 4 }} onClick={() => {
        const gname = prompt(tr('Group name:'))?.trim();
        if (!gname) return;
        if (rgroups.some(g => s(g['name']) === gname)) {
          alert(tr('Group "{name}" already exists.', { name: gname }));
          return;
        }
        const updated = [...rgroups, { name: gname, joints: [], interval: [1, 3] }];
        patch({ servos: { behavior: behaviorFor(updated), random_groups: updated } });
      }}>{tr('+ Add Random group')}</button>
    </>
  );
}
