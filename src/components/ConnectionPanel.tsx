// Connection status for the setup guides (smabo-web / smabo-app / smabo-esp32):
// the same checks as the guides' common start-up page, in one place.
import { useServer } from '../store/useServer';
import { Esp32CommCheck } from '../tabs/config/Esp32CommCheck';
import { ImprovWifiSetup } from '../tabs/config/ImprovWifiSetup';
import { tr } from '../i18n';

type Part = 'server' | 'app' | 'esp32';

function Row({ ok, label, detail }: { ok: boolean | null; label: string; detail: string }) {
  return (
    <div className="conn-row">
      <span className={`live-dot ${ok == null ? '' : ok ? 'live' : 'err'}`} />
      <span className="conn-label">{label}</span>
      <span className="conn-detail">{detail}</span>
    </div>
  );
}

export function ConnectionPanel({ parts = ['server', 'app', 'esp32'], next }: { parts?: Part[]; next?: string } = {}) {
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
      {next && (
        <div className="card conn-next">
          <div className="card-title">{tr('Next')}</div>
          <div className="expr-hint">{next}</div>
        </div>
      )}
    </div>
  );
}
