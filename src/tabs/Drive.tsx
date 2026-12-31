import { useEffect, useRef, useState } from 'react';
import { useServer } from '../store/useServer';
import { server } from '../ws/server';
import { Joystick } from '../components/Joystick';
import { limitTurn } from '../components/joystickCurve';
import { ControlBar, useControlLocked } from '../components/ControlBar';
import { TrailMap } from '../components/TrailMap';
import { useDragOrder } from '../hooks/useDragOrder';
import { usePersistentState } from '../hooks/usePersistentState';
import { tr } from '../i18n';
import { visionDoes } from '../store/off';
import { StatusIcon } from '../components/StatusIcon';

const DRIVE_PANELS = ['telem', 'joystick', 'trail'] as const;
type DP = (typeof DRIVE_PANELS)[number];

export type DriveSection = DP;

/** `sections` limits which columns are shown (all when omitted); used by layout templates. */
export function Drive({ sections }: { sections?: DriveSection[] } = {}) {
  const odom = useServer(s => s.odom);
  const trail = useServer(s => s.trail);
  const clearTrail = useServer(s => s.clearTrail);
  const wheel = useServer(s => s.wheel);
  const resetWheel = useServer(s => s.resetWheel);
  const visionConfig = useServer(s => s.visionConfig);
  const phoneConfig = useServer(s => s.phoneConfig);
  const visionDriveActive = visionDoes(visionConfig, phoneConfig, 'drive');
  const { sort, handleProps, dropProps } = useDragOrder('smabo-drive-order');
  const controlLocked = useControlLocked();
  // false: the base takes no /cmd_vel (e.g. dc_drive is off in the settings)
  const driveOff = useServer(s => s.driveEnabled) === false;

  const [maxLin, setMaxLin] = usePersistentState('drive.maxLin', 0.3);
  const [maxAng, setMaxAng] = usePersistentState('drive.maxAng', 1.0);
  const [cmdLin, setCmdLin] = useState(0);
  const [cmdAng, setCmdAng] = useState(0);
  // a base that moves sideways (/mobile_robot_info max_lateral): held buttons send linear.y
  const maxLateral = useServer(s => s.maxLateral);
  const [side, setSide] = useState(0);     // -1 right, 0 none, 1 left
  const [cmdSide, setCmdSide] = useState(0);
  const sideSpeed = maxLateral ? Math.min(maxLin, maxLateral) : 0;
  const sideSpeedRef = useRef(sideSpeed);
  sideSpeedRef.current = sideSpeed;
  const sideLocked = visionDriveActive || controlLocked || driveOff;
  useEffect(() => {
    if (side === 0 || sideLocked) return;
    const send = () => {
      const vy = side * sideSpeedRef.current;
      setCmdSide(vy);
      server.publish('/cmd_vel', { linear: { x: 0, y: vy, z: 0 }, angular: { x: 0, y: 0, z: 0 } });
    };
    send();
    const id = setInterval(send, 80);    // within the robot's cmd_timeout
    return () => clearInterval(id);
  }, [side, sideLocked]);

  // a car-like base (/mobile_robot_info min_turning_radius) does not turn on the spot
  const minTurningRadius = useServer(s => s.minTurningRadius);
  const handleCmd = (lin: number, wanted: number) => {
    const ang = limitTurn(lin, wanted, minTurningRadius);
    setCmdLin(lin);
    setCmdAng(ang);
    server.publish('/cmd_vel', {
      linear: { x: lin, y: 0, z: 0 },
      angular: { x: 0, y: 0, z: ang },
    });
  };

  const handleStop = () => {
    setCmdLin(0);
    setCmdAng(0);
    setCmdSide(0);
    server.publish('/cmd_vel', {
      linear: { x: 0, y: 0, z: 0 },
      angular: { x: 0, y: 0, z: 0 },
    });
  };

  const fmt = (v: number, d = 3) => v.toFixed(d);
  const sorted = (sort(DRIVE_PANELS) as DP[]).filter(k => !sections || sections.includes(k));

  function renderPanel(k: DP) {
    const drop = dropProps(k, DRIVE_PANELS);
    const hdl = handleProps(k);

    if (k === 'telem') return (
      <div key="telem" className="drive-col-telem" {...drop}>
        <span className="drag-handle" {...hdl}>⠿</span>
        <div className="drive-telem">
          <div className="card">
            <div className="card-title">{tr('Velocity /odom')}</div>
            <div className="telem-row">
              <span className="telem-label">{tr('Forward')}</span>
              <span className="telem-val">{odom ? fmt(odom.vx) : '--'} m/s</span>
            </div>
            <div className="telem-row">
              <span className="telem-label">{tr('Turn')}</span>
              <span className="telem-val">{odom ? fmt(odom.wz) : '--'} {tr('rad/s')}</span>
            </div>
          </div>

          <div className="card">
            <div className="card-title">{tr('Position')}</div>
            <div className="telem-row">
              <span className="telem-label">x</span>
              <span className="telem-val">{odom ? fmt(odom.x) : '--'} m</span>
            </div>
            <div className="telem-row">
              <span className="telem-label">y</span>
              <span className="telem-val">{odom ? fmt(odom.y) : '--'} m</span>
            </div>
            <div className="telem-row">
              <span className="telem-label">θ</span>
              <span className="telem-val">{odom ? fmt(odom.th, 1) : '--'} °</span>
            </div>
          </div>

          <div className="card">
            <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>{tr('Wheels /joint_states')}</span>
              <button onClick={resetWheel} style={{ fontSize: 'var(--t-xs)', padding: '2px 8px' }}>{tr('Reset')}</button>
            </div>
            <div className="telem-row">
              <span className="telem-label">L</span>
              <span className="telem-val">{wheel ? fmt(wheel.left) : '--'} m/s</span>
            </div>
            <div className="telem-row">
              <span className="telem-label">R</span>
              <span className="telem-val">{wheel ? fmt(wheel.right) : '--'} m/s</span>
            </div>
            <div className="telem-row">
              <span className="telem-label">{tr('L rev')}</span>
              <span className="telem-val">{wheel ? fmt(wheel.revLeft, 2) : '--'}</span>
            </div>
            <div className="telem-row">
              <span className="telem-label">{tr('R rev')}</span>
              <span className="telem-val">{wheel ? fmt(wheel.revRight, 2) : '--'}</span>
            </div>
          </div>

          <div className="card">
            <div className="card-title">{tr('Command /cmd_vel')}</div>
            <div className="telem-row">
              <span className="telem-label">{tr('Forward')}</span>
              <span className="telem-val">{fmt(cmdLin)} m/s</span>
            </div>
            <div className="telem-row">
              <span className="telem-label">{tr('Turn')}</span>
              <span className="telem-val">{fmt(cmdAng)} {tr('rad/s')}</span>
            </div>
            {maxLateral !== null && (
              <div className="telem-row">
                <span className="telem-label">{tr('side')}</span>
                <span className="telem-val">{fmt(cmdSide)} m/s</span>
              </div>
            )}
          </div>

          <div className="card speed-controls">
            <div className="card-title">{tr('Speed Limit')}</div>
            <div className="speed-row">
              <label>{tr('Linear')}</label>
              <input
                type="range"
                min={0.05} max={1.0} step={0.05}
                value={maxLin}
                onChange={e => setMaxLin(Number(e.target.value))}
              />
              <span className="val">{maxLin.toFixed(2)}</span>
            </div>
            <div className="speed-row">
              <label>{tr('Angular')}</label>
              <input
                type="range"
                min={0.1} max={3.0} step={0.1}
                value={maxAng}
                onChange={e => setMaxAng(Number(e.target.value))}
              />
              <span className="val">{maxAng.toFixed(1)}</span>
            </div>
          </div>

          <button className="stop-btn danger" onClick={handleStop}>{tr('STOP')}</button>
        </div>
      </div>
    );

    if (k === 'joystick') return (
      <div key="joystick" className="drive-col-joystick" {...drop}>
        <span className="drag-handle" {...hdl}>⠿</span>
        <ControlBar />
        {driveOff && (
          <div className="expr-hint" style={{ marginBottom: 8 }}>
            <StatusIcon kind="off" /> <b>{tr('Driving is off')}</b> {tr('(dc_drive in the Config tab). It does not move until it is turned on.')}
          </div>
        )}
        {visionDriveActive && (
          <div className="expr-hint" style={{ marginBottom: 8 }}>
            <StatusIcon kind="vision" /> <b>{tr('Vision is controlling drive')}</b> {tr('(/cmd_vel). Disable "Drive follow" in the Vision tab to drive manually.')}
          </div>
        )}
        <Joystick
          maxLin={maxLin}
          maxAng={maxAng}
          onCmd={handleCmd}
          onStop={handleStop}
          disabled={visionDriveActive || controlLocked || driveOff}
        />
        {minTurningRadius !== null && (
          <div className="expr-hint" style={{ marginTop: 4 }}>
            {tr('It cannot turn on the spot: it turns while driving, on a circle of at least {r} m', { r: minTurningRadius.toFixed(2) })}
          </div>
        )}
        {maxLateral !== null && (
          <div className="card" style={{ marginTop: 8 }}>
            <div className="card-title">{tr('Sideways (hold)')}</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {([[1, tr('◀ Left')], [-1, tr('Right ▶')]] as const).map(([dir, label]) => (
                <button
                  key={dir}
                  disabled={sideLocked}
                  style={{ flex: 1, touchAction: 'none' }}
                  onPointerDown={e => {
                    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not a live pointer: still move */ }
                    setSide(dir);
                  }}
                  onPointerUp={() => { setSide(0); handleStop(); }}
                  onPointerCancel={() => { setSide(0); handleStop(); }}
                >{label}</button>
              ))}
            </div>
            <div className="expr-hint" style={{ marginTop: 4 }}>
              {tr('Up to')} {sideSpeed.toFixed(2)} m/s
            </div>
          </div>
        )}
      </div>
    );

    return (
      <div key="trail" className="drive-right" {...drop}>
        <span className="drag-handle" {...hdl}>⠿</span>
        <div className="card" style={{ flex: 1 }}>
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{tr('Trail Map')}</span>
            <button onClick={clearTrail} style={{ fontSize: 'var(--t-xs)', padding: '2px 8px' }}>{tr('Clear')}</button>
          </div>
          <TrailMap
            trail={trail}
            robotTh={odom?.th ?? 0}
            robotX={odom?.x ?? 0}
            robotY={odom?.y ?? 0}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="drive-layout">
      {sorted.map(k => renderPanel(k))}
    </div>
  );
}
