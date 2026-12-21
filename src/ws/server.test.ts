import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeWS {
  static OPEN = 1;
  static all: FakeWS[] = [];
  readyState = 1;
  sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) { FakeWS.all.push(this); }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; }
  open() { this.onopen?.(); }
  reply(obj: object) { this.onmessage?.({ data: JSON.stringify(obj) }); }
}

vi.stubGlobal('WebSocket', FakeWS);

const { server } = await import('./server');
const statuses: string[] = [];
server.onStatus(s => statuses.push(s));

const last = () => FakeWS.all[FakeWS.all.length - 1];
const ops = (ws: FakeWS) => ws.sent.map(f => f['op']);

beforeEach(() => { vi.useFakeTimers(); statuses.length = 0; FakeWS.all = []; });
afterEach(() => { server.disconnect(); vi.useRealTimers(); });

describe('server connection', () => {
  it('handshakes as soon as the socket opens', () => {
    server.connect('server:9090');
    expect(statuses[statuses.length - 1]).toBe('connecting');
    expect(last().url).toBe('ws://server:9090');
    last().open();
    expect(ops(last())[0]).toBe('advertise');
    expect(ops(last())).toContain('subscribe');
    const hello = last().sent.find(f => f['topic'] === '/hello');
    expect(hello).toBeTruthy();
    expect(last().sent[last().sent.length - 1]).toEqual({ op: 'control', action: 'join' });
    expect(statuses[statuses.length - 1]).toBe('connected');
  });

  it('reconnects after the socket closes', () => {
    server.connect('server:9090');
    last().open();
    last().onclose?.();
    expect(statuses[statuses.length - 1]).toBe('disconnected');
    vi.advanceTimersByTime(3000);
    expect(FakeWS.all).toHaveLength(2);
  });

  it('passes publish frames to the message handlers', () => {
    const seen: unknown[] = [];
    const off = server.onMsg(m => seen.push(m));
    server.connect('server:9090');
    last().open();
    last().reply({ op: 'publish', topic: '/odom', msg: {} });
    expect(seen).toHaveLength(1);
    off();
  });
});
