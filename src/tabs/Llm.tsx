// Talk to the robot's LLM in text, and see what was said (by voice too). The
// LLM itself is set in the Config tab.
import React, { useState } from 'react';
import { useServer } from '../store/useServer';
import { useLlmConfig } from '../hooks/useLlmConfig';
import { usePersistentState } from '../hooks/usePersistentState';
import { chatLlm, patchLlmConfig } from '../ws/llm';
import { tr } from '../i18n';

const note: React.CSSProperties = { fontSize: 'var(--t-xs)', color: 'var(--dim)' };

export function Llm() {
  const { host, connected, cfg, setCfg, error } = useLlmConfig();
  const addToast = useServer(st => st.addToast);
  const replies = useServer(st => st.llmReplies);
  const clearReplies = useServer(st => st.clearLlmReplies);
  const [text, setText] = useState('');
  const [speak, setSpeak] = usePersistentState('llm.speak', true);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState('');
  const on = connected && !!cfg?.enabled;

  // the answer also comes as /llm/response (the list below), so only errors are kept here
  const send = () => {
    if (!on || sending || !text.trim()) return;
    setSending(true);
    setFailed('');
    chatLlm(host, text, speak).then(() => setText(''))
      .catch((e: Error) => setFailed(e.message))
      .finally(() => setSending(false));
  };

  return (
    <div className="card">
      <div className="card-title">{tr('LLM')}</div>
      {!connected ? <div className="expr-hint">{tr('Connect to the server to use the LLM.')}</div>
        : !cfg ? <div className="expr-hint">{error ? `${tr('This server has no LLM settings')} (${error})` : tr('Loading…')}</div>
          : <>
            <div className="config-field">
              <label>{tr('Use the LLM')}</label>
              <input type="checkbox" aria-label={tr('Use the LLM')} checked={cfg.enabled}
                onChange={e => patchLlmConfig(host, { enabled: e.target.checked }).then(setCfg)
                  .catch((err: Error) => addToast(tr(err.message), 'err'))} />
            </div>
            <div className="expr-hint">
              {cfg.model ? `${tr('Model')}: ${cfg.model} · ` : ''}{tr('Set the LLM in the Config tab.')}
              {' '}{tr('With a paid service, you are charged each time you talk to smabo.')}
            </div>
          </>}

      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0' }}>
        <input aria-label={tr('Talk in text')} value={text} disabled={!on || sending}
          placeholder={on ? tr('Type and press Enter') : tr('Turn on “Use the LLM” first')}
          style={{ flex: '1 1 200px', minWidth: 0, fontSize: 'var(--t-sm)', padding: '6px 8px' }}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) send(); }} />
        <label style={{ ...note, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
          <input type="checkbox" checked={speak} onChange={e => setSpeak(e.target.checked)} />{tr('Read aloud')}</label>
        <button style={{ fontSize: 'var(--t-xs)', whiteSpace: 'nowrap', flexShrink: 0 }}
          disabled={!on || sending || !text.trim()} onClick={send}>
          {sending ? tr('Waiting…') : tr('Send')}</button>
      </div>
      {failed && <div role="alert" style={{ ...note, color: 'var(--orange)' }}>{tr('Failed')}: {failed}</div>}

      {replies.length === 0
        ? <div className="no-data">{tr('What you and smabo say appears here (by voice too).')}</div>
        : <>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button style={{ fontSize: 'var(--t-xs)', padding: '2px 8px' }} onClick={clearReplies}>{tr('Clear')}</button>
          </div>
          {replies.map((r, i) => (
            <div key={`${r.t}-${i}`} style={{ fontSize: 'var(--t-sm)', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              <div style={note}>{new Date(r.t).toLocaleTimeString('en-GB', { hour12: false })}
                {' · '}{r.via === 'speech' ? tr('by voice') : tr('in text')}: {r.prompt}</div>
              <div style={{ color: r.ok ? undefined : 'var(--orange)', overflowWrap: 'anywhere' }}>
                {r.text || (r.ok ? '' : `${tr('Failed')}: ${r.error ?? ''}`)}
                {r.text && !r.ok && r.error ? ` (${r.error})` : ''}</div>
            </div>))}
        </>}
    </div>
  );
}
