import { useState, useRef } from 'react';
import { server } from '../ws/server';
import { sendCommand, type CommandResult } from '../ws/commands';
import { useServer } from '../store/useServer';
import { GazePad } from '../components/GazePad';
import { arr, rec } from './config/fields';
import { usePersistentState, isStrings } from '../hooks/usePersistentState';
import { tr } from '../i18n';
import { visionDoes } from '../store/off';
import { StatusIcon } from '../components/StatusIcon';

export type FaceSection = 'speech' | 'gaze' | 'expression' | 'say';

/** `sections` limits which cards are shown (all when omitted); used by layout templates. */
export function Face({ sections }: { sections?: FaceSection[] } = {}) {
  const show = (k: FaceSection) => !sections || sections.includes(k);
  const [sayText, setSayText] = useState('');
  const [history, setHistory] = usePersistentState<string[]>('face.history', [], isStrings);
  const [exprName, setExprName] = usePersistentState('face.exprName', '');
  // the last command sent from here, and its result when it has come back
  const [sayId, setSayId] = useState('');
  const [exprId, setExprId] = useState('');
  const sayResult = useServer(s => s.commandResults[sayId]);
  const exprResult = useServer(s => s.commandResults[exprId]);

  const recognized = useServer(s => s.recognized);
  const clearRecognized = useServer(s => s.clearRecognized);
  const visionConfig = useServer(s => s.visionConfig);
  // the phone's expression names, when its settings are known (Config tab)
  const phoneConfig = useServer(s => s.phoneConfig);
  const exprNames = arr<string>(rec(phoneConfig?.['face'])['expressions']).filter(n => typeof n === 'string');

  // Vision の gaze behavior が動いている間は同じ /robot_face/look_at を奪い合うため、
  // 手動 GazePad を無効化して競合を防ぐ（排他を UI で明示）。
  const visionGazeActive = visionDoes(visionConfig, phoneConfig, 'look_at');

  // /robot_face/look_at 送信のスロットリング（ドラッグ中の publish 過多を防ぐ）
  const lastLookAtRef = useRef(0);

  // by name (the phone matches it ignoring case; an unknown name is rejected)
  const sendExpression = (name: string) => {
    if (name.trim()) setExprId(sendCommand('/robot_face/expression', { name: name.trim() }));
  };

  const handleSay = () => {
    const text = sayText.trim();
    if (!text) return;
    setSayId(sendCommand('/speech/say', { text }));
    setHistory(prev => [text, ...prev].slice(0, 10));
    setSayText('');
  };

  // 画面 (右+, 下+) の視線方向を ROS 座標 (前x / 左y / 上z) の PoseStamped に変換して送る。
  // アプリの parseLookAt は gazeX=-y/x, gazeY=-z/x で解釈するため、前方=1 として y=-gx, z=-gy。
  const sendLookAt = (gx: number, gy: number, force = false) => {
    const now = performance.now();
    if (!force && now - lastLookAtRef.current < 50) return;
    lastLookAtRef.current = now;
    server.publish('/robot_face/look_at', {
      header: { stamp: { sec: 0, nanosec: 0 }, frame_id: 'base_link' },
      pose: {
        position: { x: 1.0, y: -gx, z: -gy },
        orientation: { x: 0, y: 0, z: 0, w: 1 },
      },
    });
  };

  const fmtTime = (t: number) =>
    new Date(t).toLocaleTimeString('en-GB', { hour12: false });

  return (
    <div className="face-layout">

      {/* Recognized speech (app → web) */}
      {show('speech') && <div className="card">
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{tr('Recognized speech (from app)')}</span>
          {recognized.length > 0 && (
            <button onClick={clearRecognized} style={{ fontSize: 'var(--t-xs)', padding: '2px 8px' }}>{tr('Clear')}</button>
          )}
        </div>
        {recognized.length === 0 ? (
          <div className="no-data">{tr('Nothing received yet (/speech_to_text)')}</div>
        ) : (
          <div className="recognized-list">
            {recognized.map((r, i) => (
              <div key={`${r.t}-${i}`} className="recognized-item">
                <span className="recognized-time">{fmtTime(r.t)}</span>
                <span className="recognized-text">{r.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>}

      {/* Gaze control (web → app, /robot_face/look_at) */}
      {show('gaze') && <div className="card">
        <div className="card-title">{tr('Gaze control')}</div>
        {visionGazeActive ? (
          <div className="expr-hint" style={{ marginBottom: 8 }}>
            <StatusIcon kind="vision" /> <b>{tr('Vision is controlling gaze')}</b> {tr('(/robot_face/look_at). Disable “Gaze (/robot_face/look_at)” in the Vision tab to control the eyes manually here.')}
          </div>
        ) : (
          <div className="expr-hint" style={{ marginBottom: 8 }}>
            {tr('Set the app\'s eyes to')} <b>Follow</b> {tr('mode to control the gaze direction with this pad.')}
          </div>
        )}
        <GazePad onGaze={(x, y) => sendLookAt(x, y)} disabled={visionGazeActive} />
      </div>}

      {/* Expression */}
      {show('expression') && <div className="card">
        <div className="card-title">{tr('Expression')}</div>
        <div className="expr-row">
          <span className="expr-hint">{tr('Expression name (as named in the app)')}</span>
          <input
            aria-label={tr('Expression name')}
            list="face-expression-names"
            placeholder={tr('Name')}
            value={exprName}
            onChange={e => setExprName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') sendExpression(exprName); }}
            style={{ width: 140 }}
          />
          <datalist id="face-expression-names">
            {exprNames.map(n => <option key={n} value={n} />)}
          </datalist>
          <button onClick={() => sendExpression(exprName)}>{tr('Set')}</button>
        </div>
        {exprId && <ResultLine result={exprResult} />}
        {exprNames.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
            {exprNames.map(n => (
              <button key={n} style={{ fontSize: 'var(--t-xs)', padding: '2px 8px' }} onClick={() => sendExpression(n)}>{n}</button>
            ))}
          </div>
        )}
      </div>}

      {/* Speech / Say */}
      {show('say') && <div className="card">
        <div className="card-title">{tr('Speech / Say')}</div>
        <div className="say-input-row">
          <input
            type="text"
            placeholder={tr('Speech text...')}
            value={sayText}
            onChange={e => setSayText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleSay(); }}
          />
          <button onClick={handleSay}>{tr('Say')}</button>
        </div>
        {sayId && <ResultLine result={sayResult} />}
        {history.length > 0 && (
          <div className="say-history">
            {history.map((h, i) => (
              <div key={i} className="say-history-item" onClick={() => setSayText(h)}>
                {h}
              </div>
            ))}
          </div>
        )}
      </div>}

    </div>
  );
}

const STATUS: Record<string, () => string> = {
  accepted: () => tr('Speaking…'),
  succeeded: () => tr('Done'),
  aborted: () => tr('Stopped'),
  rejected: () => tr('Not done'),
};

/** The phone's answer to the last command (/speech/say/result, /robot_face/expression/result). */
function ResultLine({ result }: { result?: CommandResult }) {
  const text = !result ? tr('Waiting for the phone…')
    : `${STATUS[result.status]?.() ?? result.status}${result.reason ? ` (${result.reason})` : ''}`;
  return <div className="expr-hint" style={{ marginTop: 6 }}>{text}</div>;
}
