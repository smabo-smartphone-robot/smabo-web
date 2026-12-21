// Connection status for the setup guides (smabo-web / smabo-app / smabo-esp32):
// the same checks as the guides' common start-up page, in one place.
import { useEffect, useState, type ReactNode } from 'react';
import { useServer } from '../store/useServer';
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

/** One framed group per device: smabo-app, the ESP32, the outside programs. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="conn-group">
      <div className="conn-group-title">{title}</div>
      {children}
    </section>
  );
}

/** The topics an outside program uses. */
function Used({ label, topics }: { label: string; topics: string[] }) {
  return (
    <div className="expr-hint" style={{ margin: '2px 0 4px 16px', overflowWrap: 'anywhere' }}>
      {label}: {topics.join(', ') || '–'}
    </div>
  );
}

/** The outside programs connected to smabo-app (the hub's list): who, from
 *  where, since when, and which topics it uses. */
function ExtList() {
  const hubOk = useServer(s => s.status === 'connected');
  const exts = useServer(s => s.serverInfo?.exts);
  // "N min ago" moves on without new info from the hub
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="card">
      {!hubOk || !exts ? (
        <Row ok={null} label={tr('Not known yet')} detail={tr('Shown once smabo-web is connected to smabo-app')} />
      ) : exts.length === 0 ? (
        <Row ok={null} label={tr('None connected')} detail={tr('No outside program is connected to smabo-app')} />
      ) : exts.map((e, i) => {
        const min = e.since ? Math.max(0, Math.floor((now - e.since) / 60)) : null;
        return (
          <div key={`${e.addr}-${e.since}-${i}`}>
            <div className="conn-row">
              <span className="live-dot live" />
              <span className="conn-label">/{e.name}{e.client && ` · ${e.client}${e.version ? ` ${e.version}` : ''}`}</span>
              <span className="conn-detail">
                {e.addr}{min !== null && ` · ${tr('connected {n} min ago', { n: min })}`}
              </span>
            </div>
            <Used label={tr('Sent')} topics={e.publishes} />
            <Used label={tr('Receives')} topics={e.reads} />
          </div>
        );
      })}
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
      {(parts.includes('server') || parts.includes('app')) && (
        <Group title="smabo-app">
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
        </Group>
      )}
      {parts.includes('esp32') && (
        <Group title="smabo-esp32">
          <Esp32CommCheck />
          <ImprovWifiSetup />
        </Group>
      )}
      {parts.includes('ext') && (
        <Group title={tr('Outside programs')}>
          <ExtList />
        </Group>
      )}
      {next && (
        <div className="card conn-next">
          <div className="card-title">{tr('Next')}</div>
          <div className="expr-hint">{next}</div>
        </div>
      )}
    </div>
  );
}
