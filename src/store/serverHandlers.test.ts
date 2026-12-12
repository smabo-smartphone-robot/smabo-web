import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RosbridgeMsg, ConnStatus } from '../ws/types';

// Capture the handlers registerServerHandlers installs on the server client.
const hooks = vi.hoisted(() => ({
  msg: null as null | ((m: RosbridgeMsg) => void),
  status: null as null | ((s: ConnStatus) => void),
}));
vi.mock('../ws/server', () => ({
  server: {
    host: 'server.test:9090',
    onMsg: (h: (m: RosbridgeMsg) => void) => { hooks.msg = h; return () => {}; },
    onStatus: (h: (s: ConnStatus) => void) => { hooks.status = h; return () => {}; },
    send: vi.fn(),
  },
}));
vi.mock('../rtc/webrtc', () => ({ handleServerOffer: vi.fn() }));
vi.mock('../ws/esp32', () => ({ esp32: { setGateway: vi.fn() }, phone: { setGateway: vi.fn() } }));

import * as webrtc from '../rtc/webrtc';
import { esp32, phone } from '../ws/esp32';
import { server } from '../ws/server';
import { registerServerHandlers } from './serverHandlers';
import { PROTOCOL_VERSION } from '../version';

/** A minimal stand-in for the zustand store: plain state plus spied actions. */
function makeStore() {
  const actions = {
    addToast: vi.fn(),
    addLog: vi.fn(),
    setEsp32Host: vi.fn((h: string) => { state.esp32Host = h; }),
    setPhoneHost: vi.fn((h: string) => { state.phoneHost = h; }),
    refreshConfig: vi.fn(),
    refreshConfigQuietly: vi.fn(),
    refreshPhoneConfig: vi.fn(),
  };
  const state: Record<string, unknown> = {
    trail: [], recognized: [], protocolWarnings: {}, esp32Connected: null,
    esp32Host: '', phoneHost: '', ...actions,
  };
  const get = () => state as never;
  const set = (p: unknown) => {
    Object.assign(state, typeof p === 'function' ? (p as (s: unknown) => object)(state) : p);
  };
  registerServerHandlers(set as never, get);
  return { state, actions };
}

const publish = (topic: string, msg: unknown) => hooks.msg!({ op: 'publish', topic, msg } as RosbridgeMsg);
const notice = (n: Record<string, unknown>) => hooks.msg!({ op: 'notice', ...n } as unknown as RosbridgeMsg);
const str = (data: string) => ({ data });

let store: ReturnType<typeof makeStore>;
beforeEach(() => { vi.useFakeTimers(); store = makeStore(); });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe('/server/info', () => {
  it('stores the server info and warns only when the protocol differs', () => {
    publish('/server/info', str(JSON.stringify({ protocol: PROTOCOL_VERSION, server: 'smabo-app', version: '0.2.0' })));
    expect(store.state.serverInfo).toEqual({ server: 'smabo-app', version: '0.2.0', protocol: PROTOCOL_VERSION, relay: false, control: false, ext: false, inApp: false });
    expect(store.state.protocolWarnings).toEqual({});

    publish('/server/info', str(JSON.stringify({ protocol: PROTOCOL_VERSION + 1, server: 'smabo-app', version: '9.0.0' })));
    expect((store.state.protocolWarnings as Record<string, string>).server).toMatch(/protocol/);
    expect(store.actions.addToast).toHaveBeenCalledTimes(1);

    // the same warning again does not toast twice
    publish('/server/info', str(JSON.stringify({ protocol: PROTOCOL_VERSION + 1, server: 'smabo-app', version: '9.0.0' })));
    expect(store.actions.addToast).toHaveBeenCalledTimes(1);
  });

  it('a server that relays sends settings through its /devices relay', () => {
    publish('/server/info', str(JSON.stringify({ protocol: PROTOCOL_VERSION, relay: true })));
    expect(esp32.setGateway).toHaveBeenLastCalledWith({ base: 'http://server.test:9090/devices/esp32' });
    expect(phone.setGateway).toHaveBeenLastCalledWith({ base: 'http://server.test:9090/devices/app' });
    expect(store.actions.refreshConfigQuietly).toHaveBeenCalled();
    publish('/server/info', str(JSON.stringify({ protocol: PROTOCOL_VERSION, relay: false })));
    expect(esp32.setGateway).toHaveBeenLastCalledWith(null);
  });

  it('ignores malformed info', () => {
    publish('/server/info', str('not json'));
    publish('/server/info', str(JSON.stringify({ protocol: 'one' })));
    expect(store.state.serverInfo).toBeUndefined();
  });
});

