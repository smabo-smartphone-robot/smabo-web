import { useState, useRef, useCallback } from 'react';
import { selectViaServer, useServer } from '../store/useServer';
import { server } from '../ws/server';
import { ControlBar, useControlLocked } from '../components/ControlBar';
import { useDragOrder } from '../hooks/useDragOrder';
import { tr } from '../i18n';

interface ServoSpec {
  init_angle?: number;
  min_angle?: number;
  max_angle?: number;
  enabled?: boolean;
  last_angle?: number;
  [key: string]: unknown;
}

function rec(v: unknown): Record<string, unknown> {
  return (v && typeof v === 'object' && !Array.isArray(v)) ? v as Record<string, unknown> : {};
}

interface ServoEntry {
  name: string;
  spec: ServoSpec;
  inGroup: string | null;
}

function saveAngles(next: Record<string, number>): void {
  try { localStorage.setItem('smabo-arm-angles', JSON.stringify(next)); } catch { /* ignore */ }
}

function getAllServos(config: Record<string, unknown> | null): ServoEntry[] {
  if (!config) return [];
  const svCfg = rec(config['servos']);
  const joints = rec(svCfg['joints']);
  const groupMap = new Map<string, string>();
  const rg = svCfg['random_groups'];
  if (Array.isArray(rg)) {
    for (const g of rg) {
      const gr = rec(g);
      const gname = typeof gr['name'] === 'string' ? (gr['name'] as string) : '';
      const jArr = gr['joints'];
      if (Array.isArray(jArr)) {
        for (const j of jArr) {
          if (typeof j === 'string') groupMap.set(j, gname);
        }
      }
    }
  }
  return Object.entries(joints).map(([name, v]) => ({
    name,
    spec: v as ServoSpec,
    inGroup: groupMap.get(name) ?? null,
  }));
}

