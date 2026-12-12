import { Details } from '../../components/Details';
import { selectViaServer, useServer } from '../../store/useServer';
import { tr } from '../../i18n';

// ── ESP32 connectivity check ─────────────────────────────────
// Verifies two paths:
//   1. REST (web → smabo-app → ESP32; with a server that does not relay,
//      web → ESP32 direct): GET /config ping
//   2. WS (ESP32 → hub → web): /ping → /pong through the hub
export function Esp32CommCheck() {
  const esp32Host = useServer(s => s.esp32Host);
  const viaServer = useServer(selectViaServer);
  const canRest = viaServer || !!esp32Host;
  const esp32Ping = useServer(s => s.esp32Ping);
  const esp32WsPing = useServer(s => s.esp32WsPing);
  const status = useServer(s => s.status);
  const pingEsp32 = useServer(s => s.pingEsp32);
  const pingEsp32Ws = useServer(s => s.pingEsp32Ws);

  const hubConnected = status === 'connected';

  const restDot = esp32Ping == null ? '' : esp32Ping.ok ? 'live' : 'err';
  const restText = esp32Ping == null
    ? tr('Not checked')
    : esp32Ping.ok
      ? `OK ${esp32Ping.latencyMs}ms`
      : tr('No response');

  const wsPingDot = esp32WsPing == null ? '' : esp32WsPing.ok ? 'live' : 'err';
  const wsPingText = esp32WsPing == null
    ? tr('Not checked')
    : esp32WsPing.ok
      ? `OK ${esp32WsPing.latencyMs}ms`
      : tr('No response');

  return (
    <Details id="config.esp32_check" defaultOpen>
      <summary>{tr('ESP32 connection check')}</summary>
      <div className="config-section esp32-check">

      <div className="esp32-check-row">
        <span className={`live-dot ${restDot}`} />
        <span className="esp32-check-label" title={viaServer ? tr('HTTP from web through smabo-app to the ESP32 (GET /config)') : tr('Direct HTTP from web → ESP32 (GET /config)')}>
          {tr('REST (web↔ESP32)')}
        </span>
        <span className="esp32-check-val">{restText}</span>
        <button
          style={{ fontSize: '.72rem', padding: '2px 10px' }}
          disabled={!canRest}
          onClick={pingEsp32}
        >{tr('Ping')}</button>
      </div>

      <div className="esp32-check-row">
        <span className={`live-dot ${wsPingDot}`} />
        <span className="esp32-check-label"
          title={tr('Echoes /ping→/pong via smabo-app. Only works while smabo-web↔smabo-app is connected, so the result shows whether the ESP32 is connected to smabo-app.')}>
          {tr('WS (smabo-app↔ESP32)')}</span>
        <span className="esp32-check-val">{wsPingText}</span>
        <button
          style={{ fontSize: '.72rem', padding: '2px 10px' }}
          disabled={!hubConnected}
          onClick={pingEsp32Ws}
        >{tr('Ping')}</button>
      </div>

      {!canRest && (
        <div className="expr-hint" style={{ marginTop: 4 }}>
          {tr('Set the ESP32 host in the header to enable REST Ping. WS ping needs smabo-app connected.')}</div>
      )}
      </div>
    </Details>
  );
}