describe('notices', () => {
  it('a failed hello warns, a good one or a disconnect clears it', () => {
    notice({ source: 'esp32', event: 'hello', ok: false, client: 'smabo-esp32', version: '0.1.0', protocol: 0, expected: 1 });
    expect((store.state.protocolWarnings as Record<string, string>).esp32).toMatch(/smabo-esp32 0\.1\.0 speaks protocol 0/);
    notice({ source: 'esp32', event: 'hello', ok: true });
    expect(store.state.protocolWarnings).toEqual({});

    notice({ source: 'app', event: 'hello', ok: false });
    notice({ source: 'app', event: 'disconnected' });
    expect(store.state.protocolWarnings).toEqual({});
  });

  it('debounces an ESP32 disconnect and cancels it on reconnect', () => {
    notice({ source: 'esp32', event: 'connected' });
    expect(store.state.esp32Connected).toBe(true);
    notice({ source: 'esp32', event: 'disconnected' });
    vi.advanceTimersByTime(5000);
    expect(store.state.esp32Connected).toBe(true);
    notice({ source: 'esp32', event: 'connected' });
    vi.advanceTimersByTime(10000);
    expect(store.state.esp32Connected).toBe(true);
    // only the first connect toasts
    expect(store.actions.addToast).toHaveBeenCalledTimes(1);

    notice({ source: 'esp32', event: 'disconnected' });
    vi.advanceTimersByTime(6000);
    expect(store.state.esp32Connected).toBe(false);
  });

  it('tracks whether smabo-app is on the hub', () => {
    notice({ source: 'app', event: 'connected' });
    expect(store.state.appConnected).toBe(true);
    notice({ source: 'app', event: 'disconnected' });
    vi.advanceTimersByTime(3000);
    expect(store.state.appConnected).toBe(false);
    hooks.status!('disconnected');
    expect(store.state.appConnected).toBeNull();
  });

  it('smabo-ros joining the hub is not taken for the app', () => {
    notice({ source: 'ext', event: 'connected' });
    expect(store.actions.addToast).toHaveBeenCalledWith('External program connected', 'ok');
    expect(store.state.appConnected).toBeUndefined();
  });

  it('a notice without source shows its message', () => {
    notice({ message: 'hi' });
    expect(store.actions.addToast).toHaveBeenCalledWith('hi');
  });
});

describe('control (one tab drives)', () => {
  it('stores who drives, and whether it is this tab', () => {
    notice({ event: 'control', holder: 'PC1', you: false });
    expect(store.state.control).toEqual({ holder: 'PC1', you: false });
    notice({ event: 'control', holder: null, you: false });
    expect(store.state.control).toEqual({ holder: null, you: false });
    notice({ event: 'control', holder: 'PC2', you: true });
    expect(store.state.control).toEqual({ holder: 'PC2', you: true });
    expect(store.actions.addToast).not.toHaveBeenCalled();
  });

  it('is forgotten on disconnect', () => {
    notice({ event: 'control', holder: 'PC1', you: false });
    hooks.status!('connected');
    hooks.status!('disconnected');
    expect(store.state.control).toBeNull();
  });
});

