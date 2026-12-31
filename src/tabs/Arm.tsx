import { useState, useRef, useCallback, useEffect } from 'react';
import { selectViaServer, useServer } from '../store/useServer';
import { fromShown, toShown, unit, type Joint } from '../store/joints';
import { server } from '../ws/server';
import { ControlBar, useControlLocked } from '../components/ControlBar';
import { useDragOrder } from '../hooks/useDragOrder';
import { tr } from '../i18n';
import { visionDoes } from '../store/off';
import { StatusIcon } from '../components/StatusIcon';
import { FirstSteps } from '../components/FirstSteps';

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
  /** smabo-mcu's settings of it (degrees), if it is one of its servos. */
  spec: Record<string, unknown>;
}

/** The range a servo joint may move, kept on smabo-mcu: within what the servo
 *  turns (±actuation_range / 2, 0° its middle), as the servo's spec says. */
function RangeEdit({ name, spec, disabled, onSet }: {
  name: string;
  spec: Record<string, unknown>;
  disabled: boolean;
  onSet: (range: { min_angle: number; max_angle: number; init_angle?: number }) => void;
}) {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const half = num(spec['actuation_range'], 180) / 2;
  const lo = num(spec['min_angle'], -90);
  const hi = num(spec['max_angle'], 90);
  const [text, setText] = useState({ min: String(lo), max: String(hi) });
  useEffect(() => setText({ min: String(lo), max: String(hi) }), [lo, hi]);
  const a = Number(text.min), z = Number(text.max);
  const numbers = text.min.trim() !== '' && text.max.trim() !== '' && Number.isFinite(a) && Number.isFinite(z);
  const error = !numbers ? tr('Enter a number.')
    : a < -half || z > half ? tr('Between {lo}° and {hi}° (what the servo turns, Config tab)', { lo: -half, hi: half })
    : a >= z ? tr('The minimum must be below the maximum.') : null;
  const changed = numbers && (a !== lo || z !== hi);
  const set = () => {
    const init = num(spec['init_angle'], 0);
    // the default angle stays within the range
    onSet({ min_angle: a, max_angle: z, ...(init < a || init > z ? { init_angle: Math.min(Math.max(init, a), z) } : {}) });
  };
  const input = (k: 'min' | 'max') => (
    <input type="text" inputMode="decimal" value={text[k]} aria-label={`${name} ${k === 'min' ? 'min_angle' : 'max_angle'}`}
      aria-invalid={!!error} disabled={disabled}
      style={{ width: 52, textAlign: 'right', fontSize: 'var(--t-xs)' }}
      onChange={e => setText(t => ({ ...t, [k]: e.target.value }))}
      onKeyDown={e => { if (e.key === 'Enter' && changed && !error) set(); }} />
  );
  return (
    <div style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
      <span>{tr('Range')}</span>
      <span>{tr('min')}</span>{input('min')}<span>°</span><span>~</span><span>{tr('max')}</span>{input('max')}<span>°</span>
      <button style={{ fontSize: 'var(--t-xs)', padding: '1px 6px' }} disabled={disabled || !changed || !!error} onClick={set}>{tr('Set')}</button>
      <span style={{ color: error && changed ? 'var(--accent)' : 'var(--muted)' }}>
        {error && (changed || !numbers) ? error : tr('(the servo turns {lo}° ~ {hi}°)', { lo: -half, hi: half })}
      </span>
    </div>
  );
}

function saveAngles(next: Record<string, number>): void {
  try { localStorage.setItem('smabo-arm-angles', JSON.stringify(next)); } catch { /* ignore */ }
}

function getAllServos(joints: Joint[], mcuConfig: Record<string, unknown> | null): ServoEntry[] {
  const svCfg = rec(rec(mcuConfig)['servos']);
  const servos = rec(svCfg['joints']);
  const groupMap = new Map<string, string>();
  const rg = svCfg['random_groups'];
  // the groups move only while the servos' mode is random
  if (Array.isArray(rg) && svCfg['behavior'] === 'random') {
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
    spec: rec(servos[joint.name]),
  }));
}

