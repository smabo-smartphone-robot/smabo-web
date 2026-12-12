// Connection status for the setup guides (smabo-web / smabo-app / smabo-esp32):
// the same checks as the guides' common start-up page, in one place.
import { useEffect, useState } from 'react';
import { selectRosHost, useServer } from '../store/useServer';
import { DEFAULT_ROS_HOST } from '../store/serverHost';
import { rosClient } from '../ros/ros';
import type { ConnStatus } from '../ws/types';
import { RosHostInput } from './RosHostInput';
import { Esp32CommCheck } from '../tabs/config/Esp32CommCheck';
import { ImprovWifiSetup } from '../tabs/config/ImprovWifiSetup';
import { tr } from '../i18n';

type Part = 'server' | 'app' | 'esp32' | 'ext';

function Row({ ok, label, detail }: { ok: boolean | null; label: string; detail: string }) {
  return (
    <div className="conn-row">
      <span className={`live-dot ${ok == null ? '' : ok ? 'live' : 'err'}`} />
      <span className="conn-label">{label}</span>
      <span className="conn-detail">{detail}</span>
    </div>
  );
}

/** smabo-web ↔ an outside device (smabo-ros's rosbridge on a PC): the connection
 *  the Navigation / Motion Plan tabs use, checked here for any outside device. */
function ExtDeviceCheck() {
  const host = useServer(selectRosHost);
  const [st, setSt] = useState<ConnStatus>(rosClient.status);
  useEffect(() => rosClient.onStatus(setSt), []);
  const ok = st === 'connected';
  return (
    <div className="card">
      <div className="card-title">{tr('smabo-web ↔ outside device')}</div>
      <Row
        ok={ok ? true : st === 'error' ? false : null}
        label={ok ? tr('Connected to the outside device') : st === 'connecting' ? tr('Connecting…') : tr('Not connected')}
        detail={ok ? host
          : st === 'error' ? tr('{host} did not answer. Is smabo-ros running? Type the PC\'s address if the name does not work', { host })
          : tr('Press Connect (empty address: {host})', { host: DEFAULT_ROS_HOST })}
      />
      <div className="conn-row" style={{ gap: 8 }}>
        <RosHostInput />
        {ok || st === 'connecting'
          ? <button className="btn" onClick={() => rosClient.disconnect()}>{tr('Disconnect')}</button>
          : <button className="btn" onClick={() => rosClient.open(host)}>{tr('Connect')}</button>}
      </div>
    </div>
  );
}

export function ConnectionPanel({ parts = ['server', 'app', 'esp32', 'ext'], next }: { parts?: Part[]; next?: string } = {}) {
  const status = useServer(s => s.status);
  const host = useServer(s => s.host);
  const msgRate = useServer(s => s.msgRate);
  const imu = useServer(s => s.imu);
  const gps = useServer(s => s.gps);
  const stream = useServer(s => s.webrtcStream);
  const appConnected = useServer(s => s.appConnected);
  const ext = useServer(s => s.serverInfo?.ext === true);
  // The hub runs inside smabo-app: the hub and the app are one thing.
  const inApp = useServer(s => s.serverInfo?.inApp === true);

  const hubOk = status === 'connected';
  const appParts = [imu && 'IMU', gps && 'GPS', stream && 'camera'].filter(Boolean) as string[];
  // The server says when smabo-app joins; until its notice arrives the app is
  // known only by its sensors arriving.
  const appOk = appConnected ?? (appParts.length > 0 ? true : null);

  return (
    <div className="conn-panel">
      {inApp && (parts.includes('server') || parts.includes('app')) && (
        <div className="card">
          <div className="card-title">{tr('smabo-web ↔ smabo-app')}</div>
          <Row
            ok={hubOk}
            label={tr('Connected to smabo-app')}
            detail={`${host} · ${msgRate} msg/s · ${appParts.length ? tr('receiving {parts}', { parts: appParts.join(', ') }) : tr('no sensors on (IMU / GPS / camera)')}${ext ? ` · ${tr('External program connected')}` : ''}`}
          />
        </div>
      )}
      {!inApp && parts.includes('server') && (
        <div className="card">
          <div className="card-title">{tr('smabo-web ↔ smabo-app')}</div>
          <Row
            ok={hubOk ? true : status === 'error' ? false : null}
            label={hubOk ? tr('Connected to smabo-app') : status === 'connecting' ? tr('Connecting…') : tr('Not connected')}
            detail={hubOk
              ? `${host} · ${msgRate} msg/s${ext ? ` · ${tr('External program connected')}` : ''}`
              : tr("Enter the phone's address (smabo-app: Settings → Connections) in the header and press Connect")}
          />
        </div>
      )}
      {!inApp && parts.includes('app') && (
        <div className="card">
          <div className="card-title">{tr('Phone ↔ smabo_hub')}</div>
          <Row
            ok={hubOk ? appOk : null}
            label={appOk ? tr('App connected') : tr('Waiting for the app')}
            detail={appOk
              ? (appParts.length ? tr('receiving {parts}', { parts: appParts.join(', ') }) : tr('no sensors on (IMU / GPS / camera)'))
              : tr('Start smabo-sim\'s phone with this smabo_hub\'s address')}
          />
        </div>
      )}
      {parts.includes('esp32') && <Esp32CommCheck />}
      {parts.includes('esp32') && <ImprovWifiSetup />}
      {parts.includes('ext') && <ExtDeviceCheck />}
      {next && (
        <div className="card conn-next">
          <div className="card-title">{tr('Next')}</div>
          <div className="expr-hint">{next}</div>
        </div>
      )}
    </div>
  );
}
