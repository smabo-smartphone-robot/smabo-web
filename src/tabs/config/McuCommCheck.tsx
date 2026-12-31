import { Details } from '../../components/Details';
import { selectViaServer, useServer } from '../../store/useServer';
import { tr } from '../../i18n';

// ── smabo-mcu connectivity check ─────────────────────────────────
// Verifies two paths:
//   1. REST (web → smabo-app → smabo-mcu; before a server is connected,
//      web → smabo-mcu direct): GET /config ping
//   2. WS (smabo-mcu → server → web): /ping → /pong through the server
export function McuCommCheck() {
  const mcuHost = useServer(s => s.mcuHost);
  const viaServer = useServer(selectViaServer);
  const canRest = viaServer || !!mcuHost;
  const mcuPing = useServer(s => s.mcuPing);
  const mcuWsPing = useServer(s => s.mcuWsPing);
  const status = useServer(s => s.status);
  const pingMcu = useServer(s => s.pingMcu);
  const pingMcuWs = useServer(s => s.pingMcuWs);

  const serverConnected = status === 'connected';

  const restDot = mcuPing == null ? '' : mcuPing.ok ? 'live' : 'err';
  const restText = mcuPing == null
    ? tr('Not checked')
    : mcuPing.ok
      ? `OK ${mcuPing.latencyMs}ms`
      : tr('No response');

  const wsPingDot = mcuWsPing == null ? '' : mcuWsPing.ok ? 'live' : 'err';
  const wsPingText = mcuWsPing == null
    ? tr('Not checked')
    : mcuWsPing.ok
      ? `OK ${mcuWsPing.latencyMs}ms`
      : tr('No response');

  return (
    <Details id="config.mcu_check" defaultOpen>
      <summary>{tr('smabo-mcu connection check')}</summary>
      <div className="config-section mcu-check">

      <div className="mcu-check-row">
        <span className={`live-dot ${restDot}`} />
        <span className="mcu-check-label" title={viaServer ? tr('HTTP from web through smabo-app to smabo-mcu (GET /config)') : tr('Direct HTTP from web → smabo-mcu (GET /config)')}>
          {tr('REST (web↔smabo-mcu)')}
        </span>
        <span className="mcu-check-val">{restText}</span>
        <button
          style={{ fontSize: 'var(--t-xs)', padding: '2px 10px' }}
          disabled={!canRest}
          onClick={pingMcu}
        >{tr('Ping')}</button>
      </div>

      <div className="mcu-check-row">
        <span className={`live-dot ${wsPingDot}`} />
        <span className="mcu-check-label"
          title={tr('Echoes /ping→/pong via smabo-app. Only works while smabo-web↔smabo-app is connected, so the result shows whether smabo-mcu is connected to smabo-app.')}>
          {tr('WS (smabo-app↔smabo-mcu)')}</span>
        <span className="mcu-check-val">{wsPingText}</span>
        <button
          style={{ fontSize: 'var(--t-xs)', padding: '2px 10px' }}
          disabled={!serverConnected}
          onClick={pingMcuWs}
        >{tr('Ping')}</button>
      </div>

      {!canRest && (
        <div className="expr-hint" style={{ marginTop: 4 }}>
          {tr('Set smabo-mcu host in the header to enable REST Ping. WS ping needs smabo-app connected.')}</div>
      )}
      </div>
    </Details>
  );
}
