// The hub's LLM: which LLM answers what the robot hears, where speech becomes
// text, how the conversation goes, and the MCP server for LLM apps outside.
// The settings live in the hub (smabo-app, or `dart run smabo_hub --llm-config`
// on a PC). Each section takes effect with its Save button; only turning the
// LLM on or off, and what it may do, takes effect at once. Talking in text is in the LLM tab.
import React, { useState } from 'react';
import { useServer } from '../../store/useServer';
import { useLlmConfig } from '../../hooks/useLlmConfig';
import { mcpUrl, patchLlmConfig, testLlm, type LlmConfig, type LlmPatch, type LlmTest } from '../../ws/llm';
import { arr, rec, SectionHeader } from './fields';
import {
  llmErrors, llmForm, llmKeyDropped, llmPatch, sttErrors, sttForm, sttKeyDropped, sttPatch,
  talkErrors, talkForm, talkPatch, TALK_RANGES, type Errors,
} from './llmForm';
import { SaveBar } from './EspDraft';
import { Details } from '../../components/Details';
import { tr } from '../../i18n';

const note: React.CSSProperties = { fontSize: '.72rem', color: 'var(--dim)' };
const small: React.CSSProperties = { fontSize: '.75rem', whiteSpace: 'nowrap', flexShrink: 0 };
const input = (w: number): React.CSSProperties => ({ width: w, maxWidth: '100%', fontSize: '.75rem', padding: '3px 6px' });

/** A section's fields as typed: the saved ones until something is edited. */
function useDraft<F extends object>(saved: F) {
  const [edits, setEdits] = useState<Partial<F>>({});
  const [showErrors, setShowErrors] = useState(false);
  const form = { ...saved, ...edits };
  const dirty = (Object.keys(edits) as (keyof F)[]).some(k => edits[k] !== saved[k]);
  return {
    form, dirty, showErrors, setShowErrors,
    set: (p: Partial<F>) => setEdits(e => ({ ...e, ...p })),
    reset: () => { setEdits({}); setShowErrors(false); },
  };
}

export function LlmSettings() {
  const { host, connected, cfg, setCfg, error } = useLlmConfig();
  return (
    <Details id="config.llm">
      <summary>{tr('LLM (conversation and MCP)')}</summary>
      <div className="config-section">
        {!connected ? (
          <div className="expr-hint">{tr('Connect to the hub to set the LLM.')}</div>
        ) : !cfg ? (
          <div className="expr-hint">{error ? `${tr('This hub has no LLM settings')} (${error})` : tr('Loading…')}</div>
        ) : <LlmSections host={host} cfg={cfg} setCfg={setCfg} />}
      </div>
    </Details>
  );
}