export function Arm() {
  const mcuConfig    = useServer(s => s.mcuConfig);
  const viaServer      = useServer(selectViaServer);
  const serverStatus    = useServer(s => s.status);
  const robotConnected = useServer(s => s.robotConnected);
  const setServoEnabled = useServer(s => s.setServoEnabled);
  const setServoRange   = useServer(s => s.setServoRange);
  const positions       = useServer(s => s.jointPositions);
  const visionConfig   = useServer(s => s.visionConfig);
  const joints         = useServer(s => s.joints);
  // false: the joints take no commands (e.g. servos is off in the settings)
  const servosOff      = useServer(s => s.jointsEnabled) === false;
  const allServos = getAllServos(joints ?? [], mcuConfig);

  const serverOk = serverStatus === 'connected';
  // robotConnected===null は未確認（接続直後）→ 楽観的に操作可能とする
  const connected = serverOk && robotConnected !== false;
  // Another tab drives: watch only (ControlBar offers Take over)
  const controlLocked = useControlLocked();
  const canMove = connected && !controlLocked && !servosOff;
  const phoneConfig    = useServer(s => s.phoneConfig);
  const visionServoActive = visionDoes(visionConfig, phoneConfig, 'servo');
  // smabo-mcu tells which random-group joints wait after a command, and how long
  const jointStates = useServer(s => s.jointStates);
  // the joints vision moves now (random motion waits while it does)
  const visionJoints = visionServoActive && visionConfig
    ? [visionConfig.target_joints.pan, visionConfig.target_joints.tilt].filter(Boolean) : [];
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
  const randomGroups = [...new Set(allServos.filter(s => s.inGroup !== null && s.joint.enabled).map(s => s.inGroup!))];

  return (
    <div className="arm-layout">
      <div className="arm-header">
        <button onClick={handleHome} disabled={!hasManual || !canMove || visionServoActive}>{tr('Home')}</button>
      </div>

      <ControlBar />

      <FirstSteps steps={[
        { done: serverOk, title: tr('Connect to smabo-app'),
          hint: tr('Start smabo-app on the phone, type its address in the header and press Connect.'), guide: 'smabo-app' },
        { done: serverOk && (robotConnected === true || joints !== null), title: tr('Connect the microcontroller (smabo-mcu)'),
          hint: tr('Turn it on and put it on the same Wi-Fi as the phone.'), guide: 'smabo-mcu' },
        { done: allServos.length > 0, title: tr('Add servos'),
          hint: tr('Add the joints under servos in the Config tab.'), guide: 'neck' },
      ]} />
      {serverOk && robotConnected === false && joints !== null && (
        <div className="no-data" style={{ color: 'var(--muted)' }}>{tr('smabo-mcu disconnected — controls disabled.')}</div>
      )}

      {servosOff && (
        <div className="expr-hint" style={{ marginBottom: 8 }}>
          <StatusIcon kind="off" /> <b>{tr('Servos are off')}</b> {tr('(servos in the Config tab). They do not move until it is turned on.')}
        </div>
      )}

      {randomGroups.length > 0 && !servosOff && (
        <div className="expr-hint" style={{ marginBottom: 8 }}>
          <StatusIcon kind="random" /> <b>{tr('Random mode')}</b> {tr('(servos.behavior): the joints of {groups} move on their own. Change it in the Config tab.', { groups: randomGroups.join(', ') })}
        </div>
      )}

      {visionServoActive && (
        <div className="expr-hint" style={{ marginBottom: 8 }}>
          <StatusIcon kind="vision" /> <b>{tr('Vision is controlling servos')}</b> {tr('(/joint_trajectory). Disable "Servo follow" in the Vision tab to control manually.')}
        </div>
      )}

      {allServos.length === 0 ? (
        !viaServer && joints === null ? (
          <div className="no-data">{tr('Config not received (set smabo-mcu host in the header)')}</div>
        ) : null
      ) : (
        <div className={`arm-servos${connected ? '' : ' arm-servos--disconnected'}`}>
          {sorted.map(({ name, joint, inGroup, onMcu, spec }) => {
            // while the servos are off, none is shown as on
            const enabled = joint.enabled && !servosOff;
            const byVision = visionJoints.includes(name);
            const js = jointStates[name];
            const paused = js?.state === 'paused' ? js.left : null;   // s until random motion again
            // commanded, but not by vision: another program (the slider here is locked for random joints)
            const byOther = paused !== null && !byVision;
            const min = toShown(joint, joint.min);
            const max = toShown(joint, joint.max);
            const initAngle = homeOf(joint);
            const val = getAngle(joint);
            const u = unit(joint);
            const pos = positions[name];
            const nowShown = pos !== undefined ? toShown(joint, pos) : null;
            const range = onMcu && !joint.velocity && (
              <RangeEdit name={name} spec={spec} disabled={!connected || controlLocked}
                onSet={r => setServoRange(name, r)} />);
            return (
              <div key={name} className={`servo-card${enabled ? '' : ' servo-card--free'}${enabled && byVision ? ' servo-card--vision' : enabled && byOther ? ' servo-card--command' : enabled && inGroup !== null ? ' servo-card--random' : ''}`} {...dropProps(name, names)}>
                <div className="servo-name">
                  <span className="drag-handle" {...handleProps(name)}>⠿</span>
                  <span style={{ flex: 1 }}>{name}</span>
                  {enabled && byVision && <span className="servo-random-badge servo-vision-badge"><StatusIcon kind="vision" size={12} /> {tr('Vision')}</span>}
                  {enabled && byOther && <span className="servo-random-badge servo-command-badge"><StatusIcon kind="command" size={12} /> {tr('Another program')}</span>}
                  {enabled && !byVision && !byOther && inGroup !== null && <span className="servo-random-badge"><StatusIcon kind="random" size={12} /> {tr('Random')}</span>}
                  {onMcu && !servosOff && <button
                    style={{
                      fontSize: 'var(--t-xs)',
                      padding: '2px 8px',
                      background: enabled
                        ? 'color-mix(in srgb, var(--accent) 15%, transparent)'
                        : 'transparent',
                      color: enabled ? 'var(--accent)' : 'var(--muted)',
                      border: `1px solid ${enabled ? 'var(--accent)' : 'var(--line)'}`,
                      borderRadius: 'var(--r-md)',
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
                      {([[1, 'ccw'], [-1, 'cw']] as const).map(([dir, kind]) => (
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
                        ><StatusIcon kind={kind} /> {tr('Turn')}</button>
                      ))}
                    </div>
                    <div style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', marginTop: 6 }}>
                      {tr('Turns while held, at half its speed (/joint_command)')}
                    </div>
                  </>
                ) : enabled ? (
                  inGroup !== null ? (
                    <>
                      <div className="servo-row">
                        {/* where it is now: random motion moves it, so it is only shown */}
                        <input type="range" min={min} max={max} step={0.1} value={nowShown ?? initAngle} disabled readOnly
                          aria-label={`${name} now`} />
                        <span className="servo-val">{nowShown !== null ? `${nowShown.toFixed(0)}${u}` : '—'}</span>
                      </div>
                      {byVision || byOther ? (
                        <div style={{ fontSize: 'var(--t-xs)', color: byVision ? 'var(--info)' : 'var(--text)', marginTop: 4 }}>
                          <StatusIcon kind={byVision ? 'vision' : 'command'} size={12} />{' '}
                          {byVision ? tr('Vision moves it now.') : tr('Another program (LLM, ROS …) moves it now.')}{' '}
                          {paused !== null && paused > 0 && (
                            <span className="servo-countdown"><StatusIcon kind="clock" size={12} /> {tr('Random again in {s} s', { s: paused })}</span>
                          )}
                        </div>
                      ) : (
                        <div style={{ fontSize: 'var(--t-xs)', color: 'var(--orange)', marginTop: 4 }}>
                          <StatusIcon kind="random" size={12} /> {tr('random motion (group:')} {inGroup})
                        </div>
                      )}
                      {range || (
                        <div style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', marginTop: 6 }}>{min}{u} ~ {max}{u}</div>
                      )}
                    </>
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
                          style={{ fontSize: 'var(--t-xs)', padding: '1px 6px', flexShrink: 0 }}
                          disabled={!canMove || visionServoActive}
                          onClick={() => handleHomeOne(joint, initAngle)}
                        >{tr('Home')}</button>
                      </div>
                      {range || (
                        <div style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', marginTop: 6 }}>
                          {min}{u} ~ {max}{tr('° init:').replace('°', u)} {initAngle}{u}
                        </div>
                      )}
                    </>
                  )
                ) : (
                  <div style={{ fontSize: 'var(--t-xs)', color: 'var(--muted)', marginTop: 4 }}>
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
