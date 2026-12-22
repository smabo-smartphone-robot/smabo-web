// Connection status for the setup guides (smabo-web / smabo-app / smabo-mcu):
// the same checks as the guides' common start-up page, in one place.
import { useEffect, useState, type ReactNode } from 'react';
import { useServer } from '../store/useServer';
import { McuCommCheck } from '../tabs/config/McuCommCheck';
import { ImprovWifiSetup } from '../tabs/config/ImprovWifiSetup';
import { tr } from '../i18n';

type Part = 'server' | 'app' | 'mcu' | 'all';

function Row({ ok, label, detail }: { ok: boolean | null; label: string; detail: string }) {
  return (
    <div className="conn-row">
      <span className={`live-dot ${ok == null ? '' : ok ? 'live' : 'err'}`} />
      <span className="conn-label">{label}</span>
      <span className="conn-detail">{detail}</span>
    </div>
  );
}

/** One framed group per device: smabo-app, smabo-mcu, and everyone connected. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="conn-group">
      <div className="conn-group-title">{title}</div>
      {children}
    </section>
  );
}

/** The topics one of them uses. */
function Used({ label, topics }: { label: string; topics: string[] }) {
  return (
    <div className="expr-hint" style={{ margin: '2px 0 4px 16px', overflowWrap: 'anywhere' }}>
      {label}: {topics.join(', ') || '–'}
    </div>
  );
}

/** Everyone connected to smabo-app (its list): who, from where, since when,
 *  which topics each uses, and which of them it takes for the robot. */
function ClientList() {
  const clients = useServer(s => s.clients);
  // "N min ago" moves on without news from the server
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="card">
      {!clients ? (
        <Row ok={null} label={tr('Not known yet')} detail={tr('Shown once smabo-web is connected to smabo-app')} />
      ) : clients.map((c, i) => {
        const min = c.since ? Math.max(0, Math.floor((now - c.since) / 60)) : null;
        return (
          <div key={`${c.addr}-${c.since}-${i}`}>
            <div className="conn-row">
              <span className="live-dot live" />
              <span className="conn-label">{c.name}{c.version && ` ${c.version}`}</span>
              <span className="conn-detail">
                {c.robot && `${tr('Used as the robot')} · `}
                {c.addr}{min !== null && ` · ${tr('connected {n} min ago', { n: min })}`}
              </span>
            </div>
            <Used label={tr('Sent')} topics={c.publishes} />
            <Used label={tr('Receives')} topics={c.reads} />
          </div>
        );
      })}
    </div>
  );
}

export function ConnectionPanel({ parts = ['server', 'app', 'mcu', 'all'], next }: { parts?: Part[]; next?: string } = {}) {
  const status = useServer(s => s.status);
  const host = useServer(s => s.host);
  const msgRate = useServer(s => s.msgRate);
  const imu = useServer(s => s.imu);
  const gps = useServer(s => s.gps);
  const stream = useServer(s => s.webrtcStream);
  const appConnected = useServer(s => s.appConnected);
  // The server runs inside smabo-app: the server and the app are one thing.
  const inApp = useServer(s => s.serverInfo?.inApp === true);

  const serverOk = status === 'connected';
  const appParts = [imu && 'IMU', gps && 'GPS', stream && 'camera'].filter(Boolean) as string[];
  // The server says whether smabo-app is there; until then the app is known
  // only by its sensors arriving.
  const appOk = appConnected ?? (appParts.length > 0 ? true : null);

  return (
    <div className="conn-panel">
      {(parts.includes('server') || parts.includes('app')) && (
        <Group title="smabo-app">
          {inApp && (parts.includes('server') || parts.includes('app')) && (
            <div className="card">
              <div className="card-title">{tr('smabo-web ↔ smabo-app')}</div>
              <Row
                ok={serverOk}
                label={tr('Connected to smabo-app')}
                detail={`${host} · ${msgRate} msg/s · ${appParts.length ? tr('receiving {parts}', { parts: appParts.join(', ') }) : tr('no sensors on (IMU / GPS / camera)')}`}
              />
            </div>
          )}
          {!inApp && parts.includes('server') && (
            <div className="card">
              <div className="card-title">{tr('smabo-web ↔ smabo-app')}</div>
              <Row
                ok={serverOk ? true : status === 'error' ? false : null}
                label={serverOk ? tr('Connected to smabo-app') : status === 'connecting' ? tr('Connecting…') : tr('Not connected')}
                detail={serverOk
                  ? `${host} · ${msgRate} msg/s`
                  : tr("Enter the phone's address (smabo-app: Settings → Connections) in the header and press Connect")}
              />
            </div>
          )}
          {!inApp && parts.includes('app') && (
            <div className="card">
              <div className="card-title">{tr('Phone ↔ smabo_server')}</div>
              <Row
                ok={serverOk ? appOk : null}
                label={appOk ? tr('App connected') : tr('Waiting for the app')}
                detail={appOk
                  ? (appParts.length ? tr('receiving {parts}', { parts: appParts.join(', ') }) : tr('no sensors on (IMU / GPS / camera)'))
                  : tr('Start smabo-sim\'s phone with this smabo_server\'s address')}
              />
            </div>
          )}
        </Group>
      )}
      {parts.includes('mcu') && (
        <Group title="smabo-mcu">
          <McuCommCheck />
          <ImprovWifiSetup />
        </Group>
      )}
      {parts.includes('all') && (
        <Group title={tr('Everyone connected')}>
          <ClientList />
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
