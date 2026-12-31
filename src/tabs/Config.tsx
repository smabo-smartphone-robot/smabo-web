import React, { useState } from 'react';
import { selectViaServer, useServer } from '../store/useServer';
import { useDragOrder } from '../hooks/useDragOrder';
import { McuCommCheck } from './config/McuCommCheck';
import { ImprovWifiSetup } from './config/ImprovWifiSetup';
import { PhoneSettings } from './config/PhoneSettings';
import { LlmSettings } from './config/LlmSettings';
import { ToolPermissions } from './config/ToolPermissions';
import { arr, b, n, rec, s, SectionHeader } from './config/fields';
import { DraftNum, DraftStr, McuSaveBar, UnsavedMark, useMcuDraft } from './config/McuDraft';
import { driveErrors, lidarErrors, sensorMountErrors, servoErrors, type Obj } from './config/mcuForm';
import { RandomGroupSettings } from './config/RandomGroupSettings';
import { ServoTable } from './config/ServoTable';
import { DriverSettings, useDriverSchema } from './config/DriverSettings';
import { jointKeys, partsOf } from './config/driverSchema';
import { driveModes, driveView } from './config/driveModes';
import { Details } from '../components/Details';
import { HintIcon } from '../components/HintIcon';
import { tr } from '../i18n';
import { StatusIcon } from '../components/StatusIcon';


const NO_CONFIG: Obj = {};

// ── main ─────────────────────────────────────────────────────

