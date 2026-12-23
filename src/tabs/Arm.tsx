import { useState, useRef, useCallback, useEffect } from 'react';
import { selectViaServer, useServer } from '../store/useServer';
import { fromShown, toShown, unit, type Joint } from '../store/joints';
import { server } from '../ws/server';
import { ControlBar, useControlLocked } from '../components/ControlBar';
import { useDragOrder } from '../hooks/useDragOrder';
import { tr } from '../i18n';

function rec(v: unknown): Record<string, unknown> {
  return (v && typeof v === 'object' && !Array.isArray(v)) ? v as Record<string, unknown> : {};
}

interface ServoEntry {
  name: string;
  joint: Joint;
  /** Moved by smabo-mcu's random motion, in this group. */
  inGroup: string | null;
  /** One of smabo-mcu's servos: its settings turn it on and off. */
  onMcu: boolean;
}

function saveAngles(next: Record<string, number>): void {
  try { localStorage.setItem('smabo-arm-angles', JSON.stringify(next)); } catch { /* ignore */ }
}

function getAllServos(joints: Joint[], mcuConfig: Record<string, unknown> | null): ServoEntry[] {
  const svCfg = rec(rec(mcuConfig)['servos']);
  const servos = rec(svCfg['joints']);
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
  return joints.map(joint => ({
    name: joint.name,
    joint,
    inGroup: groupMap.get(joint.name) ?? null,
    onMcu: joint.name in servos,
  }));
}

