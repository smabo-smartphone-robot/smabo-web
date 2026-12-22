// The LLM and speech recognition settings as they are typed, before "Save": what is missing or wrong
// in each section, and the patch to send (checked again by the server).
import type { LlmConfig, LlmPatch } from '../../ws/llm';
import type { SpeechConfig, SpeechPatch } from '../../ws/speech';

export interface LlmForm {
  kind: LlmConfig['kind']; url: string; model: string; api_key: string;
}
export interface SpeechForm {
  source: SpeechConfig['source']; url: string; model: string; api_key: string;
}
export interface TalkForm {
  language: LlmConfig['language']; system_prompt: string; thinking_expression: string;
  max_steps: string; timeout_s: string; history_turns: string; history_reset_min: string;
}

/** Field → message (an i18n key). Empty: it can be saved. */
export type Errors = Record<string, string>;

export const llmForm = (c: LlmConfig): LlmForm => ({ kind: c.kind, url: c.url, model: c.model, api_key: '' });
export const speechForm = (c: SpeechConfig): SpeechForm =>
  ({ source: c.source, url: c.url, model: c.model, api_key: '' });
export const talkForm = (c: LlmConfig): TalkForm => ({
  language: c.language, system_prompt: c.system_prompt, thinking_expression: c.thinking_expression,
  max_steps: String(c.max_steps), timeout_s: String(c.timeout_s),
  history_turns: String(c.history_turns), history_reset_min: String(c.history_reset_min),
});

const REQUIRED = 'This is required.';
const NOT_URL = 'Enter an address that starts with http:// or https://.';

const origin = (url: string) => { try { return new URL(url).origin; } catch { return url; } };
const llmUrl = (f: { kind: LlmConfig['kind']; url: string }) =>
  f.url.trim() || (f.kind === 'claude' ? 'https://api.anthropic.com' : '');

/** The saved key is dropped when the address moves to another server (the server never sends it there). */
export const llmKeyDropped = (f: LlmForm, c: LlmConfig) =>
  c.api_key_set && !f.api_key.trim() && origin(llmUrl(f)) !== origin(llmUrl(c));
export const speechKeyDropped = (f: SpeechForm, c: SpeechConfig) =>
  c.api_key_set && f.source === 'api' && !f.api_key.trim() && origin(f.url.trim()) !== origin(c.url);

const urlError = (url: string): string | null => {
  if (!/^https?:\/\//.test(url)) return NOT_URL;
  try { new URL(url); return null; } catch { return NOT_URL; }
};

export function llmErrors(f: LlmForm, c: LlmConfig): Errors {
  const e: Errors = {};
  const url = f.url.trim();
  if (!url) { if (f.kind !== 'claude') e.url = REQUIRED; }
  else { const u = urlError(url); if (u) e.url = u; }
  if (!f.model.trim()) e.model = REQUIRED;
  if (f.kind === 'claude' && !f.api_key.trim() && (!c.api_key_set || llmKeyDropped(f, c))) e.api_key = REQUIRED;
  return e;
}

export function speechErrors(f: SpeechForm): Errors {
  if (f.source !== 'api') return {};
  const url = f.url.trim();
  const u = url ? urlError(url) : REQUIRED;
  return u ? { url: u } : {};
}

export const TALK_RANGES = {
  max_steps: [1, 20], timeout_s: [5, 600], history_turns: [0, 50], history_reset_min: [1, 1440],
} as const;

export function talkErrors(f: TalkForm): Errors {
  const e: Errors = {};
  for (const k of Object.keys(TALK_RANGES) as (keyof typeof TALK_RANGES)[]) {
    const [lo, hi] = TALK_RANGES[k];
    const t = f[k].trim();
    if (!t) e[k] = REQUIRED;
    else if (!/^\d+$/.test(t) || Number(t) < lo || Number(t) > hi) e[k] = 'Enter a whole number from {lo} to {hi}.';
  }
  if (f.system_prompt.length > 4000) e.system_prompt = 'Up to 4000 characters.';
  return e;
}

export const llmPatch = (f: LlmForm): LlmPatch => ({
  kind: f.kind, url: f.url.trim(), model: f.model.trim(),
  ...(f.api_key.trim() ? { api_key: f.api_key.trim() } : {}),
});
export const speechPatch = (f: SpeechForm): SpeechPatch => (f.source !== 'api' ? { source: f.source } : {
  source: f.source, url: f.url.trim(), model: f.model.trim(),
  ...(f.api_key.trim() ? { api_key: f.api_key.trim() } : {}),
});
export const talkPatch = (f: TalkForm): LlmPatch => ({
  language: f.language, system_prompt: f.system_prompt, thinking_expression: f.thinking_expression.trim(),
  max_steps: Number(f.max_steps), timeout_s: Number(f.timeout_s),
  history_turns: Number(f.history_turns), history_reset_min: Number(f.history_reset_min),
});
