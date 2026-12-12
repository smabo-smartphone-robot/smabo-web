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
const grid: React.CSSProperties = {
  display: 'grid', gridTemplateColumns: 'max-content auto',
  columnGap: 16, rowGap: 8, alignItems: 'center', marginBottom: 12,
};
const unit: React.CSSProperties = { color: 'var(--dim)', fontSize: '.75rem', marginLeft: 6 };

export function PhoneSettings() {
  const cfg = useServer(st => st.phoneConfig);
  const host = useServer(st => st.phoneHost);
  const refresh = useServer(st => st.refreshPhoneConfig);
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

  const check = (label: string, value: unknown, p: (v: boolean) => Record<string, unknown>, title?: string) => [
    <span key={`l-${label}`} style={lbl} title={title}>{label}</span>,
    <input key={`v-${label}`} type="checkbox" aria-label={label} checked={b(value)}
      onChange={e => patch(p(e.target.checked))} />,
  ];

  // What is sent outside the phone (to a program on a PC). Shown only when
  // the phone knows the setting (older smabo-app / smabo-sim do not).
  const outside = (label: string, value: unknown, p: (v: boolean) => Record<string, unknown>) =>
    typeof value !== 'boolean' ? [] : check(label, value, p,
      tr('Sent only while a program outside the phone (such as one on a PC) is connected.'));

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
          <button style={{ fontSize: '.72rem', padding: '2px 10px', marginLeft: 'auto' }}
            disabled={!host} onClick={refresh}>{tr('Get')}</button>
        </div>

        {!cfg ? (
          <div className="expr-hint">
            {tr('The phone (smabo-app, or smabo-sim\'s phone) announces its settings API once it is connected.')}</div>
        ) : (
          <>
            <SectionHeader>{tr('Sensors')}</SectionHeader>
            <div style={grid}>
              {check('IMU', imu['enabled'], v => ({ sensors: { imu: { enabled: v } } }))}
              <span style={lbl}>{tr('IMU rate')}</span>
              <span>
                <InlineNum value={n(imu['rate_hz'], 20)} isInt w={50}
                  onChange={v => patch({ sensors: { imu: { rate_hz: v } } })} />
                <span style={unit}>{tr('Hz')}</span>
              </span>
              {check('GPS', gps['enabled'], v => ({ sensors: { gps: { enabled: v } } }))}
              {check(tr('Camera'), camera['enabled'], v => ({ sensors: { camera: { enabled: v } } }))}
              {check(tr('Front camera'), camera['front'], v => ({ sensors: { camera: { front: v } } }),
                tr('off = back camera'))}
              {outside(tr('Send outside: image processing results'), camera['send_results'],
                v => ({ sensors: { camera: { send_results: v } } }))}
              {outside(tr('Send outside: video'), camera['send_video'],
                v => ({ sensors: { camera: { send_video: v } } }))}
            </div>

            <SectionHeader>{tr('Voice')}</SectionHeader>
            <div style={grid}>
              {check(tr('Listen'), voice['enabled'], v => ({ voice: { enabled: v } }), tr('wake word + recording'))}
              <span style={lbl}>{tr('Wake word')}</span>
              <InlineStr label={tr('Wake word')} value={s(voice['wake_word'])} w={120}
                onChange={v => v.trim() && patch({ voice: { wake_word: v } })} />
              <span style={lbl}>{tr('Recognition locale')}</span>
              <InlineStr label={tr('Recognition locale')} value={s(voice['stt_locale'])} w={80}
                onChange={v => v.trim() && patch({ voice: { stt_locale: v } })} />
              {typeof voice['send_text'] === 'boolean' && [
                <span key="l-speech-out" style={lbl}
                  title={tr('Sent only while a program outside the phone (such as one on a PC) is connected.')}>
                  {tr('Send outside')}</span>,
                <select key="v-speech-out" aria-label={tr('Send outside')}
                  value={voice['send_audio'] === true ? 'audio' : voice['send_text'] === true ? 'text' : 'none'}
                  onChange={e => patch({ voice: { send_text: e.target.value === 'text', send_audio: e.target.value === 'audio' } })}>
                  <option value="text">{tr('Recognised text')}</option>
                  <option value="audio">{tr('Audio (not recognised on the phone)')}</option>
                  <option value="none">{tr('Nothing')}</option>
                </select>,
              ]}
            </div>

            {typeof odometry['enabled'] === 'boolean' && <>
              <SectionHeader>{tr('Odometry')}</SectionHeader>
              <div style={grid}>
                {check(tr('Compute odometry'), odometry['enabled'], v => ({ odometry: { enabled: v } }),
                  tr('/odom from the ESP32\'s wheel speeds. Off: no odometry here; a program outside can compute it from the wheel speeds.'))}
                {outside(tr('Send outside: odometry'), odometry['send_odom'],
                  v => ({ odometry: { send_odom: v } }))}
                {outside(tr('Send outside: wheel speeds'), odometry['send_wheel_vel'],
                  v => ({ odometry: { send_wheel_vel: v } }))}
              </div>
            </>}

            <SectionHeader>{tr('Speech (/speech/say)')}</SectionHeader>
            <div style={grid}>
              {check(tr('Read aloud'), speech['tts'], v => ({ speech: { tts: v } }))}
              <span style={lbl}>{tr('TTS language')}</span>
              <InlineStr label={tr('TTS language')} value={s(speech['tts_language'])} w={80}
                onChange={v => v.trim() && patch({ speech: { tts_language: v } })} />
              {check(tr('Speech bubble'), speech['bubble'], v => ({ speech: { bubble: v } }))}
              {check(tr('Ignore repeats'), speech['ignore_repeated'], v => ({ speech: { ignore_repeated: v } }),
                tr('drop a text identical to the previous one (e.g. the same QR every frame)'))}
            </div>

            <SectionHeader>{tr('Face')}</SectionHeader>
            <div style={grid}>
              <span style={lbl}>{tr('Expression')}</span>
              <select aria-label={tr('expression')} value={s(face['expression'])}
                style={{ fontSize: '.72rem', width: 'fit-content' }}
                onChange={e => patch({ face: { expression: e.target.value } })}>
                {expressions.map(e => (
                  <option key={e} value={e}>{e}</option>
                ))}
              </select>
              {check(tr('Auto-hide controls'), face['auto_hide'], v => ({ face: { auto_hide: v } }))}
              <span style={lbl}>{tr('after')}</span>
              <span>
                <InlineNum value={n(face['auto_hide_seconds'], 5)} isInt w={50}
                  onChange={v => patch({ face: { auto_hide_seconds: v } })} />
                <span style={unit}>s</span>
              </span>
            </div>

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