export function Arm() {
  const mcuConfig    = useServer(s => s.mcuConfig);
  const viaServer      = useServer(selectViaServer);
  const serverStatus    = useServer(s => s.status);
  const robotConnected = useServer(s => s.robotConnected);
  const setServoEnabled = useServer(s => s.setServoEnabled);
  const visionConfig   = useServer(s => s.visionConfig);
  const joints         = useServer(s => s.joints);
  const allServos = getAllServos(joints ?? [], mcuConfig);

  const serverOk = serverStatus === 'connected';
  // robotConnected===null は未確認（接続直後）→ 楽観的に操作可能とする
  const connected = serverOk && robotConnected !== false;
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

  // Angles on this screen are in degrees (a joint that slides: mm)
  const homeOf = (j: Joint): number => toShown(j, j.home ?? 0);
  const getAngle = (j: Joint): number => angles[j.name] ?? toShown(j, j.last ?? j.home ?? 0);

  const sendCmd = useCallback((moved: Joint[], shown: number[], sec: number) => {
    server.publish('/joint_trajectory', {
      joint_names: moved.map(j => j.name),
      points: [{
        positions: moved.map((j, i) => fromShown(j, shown[i])),
        velocities: [],
        time_from_start: { sec, nanosec: 0 },
      }],
    });
  }, []);

  const handleChange = (joint: Joint, val: number) => {
    const { name } = joint;
    setAngles(prev => {
      const next = { ...prev, [name]: val };
      saveAngles(next);
      return next;
    });
    const refs = (debounceRefs.current ??= {});
    clearTimeout(refs[name]);
    refs[name] = setTimeout(() => sendCmd([joint], [val], 0), 30);
  };

  // a joint moved by its speed turns while its button is held (/joint_command,
  // sent again within the joint's 0.5 s timeout), and stops when it is let go
  const [spin, setSpin] = useState<{ joint: Joint; dir: number } | null>(null);
  const spinLocked = !canMove;
  useEffect(() => {
    if (!spin || spinLocked) return;
    const { joint, dir } = spin;
    const speed = dir * (joint.maxSpeed ?? 2 * Math.PI) * 0.5;
    const send = (v: number) => server.publish('/joint_command', { name: [joint.name], velocity: [v] });
    send(speed);
    const id = setInterval(() => send(speed), 200);
    return () => { clearInterval(id); send(0); };
  }, [spin, spinLocked]);

  const handleHome = () => {
    const manual = allServos.filter(s => s.joint.enabled && !s.joint.velocity && s.inGroup === null).map(s => s.joint);
    const homes = manual.map(homeOf);
    const next  = Object.fromEntries(manual.map((j, i) => [j.name, homes[i]]));
    setAngles(next);
    saveAngles(next);
    if (manual.length > 0) sendCmd(manual, homes, 1);
  };

  const handleHomeOne = useCallback((joint: Joint, initAngle: number) => {
    setAngles(prev => {
      const next = { ...prev, [joint.name]: initAngle };
      saveAngles(next);
      return next;
    });
    sendCmd([joint], [initAngle], 0);
  }, [sendCmd]);

  const names = allServos.map(s => s.name);
  const sorted = sort(names).map(n => allServos.find(s => s.name === n)!);

  const hasManual = allServos.some(s => s.joint.enabled && !s.joint.velocity && s.inGroup === null);

  return (
    <div className="arm-layout">
      <div className="arm-header">
        <button onClick={handleHome} disabled={!hasManual || !canMove || visionServoActive}>{tr('Home')}</button>
      </div>

      <ControlBar />

      {!connected && (
        <div className="no-data" style={{ color: 'var(--muted)' }}>
          {!serverOk
            ? tr('Not connected to smabo-app — controls disabled.')
            : tr('smabo-mcu disconnected — controls disabled.')}
        </div>
      )}

      {visionServoActive && (
        <div className="expr-hint" style={{ marginBottom: 8 }}>
          🟢 <b>{tr('Vision is controlling servos')}</b> {tr('(/joint_trajectory). Disable "Servo follow" in the Vision tab to control manually.')}
        </div>
      )}

      {allServos.length === 0 ? (
        <div className="no-data">
          {joints === null
            ? (viaServer ? tr('Config not received (is smabo-mcu connected to smabo-app?)') : tr('Config not received (set smabo-mcu host in the header)'))
            : tr('No servos configured.')}
        </div>
      ) : (
        <div className={`arm-servos${connected ? '' : ' arm-servos--disconnected'}`}>
          {sorted.map(({ name, joint, inGroup, onMcu }) => {
            const { enabled } = joint;
            const min = toShown(joint, joint.min);
            const max = toShown(joint, joint.max);
            const initAngle = homeOf(joint);
            const val = getAngle(joint);
            const u = unit(joint);
            return (
              <div key={name} className={`servo-card${enabled ? '' : ' servo-card--free'}`} {...dropProps(name, names)}>
                <div className="servo-name">
                  <span className="drag-handle" {...handleProps(name)}>⠿</span>
                  <span style={{ flex: 1 }}>{name}</span>
                  {onMcu && <button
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
                  </button>}
                </div>

                {enabled && joint.velocity ? (
                  <>
                    <div className="servo-row">
                      {([[1, tr('↺ Turn')], [-1, tr('Turn ↻')]] as const).map(([dir, label]) => (
                        <button
                          key={dir}
                          disabled={spinLocked}
                          style={{ flex: 1, touchAction: 'none' }}
                          onPointerDown={e => {
                            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not a live pointer: still turn */ }
                            setSpin({ joint, dir });
                          }}
                          onPointerUp={() => setSpin(null)}
                          onPointerCancel={() => setSpin(null)}
                        >{label}</button>
                      ))}
                    </div>
                    <div style={{ fontSize: '.72rem', color: 'var(--dim)', marginTop: 6 }}>
                      {tr('Turns while held, at half its speed (/joint_command)')}
                    </div>
                  </>
                ) : enabled ? (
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
                          onChange={e => handleChange(joint, Number(e.target.value))}
                        />
                        <span className="servo-val">{val.toFixed(0)}{u}</span>
                        <button
                          style={{ fontSize: '.68rem', padding: '1px 6px', flexShrink: 0 }}
                          disabled={!canMove || visionServoActive}
                          onClick={() => handleHomeOne(joint, initAngle)}
                        >{tr('Home')}</button>
                      </div>
                      <div style={{ fontSize: '.72rem', color: 'var(--dim)', marginTop: 6 }}>
                        {min}{u} ~ {max}{tr('° init:').replace('°', u)} {initAngle}{u}
                      </div>
                    </>
                  )
                ) : (
                  <div style={{ fontSize: '.72rem', color: 'var(--muted)', marginTop: 4 }}>
                    {joint.last !== undefined
                      ? tr('last: {angle}°', { angle: toShown(joint, joint.last).toFixed(1) }).replace('°', unit(joint))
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
