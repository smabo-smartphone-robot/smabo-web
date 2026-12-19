// The hub's LLM settings (smabo-app's hub, or `dart run smabo_hub` on a PC):
//   GET  /llm/config         → the settings (the API key only as api_key_set and its last 4 characters)
//   POST /llm/config {patch} → change some of them → the settings
//   POST /llm/test           → {ok, text?, tool_call_ok?, error?}
//   POST /llm/chat {text, speak?} → the conversation host's answer (LlmReply);
//                              each answer also comes as /llm/reply on the WebSocket
// The MCP server for LLM hosts outside is at /mcp on the same port.

export interface LlmConfig {
  enabled: boolean;
  kind: 'openai' | 'claude';
  url: string;
  model: string;
  api_key_set: boolean;
  api_key_hint: string; // the key's last 4 characters ('' for short keys)
  max_steps: number;
  timeout_s: number;
  history_turns: number;
  history_reset_min: number;
  system_prompt: string;
  thinking_expression: string;
  language: 'ja' | 'en';
}

/** Settings to change; the key is write-only. */
export type LlmPatch = Partial<LlmConfig> & { api_key?: string };

/** One exchange with the conversation host (/llm/reply, POST /llm/chat). */
export interface LlmReply { input: string; via: 'speech' | 'text'; text: string; ok: boolean; error?: string }

/** A /llm/reply message's data, or null when it is not one. */
export function parseLlmReply(data: unknown): LlmReply | null {
  if (typeof data !== 'string') return null;
  try {
    const j = JSON.parse(data) as Partial<LlmReply>;
    if (typeof j.input !== 'string' || typeof j.text !== 'string' || typeof j.ok !== 'boolean') return null;
    return { input: j.input, via: j.via === 'speech' ? 'speech' : 'text', text: j.text, ok: j.ok,
      ...(typeof j.error === 'string' ? { error: j.error } : {}) };
  } catch {
    return null;
  }
}

export interface LlmTest { ok: boolean; text?: string; tool_call_ok?: boolean; error?: string }

/** The hub's HTTP base for a WebSocket host ("ip:port"). */
export function hubBase(host: string): string {
  const h = host.trim().replace(/^wss?:\/\//, '').replace(/\/+$/, '');
  return `http://${h}`;
}

export function mcpUrl(host: string): string {
  return `${hubBase(host)}/mcp`;
}

/** A request to one of the hub's settings APIs: GET without a body, else POST. */
export async function callHub<T>(host: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${hubBase(host)}${path}`, body === undefined
    ? {}
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})) as T & { message?: string; error?: string };
  if (!r.ok) throw new Error(j.message || j.error || `${path} ${r.status}`);
  return j;
}

export const getLlmConfig = (host: string) => callHub<LlmConfig>(host, '/llm/config');
export const patchLlmConfig = (host: string, patch: LlmPatch) =>
  callHub<LlmConfig>(host, '/llm/config', patch);
export const testLlm = (host: string) => callHub<LlmTest>(host, '/llm/test', {});
export const chatLlm = (host: string, text: string, speak: boolean) =>
  callHub<LlmReply>(host, '/llm/chat', { text, speak });