export function Config() {
  const mcuConfig = useServer(st => st.mcuConfig);
  const viaServer = useServer(selectViaServer);
  const patchConfig = useServer(st => st.patchConfig);
  const removeConfig = useServer(st => st.removeConfig);
  const setMode = useServer(st => st.setMode);
  const setServoEnabled = useServer(st => st.setServoEnabled);
  const { sort: sortServos, handleProps: servoHandle, dropProps: servoDrop, order: savedServoOrder } = useDragOrder(
    'smabo-config-servos-order',
    (newOrder) => patchConfig({ servos: { joint_order: newOrder } }),
  );

  // staged holds a nested patch for the Advanced section
  const [staged, setStaged] = useState<Record<string, unknown>>({});
  const stagedCount = Object.keys(staged).length;

  // before smabo-mcu's settings arrive its section stays (folded content:
  // why nothing is shown, and Wi-Fi setup over Bluetooth), like the phone's
  const cfg = mcuConfig ?? NO_CONFIG;

  // what the drivers in use let set (null: older firmware; then the fixed fields)
  const schema = useDriverSchema(mcuConfig);
  const driverParts = (section: Parameters<typeof partsOf>[1]) => (schema ? partsOf(schema, section) : []);
  const driverBlock = (section: Parameters<typeof partsOf>[1], title: string) => driverParts(section).map(p => (
    <DriverSettings key={p.part} part={p} cfg={cfg}
      title={p.part.startsWith('servos.joints.') ? `${p.part.slice(14)} ${tr('driver')}` : title} />
  ));

  // the servo, drive and LiDAR values take effect with their Save button
  const servoD = useMcuDraft(cfg, servoErrors);
  const driveD = useMcuDraft(cfg, driveErrors);
  const lidarD = useMcuDraft(cfg, lidarErrors);

  // Parsed config sections
  const modes      = rec(cfg['modes']);
  const svCfg      = rec(servoD.cfg['servos']);
  const joints     = rec(svCfg['joints']);
  const jointOrder = arr<string>(svCfg['joint_order']);
  const rgroups    = arr<Record<string, unknown>>(svCfg['random_groups']);
  const dc         = rec(driveD.cfg['dc']);
  const dcPins     = rec(dc['pins']);
  const enc        = rec(driveD.cfg['encoder']);
  const encLeft    = rec(enc['left']);
  const encRight   = rec(enc['right']);
  const encCov     = rec(enc['covariance']);
  const i2c        = rec(cfg['i2c']);
  const pca        = rec(cfg['pca9685']);
  const wifi       = rec(cfg['wifi']);
  const serverCfg   = rec(cfg['server']);
  const lidar      = rec(lidarD.cfg['lidar']);

  const patch = (p: Record<string, unknown>) => patchConfig(p);
  const sendMode = (m: Record<string, unknown>) => setMode(m);
  const drive = driveView(modes);

  // Stage helpers for Advanced section
  type MergeSetFn = (prev: Record<string, unknown>) => Record<string, unknown>;
  const stage = (fn: MergeSetFn) => setStaged(fn);

  // Shared layout helpers
  const lbl: React.CSSProperties = { fontSize: 'var(--t-xs)', color: 'var(--dim)', whiteSpace: 'nowrap' };
  const fg2: React.CSSProperties = {
    display: 'grid', gridTemplateColumns: 'max-content auto',
    columnGap: 16, rowGap: 8, alignItems: 'center', marginBottom: 12,
  };
  const zero: React.CSSProperties = {
    fontSize: 'var(--t-xs)', color: 'var(--line)', textAlign: 'center',
    padding: '1px 4px', border: '1px solid var(--line)', borderRadius: 3,
    minWidth: 32,
  };
  const stageInput = (w: number, val: number | string, type: 'number' | 'text' | 'password', onChg: (e: React.ChangeEvent<HTMLInputElement>) => void) => (
    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <input type={type} defaultValue={val} step={type === 'number' ? 1 : undefined}
        style={{ width: w, fontSize: 'var(--t-xs)', padding: '1px 4px',
                 textAlign: type === 'number' ? 'right' : 'left',
                 background: 'transparent', border: '1px solid var(--line)',
                 borderRadius: 3, color: 'var(--ink)' }}
        onChange={onChg} />
      <span className="stage-badge">{tr('staged')}</span>
    </span>
  );

  return (
    <div className="config-layout">

      {/* ── Microcontroller (smabo-mcu): its REST API ───────── */}
      <Details id="mcu" defaultOpen>
        <summary>{tr('Microcontroller (smabo-mcu)')}</summary>
        <div className="config-section">
      <McuCommCheck />
      {!mcuConfig ? <>
        <div className="expr-hint" style={{ marginBottom: 12 }}>
          {viaServer ? tr('Config not received (is smabo-mcu connected to smabo-app?)') : tr('Config not received (set smabo-mcu host in the header)')}
        </div>
        <ImprovWifiSetup />
      </> : <>

      {/* ── Modes ───────────────────────────────────── */}
      <Details id="config.modes" defaultOpen>
        <summary>{tr('Modes')}</summary>
        <div className="config-section">

          {/* servos */}
          <Details id="config.servos">
            <summary>
              <span style={{ flex: 1 }}>{tr('servos')}</span>
              <UnsavedMark d={servoD} />
              <input type="checkbox" checked={b(modes['servos'])}
                onClick={e => e.stopPropagation()}
                onChange={e => sendMode({ ...modes, servos: e.target.checked })} />
            </summary>
            <div className="config-section">
              <SectionHeader>{tr('General settings')}</SectionHeader>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--t-xs)', marginBottom: 6 }}>
                <span style={lbl}>{tr('joint_states_rate')}</span>
                <DraftNum value={svCfg['joint_states_rate']} def={10} isInt w={50} label="joint_states_rate"
                  err={servoD.errorAt('servos.joint_states_rate')}
                  onChange={v => servoD.edit({ servos: { joint_states_rate: v } })} />
                <span style={{ color: 'var(--dim)' }}>{tr('Hz')}</span>
              </div>
              {schema && <>
                <SectionHeader>{tr('Servo driver')}</SectionHeader>
                {driverBlock('servos', tr('driver'))}
              </>}
              <SectionHeader>{tr('Servo settings')}</SectionHeader>
              <ServoTable
                jointItems={schema ? jointKeys(schema) : undefined}
                joints={joints}
                rgroups={rgroups}
                sorted={(() => {
                  const names = Object.keys(joints);
                  if (savedServoOrder.length === 0 && jointOrder.length > 0) {
                    return [...jointOrder.filter(n => names.includes(n)), ...names.filter(n => !jointOrder.includes(n))];
                  }
                  return sortServos(names);
                })()}
                patch={servoD.edit}
                errorAt={servoD.errorAt}
                removeConfig={removeConfig}
                setServoEnabled={setServoEnabled}
                handleProps={servoHandle}
                dropProps={servoDrop}
              />
              <button style={{ fontSize: 'var(--t-xs)', marginTop: 4, marginBottom: 6 }} onClick={() => {
                const name = prompt(tr('Joint name:'));
                if (!name) return;
                patch({ servos: { joints: { [name]: { channel: 0, min_angle: -90, max_angle: 90, init_angle: 0, max_speed: 90, min_us: 500, max_us: 2500, actuation_range: 180, enabled: false } } } });
              }}>{tr('+ Add servo')}</button>
              <RandomGroupSettings rgroups={rgroups} patch={servoD.edit} errorAt={servoD.errorAt} />
              <McuSaveBar d={servoD} />
            </div>
          </Details>

          {/* dc_drive, with the encoders as an option (= encoder_drive on smabo-mcu):
              the dc settings apply with or without them */}
          <Details id="config.dc_drive">
            <summary>
              <span style={{ flex: 1 }}>{tr('dc_drive')}</span>
              <UnsavedMark d={driveD} />
              <input type="checkbox" checked={drive.dc}
                onClick={e => e.stopPropagation()}
                onChange={e => sendMode(driveModes(modes, e.target.checked, drive.encoder))} />
            </summary>
            <div className="config-section">
              <div style={fg2}>
                <span style={lbl}>{tr('max_linear (m/s)')}</span>
                <DraftNum value={dc['max_linear']} def={0.3} w={60} label="max_linear" err={driveD.errorAt('dc.max_linear')} onChange={v => driveD.edit({ dc: { max_linear: v } })} />
                <span style={lbl}>{tr('max_angular (rad/s)')}</span>
                <DraftNum value={dc['max_angular']} def={1.5} w={60} label="max_angular" err={driveD.errorAt('dc.max_angular')} onChange={v => driveD.edit({ dc: { max_angular: v } })} />
                <span style={lbl} title={tr('Only for a drive that moves sideways (LATERAL in drive_<name>.py); 0: it does not.')}>{tr('max_lateral (m/s)')}</span>
                <DraftNum value={dc['max_lateral']} def={0} w={60} label="max_lateral" err={driveD.errorAt('dc.max_lateral')} onChange={v => driveD.edit({ dc: { max_lateral: v } })} />
                <span style={lbl} title={tr('For a base that cannot turn on the spot (like a car): the smallest circle it turns on. 0: it turns on the spot.')}>{tr('min_turning_radius (m)')}</span>
                <DraftNum value={dc['min_turning_radius']} def={0} w={60} label="min_turning_radius" err={driveD.errorAt('dc.min_turning_radius')} onChange={v => driveD.edit({ dc: { min_turning_radius: v } })} />
                <span style={lbl}>{tr('wheel_radius (m)')}</span>
                <DraftNum value={dc['wheel_radius']} def={0.03} w={60} label="wheel_radius" err={driveD.errorAt('dc.wheel_radius')} onChange={v => driveD.edit({ dc: { wheel_radius: v } })} />
                <span style={lbl}>{tr('wheel_separation (m)')}</span>
                <DraftNum value={dc['wheel_separation']} def={0.13} w={60} label="wheel_separation" err={driveD.errorAt('dc.wheel_separation')} onChange={v => driveD.edit({ dc: { wheel_separation: v } })} />
                {!schema && <>
                  <span style={lbl}>{tr('pwm_freq (Hz)')}</span>
                  <DraftNum value={dc['pwm_freq']} def={1000} isInt w={60} label="pwm_freq" err={driveD.errorAt('dc.pwm_freq')} onChange={v => driveD.edit({ dc: { pwm_freq: v } })} />
                </>}
                <span style={lbl}>{tr('cmd_timeout (s)')}</span>
                <DraftNum value={dc['cmd_timeout']} def={0.5} w={60} label="cmd_timeout" err={driveD.errorAt('dc.cmd_timeout')} onChange={v => driveD.edit({ dc: { cmd_timeout: v } })} />
                <span style={lbl} title={tr('0 以外の指令の duty をこの値まで引き上げる（静止摩擦対策、0 = 無効）')}>{tr('min_duty (0-1)')}</span>
                <DraftNum value={dc['min_duty']} def={0} w={60} label="min_duty" err={driveD.errorAt('dc.min_duty')} onChange={v => driveD.edit({ dc: { min_duty: v } })} />
                <span style={lbl}>
                  {tr('trim')}{' '}
                  <HintIcon label={tr('trim の説明')}>
                    {tr('直進したときの左右差の補正。まっすぐ走らせて右に寄るなら正、左に寄るなら負（0.01 = 1 %）。 正にすると左の車輪が遅く、右の車輪が速くなります。 目安は 0.13 × 横ずれ(m) ÷ 走った距離(m)²（例: 1 m 走って 5 cm 右に寄ったら 0.0065）。')}
                  </HintIcon>
                </span>
                <DraftNum value={dc['trim']} def={0} w={60} label="trim" err={driveD.errorAt('dc.trim')} onChange={v => driveD.edit({ dc: { trim: v } })} />
                <span style={lbl}>{tr('invert_left')}</span>
                <input type="checkbox" checked={b(dc['invert_left'])} onChange={e => driveD.edit({ dc: { invert_left: e.target.checked } })} />
                <span style={lbl}>{tr('invert_right')}</span>
                <input type="checkbox" checked={b(dc['invert_right'])} onChange={e => driveD.edit({ dc: { invert_right: e.target.checked } })} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '4px 0 8px',
                opacity: drive.dc ? 1 : 0.5 }}>
                <input type="checkbox" checked={drive.encoder} disabled={!drive.dc}
                  onChange={e => sendMode(driveModes(modes, true, e.target.checked))} />
                {tr('encoder')}
              </label>
              <div style={fg2}>
                <span style={lbl}>{tr('cpr (counts/rev)')}</span>
                <DraftNum value={enc['cpr']} def={1320} isInt w={60} label="cpr" err={driveD.errorAt('encoder.cpr')} onChange={v => driveD.edit({ encoder: { cpr: v } })} />
                <span style={lbl}>{tr('publish_rate (Hz)')}</span>
                <DraftNum value={enc['publish_rate']} def={20} w={60} label="publish_rate" err={driveD.errorAt('encoder.publish_rate')} onChange={v => driveD.edit({ encoder: { publish_rate: v } })} />
                <span style={lbl}>{tr('odom_frame')}</span>
                <DraftStr value={s(enc['odom_frame'], 'odom')} w={110} label="odom_frame" err={driveD.errorAt('encoder.odom_frame')} onChange={v => driveD.edit({ encoder: { odom_frame: v } })} />
                <span style={lbl}>{tr('base_frame')}</span>
                <DraftStr value={s(enc['base_frame'], 'base_footprint')} w={110} label="base_frame" err={driveD.errorAt('encoder.base_frame')} onChange={v => driveD.edit({ encoder: { base_frame: v } })} />
              </div>
              <div style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', marginBottom: 4 }}>{tr('covariance (smabo-app uses it for /odom)')}</div>
              <div style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', marginBottom: 2 }}>{tr('pose (x, y, θ)')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, auto)', gap: 6, marginBottom: 12, width: 'fit-content' }}>
                <DraftNum value={encCov['pose_xx']} def={0.001} w={64} label="pose_xx" err={driveD.errorAt('encoder.covariance.pose_xx')} onChange={v => driveD.edit({ encoder: { covariance: { pose_xx: v } } })} />
                <span style={zero}>0</span><span style={zero}>0</span>
                <span style={zero}>0</span>
                <DraftNum value={encCov['pose_yy']} def={0.001} w={64} label="pose_yy" err={driveD.errorAt('encoder.covariance.pose_yy')} onChange={v => driveD.edit({ encoder: { covariance: { pose_yy: v } } })} />
                <span style={zero}>0</span>
                <span style={zero}>0</span><span style={zero}>0</span>
                <DraftNum value={encCov['pose_aa']} def={0.001} w={64} label="pose_aa" err={driveD.errorAt('encoder.covariance.pose_aa')} onChange={v => driveD.edit({ encoder: { covariance: { pose_aa: v } } })} />
              </div>
              <div style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', marginBottom: 2 }}>{tr('twist (v, ω)')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, auto)', gap: 6, marginBottom: 12, width: 'fit-content' }}>
                <DraftNum value={encCov['twist_vv']} def={0.001} w={64} label="twist_vv" err={driveD.errorAt('encoder.covariance.twist_vv')} onChange={v => driveD.edit({ encoder: { covariance: { twist_vv: v } } })} />
                <span style={zero}>0</span>
                <span style={zero}>0</span>
                <DraftNum value={encCov['twist_ww']} def={0.001} w={64} label="twist_ww" err={driveD.errorAt('encoder.covariance.twist_ww')} onChange={v => driveD.edit({ encoder: { covariance: { twist_ww: v } } })} />
              </div>
              <McuSaveBar d={driveD} />
              {schema && <>
                <SectionHeader>{tr('Motor driver')}</SectionHeader>
                {driverBlock('dc', tr('driver'))}
                <SectionHeader>{tr('Encoder driver')}</SectionHeader>
                {driverBlock('encoder', tr('driver'))}
              </>}
            </div>
          </Details>

          {/* lidar */}
          <Details id="config.lidar">
            <summary>
              <span style={{ flex: 1 }}>{tr('lidar')}</span>
              <UnsavedMark d={lidarD} />
              <input type="checkbox" checked={b(modes['lidar'])}
                onClick={e => e.stopPropagation()}
                onChange={e => sendMode({ ...modes, lidar: e.target.checked })} />
            </summary>
            <div className="config-section">
              {!schema && <div style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', marginBottom: 4 }}>
                {tr('LD06 → /scan. UART pin changes hot-reload (no reboot).')}
              </div>}
              <div style={fg2}>
                {!schema && <>
                  <span style={lbl}>{tr('uart')}</span>
                  <DraftNum value={lidar['uart']} def={1} isInt w={48} label="uart" err={lidarD.errorAt('lidar.uart')} onChange={v => lidarD.edit({ lidar: { uart: v } })} />
                  <span style={lbl}>{tr('rx pin')}</span>
                  <DraftNum value={lidar['rx']} def={20} isInt w={48} label="rx" err={lidarD.errorAt('lidar.rx')} onChange={v => lidarD.edit({ lidar: { rx: v } })} />
                  <span style={lbl}>{tr('tx pin (−1: not used)')}</span>
                  <DraftNum value={lidar['tx']} def={-1} isInt w={48} label="tx" err={lidarD.errorAt('lidar.tx')} onChange={v => lidarD.edit({ lidar: { tx: v } })} />
                  <span style={lbl}>{tr('baud')}</span>
                  <DraftNum value={lidar['baud']} def={230400} isInt w={72} label="baud" err={lidarD.errorAt('lidar.baud')} onChange={v => lidarD.edit({ lidar: { baud: v } })} />
                </>}
                <span style={lbl}>{tr('frame_id')}</span>
                <DraftStr value={s(lidar['frame_id'], 'laser')} w={90} label="frame_id" err={lidarD.errorAt('lidar.frame_id')} onChange={v => lidarD.edit({ lidar: { frame_id: v } })} />
                <span style={lbl}>{tr('bins')}</span>
                <DraftNum value={lidar['bins']} def={360} isInt w={56} label="bins" err={lidarD.errorAt('lidar.bins')} onChange={v => lidarD.edit({ lidar: { bins: v } })} />
                <span style={lbl}>{tr('range_min (m)')}</span>
                <DraftNum value={lidar['range_min']} def={0.05} w={60} label="range_min" err={lidarD.errorAt('lidar.range_min')} onChange={v => lidarD.edit({ lidar: { range_min: v } })} />
                <span style={lbl}>{tr('range_max (m)')}</span>
                <DraftNum value={lidar['range_max']} def={12.0} w={60} label="range_max" err={lidarD.errorAt('lidar.range_max')} onChange={v => lidarD.edit({ lidar: { range_max: v } })} />
                <span style={lbl}>{tr('angle_offset (deg)')}</span>
                <DraftNum value={lidar['angle_offset']} def={0} w={60} label="angle_offset" err={lidarD.errorAt('lidar.angle_offset')} onChange={v => lidarD.edit({ lidar: { angle_offset: v } })} />
                <span style={lbl} title={tr('How high it is above the floor')}>{tr('z (m)')}</span>
                <DraftNum value={lidar['z']} def={0} w={60} label="lidar z" err={lidarD.errorAt('lidar.z')} onChange={v => lidarD.edit({ lidar: { z: v } })} />
                <span style={lbl}>{tr('clockwise')}</span>
                <input type="checkbox" checked={b(lidar['clockwise'], true)}
                  onChange={e => lidarD.edit({ lidar: { clockwise: e.target.checked } })} />
              </div>
              <McuSaveBar d={lidarD} />
              {schema && <>
                <SectionHeader>{tr('LiDAR driver')}</SectionHeader>
                {driverBlock('lidar', tr('driver'))}
              </>}
            </div>
          </Details>

          {/* distance sensors of the user's own (sensors.py): only when smabo-mcu tells their drivers */}
          {driverParts('sensors').length > 0 && (
            <Details id="config.sensors">
              <summary>{tr('Distance sensors')}</summary>
              <div className="config-section">
                {driverParts('sensors').map(p => (
                  <React.Fragment key={p.part}>
                    <SectionHeader>{p.part.slice(8)}</SectionHeader>
                    <SensorMount name={p.part.slice(8)} cfg={cfg} />
                    <DriverSettings part={p} cfg={cfg} />
                  </React.Fragment>
                ))}
              </div>
            </Details>
          )}

          {/* batteries read by smabo-mcu (battery_<name>.py): only when smabo-mcu tells their drivers */}
          {driverParts('batteries').length > 0 && (
            <Details id="config.batteries">
              <summary>{tr('Batteries')}</summary>
              <div className="config-section">
                {driverParts('batteries').map(p => (
                  <React.Fragment key={p.part}>
                    <SectionHeader>{p.part.slice(10)}</SectionHeader>
                    <DriverSettings part={p} cfg={cfg} />
                  </React.Fragment>
                ))}
              </div>
            </Details>
          )}

        </div>
      </Details>

      {/* ── Advanced ─────────────────────────────────── */}
      <Details id="config.advanced">
        <summary>{tr('Advanced – pins / bus / WiFi')} <StatusIcon kind="warn" /> {tr('reboot')}</summary>
        <div className="config-section">
          <div style={{ color: 'var(--orange)', fontSize: 'var(--t-xs)', marginBottom: 6 }}>
            {tr('Changes are batched via Stage → Apply (smabo-mcu reboots). WiFi changes may drop the connection.')}
          </div>
          {stagedCount > 0 && <div className="staged-notice" style={{ marginBottom: 6 }}>{stagedCount} {tr('field(s) staged')}</div>}

          {/* with /config/schema these are with their drivers (Modes) */}
          {!schema && <>
          <SectionHeader>I2C</SectionHeader>
          <div style={fg2}>
            {(['sda','scl'] as const).flatMap(f => [
              <span key={`l${f}`} style={lbl}>i2c.{f}</span>,
              stageInput(56, n(i2c[f]), 'number', e => stage(p => ({ ...p, i2c: { ...rec(p['i2c']), [f]: parseInt(e.target.value, 10) } }))),
            ])}
            <span style={lbl}>{tr('i2c.freq')}</span>
            {stageInput(72, n(i2c['freq'], 400000), 'number', e => stage(p => ({ ...p, i2c: { ...rec(p['i2c']), freq: parseInt(e.target.value, 10) } })))}
          </div>

          <SectionHeader>{tr('PCA9685')}</SectionHeader>
          <div style={fg2}>
            {(['address','freq'] as const).flatMap(f => [
              <span key={`l${f}`} style={lbl}>{tr('pca9685.')}{f}</span>,
              stageInput(64, n(pca[f]), 'number', e => stage(p => ({ ...p, pca9685: { ...rec(p['pca9685']), [f]: parseInt(e.target.value, 10) } }))),
            ])}
          </div>

          <SectionHeader>{tr('DC motor pins')}</SectionHeader>
          <div style={fg2}>
            {(['stby','ain1','ain2','pwma','bin1','bin2','pwmb'] as const).flatMap(f => [
              <span key={`l${f}`} style={lbl}>{tr('dc.pins.')}{f}</span>,
              stageInput(52, n(dcPins[f]), 'number', e => stage(p => ({
                ...p, dc: { ...rec(p['dc']), pins: { ...rec(rec(p['dc'])['pins']), [f]: parseInt(e.target.value, 10) } }
              }))),
            ])}
          </div>

          <SectionHeader>{tr('Encoder pins')}</SectionHeader>
          <div style={fg2}>
            {(['a','b'] as const).flatMap(f => [
              <span key={`lL${f}`} style={lbl}>{tr('encoder.left.')}{f}</span>,
              stageInput(52, n(encLeft[f]), 'number', e => stage(p => ({
                ...p, encoder: { ...rec(p['encoder']), left: { ...rec(rec(p['encoder'])['left']), [f]: parseInt(e.target.value, 10) } }
              }))),
              <span key={`lR${f}`} style={lbl}>{tr('encoder.right.')}{f}</span>,
              stageInput(52, n(encRight[f]), 'number', e => stage(p => ({
                ...p, encoder: { ...rec(p['encoder']), right: { ...rec(rec(p['encoder'])['right']), [f]: parseInt(e.target.value, 10) } }
              }))),
            ])}
          </div>

          </>}

          <SectionHeader>{tr('Where to connect (smabo-app)')}</SectionHeader>
          <div style={fg2}>
            <span style={lbl}>{tr('server.host')}</span>
            {stageInput(120, s(serverCfg['host']), 'text', e => stage(p => ({ ...p, server: { ...rec(p['server']), host: e.target.value } })))}
            <span style={lbl}>{tr('server.port')}</span>
            {stageInput(64, n(serverCfg['port'], 9090), 'number', e => stage(p => ({ ...p, server: { ...rec(p['server']), port: parseInt(e.target.value, 10) } })))}
          </div>

          <SectionHeader>WiFi <StatusIcon kind="warn" label={tr('Changing it restarts smabo-mcu.')} /></SectionHeader>
          <div style={fg2}>
            {(['ssid','password','hostname'] as const).flatMap(f => [
              <span key={`l${f}`} style={lbl}>{tr('wifi.')}{f}</span>,
              stageInput(120, s(wifi[f]), f === 'password' ? 'password' : 'text',
                e => stage(p => ({ ...p, wifi: { ...rec(p['wifi']), [f]: e.target.value } }))),
            ])}
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button
              style={{ background: 'var(--orange)', color: '#000' }}
              disabled={stagedCount === 0}
              onClick={() => { patchConfig(staged); setStaged({}); }}
            >{tr('Apply (')}{stagedCount})</button>
            <button
              style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--dim)' }}
              disabled={stagedCount === 0}
              onClick={() => setStaged({})}
            >{tr('Discard')}</button>
          </div>
        </div>
      </Details>

      {/* ── Full config JSON ─────────────────────────── */}
      <Details id="config.json">
        <summary>{tr('Full smabo-mcu config (JSON)')}</summary>
        <div className="config-section">
          <pre className="config-full-json">{JSON.stringify(mcuConfig, null, 2)}</pre>
        </div>
      </Details>
      </>}
        </div>
      </Details>

      {/* ── Phone (smabo-app): its own REST API ─────── */}
      <PhoneSettings />

      {/* ── What the LLM and the MCP server's apps may do ── */}
      <ToolPermissions />

      {/* ── LLM: the server's conversation host and MCP server ── */}
      <LlmSettings />
    </div>
  );
}

