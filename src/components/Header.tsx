import { useServer, selectViaServer } from '../store/useServer';
import { useTheme, type ThemePref } from '../theme';
import { useEffect, useState } from 'react';
import { ConnectionDialog } from './ConnectionDialog';
import { useLang, type LangPref } from '../i18n';
import { tr } from '../i18n';

const themeOptions = (): { pref: ThemePref; label: string; title: string }[] => [
  { pref: 'auto', label: tr('Auto'), title: tr('Follow the OS setting') },
  { pref: 'light', label: tr('Light'), title: tr('Light theme') },
  { pref: 'dark', label: tr('Dark'), title: tr('Dark theme') },
];

/** How long a battery is shown after its last /battery_state. */
const BATTERY_STALE_MS = 3 * 60_000;

export function Header() {
  const status = useServer(s => s.status);
  const host = useServer(s => s.host);
  const mcuHost = useServer(s => s.mcuHost);
  const viaServer = useServer(selectViaServer);
  const msgRate = useServer(s => s.msgRate);
  const protocolWarnings = useServer(s => s.protocolWarnings);
  const emergencyStop = useServer(s => s.emergencyStop);
  const setEmergencyStop = useServer(s => s.setEmergencyStop);
  const batteries = useServer(s => s.batteries);
  // a battery not told for a while (its device left) is not shown; devices tell theirs every minute or more often
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const warnings = Object.values(protocolWarnings);
  const setHost = useServer(s => s.setHost);
  const connect = useServer(s => s.connect);
  const setMcuHost = useServer(s => s.setMcuHost);
  const refreshConfig = useServer(s => s.refreshConfig);
  const themePref = useTheme(s => s.pref);
  const setThemePref = useTheme(s => s.setPref);
  const [connOpen, setConnOpen] = useState(false);
  // on a phone the addresses / theme / language fold away behind a button
  // (kept open while not connected, so connecting is one step)
  const [more, setMore] = useState(false);
  const showMore = more || status !== 'connected';
  const langPref = useLang(s => s.pref);
  const setLangPref = useLang(s => s.setPref);

  const isConnectedOrConnecting = status === 'connected' || status === 'connecting';
  const btnLabel = isConnectedOrConnecting ? tr('Disconnect') : tr('Connect');

  return (
    <header>
      <div className="hrow">
        <h1>{tr('smabo')}<span className="brand-sub">{tr('web')}</span></h1>
        <div className={`dot ${status} hdr-dot`} title={status} />
        <button onClick={() => setConnOpen(true)} title={tr('Connection checks')}>
          {tr('Connection')}
        </button>
        {status === 'connected' && emergencyStop !== null && (emergencyStop ? (
          <span className="estop-on" role="status">
            {tr('Emergency stop on')}
            <button onClick={() => setEmergencyStop(false)} title={tr('Let the robot move again')}>{tr('Release the stop')}</button>
          </span>
        ) : (
          <button className="estop" onClick={() => setEmergencyStop(true)}
            title={tr('Stop the wheels and joints, and take no command until released (a stop in software, not a safety device)')}>
            ■ {tr('Stop')}
          </button>
        ))}
        {Object.values(batteries).filter(b => now - b.t < BATTERY_STALE_MS)
          .sort((a, b) => a.location.localeCompare(b.location)).map(b => (
          <span key={b.location} className="battery-chip"
            title={`${b.location}${b.voltage !== null ? ` ${b.voltage.toFixed(2)} V` : ''}${b.charging ? ` (${tr('charging')})` : ''}`}>
            🔋 {b.location === 'phone' ? tr('Phone') : b.location} {b.percent !== null ? `${b.percent}%` : b.voltage !== null ? `${b.voltage.toFixed(1)}V` : '--'}
            {b.charging ? '⚡' : ''}
          </span>
        ))}
        <button className="hdr-more-btn" aria-expanded={showMore} onClick={() => setMore(m => !m)}
          title={tr('Addresses, theme and language')} aria-label={tr('Addresses, theme and language')}>
          {showMore ? '▴' : '▾'}
        </button>
        <div className={`hdr-more${showMore ? ' open' : ''}`}>
        <div className="host-group">
        <div className={`dot ${status}`} title={status} />
        <input
          type="text"
          value={host}
          onChange={e => setHost(e.target.value)}
          placeholder={tr('smabo-app host:port')}
          style={{ width: 160 }}
          onKeyDown={e => { if (e.key === 'Enter') connect(); }}
        />
        <button className={isConnectedOrConnecting ? '' : 'primary'} onClick={connect}>{btnLabel}</button>
        </div>

        {/* through smabo-app smabo-mcu's own address is not needed; its
            settings load by themselves (Enter reloads them from a typed address) */}
        {!viaServer && <div className="host-group">
        <input
          type="text"
          value={mcuHost}
          onChange={e => setMcuHost(e.target.value)}
          placeholder={tr('mcu host (REST)')}
          style={{ width: 160 }}
          onKeyDown={e => { if (e.key === 'Enter') refreshConfig(); }}
        />
        </div>}

        <span className="msg-rate">{msgRate} {tr('msg/s')}</span>

        {warnings.length > 0 && (
          <span className="protocol-warn" role="status" title={warnings.join('\n')}>
            {tr('Protocol mismatch')}{warnings.length > 1 ? ` (${warnings.length})` : ''}
          </span>
        )}

        <div className="theme-seg" role="radiogroup" aria-label={tr('Theme')}>
          {themeOptions().map(o => (
            <button
              key={o.pref}
              role="radio"
              aria-checked={themePref === o.pref}
              className={themePref === o.pref ? 'on' : ''}
              title={o.title}
              onClick={() => setThemePref(o.pref)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <select
          className="lang-select"
          aria-label="Language / 言語"
          title="Language / 言語"
          value={langPref}
          onChange={e => setLangPref(e.target.value as LangPref)}
        >
          <option value="auto">{tr('Auto (browser language)')}</option>
          <option value="en">English</option>
          <option value="ja">日本語</option>
        </select>
        </div>
      </div>
      {connOpen && <ConnectionDialog onClose={() => setConnOpen(false)} />}
    </header>
  );
}