function LlmSections({ host, cfg, setCfg }: { host: string; cfg: LlmConfig; setCfg: (c: LlmConfig) => void }) {
  const addToast = useServer(st => st.addToast);
  const phoneFace = rec(useServer(st => st.phoneConfig)?.['face']);
  const expressions = arr<string>(phoneFace['expressions']).filter(e => typeof e === 'string');
  const llm = useDraft(llmForm(cfg));
  const stt = useDraft(sttForm(cfg));
  const talk = useDraft(talkForm(cfg));
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<LlmTest | null>(null);

  const send = (p: LlmPatch, done?: () => void) => {
    setSaving(true);
    patchLlmConfig(host, p).then(c => { setCfg(c); setTest(null); done?.(); })
      .catch((e: Error) => addToast(tr(e.message), 'err'))
      .finally(() => setSaving(false));
  };

  const runTest = () => {
    setTesting(true);
    setTest(null);
    testLlm(host).then(setTest).catch((e: Error) => setTest({ ok: false, error: e.message }))
      .finally(() => setTesting(false));
  };

  const row = (label: string, control: React.ReactNode, hint?: React.ReactNode, err?: string) => (
    <div key={label} className="phone-row">
      <div className="config-field">
        <label>{label}</label>
        {control}
      </div>
      {err && <div role="alert" className="phone-note" style={{ fontSize: '.72rem', color: 'var(--accent)' }}>{err}</div>}
      {hint && <div className="expr-hint phone-note">{hint}</div>}
    </div>
  );
  const required = (label: string) => `${label}${tr(' (required)')}`;

  const keyInput = (label: string, value: string, onChange: (v: string) => void, isSet: boolean, hint: string,
    onRemove: () => void) => (
    <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <input type="password" aria-label={label} value={value} autoComplete="off"
        placeholder={isSet ? tr('set') + (hint ? ` (…${hint})` : '') : tr('not set')}
        style={input(200)} onChange={e => onChange(e.target.value)} />
      {isSet && <button style={small} disabled={saving}
        onClick={() => { if (confirm(tr('Remove the saved API key?'))) onRemove(); }}>{tr('Remove')}</button>}
    </span>);

  /** Save / Discard under a section; Save with something missing shows what. */
  const saveBar = (d: { dirty: boolean; showErrors: boolean; setShowErrors: (v: boolean) => void; reset: () => void },
    errors: Errors, patch: () => LlmPatch) => {
    const bad = Object.keys(errors).length > 0;
    return <SaveBar dirty={d.dirty} invalid={bad && d.showErrors} saving={saving} onDiscard={d.reset}
      onSave={() => { if (bad) d.setShowErrors(true); else send(patch(), d.reset); }} />;
  };

  const le = llmErrors(llm.form, cfg);
  const se = sttErrors(stt.form);
  const te = talkErrors(talk.form);
  const shown = (d: { showErrors: boolean }, e: Errors, k: string) => (d.showErrors && e[k] ? tr(e[k]) : undefined);
  const keyDropped = tr('The address is another server\'s, so the saved key will be removed. Enter the key for the new one.');

  const number = (k: keyof typeof TALK_RANGES, label: string, hint: string) => {
    const [lo, hi] = TALK_RANGES[k];
    const err = talk.showErrors && te[k] ? tr(te[k], { lo, hi }) : undefined;
    return row(label, <input type="text" inputMode="numeric" aria-label={label} value={talk.form[k]}
      style={{ ...input(60), textAlign: 'right' }} onChange={e => talk.set({ [k]: e.target.value })} />, hint, err);
  };

  return (
    <>
      {row(tr('Use the LLM'), <input type="checkbox" aria-label={tr('Use the LLM')} checked={cfg.enabled}
        disabled={saving} onChange={e => send({ enabled: e.target.checked })} />,
      tr('With the microphone on, what you say to smabo is sent to the LLM. With read-aloud on, smabo reads the LLM\'s reply aloud.'))}

      {cfg.allow_motion !== undefined && <>
        <SectionHeader>{tr('What the LLM may do')}</SectionHeader>
        {row(tr('Move the robot'), <input type="checkbox" aria-label={tr('Move the robot')} checked={cfg.allow_motion}
          disabled={saving} onChange={e => send({ allow_motion: e.target.checked })} />,
        tr('The LLM can drive (up to 1 m or one turn at a time, slowly) and turn the servos. It does not avoid obstacles, so use it on the floor in an open space, where you can see it. Say "stop", or move the robot from this screen, to stop it. Apps that use the MCP server can move it too.'))}
        {row(tr('See the camera'), <input type="checkbox" aria-label={tr('See the camera')} checked={!!cfg.allow_camera}
          disabled={saving} onChange={e => send({ allow_camera: e.target.checked })} />,
        tr('When it needs to see, the LLM takes a photo with the phone\'s camera (while the camera is on). The photo is sent to the LLM\'s service. It needs a model that can read images. Apps that use the MCP server can take photos too. It can also read what the image processing (the Vision tab) finds.'))}
        {cfg.allow_location !== undefined && row(tr('Know the position'), <input type="checkbox" aria-label={tr('Know the position')} checked={cfg.allow_location}
          disabled={saving} onChange={e => send({ allow_location: e.target.checked })} />,
        tr('The LLM can read the phone\'s GPS position (while the GPS is on). The position is sent to the LLM\'s service. Apps that use the MCP server can read it too.'))}
      </>}

      <SectionHeader>{tr('LLM')}</SectionHeader>
      {row(tr('Kind'), <select aria-label={tr('Kind')} value={llm.form.kind}
        onChange={e => llm.set({ kind: e.target.value as LlmConfig['kind'] })}>
        <option value="openai">{tr('OpenAI-compatible')}</option>
        <option value="claude">Claude (Messages API)</option>
      </select>, llm.form.kind === 'openai'
        ? tr('OpenAI, Gemini (its OpenAI-compatible address), Ollama, LM Studio …')
        : undefined)}
      {row(llm.form.kind === 'claude' ? tr('Address') : required(tr('Address')),
        <input type="text" aria-label={tr('Address')} value={llm.form.url} style={input(260)}
          onChange={e => llm.set({ url: e.target.value })} />,
        llm.form.kind === 'claude'
          ? tr('Empty: https://api.anthropic.com')
          : tr('e.g. http://<PC>:11434/v1 (Ollama), https://api.openai.com/v1'),
        shown(llm, le, 'url'))}
      {row(required(tr('Model')), <input type="text" aria-label={tr('Model')} value={llm.form.model} style={input(200)}
        onChange={e => llm.set({ model: e.target.value })} />, undefined, shown(llm, le, 'model'))}
      {row(llm.form.kind === 'claude' ? required(tr('API key')) : tr('API key'),
        keyInput(tr('API key'), llm.form.api_key, v => llm.set({ api_key: v }), cfg.api_key_set, cfg.api_key_hint,
          () => send({ api_key: '' })),
        <>
          {llmKeyDropped(llm.form, cfg) && <div style={{ color: 'var(--orange)' }}>{keyDropped}</div>}
          {tr('With a paid service, you are charged each time you talk to smabo. Setting a spending limit on the service\'s site keeps you safe.')}
        </>, shown(llm, le, 'api_key'))}
      {saveBar(llm, le, () => llmPatch(llm.form))}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '0 0 10px' }}>
        <button style={small} disabled={testing || llm.dirty} onClick={runTest}>
          {testing ? tr('Testing…') : tr('Test')}</button>
        {test ? <span style={{ ...note, color: test.ok && test.tool_call_ok ? 'var(--green)' : 'var(--orange)' }}>
          {!test.ok ? `${tr('Failed')}: ${tr(test.error ?? '')}`
            : test.tool_call_ok ? `${tr('OK, and it called a tool')}: ${test.text ?? ''}`
              : `${tr('It answered but did not call a tool (this model may not use tools)')}: ${test.text ?? ''}`}
        </span> : <span style={note}>{llm.dirty ? tr('Save first, then test.')
          : tr('Asks the saved LLM one question.')}</span>}
      </div>

      <SectionHeader>{tr('Speech recognition')}</SectionHeader>
      {row(tr('Where speech is recognized'), <select aria-label={tr('Where speech is recognized')} value={stt.form.stt}
        onChange={e => stt.set({ stt: e.target.value as LlmConfig['stt'] })}>
        <option value="phone">{tr('The phone (free)')}</option>
        <option value="api">{tr('An outside service')}</option>
        <option value="extension">{tr('Send to an extension')}</option>
      </select>, stt.form.stt === 'phone'
        ? tr('Speech is recognized inside the phone.')
        : stt.form.stt === 'api'
          ? tr('What you say to smabo is sent as audio to the outside service, and the recognized text goes to the LLM. With a paid service, you are charged each time you talk.')
          : tr('What you say to smabo is sent as audio on /speech/audio, and the text that comes back on /speech/recognized goes to the LLM. Only text with the recording\'s id is taken.'))}
      {stt.form.stt === 'api' && <>
        {row(required(tr('Address')), <input type="text" aria-label={tr('Speech-to-text address')} value={stt.form.stt_url}
          style={input(260)} onChange={e => stt.set({ stt_url: e.target.value })} />,
        tr('e.g. https://api.openai.com/v1, or a speech-to-text server on a PC'), shown(stt, se, 'stt_url'))}
        {row(tr('Model'), <input type="text" aria-label={tr('Speech-to-text model')} value={stt.form.stt_model}
          style={input(200)} onChange={e => stt.set({ stt_model: e.target.value })} />, tr('e.g. whisper-1. Empty: not sent'))}
        {row(tr('API key'), keyInput(tr('Speech-to-text API key'), stt.form.stt_api_key,
          v => stt.set({ stt_api_key: v }), cfg.stt_api_key_set, cfg.stt_api_key_hint, () => send({ stt_api_key: '' })),
        sttKeyDropped(stt.form, cfg) ? <span style={{ color: 'var(--orange)' }}>{keyDropped}</span> : undefined)}
      </>}
      {saveBar(stt, se, () => sttPatch(stt.form))}

      <SectionHeader>{tr('Conversation')}</SectionHeader>
      {row(tr('Language'), <select aria-label={tr('Language')} value={talk.form.language}
        onChange={e => talk.set({ language: e.target.value as LlmConfig['language'] })}>
        <option value="ja">日本語</option>
        <option value="en">English</option>
      </select>, tr('The language smabo answers in while the instructions below are empty, and of fixed lines such as the one for errors.'))}
      {row(tr('Instructions to the LLM'), <span />,
        tr('smabo\'s character and way of talking, told to the LLM every time. For example: "End every sentence cheerfully." Empty: answer kindly and briefly.'),
        shown(talk, te, 'system_prompt'))}
      <textarea aria-label={tr('Instructions to the LLM')} rows={4}
        style={{ width: '100%', fontSize: '.75rem', boxSizing: 'border-box' }}
        value={talk.form.system_prompt} onChange={e => talk.set({ system_prompt: e.target.value })} />
      {row(tr('Expression while waiting'), expressions.length > 0
        ? <select aria-label={tr('Expression while waiting')} value={talk.form.thinking_expression}
          onChange={e => talk.set({ thinking_expression: e.target.value })}>
          <option value="">{tr('Do not change')}</option>
          {[...new Set([...expressions, talk.form.thinking_expression].filter(Boolean))].map(e =>
            <option key={e} value={e}>{e}</option>)}
        </select>
        : <input type="text" aria-label={tr('Expression while waiting')} value={talk.form.thinking_expression}
          style={input(140)} onChange={e => talk.set({ thinking_expression: e.target.value })} />,
      tr('The face smabo makes while it waits for the LLM\'s reply.'))}
      {number('max_steps', tr('Times it may use tools'),
        tr('How many times the LLM may use tools (change the expression, read the state …) and think again for one request. More: harder requests work, but the cost and the wait grow.'))}
      {number('timeout_s', tr('Wait for a reply (seconds)'),
        tr('After this long without a reply, smabo gives up and says it cannot reach the LLM.'))}
      {number('history_turns', tr('Exchanges to remember'),
        tr('How many earlier exchanges are sent to the LLM along with what you say. More: it follows the conversation better, but costs more. 0: it remembers nothing.'))}
      {number('history_reset_min', tr('Forget after (minutes)'),
        tr('After this long without talking, smabo forgets the conversation and starts a new one.'))}
      {saveBar(talk, te, () => talkPatch(talk.form))}

      <SectionHeader>{tr('MCP server')}</SectionHeader>
      <div className="expr-hint">
        {tr('LLM apps outside (Claude Code, Gemini CLI, LM Studio …) can use smabo\'s tools from this address. Tools are functions an LLM can call: smabo has say, set_expression (change the expression), get_status (read its state) and, when allowed above, ones that move the robot (move, turn, move_servo, move_arm, set_gripper, stop) and look (take a photo).')}
      </div>
      <pre className="config-full-json" style={{ userSelect: 'all' }}>{mcpUrl(host)}</pre>
      <div className="expr-hint">{tr('For example, with Claude Code:')}</div>
      <pre className="config-full-json" style={{ userSelect: 'all' }}>
        {`claude mcp add --transport http smabo ${mcpUrl(host)}`}</pre>
      <div className="expr-hint">
        {tr('A program connected to smabo (such as smabo-ros) can add its own tools, which can be used while it is connected. Tools that move the robot can be used while “Move the robot” above is on.')}
      </div>
      <div className="expr-hint" style={{ marginTop: 8 }}>
        {tr('Anyone on the same Wi-Fi can also use the LLM and change these settings. Use it on a Wi-Fi you trust, such as at home.')}
      </div>
    </>
  );
}