/** Where a sensor of the user's own is on the robot: its own Save button. */
function SensorMount({ name, cfg }: { name: string; cfg: Obj }) {
  const d = useMcuDraft(cfg, sensorMountErrors(name));
  const at = rec(rec(d.cfg['sensors'])[name]);
  const field = (key: string, label: string, help: string) => (
    <React.Fragment key={key}>
      <span style={{ fontSize: 'var(--t-xs)', color: 'var(--dim)', whiteSpace: 'nowrap' }} title={help}>{label}</span>
      <DraftNum value={at[key]} def={0} w={60} label={`${name} ${key}`} err={d.errorAt(`sensors.${name}.${key}`)}
        onChange={v => d.edit({ sensors: { [name]: { [key]: v } } })} />
    </React.Fragment>
  );
  return (
    <div style={{ margin: '4px 0 6px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'max-content auto', columnGap: 16, rowGap: 8, alignItems: 'center' }}>
        {field('x', tr('x (m)'), tr('Forward from the middle of the robot'))}
        {field('y', tr('y (m)'), tr('To the left from the middle of the robot'))}
        {field('z', tr('z (m)'), tr('How high it is above the floor'))}
        {field('yaw_deg', tr('yaw (deg)'), tr('Where it looks: left is plus'))}
        {field('pitch_deg', tr('pitch (deg)'), tr('How far it looks down: down is plus. A reading of the floor is not taken as in the way.'))}
      </div>
      <McuSaveBar d={d} />
    </div>
  );
}
