import { describe, expect, it } from 'vitest';
import type { LlmConfig } from '../../ws/llm';
import type { SpeechConfig } from '../../ws/speech';
import {
  llmErrors, llmForm, llmKeyDropped, llmPatch, speechErrors, speechForm, speechKeyDropped, speechPatch, talkErrors, talkForm, talkPatch,
} from './llmForm';

const cfg: LlmConfig = {
  enabled: false, kind: 'openai', url: 'https://a.example/v1', model: 'm', api_key_set: true, api_key_hint: 'wxyz',
  max_steps: 5, timeout_s: 60, history_turns: 10, history_reset_min: 5, system_prompt: '', thinking_expression: '',
  language: 'ja',
};
const speech: SpeechConfig = { source: 'phone', url: '', model: '', api_key_set: false, api_key_hint: '' };

describe('LLM settings form', () => {
  it('needs an address and a model (Claude: a model and a key)', () => {
    expect(llmErrors(llmForm(cfg), cfg)).toEqual({});
    expect(Object.keys(llmErrors({ ...llmForm(cfg), url: ' ', model: '' }, cfg))).toEqual(['url', 'model']);
    expect(Object.keys(llmErrors({ ...llmForm(cfg), url: 'a.example' }, cfg))).toEqual(['url']);
    const claude = { kind: 'claude', url: '', model: 'c', api_key: '' } as const;
    expect(Object.keys(llmErrors(claude, cfg))).toEqual(['api_key']);   // the saved key is another server's
    expect(llmErrors({ ...claude, api_key: 'k' }, cfg)).toEqual({});
  });

  it('keeps the saved key unless the server changes or a new key is typed', () => {
    expect(llmPatch(llmForm(cfg))).toEqual({ kind: 'openai', url: 'https://a.example/v1', model: 'm' });
    expect(llmKeyDropped({ ...llmForm(cfg), url: 'https://a.example/v2' }, cfg)).toBe(false);
    expect(llmKeyDropped({ ...llmForm(cfg), url: 'https://b.example/v1' }, cfg)).toBe(true);
    expect(llmKeyDropped({ ...llmForm(cfg), url: 'https://b.example/v1', api_key: 'k' }, cfg)).toBe(false);
  });

  it('needs the address only for an outside speech service', () => {
    expect(speechErrors(speechForm(speech))).toEqual({});
    expect(Object.keys(speechErrors({ ...speechForm(speech), source: 'api' }))).toEqual(['url']);
    expect(speechPatch({ ...speechForm(speech), source: 'extension', url: 'typed' })).toEqual({ source: 'extension' });
    const saved: SpeechConfig = { ...speech, source: 'api', url: 'https://a.example/v1', api_key_set: true };
    expect(speechKeyDropped(speechForm(saved), saved)).toBe(false);
    expect(speechKeyDropped({ ...speechForm(saved), url: 'https://b.example/v1' }, saved)).toBe(true);
  });

  it('checks the numbers of the conversation', () => {
    const f = talkForm(cfg);
    expect(talkErrors(f)).toEqual({});
    expect(Object.keys(talkErrors({ ...f, max_steps: '0', timeout_s: '', history_turns: '1.5' })))
      .toEqual(['max_steps', 'timeout_s', 'history_turns']);
    expect(talkPatch({ ...f, max_steps: ' 7 ' }).max_steps).toBe(7);
  });
});
