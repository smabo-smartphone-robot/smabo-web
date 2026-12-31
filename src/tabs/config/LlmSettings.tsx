// The server's LLM: which LLM answers what the robot hears, how the conversation
// goes, and the MCP server for LLM apps outside. (Where speech becomes text is
// with the phone's settings: SpeechRecognition.tsx.)
// The settings live in the server (smabo-app, or `dart run smabo_server --llm-config`
// on a PC). Each section takes effect with its Save button; only turning the
// LLM on or off takes effect at once. What it may do is in ToolPermissions.tsx,
// and talking in text is in the LLM tab.
import React, { useState } from 'react';
import { useServer } from '../../store/useServer';
import { useLlmConfig } from '../../hooks/useLlmConfig';
import { mcpUrl, patchLlmConfig, testLlm, type LlmConfig, type LlmPatch, type LlmTest } from '../../ws/llm';
import { arr, rec, SectionHeader } from './fields';
import {
  llmErrors, llmForm, llmKeyDropped, llmPatch,
  talkErrors, talkForm, talkPatch, TALK_RANGES, type Errors,
} from './llmForm';
import { DraftBar, input, KeyDropped, KeyInput, required, row, shown, small, useDraft, type DraftState } from './draft';
import { Details } from '../../components/Details';
import { tr } from '../../i18n';

const note: React.CSSProperties = { fontSize: 'var(--t-xs)', color: 'var(--dim)' };

export function LlmSettings() {
  const { host, connected, cfg, setCfg, error } = useLlmConfig();
  return (
    <Details id="config.llm">
      <summary>{tr('LLM (conversation and MCP)')}</summary>
      <div className="config-section">
        {!connected ? (
          <div className="expr-hint">{tr('Connect to the server to set the LLM.')}</div>
        ) : !cfg ? (
          <div className="expr-hint">{error ? `${tr('This server has no LLM settings')} (${error})` : tr('Loading…')}</div>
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

  const keyInput = (label: string, value: string, onChange: (v: string) => void, isSet: boolean, hint: string,
    onRemove: () => void) =>
    <KeyInput label={label} value={value} onChange={onChange} isSet={isSet} hint={hint} disabled={saving} onRemove={onRemove} />;
  const saveBar = (d: DraftState, errors: Errors, patch: () => LlmPatch) =>
    <DraftBar draft={d} errors={errors} saving={saving} onSave={() => send(patch(), d.reset)} />;

  const le = llmErrors(llm.form, cfg);
  const te = talkErrors(talk.form);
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
      <div className="expr-hint phone-note">{tr('The microphone and speech recognition are set in “Phone (smabo-app)” → “Voice”.')}</div>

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
          {llmKeyDropped(llm.form, cfg) && <KeyDropped />}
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
        style={{ width: '100%', fontSize: 'var(--t-xs)', boxSizing: 'border-box' }}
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
        {tr('LLM apps outside (Claude Code, Gemini CLI, LM Studio …) can use smabo\'s tools from this address. Tools are functions an LLM can call: smabo has say, set_expression (change the expression), get_status (read its state) and, when allowed under “What the LLM and MCP may do”, ones that move the robot (move, turn, move_servo, move_arm, set_gripper, stop) and look (take a photo).')}
      </div>
      <pre className="config-full-json" style={{ userSelect: 'all' }}>{mcpUrl(host)}</pre>
      <div className="expr-hint">{tr('For example, with Claude Code:')}</div>
      <pre className="config-full-json" style={{ userSelect: 'all' }}>
        {`claude mcp add --transport http smabo ${mcpUrl(host)}`}</pre>
      <div className="expr-hint">
        {tr('A program connected to smabo (such as smabo-ros) can add its own tools, which can be used while it is connected. Tools that move the robot can be used while “Move the robot” under “What the LLM and MCP may do” is on.')}
      </div>
      <div className="expr-hint" style={{ marginTop: 8 }}>
        {tr('Anyone on the same Wi-Fi can also use the LLM and change these settings. Use it on a Wi-Fi you trust, such as at home.')}
      </div>
    </>
  );
}
