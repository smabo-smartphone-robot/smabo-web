// Where what is said to the phone becomes text: the phone, an outside service or
// an extension. Shown with the phone's other voice settings, but kept in the hub
// (/speech/config), which holds the service's key and sends the recordings. The
// text goes out on /speech/recognized, and to the LLM as well while it is on.
import React, { useEffect, useState } from 'react';
import { useServer } from '../../store/useServer';
import { getSpeechConfig, patchSpeechConfig, type SpeechConfig, type SpeechPatch } from '../../ws/speech';
import { DraftBar, input, KeyDropped, KeyInput, required, row, shown, useDraft } from './draft';
import { speechErrors, speechForm, speechKeyDropped, speechPatch } from './llmForm';
import { tr } from '../../i18n';

const HINT: Record<SpeechConfig['source'], string> = {
  phone: 'Speech is recognized inside the phone.',
  api: 'What you say to smabo is sent as audio to the outside service. With a paid service, you are charged each time you talk, even while the LLM is off.',
  extension: 'What you say to smabo is sent as audio on /speech/audio with an id, and the extension returns the text on /speech/recognized with the same id. While no extension is connected, the phone recognizes speech, and the text is not passed to the LLM.',
};

export function SpeechRecognition() {
  const host = useServer(st => st.host);
  const connected = useServer(st => st.serverInfo !== null);
  const [cfg, setCfg] = useState<SpeechConfig | null>(null);
  useEffect(() => {
    if (!connected) return;
    let current = true;
    getSpeechConfig(host).then(c => { if (current) setCfg(c); })
      .catch(() => { if (current) setCfg(null); }); // an older hub has none
    return () => { current = false; };
  }, [host, connected]);
  return cfg && <SpeechForm host={host} cfg={cfg} setCfg={setCfg} />;
}

function SpeechForm({ host, cfg, setCfg }: { host: string; cfg: SpeechConfig; setCfg: (c: SpeechConfig) => void }) {
  const addToast = useServer(st => st.addToast);
  const [saving, setSaving] = useState(false);
  const d = useDraft(speechForm(cfg));
  const f = d.form;
  const errors = speechErrors(f);
  const send = (p: SpeechPatch, done?: () => void) => {
    setSaving(true);
    patchSpeechConfig(host, p).then(c => { setCfg(c); done?.(); })
      .catch((e: Error) => addToast(tr(e.message), 'err'))
      .finally(() => setSaving(false));
  };
  return (
    <>
      {row(tr('Where speech is recognized'), <select aria-label={tr('Where speech is recognized')} value={f.source}
        onChange={e => d.set({ source: e.target.value as SpeechConfig['source'] })}>
        <option value="phone">{tr('The phone (free)')}</option>
        <option value="api">{tr('An outside service')}</option>
        <option value="extension">{tr('Send to an extension')}</option>
      </select>, tr(HINT[f.source]))}
      {f.source === 'api' && <>
        {row(required(tr('Address')), <input type="text" aria-label={tr('Speech-to-text address')} value={f.url}
          style={input(260)} onChange={e => d.set({ url: e.target.value })} />,
        tr('e.g. https://api.openai.com/v1, or a speech-to-text server on a PC'), shown(d, errors, 'url'))}
        {row(tr('Model'), <input type="text" aria-label={tr('Speech-to-text model')} value={f.model}
          style={input(200)} onChange={e => d.set({ model: e.target.value })} />, tr('e.g. whisper-1. Empty: not sent'))}
        {row(tr('API key'), <KeyInput label={tr('Speech-to-text API key')} value={f.api_key}
          onChange={v => d.set({ api_key: v })} isSet={cfg.api_key_set} hint={cfg.api_key_hint} disabled={saving}
          onRemove={() => send({ api_key: '' })} />,
        speechKeyDropped(f, cfg) ? <KeyDropped /> : undefined)}
      </>}
      <DraftBar draft={d} errors={errors} saving={saving} onSave={() => send(speechPatch(f), d.reset)} />
    </>
  );
}