export function Arm() {
  const esp32Config    = useServer(s => s.esp32Config);
  const viaServer      = useServer(selectViaServer);
  const serverStatus    = useServer(s => s.status);
  const esp32Connected = useServer(s => s.esp32Connected);
  const refreshConfig  = useServer(s => s.refreshConfig);
  const setServoEnabled = useServer(s => s.setServoEnabled);
  const visionConfig   = useServer(s => s.visionConfig);
  const allServos = getAllServos(esp32Config);

  const serverOk = serverStatus === 'connected';
  // esp32Connected===null は未確認（接続直後）→ 楽観的に操作可能とする
  const connected = serverOk && esp32Connected !== false;
  // Another tab drives: watch only (ControlBar offers Take over)
  const controlLocked = useControlLocked();
  const canMove = connected && !controlLocked;
  const visionServoActive = !!(
    visionConfig?.enabled &&
    visionConfig.mode !== 'off' &&
    visionConfig.behaviors.servo
  );
  const { sort, handleProps, dropProps } = useDragOrder('smabo-arm-order');

  const [angles, setAngles] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('smabo-arm-angles') ?? '{}'); }
    catch { return {}; }
  });
  const debounceRefs = useRef<Record<string, ReturnType<typeof setTimeout>>>();

  const getAngle = (name: string, spec: ServoSpec): number => {
    if (angles[name] !== undefined) return angles[name];
    const la = spec.last_angle;
    return typeof la === 'number' ? la : (spec.init_angle ?? 0);
  };

  const sendCmd = useCallback((names: string[], degs: number[], sec: number) => {
    server.publish('/servo/command', {
      joint_names: names,
      points: [{
        positions: degs.map(d => d * Math.PI / 180),
        velocities: [],
        time_from_start: { sec, nanosec: 0 },
      }],
    });
  }, []);

  const handleChange = (name: string, val: number) => {
    setAngles(prev => {
      const next = { ...prev, [name]: val };
      saveAngles(next);
      return next;
    });
    const refs = (debounceRefs.current ??= {});
    clearTimeout(refs[name]);
    refs[name] = setTimeout(() => sendCmd([name], [val], 0), 30);
  };

  const handleHome = () => {
    const manual = allServos.filter(s => s.spec.enabled !== false && s.inGroup === null);
    const names = manual.map(s => s.name);
    const degs  = manual.map(s => s.spec.init_angle ?? 0);
    const next  = Object.fromEntries(names.map((n, i) => [n, degs[i]]));
    setAngles(next);
    saveAngles(next);
    if (names.length > 0) sendCmd(names, degs, 1);
  };

  const handleHomeOne = useCallback((name: string, initAngle: number) => {
    setAngles(prev => {
      const next = { ...prev, [name]: initAngle };
      saveAngles(next);
      return next;
    });
    sendCmd([name], [initAngle], 0);
  }, [sendCmd]);

  const names = allServos.map(s => s.name);
  const sorted = sort(names).map(n => allServos.find(s => s.name === n)!);

  const hasManual = allServos.some(s => s.spec.enabled !== false && s.inGroup === null);

  return (
    <div className="arm-layout">
      <div className="arm-header">
        <button onClick={refreshConfig}>{tr('Get Config')}</button>
        <button onClick={handleHome} disabled={!hasManual || !canMove || visionServoActive}>{tr('Home')}</button>
      </div>

      <ControlBar />

      {!connected && (
        <div className="no-data" style={{ color: 'var(--muted)' }}>
          {!serverOk
            ? tr('Not connected to smabo-app — controls disabled.')
            : tr('smabo-esp32 disconnected — controls disabled.')}
        </div>
      )}

      {visionServoActive && (
        <div className="expr-hint" style={{ marginBottom: 8 }}>
          🟢 <b>{tr('Vision is controlling servos')}</b> {tr('(/servo/command). Disable "Servo follow" in the Vision tab to control manually.')}
        </div>
      )}

      {allServos.length === 0 ? (
        <div className="no-data">
          {esp32Config === null
            ? (viaServer ? tr('Press "Get Config" in the header.') : tr('Set the ESP32 host in the header and press "Get Config".'))
            : tr('No servos configured.')}
        </div>
      ) : (
        <div className={`arm-servos${connected ? '' : ' arm-servos--disconnected'}`}>
          {sorted.map(({ name, spec, inGroup }) => {
            const enabled = spec.enabled !== false;
            const min = spec.min_angle ?? -90;
            const max = spec.max_angle ?? 90;
            const initAngle = spec.init_angle ?? 0;
            const val = getAngle(name, spec);
            return (
              <div key={name} className={`servo-card${enabled ? '' : ' servo-card--free'}`} {...dropProps(name, names)}>
                <div className="servo-name">
                  <span className="drag-handle" {...handleProps(name)}>⠿</span>
                  <span style={{ flex: 1 }}>{name}</span>
                  <button
                    style={{
                      fontSize: '.72rem',
                      padding: '2px 8px',
                      background: enabled
                        ? 'color-mix(in srgb, var(--accent) 15%, transparent)'
                        : 'transparent',
                      color: enabled ? 'var(--accent)' : 'var(--muted)',
                      border: `1px solid ${enabled ? 'var(--accent)' : 'var(--line)'}`,
                      borderRadius: 10,
                      cursor: 'pointer',
                    }}
                    onClick={() => setServoEnabled(name, !enabled)}
                  >
                    {enabled ? tr('Enabled') : tr('Free')}
                  </button>
                </div>

                {enabled ? (
                  inGroup !== null ? (
                    <div style={{ fontSize: '.72rem', color: 'var(--orange)', marginTop: 4 }}>
                      {tr('random motion (group:')} {inGroup})
                    </div>
                  ) : (
                    <>
                      <div className="servo-row">
                        <input
                          type="range"
                          min={min} max={max} step={1} value={val}
                          disabled={!canMove || visionServoActive}
                          onChange={e => handleChange(name, Number(e.target.value))}
                        />
                        <span className="servo-val">{val.toFixed(0)}°</span>
                        <button
                          style={{ fontSize: '.68rem', padding: '1px 6px', flexShrink: 0 }}
                          disabled={!canMove || visionServoActive}
                          onClick={() => handleHomeOne(name, initAngle)}
                        >{tr('Home')}</button>
                      </div>
                      <div style={{ fontSize: '.72rem', color: 'var(--dim)', marginTop: 6 }}>
                        {min}° ~ {max}{tr('° init:')} {initAngle}°
                      </div>
                    </>
                  )
                ) : (
                  <div style={{ fontSize: '.72rem', color: 'var(--muted)', marginTop: 4 }}>
                    {spec.last_angle !== undefined
                      ? tr('last: {angle}°', { angle: Number(spec.last_angle).toFixed(1) })
                      : tr('last: —')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
