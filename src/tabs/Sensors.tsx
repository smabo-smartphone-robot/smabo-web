import { useRef, useEffect, useState } from 'react';
import { useServer } from '../store/useServer';
import { useDragOrder } from '../hooks/useDragOrder';
import { ScanView } from '../components/ScanView';
import { tr } from '../i18n';
import { byDevice } from '../store/convert';
import { offInSettings } from '../store/off';

/** A value older than this is shown as old (its sender may have stopped). */
const STALE_MS = 10_000;

function ImuBar({ value, max }: { value: number; max: number }) {
  const pct = Math.min(1, Math.abs(value) / max) * 50;
  const isPos = value >= 0;
  return (
    <div className="imu-bar-wrap">
      <div
        className="imu-bar"
        style={{
          left: isPos ? '50%' : `${50 - pct}%`,
          width: `${pct}%`,
          background: isPos ? 'var(--primary)' : 'var(--info)',
        }}
      />
    </div>
  );
}

const SENSOR_KEYS = ['imu', 'gps', 'camera', 'scan', 'range', 'values'] as const;
type SK = (typeof SENSOR_KEYS)[number];

export type SensorSection = SK;

/** `sections` limits which cards are shown (all when omitted); used by layout templates. */
export function Sensors({ sections }: { sections?: SensorSection[] } = {}) {
  const imu          = useServer(s => s.imu);
  const gps          = useServer(s => s.gps);
  const scan         = useServer(s => s.scan);
  const ranges       = useServer(s => s.ranges);
  const sensorValues = useServer(s => s.sensorValues);
  // what the settings turn off: shown as off, not as its last values
  const off = offInSettings(useServer(s => s.mcuConfig), useServer(s => s.phoneConfig));
  // redraw now and then, so values that stopped coming turn old
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(id);
  }, []);
  const status       = useServer(s => s.status);
  const webrtcStream = useServer(s => s.webrtcStream);
  const previewOn    = useServer(s => s.previewOn);
  const setPreview   = useServer(s => s.setPreview);
  const videoRef     = useRef<HTMLVideoElement>(null);
  const { sort, handleProps, dropProps } = useDragOrder('smabo-sensors-order');

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = webrtcStream;
  }, [webrtcStream]);

  const fmt = (v: number, d = 2) => v.toFixed(d);
  const sorted = (sort(SENSOR_KEYS) as SK[]).filter(k => !sections || sections.includes(k))
    .filter(k => k !== 'range' || Object.keys(ranges).length > 0)    // only on a robot that has such sensors
    .filter(k => k !== 'values' || Object.keys(sensorValues).length > 0);

  function renderCard(k: SK) {
    const drop = dropProps(k, SENSOR_KEYS);
    const hdl = handleProps(k);

    if (k === 'imu') return (
      <div key="imu" className="sensor-card" {...drop}>
        <div className="sensor-header">
          <span className="drag-handle" {...hdl}>⠿</span>
          <span className="sensor-title">{tr('IMU')}</span>
          <div className={`live-dot ${imu && !off.imu ? 'live' : ''}`} />
        </div>
        {off.imu ? (
          <div className="no-data">{tr("Off in the phone's settings (Use the IMU)")}</div>
        ) : imu ? (
          <>
            <div className="imu-section-label">{tr('Orientation')}</div>
            {([
              [tr('Roll'),  imu.roll,  180],
              [tr('Pitch'), imu.pitch, 90],
              [tr('Yaw'),   imu.yaw,   180],
            ] as [string, number, number][]).map(([label, val, max]) => (
              <div key={label} className="imu-row">
                <span className="imu-label">{label}</span>
                <ImuBar value={val} max={max} />
                <span className="imu-val">{fmt(val, 1)}°</span>
              </div>
            ))}
            <div className="imu-section-label">{tr('Gyro (rad/s)')}</div>
            {([['X', imu.gx], ['Y', imu.gy], ['Z', imu.gz]] as [string, number][]).map(([label, val]) => (
              <div key={`g${label}`} className="imu-row">
                <span className="imu-label">{tr('Gyro')} {label}</span>
                <ImuBar value={val} max={5} />
                <span className="imu-val">{fmt(val)}</span>
              </div>
            ))}
            <div className="imu-section-label">{tr('Accel (m/s²)')}</div>
            {([['X', imu.ax], ['Y', imu.ay], ['Z', imu.az]] as [string, number][]).map(([label, val]) => (
              <div key={`a${label}`} className="imu-row">
                <span className="imu-label">{tr('Accel')} {label}</span>
                <ImuBar value={val} max={20} />
                <span className="imu-val">{fmt(val)}</span>
              </div>
            ))}
          </>
        ) : (
          <div className="no-data">{tr('No data')}</div>
        )}
      </div>
    );

    if (k === 'gps') return (
      <div key="gps" className="sensor-card" {...drop}>
        <div className="sensor-header">
          <span className="drag-handle" {...hdl}>⠿</span>
          <span className="sensor-title">{tr('GPS')}</span>
          <div className={`live-dot ${gps && !off.gps ? 'live' : ''}`} />
        </div>
        {off.gps ? (
          <div className="no-data">{tr("Off in the phone's settings (Use GPS)")}</div>
        ) : gps ? (
          <>
            {([
              [tr('Latitude'),  gps.lat.toFixed(7)],
              [tr('Longitude'), gps.lon.toFixed(7)],
              [tr('Altitude'),  `${gps.alt.toFixed(2)} m`],
              [tr('Accuracy'),  gps.accuracy != null ? `${gps.accuracy.toFixed(2)} m` : 'N/A'],
            ] as [string, string][]).map(([label, val]) => (
              <div key={label} className="gps-row">
                <span className="gps-label">{label}</span>
                <span className="gps-val">{val}</span>
              </div>
            ))}
            <div style={{ marginTop: 8 }}>
              <a
                href={`https://www.google.com/maps?q=${gps.lat},${gps.lon}`}
                target="_blank"
                rel="noreferrer"
              >
                <button style={{ width: '100%', fontSize: 'var(--t-xs)' }}>{tr('Open in Google Maps')}</button>
              </a>
            </div>
          </>
        ) : (
          <div className="no-data">{tr('No data')}</div>
        )}
      </div>
    );

    if (k === 'scan') return (
      <div key="scan" className="sensor-card" {...drop}>
        <div className="sensor-header">
          <span className="drag-handle" {...hdl}>⠿</span>
          <span className="sensor-title">{tr('Lidar /scan')}</span>
          <div className={`live-dot ${scan && !off.lidar ? 'live' : ''}`} />
        </div>
        {off.lidar ? (
          <div className="no-data">{tr("Off in smabo-mcu's settings (lidar)")}</div>
        ) : scan ? (
          <>
            <ScanView scan={scan} />
            <div className="gps-row">
              <span className="gps-label">{tr('Points')}</span>
              <span className="gps-val">{scan.points.length}</span>
            </div>
            <div className="gps-row">
              <span className="gps-label">{tr('Farthest')}</span>
              <span className="gps-val">{scan.rangeMax.toFixed(2)} m</span>
            </div>
            <div className="gps-row">
              <span className="gps-label">{tr('Frame')}</span>
              <span className="gps-val">{scan.frameId}</span>
            </div>
          </>
        ) : (
          <div className="no-data">{tr('No data')}</div>
        )}
      </div>
    );

    if (k === 'range') return (
      <div key="range" className="sensor-card" {...drop}>
        <div className="sensor-header">
          <span className="drag-handle" {...hdl}>⠿</span>
          <span className="sensor-title">{tr('Distance sensors /range')}</span>
          <div className="live-dot live" />
        </div>
        {Object.entries(ranges).map(([name, r]) => (
          <div key={name} className="gps-row">
            <span className="gps-label">{name}</span>
            <span className="gps-val">{r === null ? tr('Nothing in reach') : `${r.toFixed(2)} m`}</span>
          </div>
        ))}
      </div>
    );

    if (k === 'values') return (
      <div key="values" className="sensor-card" {...drop}>
        <div className="sensor-header">
          <span className="drag-handle" {...hdl}>⠿</span>
          <span className="sensor-title">{tr('Sensor values /sensor_values')}</span>
          <div className="live-dot live" />
        </div>
        {byDevice(sensorValues).map(([device, values]) => (
          <div key={device}>
            <div className="values-device">{device}</div>
            <table className="values-table">
              <tbody>
                {values.map(v => {
                  const old = now - v.t > STALE_MS;
                  return (
                    <tr key={v.name} className={old ? 'stale' : ''}
                      title={old ? tr('No new value for {s} s', { s: Math.round((now - v.t) / 1000) }) : undefined}>
                      <td>{v.name}</td>
                      <td className="v">{Number.isInteger(v.value) ? v.value : v.value.toFixed(3)} {v.unit}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    );

    return (
      <div key="camera" className="sensor-card" {...drop}>
        <div className="sensor-header">
          <span className="drag-handle" {...hdl}>⠿</span>
          <span className="sensor-title">{tr('Camera')}</span>
          <button
            style={{ marginLeft: 'auto', fontSize: 'var(--t-xs)', padding: '2px 8px' }}
            disabled={status !== 'connected' || (off.camera && !previewOn)}
            onClick={() => setPreview(!previewOn)}
          >
            {previewOn ? tr('■ Stop preview') : tr('▶ Preview')}
          </button>
          <div className={`live-dot ${webrtcStream && !off.camera ? 'live' : ''}`} />
        </div>
        {off.camera ? (
          <div className="camera-placeholder">{tr("Off in the phone's settings (Use the camera)")}</div>
        ) : webrtcStream ? (
          <video ref={videoRef} className="camera-img" autoPlay playsInline muted />
        ) : (
          <div className="camera-placeholder">
            {status !== 'connected'
              ? tr('No camera feed')
              : previewOn ? tr('Connecting preview…') : tr('Preview is OFF')}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="sensors-layout">
      {sorted.map(k => renderCard(k))}
    </div>
  );
}
