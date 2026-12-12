// The phone's settings (smabo-app, or the phone in smabo-sim) over its REST
// API (port 8081), the same way as the ESP32's. The phone announces where the
// API is on /phone/config_url and sends the whole tree on /phone/config after
// every change, so this stays current whoever changes a setting.
import React from 'react';
import { useServer } from '../../store/useServer';
import { ExpressionEditor } from './ExpressionEditor';
import { arr, b, n, rec, s, InlineNum, InlineStr, SectionHeader } from './fields';
import { Details } from '../../components/Details';
import { tr } from '../../i18n';

const lbl: React.CSSProperties = { fontSize: '.75rem', color: 'var(--dim)', whiteSpace: 'nowrap' };
// the same choices as smabo-app offers
const TTS_LANGUAGES = ['en-US', 'en-GB', 'ja-JP', 'ko-KR', 'zh-CN', 'fr-FR', 'de-DE', 'es-ES'] as const;
const STT_LOCALES = ['en_US', 'en_GB', 'ja_JP', 'ko_KR', 'zh_CN', 'fr_FR', 'de_DE', 'es_ES'] as const;

export function PhoneSettings() {
  const cfg = useServer(st => st.phoneConfig);
  const host = useServer(st => st.phoneHost);
  const patch = useServer(st => st.patchPhoneConfig);

  const sensors = rec(cfg?.['sensors']);
  const imu = rec(sensors['imu']);
  const gps = rec(sensors['gps']);
  const camera = rec(sensors['camera']);
  const voice = rec(cfg?.['voice']);
  const odometry = rec(cfg?.['odometry']);
  const speech = rec(cfg?.['speech']);
  const face = rec(cfg?.['face']);
  const app = rec(cfg?.['app']);
  const expressions = arr<string>(face['expressions']).filter(e => typeof e === 'string');

  // one setting per row: the label on the left, the control on the right and
  // a note below (the same layout as smabo-app's settings screen used to have)
  const row = (label: string, control: React.ReactNode, note?: string, disabled = false) => (
    <div key={label} className="phone-row" style={disabled ? { opacity: .5 } : undefined}>
      <div className="config-field">
        <label>{label}</label>
        {control}
      </div>
      {note && <div className="expr-hint phone-note">{note}</div>}
    </div>
  );
  const sw = (label: string, value: unknown, p: (v: boolean) => Record<string, unknown>, note?: string,
              disabled = false) =>
    row(label, <input type="checkbox" aria-label={label} checked={b(value)} disabled={disabled}
      onChange={e => patch(p(e.target.checked))} />, note, disabled);
  const select = (label: string, value: string, options: readonly string[], p: (v: string) => Record<string, unknown>) =>
    row(label, <select aria-label={label} value={value} onChange={e => patch(p(e.target.value))}>
      {!options.includes(value) && value && <option value={value}>{value}</option>}
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>);

  // what is sent outside the phone; shown only when the phone knows the
  // setting (older smabo-app / smabo-sim do not)
  const outside = (items: [string, unknown, (v: boolean) => Record<string, unknown>, string?][]) => {
    const known = items.filter(([, v]) => typeof v === 'boolean');
    if (!known.length) return null;
    return <>
      <div className="phone-sub">{tr('Send outside')}</div>
      {known.map(([label, v, p, why]) => sw(label, v, p, why, !!why))}
    </>;
  };

  return (
    <Details id="phone" defaultOpen>
      <summary>
        <span style={{ flex: 1 }}>{tr('Phone (smabo-app)')}</span>
        {cfg && <span style={lbl}>{s(app['name'])} {s(app['version'])}</span>}
      </summary>
      <div className="config-section">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6, fontSize: '.72rem' }}>
          <span style={lbl}>{tr('REST')}</span>
          <span style={{ color: host ? 'var(--ink)' : 'var(--dim)' }}>{host || tr('waiting for /phone/config_url…')}</span>
        </div>

        {!cfg ? (
          <div className="expr-hint">
            {tr('The phone (smabo-app, or smabo-sim\'s phone) announces its settings API once it is connected.')}</div>
        ) : (
          <>
            <SectionHeader>{tr('Camera')}</SectionHeader>
            {sw(tr('Use the camera'), camera['enabled'], v => ({ sensors: { camera: { enabled: v } } }))}
            {row(tr('Lens'), <span className="phone-seg">
              {[[true, tr('Front')], [false, tr('Back')]].map(([front, label]) => (
                <label key={String(front)}>
                  <input type="radio" name="phone-lens" checked={b(camera['front']) === front}
                    onChange={() => patch({ sensors: { camera: { front } } })} /> {label as string}
                </label>
              ))}
            </span>)}
            {outside([
              [tr('Image processing results (/vision/*)'), camera['send_results'], v => ({ sensors: { camera: { send_results: v } } })],
              [tr('Video (WebRTC)'), camera['send_video'], v => ({ sensors: { camera: { send_video: v } } })],
            ])}

            <SectionHeader>{tr('Image processing')}</SectionHeader>
            <div className="expr-hint phone-note">{tr('Set image processing in the Vision tab.')}</div>

            <SectionHeader>{tr('IMU')}</SectionHeader>
            {sw(tr('Use the IMU'), imu['enabled'], v => ({ sensors: { imu: { enabled: v } } }))}
            {row(tr('Publish rate (Hz)'), <InlineNum value={n(imu['rate_hz'], 20)} isInt w={60}
              onChange={v => patch({ sensors: { imu: { rate_hz: v } } })} />)}

            <SectionHeader>{tr('GPS')}</SectionHeader>
            {sw(tr('Use GPS'), gps['enabled'], v => ({ sensors: { gps: { enabled: v } } }))}

            {typeof odometry['enabled'] === 'boolean' && <>
              <SectionHeader>{tr('Odometry')}</SectionHeader>
              {sw(tr('Compute odometry from the wheel speeds received on /wheel_vel.'), odometry['enabled'],
                v => ({ odometry: { enabled: v } }))}
              {/* no odometry is computed while it is off, so there is no /odom to send */}
              {outside([
                [tr('Odometry (/odom)'), odometry['send_odom'], v => ({ odometry: { send_odom: v } }),
                  odometry['enabled'] === false ? tr('Turn on odometry to send /odom.') : undefined],
                [tr('Wheel speeds (/wheel_vel)'), odometry['send_wheel_vel'], v => ({ odometry: { send_wheel_vel: v } })],
              ])}
            </>}

            <SectionHeader>{tr('Voice')}</SectionHeader>
            <div className="phone-sub">{tr('Speech recognition')}</div>
            {sw(tr('Use the microphone'), voice['enabled'], v => ({ voice: { enabled: v } }))}
            {row(tr('Wake word'), <InlineStr label={tr('Wake word')} value={s(voice['wake_word'])} w={140}
              onChange={v => v.trim() && patch({ voice: { wake_word: v } })} />)}
            {select(tr('Recognition locale'), s(voice['stt_locale']), STT_LOCALES, v => ({ voice: { stt_locale: v } }))}
            {typeof voice['send_text'] === 'boolean' && <>
              <div className="phone-sub">{tr('Send outside')}</div>
              {sw(tr('Text recognised by smabo-app (/speech/recognized)'), voice['send_text'],
                v => ({ voice: { send_text: v } }), tr('Sends the result of speech recognition by smabo-app.'))}
              {sw(tr('Audio (/speech/audio)'), voice['send_audio'], v => ({ voice: { send_audio: v } }))}
            </>}
            <div className="phone-sub">{tr('Received text')}</div>
            {sw(tr('Read aloud received text (TTS)'), speech['tts'], v => ({ speech: { tts: v } }),
              tr('Speak text received on /speech/say.'))}
            {select(tr('Speech (TTS) language'), s(speech['tts_language']), TTS_LANGUAGES, v => ({ speech: { tts_language: v } }))}
            {sw(tr('Show received text as a speech bubble'), speech['bubble'], v => ({ speech: { bubble: v } }),
              tr('Display text received on /speech/say over the face.'))}
            {sw(tr('Ignore repeated text'), speech['ignore_repeated'], v => ({ speech: { ignore_repeated: v } }),
              tr('Skip a /speech/say message identical to the previous one (e.g. vision repeating the same AR/QR text every frame).'))}

            <SectionHeader>{tr('Overlay UI')}</SectionHeader>
            {sw(tr('Auto-hide overlay UI'), face['auto_hide'], v => ({ face: { auto_hide: v } }),
              tr('Hide the status / sensor / settings buttons after a delay. Double-tap the screen to show them again.'))}
            {b(face['auto_hide']) && row(tr('Hide after (seconds)'), <InlineNum value={n(face['auto_hide_seconds'], 5)} isInt w={60}
              onChange={v => patch({ face: { auto_hide_seconds: v } })} />)}

            <SectionHeader>{tr('Face')}</SectionHeader>
            {row(tr('Expression'), <select aria-label={tr('expression')} value={s(face['expression'])}
              onChange={e => patch({ face: { expression: e.target.value } })}>
              {expressions.map(e => <option key={e} value={e}>{e}</option>)}
            </select>)}

            <Details id="phone.expressions">
              <summary>{tr('Edit expressions')}</summary>
              <div className="config-section">
                <ExpressionEditor />
              </div>
            </Details>

            <Details id="phone.json">
              <summary>{tr('Full phone settings (JSON)')}</summary>
              <pre className="config-full-json">{JSON.stringify(cfg, null, 2)}</pre>
            </Details>
          </>
        )}
      </div>
    </Details>
  );
}
