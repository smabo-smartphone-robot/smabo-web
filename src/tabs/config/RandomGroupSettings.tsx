import React from 'react';
import { arr, s, SectionHeader } from './fields';
import { DraftNum } from './EspDraft';
import { tr } from '../../i18n';

// ── RandomGroupSettings ──────────────────────────────────────

export function RandomGroupSettings({ rgroups, patch, errorAt }: {
  rgroups: Record<string, unknown>[];
  patch: (v: Record<string, unknown>) => void;
  errorAt: (path: string) => string | undefined;
}) {
  if (rgroups.length === 0) return null;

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
    fontSize: '.68rem', color: 'var(--dim)', fontWeight: 600,
    padding: '2px 5px 6px 6px', whiteSpace: 'nowrap', textAlign: 'right',
  };
  const td: React.CSSProperties = { padding: '2px 0 2px 6px' };

  const numTh: React.CSSProperties = { ...th, width: 88 };

  return (
    <>
      <SectionHeader>{tr('Random groups')}</SectionHeader>
      <div style={{ overflowX: 'auto', marginBottom: 4 }}>
        <table style={{ borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: '.72rem' }}>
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
                  <td style={{ ...td, paddingLeft: 0, fontSize: '.76rem', color: 'var(--orange)',
                               overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{gn}</td>
                  <td style={{ ...td, fontSize: '.68rem', color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                    {jts.length > 0 ? jts.join(', ') : '—'}
                  </td>
                  <td style={td}>{num('interval min', iv[0], 1, v => ({ interval: [v, iv[1] ?? 3] }))}</td>
                  <td style={td}>{num('interval max', iv[1], 3, v => ({ interval: [iv[0] ?? 1, v] }))}</td>
                  <td style={td}>{num('saccade_prob', g['saccade_prob'], 0.18, v => ({ saccade_prob: v }))}</td>
                  <td style={td}>{num('drift', g['drift'], 0.07, v => ({ drift: v }))}</td>
                  <td style={td}>{num('center_pull', g['center_pull'], 0.12, v => ({ center_pull: v }))}</td>
                  <td style={td}>{num('drift_speed', g['drift_speed'], 0.40, v => ({ drift_speed: v }))}</td>
                  <td style={td}>{num('long_pause_prob', g['long_pause_prob'], 0.22, v => ({ long_pause_prob: v }))}</td>
                  <td style={{ ...td, paddingLeft: 4 }}>
                    <button
                      style={{ fontSize: '.65rem', padding: '0 4px', lineHeight: '18px',
                               background: 'transparent', border: '1px solid var(--line)',
                               borderRadius: 3, color: 'var(--muted)', cursor: 'pointer' }}
                      onClick={() => deleteGroup(gn)}>×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button style={{ fontSize: '.75rem', marginTop: 4 }} onClick={() => {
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
