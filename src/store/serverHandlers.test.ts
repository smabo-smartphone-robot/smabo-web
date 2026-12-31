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
vi.mock('../ws/mcu', () => ({ mcu: { setGateway: vi.fn() }, phone: { setGateway: vi.fn() } }));

import * as webrtc from '../rtc/webrtc';
import { mcu, phone } from '../ws/mcu';
import { registerServerHandlers } from './serverHandlers';
import { PROTOCOL_VERSION } from '../version';

/** A minimal stand-in for the zustand store: plain state plus spied actions. */
function makeStore() {
  const actions = {
    addToast: vi.fn(),
    addLog: vi.fn(),
    setMcuHost: vi.fn((h: string) => { state.mcuHost = h; }),
    refreshConfig: vi.fn(),
    refreshConfigQuietly: vi.fn(),
    refreshPhoneConfig: vi.fn(),
  };
  const state: Record<string, unknown> = {
    trail: [], recognized: [], llmReplies: [], protocolWarnings: {}, sensorValues: {}, batteries: {}, problems: {}, jointStates: {}, emergencyStop: null, robotConnected: null, appConnected: null,
    mcuHost: '', ...actions,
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

describe('/joint_info', () => {
  it('keeps the joints until the server is gone', () => {
    publish('/joint_info', { enabled: true, joints: [{ name: 'neck', type: 'revolute', min: -1, max: 1, enabled: true }] });
    expect((store.state.joints as { name: string }[]).map(j => j.name)).toEqual(['neck']);
    publish('/joint_info', {});
    expect(store.state.joints).toHaveLength(1);
    hooks.status!('disconnected');
    expect(store.state.joints).toBeNull();
  });

  it('tells when the joints are off (the servos turned off in the settings)', () => {
    publish('/joint_info', { enabled: false, joints: [{ name: 'neck', type: 'revolute', min: -1, max: 1, enabled: true }] });
    expect(store.state.jointsEnabled).toBe(false);
    publish('/joint_info', { enabled: true, joints: [] });
    expect(store.state.jointsEnabled).toBe(true);
    hooks.status!('disconnected');
    expect(store.state.jointsEnabled).toBeNull();
  });
});

describe('/mobile_robot_info', () => {
  it('tells when the base is off (dc_drive turned off in the settings)', () => {
    publish('/mobile_robot_info', { enabled: false, measured: false });
    expect(store.state.driveEnabled).toBe(false);
    publish('/mobile_robot_info', { enabled: true, measured: true });
    expect(store.state.driveEnabled).toBe(true);
  });
});

describe('/server/info', () => {
  it('stores the server info and warns only when the protocol differs', () => {
    publish('/server/info', { protocol: PROTOCOL_VERSION, server: 'smabo-app', version: '0.2.0' });
    expect(store.state.serverInfo).toEqual({ server: 'smabo-app', version: '0.2.0', protocol: PROTOCOL_VERSION, inApp: false });
    expect(store.state.protocolWarnings).toEqual({});

    publish('/server/info', { protocol: PROTOCOL_VERSION + 1, server: 'smabo-app', version: '9.0.0' });
    expect((store.state.protocolWarnings as Record<string, string>).server).toMatch(/protocol/);
    expect(store.actions.addToast).toHaveBeenCalledTimes(1);

    // the same warning again does not toast twice
    publish('/server/info', { protocol: PROTOCOL_VERSION + 1, server: 'smabo-app', version: '9.0.0' });
    expect(store.actions.addToast).toHaveBeenCalledTimes(1);
  });

  it('settings go through the server\'s /devices relay', () => {
    publish('/server/info', { protocol: PROTOCOL_VERSION });
    expect(mcu.setGateway).toHaveBeenLastCalledWith({ base: 'http://server.test:9090/devices/smabo-mcu' });
    expect(phone.setGateway).toHaveBeenLastCalledWith({ base: 'http://server.test:9090/devices/smabo-app' });
  });

  it('ignores malformed info', () => {
    publish('/server/info', undefined);
    publish('/server/info', { protocol: 'one' });
    expect(store.state.serverInfo).toBeUndefined();
  });
});

describe('/server/clients', () => {
  it("reads the phone's settings once its REST API is there", () => {
    const phoneIs = (http_port: number) =>
      publish('/server/clients', { clients: [{ name: 'smabo-app', addr: '10.0.0.2', http_port }] });
    phoneIs(0);
    expect(store.actions.refreshPhoneConfig).not.toHaveBeenCalled();
    phoneIs(8081);
    phoneIs(8081);
    expect(store.actions.refreshPhoneConfig).toHaveBeenCalledTimes(1);
  });

  it("reads the microcontroller's settings once its REST API is there", () => {
    const mcuIs = (http_port: number) =>
      publish('/server/clients', { clients: [{ name: 'smabo-mcu', addr: '10.0.0.3', http_port }] });
    mcuIs(0);
    expect(store.actions.refreshConfigQuietly).not.toHaveBeenCalled();
    mcuIs(80);
    mcuIs(80);
    expect(store.actions.refreshConfigQuietly).toHaveBeenCalledTimes(1);
  });

  const c = (name: string, more: object = {}) => ({ name, addr: '10.0.0.9', since: 1, protocol: PROTOCOL_VERSION, version: '1', ...more });
  const there = (...clients: object[]) => publish('/server/clients', { clients });

  it('says who came and went, but not who was there first, nor other browsers', () => {
    there(c('smabo-app'));
    expect(store.actions.addToast).not.toHaveBeenCalled();
    there(c('smabo-app'), c('smabo-web'), c('10.0.0.9'), c('mine'));
    expect(store.actions.addToast.mock.calls).toEqual([['mine connected', 'ok']]);
    there(c('smabo-app'));
    vi.advanceTimersByTime(5000);
    there(c('smabo-app'), c('mine'));       // back in time: nothing to say
    vi.advanceTimersByTime(10000);
    expect(store.actions.addToast).toHaveBeenCalledTimes(1);
    there(c('smabo-app'));
    vi.advanceTimersByTime(6000);
    expect(store.actions.addToast).toHaveBeenLastCalledWith('mine disconnected');
  });

  it('the robot is there while a device of it is, whatever its name', () => {
    there(c('mine'));
    expect(store.state.robotConnected).toBe(false);
    there(c('mine', { robot: true }));
    expect(store.state.robotConnected).toBe(true);
    there(c('mine'));
    vi.advanceTimersByTime(5000);
    expect(store.state.robotConnected).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(store.state.robotConnected).toBe(false);
  });

  it('tracks whether smabo-app is on the server', () => {
    there(c('smabo-app'));
    expect(store.state.appConnected).toBe(true);
    hooks.status!('disconnected');
    expect([store.state.appConnected, store.state.clients]).toEqual([null, null]);
  });

  it('warns of one that speaks another protocol than the server, until it is gone', () => {
    publish('/server/info', { protocol: PROTOCOL_VERSION });
    there(c('mine', { protocol: 1 }), c('silent', { protocol: 0 }));
    expect(Object.keys(store.state.protocolWarnings as object)).toEqual(['mine']);
    expect((store.state.protocolWarnings as Record<string, string>).mine).toMatch(/mine 1 speaks protocol 1/);
    there();
    expect(store.state.protocolWarnings).toEqual({});
  });
});

describe('notices', () => {
  it('shows a device\'s words', () => {
    notice({ message: 'hi', source: 'smabo-mcu' });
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
  it('/config: the settings changed, so they are read again', () => {
    publish('/config', str('{}'));
    expect(store.actions.refreshConfigQuietly).toHaveBeenCalledTimes(1);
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

  it('the wheels of /joint_states count with the wheel joints and radius of /mobile_robot_info', () => {
    const wheels = (l: number, r: number) =>
      ({ name: ['left_wheel_joint', 'right_wheel_joint'], position: [l, r], velocity: [2 * Math.PI, -4 * Math.PI] });
    publish('/joint_states', wheels(0, 0));
    expect(store.state.wheel).toBeUndefined();                            // not told of its wheels yet
    publish('/mobile_robot_info', {
      enabled: true, measured: true, wheel_radius: 0.5 / Math.PI,         // 1 m per revolution
      wheel_joints: ['left_wheel_joint', 'right_wheel_joint'],
    });
    publish('/joint_states', wheels(0, 0));
    publish('/joint_states', wheels(Math.PI, -2 * Math.PI));
    expect(store.state.wheel).toEqual({ left: 1, right: -2, revLeft: 0.5, revRight: -1, angles: [Math.PI, -2 * Math.PI] });
    publish('/joint_states', { name: ['neck'], position: [0.2], velocity: [0] });   // a servo's: no change
    expect((store.state.wheel as { revLeft: number }).revLeft).toBe(0.5);
    publish('/mobile_robot_info', {});
    expect([store.state.wheelRadius, store.state.wheelJoints]).toEqual([null, null]);
  });

  it('/mobile_robot_info tells whether the base moves sideways', () => {
    publish('/mobile_robot_info', { enabled: true, measured: false, max_lateral: 0.2 });
    expect(store.state.maxLateral).toBe(0.2);
    publish('/mobile_robot_info', { enabled: true, measured: false });
    expect(store.state.maxLateral).toBeNull();
  });

  it('/webrtc/preview/offer hands the SDP to WebRTC', () => {
    const offer = { type: 'offer', sdp: 'v=0', peer: 'web-1' };
    publish('/webrtc/preview/offer', offer);
    expect(webrtc.handleServerOffer).toHaveBeenCalledWith(offer);
  });
});

describe('connection status', () => {
  it('a disconnect resets per-connection state', () => {
    store.state.serverInfo = { server: 'b', version: '1', protocol: 1 };
    store.state.protocolWarnings = { server: 'x' };
    hooks.status!('connected');
    hooks.status!('disconnected');
    expect(store.state).toMatchObject({ status: 'disconnected', clients: null, robotConnected: null, serverInfo: null, protocolWarnings: {} });
    expect(store.actions.addToast).toHaveBeenCalledWith('Disconnected from smabo-app');
  });
});


describe('/llm/response', () => {
  it('keeps the conversation host\'s answers, newest first', () => {
    publish('/llm/response', { prompt: 'a', via: 'speech', text: 'A', ok: true });
    publish('/llm/response', { prompt: 'b', via: 'text', text: 'B', ok: true });
    publish('/llm/response', {});
    const replies = store.state.llmReplies as { prompt: string; text: string }[];
    expect(replies.map(r => [r.prompt, r.text])).toEqual([['b', 'B'], ['a', 'A']]);
  });
});

describe('what extensions and other robots tell', () => {
  type V = Record<string, { device: string; name: string; value: number; unit: string }>;
  it('/sensor_values: one sender may send its values in several messages; each value is kept by sender and name', () => {
    publish('/sensor_values', { device: 'garden', values: [{ name: 'soil/moisture', value: 31, unit: '%' }] });
    publish('/sensor_values', { device: 'garden', values: [{ name: 'air/temperature', value: 21.5, unit: 'C' }] });
    publish('/sensor_values', { device: 'smabo-mcu', values: [{ name: 'room/temperature', value: 24, unit: 'C' }] });
    publish('/sensor_values', { device: 'garden', values: [{ name: 'soil/moisture', value: 29, unit: '%' }] });
    const v = Object.values(store.state.sensorValues as V).map(x => [x.device, x.name, x.value]);
    expect(v).toEqual([['garden', 'soil/moisture', 29], ['garden', 'air/temperature', 21.5], ['smabo-mcu', 'room/temperature', 24]]);
  });

  it('/battery_state: kept by location, so the phone\'s is told apart', () => {
    publish('/battery_state', { location: 'phone', percentage: 0.81, power_supply_status: 1 });
    publish('/battery_state', { location: 'base', voltage: 7.4, percentage: NaN });
    expect(store.state.batteries).toMatchObject({
      phone: { percent: 81, charging: true, voltage: null },
      base: { percent: null, voltage: 7.4, charging: false },
    });
  });

  it('/diagnostics: a part that does not work is listed and logged, and taken off when it is OK again', () => {
    publish('/diagnostics', { status: [{ level: 2, name: 'smabo-mcu: lidar', message: 'no data' }] });
    expect(Object.keys(store.state.problems as object)).toEqual(['smabo-mcu: lidar']);
    expect(store.actions.addLog).toHaveBeenCalledWith({ type: 'warn', text: 'smabo-mcu: lidar: no data' });
    publish('/diagnostics', { status: [{ level: 0, name: 'smabo-mcu: lidar', message: '' }] });
    expect(store.state.problems).toEqual({});
  });

  it('/emergency_stop: told on joining without a toast; a change is told', () => {
    publish('/emergency_stop', { data: false });
    expect(store.state.emergencyStop).toBe(false);
    expect(store.actions.addToast).not.toHaveBeenCalled();
    publish('/emergency_stop', { data: true });
    expect(store.state.emergencyStop).toBe(true);
    expect(store.actions.addToast).toHaveBeenCalledWith('Emergency stop: nothing moves', 'err');
  });

  it('/mobile_robot_info tells a car-like base', () => {
    publish('/mobile_robot_info', { enabled: true, min_turning_radius: 0.4 });
    expect(store.state.minTurningRadius).toBe(0.4);
    publish('/mobile_robot_info', { enabled: true });
    expect(store.state.minTurningRadius).toBeNull();
  });
});
