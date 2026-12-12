import { describe, expect, it } from 'vitest';
import { defaultServerHost, rosHostOf } from './serverHost';

describe('defaultServerHost', () => {
  it('uses the page host when the hub on :9090 served the page', () => {
    expect(defaultServerHost({ protocol: 'http:', host: '192.168.1.20:9090', port: '9090' })).toBe('192.168.1.20:9090');
  });
  it('keeps the old default elsewhere', () => {
    expect(defaultServerHost({ protocol: 'http:', host: 'localhost:5173', port: '5173' })).toBe('smabo-app.local:9090');
    expect(defaultServerHost({ protocol: 'file:', host: '', port: '' })).toBe('smabo-app.local:9090');
    expect(defaultServerHost(undefined)).toBe('smabo-app.local:9090');
  });
});

describe('rosHostOf', () => {
  it('uses the ROS host when set', () => {
    expect(rosHostOf(' 192.168.1.30:9090 ', '192.168.1.20:9090')).toBe('192.168.1.30:9090');
  });
  it('falls back to the server host when empty', () => {
    expect(rosHostOf('', 'smabo-app.local:9090')).toBe('smabo-app.local:9090');
    expect(rosHostOf('  ', '192.168.1.20:9090')).toBe('192.168.1.20:9090');
  });
});
