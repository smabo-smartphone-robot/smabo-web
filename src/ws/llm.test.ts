import { describe, expect, it } from 'vitest';
import { serverBase, mcpUrl, parseLlmReply } from './llm';

describe('the server\'s LLM API address', () => {
  it('comes from the WebSocket host', () => {
    expect(serverBase('smabo-app.local:9090')).toBe('http://smabo-app.local:9090');
    expect(serverBase(' ws://10.0.0.5:9090/ ')).toBe('http://10.0.0.5:9090');
    expect(mcpUrl('localhost:9097')).toBe('http://localhost:9097/mcp');
  });
});

describe('/llm/response', () => {
  it('is read from the message', () => {
    expect(parseLlmReply({ prompt: 'やあ', via: 'text', text: 'こんにちは', ok: true, error: '' }))
      .toEqual({ prompt: 'やあ', via: 'text', text: 'こんにちは', ok: true });
    expect(parseLlmReply({ prompt: 'x', via: 'speech', text: '', ok: false, error: 'the LLM is off' }))
      .toEqual({ prompt: 'x', via: 'speech', text: '', ok: false, error: 'the LLM is off' });
  });
  it('is null when it is not one', () => {
    expect(parseLlmReply('not json')).toBeNull();
    expect(parseLlmReply({ prompt: 1 })).toBeNull();
    expect(parseLlmReply(undefined)).toBeNull();
  });
});
