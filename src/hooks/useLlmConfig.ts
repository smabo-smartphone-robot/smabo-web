// The server's LLM settings, shared by the Config and LLM tabs. They can also be
// changed on the robot's face (smabo-app) or in another browser, so they are
// read again every few seconds while a tab shows them.
import { useCallback, useEffect, useState } from 'react';
import { useServer } from '../store/useServer';
import { getLlmConfig, type LlmConfig } from '../ws/llm';

const POLL_MS = 5000;

export function useLlmConfig() {
  const host = useServer(st => st.host);
  const connected = useServer(st => st.serverInfo !== null);
  const [cfg, setCfg] = useState<LlmConfig | null>(null);
  const [error, setError] = useState('');

  const load = useCallback((isCurrent: () => boolean) => {
    getLlmConfig(host)
      .then(c => { if (isCurrent()) { setCfg(c); setError(''); } })
      .catch((e: Error) => { if (isCurrent()) setError(e.message); });
  }, [host]);

  useEffect(() => {
    if (!connected) return;
    let current = true;
    load(() => current);
    const t = setInterval(() => load(() => current), POLL_MS);
    return () => { current = false; clearInterval(t); };
  }, [connected, load]);

  return { host, connected, cfg, setCfg, error };
}