describe('topics', () => {
  it('/config_url switches host once and reloads the config', () => {
    publish('/config_url', str('http://10.0.0.5'));
    publish('/config_url', str('http://10.0.0.5'));
    expect(store.actions.setEsp32Host).toHaveBeenCalledTimes(1);
    expect(store.actions.refreshConfig).toHaveBeenCalledTimes(1);
    // the 5 s repeat is not logged
    expect(store.actions.addLog).toHaveBeenCalledTimes(1);
  });

  it('/config_url fetches the config while none has arrived, even at the same address', () => {
    store.state.esp32Host = 'http://10.0.0.5';
    store.state.esp32Config = null;
    publish('/config_url', str('http://10.0.0.5'));
    expect(store.actions.refreshConfigQuietly).toHaveBeenCalledTimes(1);
    store.state.esp32Config = { robot: {} };
    publish('/config_url', str('http://10.0.0.5'));
    expect(store.actions.refreshConfigQuietly).toHaveBeenCalledTimes(1);
    expect(store.actions.setEsp32Host).not.toHaveBeenCalled();
  });

  it('/phone/config replaces the phone config, ignoring junk', () => {
    publish('/phone/config', str(JSON.stringify({ face: { style: 'cat' } })));
    expect(store.state.phoneConfig).toEqual({ face: { style: 'cat' } });
    publish('/phone/config', str('[1,2]'));
    publish('/phone/config', str('{'));
    expect(store.state.phoneConfig).toEqual({ face: { style: 'cat' } });
  });

  it('/odom updates odometry and appends to the trail', () => {
    const odom = {
      pose: { pose: { position: { x: 1, y: 2, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } } },
      twist: { twist: { linear: { x: 0, y: 0, z: 0 }, angular: { x: 0, y: 0, z: 0 } } },
    };
    publish('/odom', odom);
    publish('/odom', odom);
    expect(store.state.trail).toEqual([{ x: 1, y: 2 }, { x: 1, y: 2 }]);
  });

  it('/wheel_vel counts the revolutions of each wheel with the ESP32 wheel radius', () => {
    store.state.esp32Config = { dc: { wheel_radius: 0.5 / Math.PI } };   // 1 m per revolution
    publish('/wheel_vel', { left: 1, right: -2, dt: 0.5 });
    publish('/wheel_vel', { left: 1, right: -2, dt: 0.5 });
    expect(store.state.wheel).toEqual({ left: 1, right: -2, revLeft: 1, revRight: -2 });
  });

  it('/webrtc/web_offer hands the SDP to WebRTC', () => {
    publish('/webrtc/web_offer', str('v=0'));
    expect(webrtc.handleServerOffer).toHaveBeenCalledWith('v=0');
  });
});

describe('connection status', () => {
  it('a disconnect resets per-connection state', () => {
    store.state.serverInfo = { server: 'b', version: '1', protocol: 1 };
    store.state.protocolWarnings = { server: 'x' };
    hooks.status!('connected');
    hooks.status!('disconnected');
    expect(store.state).toMatchObject({ status: 'disconnected', esp32Connected: null, serverInfo: null, protocolWarnings: {} });
    expect(store.actions.addToast).toHaveBeenCalledWith('Disconnected from smabo-app');
  });
});

describe('/hello (smabo-ros: no connection notices)', () => {
  const rosInfo = () => publish('/server/info',
    str(JSON.stringify({ protocol: PROTOCOL_VERSION, server: 'smabo-ros', version: '0.2.0' })));
  const hello = (client: string, protocol = PROTOCOL_VERSION) =>
    publish('/hello', str(JSON.stringify({ protocol, client, version: '1.0' })));

  it('subscribes to /hello once smabo-ros says who it is, not for smabo-app', () => {
    publish('/server/info', str(JSON.stringify({ protocol: PROTOCOL_VERSION, server: 'smabo-app' })));
    expect(server.send).not.toHaveBeenCalled();
    rosInfo();
    rosInfo();
    expect(server.send).toHaveBeenCalledTimes(1);
    expect(server.send).toHaveBeenCalledWith({ op: 'subscribe', topic: '/hello', type: 'std_msgs/msg/String' });
  });

  it('an ESP32 hello marks it connected with a toast; the web\'s own hello is ignored', () => {
    rosInfo();
    hello('smabo-web');
    expect(store.actions.addToast).not.toHaveBeenCalled();
    hello('smabo-esp32');
    expect(store.state.esp32Connected).toBe(true);
    expect(store.actions.addToast).toHaveBeenCalledWith('smabo-esp32 connected', 'ok');
  });

  it('an ESP32 on another protocol warns', () => {
    rosInfo();
    hello('smabo-esp32', PROTOCOL_VERSION + 1);
    expect(store.actions.addToast).toHaveBeenCalledWith(expect.stringContaining('speaks protocol'), 'err');
  });
});
