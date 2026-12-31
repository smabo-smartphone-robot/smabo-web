import { describe, expect, it } from 'vitest';
import { changed, driveErrors, lidarErrors, servoErrors, typedNum, withoutGoneJoints } from './mcuForm';

const joint = { channel: 0, min_angle: -90, max_angle: 90, init_angle: 0, max_speed: 90, min_us: 500, max_us: 2500 };
const servos = (over: object) => ({ servos: { joint_states_rate: 10, joints: { neck: { ...joint, ...over } } } });

describe('smabo-mcu forms', () => {
  it('keeps what is not a number as text', () => {
    expect(typedNum('0.5')).toBe(0.5);
    expect(typedNum('-3', true)).toBe(-3);
    expect(typedNum('')).toBe('');
    expect(typedNum('12abc')).toBe('12abc');
    expect(typedNum('1.5', true)).toBe('1.5');
  });

  it('sends only what differs', () => {
    const saved = { dc: { trim: 0, pins: { a: 1 } }, l: [1, 2] };
    expect(changed(saved, { dc: { trim: 0, pins: { a: 2 } }, l: [1, 2] })).toEqual({ dc: { pins: { a: 2 } } });
    expect(changed(saved, { dc: { trim: 0 } })).toEqual({});
    expect(changed(saved, { l: [1] })).toEqual({ l: [1] });
  });

  it('does not bring back a deleted servo', () => {
    expect(withoutGoneJoints(servos({}), { servos: { joints: { neck: { channel: 1 }, gone: { channel: 2 } } } }))
      .toEqual({ servos: { joints: { neck: { channel: 1 } } } });
  });

  it('servos: ranges, order, empty', () => {
    const bad = (over: object) => servoErrors(servos(over)).map(e => e.path);
    expect(bad({})).toEqual([]);
    expect(bad({ max_speed: 0 })).toEqual([]);
    expect(bad({ channel: 16 })).toEqual(['servos.joints.neck.channel']);
    expect(bad({ min_us: 2600 })).toEqual(['servos.joints.neck.min_us']);
    expect(bad({ min_angle: 95 })).toEqual(['servos.joints.neck.min_angle']);
    expect(bad({ init_angle: 100 })).toEqual(['servos.joints.neck.init_angle']);
    expect(servoErrors(servos({ max_us: '' }))[0].message).toBe('This is required.');
    expect(servoErrors(servos({ max_us: 'x' }))[0].message).toBe('Enter a number.');
  });

  it('random groups: the interval and its order', () => {
    const g = (interval: unknown[]) => servoErrors({ servos: { random_groups: [{ name: 'g', joints: [], interval }] } }).length;
    expect(g([1, 3])).toBe(0);
    expect(g([2, 2])).toBe(0);
    expect(g([3, 1])).toBe(1);
    expect(g(['', 1])).toBe(1);
  });

  it('random groups: one move and the speed', () => {
    const e = (g: object) => servoErrors({ servos: { random_groups: [{ name: 'g', joints: ['p'], interval: [1, 3], ...g }] } }).map(x => x.path);
    expect(e({ step: { p: [3, 30] }, main_sequence: [13.2, 1.27], saccade_spread: 0.4 })).toEqual([]);
    expect(e({ step: { p: [30, 3] } })).toEqual(['servos.random_groups.g.step.p']);
    expect(e({ step: { p: ['', 3] } })).toEqual(['servos.random_groups.g.step.p']);
    expect(e({ main_sequence: [0, 0] })).toEqual(['servos.random_groups.g.main_sequence']);
    expect(e({ saccade_spread: 2 })).toEqual(['servos.random_groups.g.saccade_spread']);
  });

  it('drive and LiDAR', () => {
    expect(driveErrors({ dc: { wheel_radius: 0.03, min_duty: 0 }, encoder: { cpr: 1440, odom_frame: 'odom' } })).toEqual([]);
    expect(driveErrors({ dc: { wheel_radius: 0, min_duty: 2 }, encoder: { cpr: 0, odom_frame: ' ' } }).map(e => e.path))
      .toEqual(['dc.wheel_radius', 'dc.min_duty', 'encoder.cpr', 'encoder.odom_frame']);
    expect(lidarErrors({ lidar: { tx: -1, range_min: 0.05, range_max: 12 } })).toEqual([]);
    expect(lidarErrors({ lidar: { tx: -2, range_min: 13, range_max: 12 } }).map(e => e.path)).toEqual(['lidar.tx', 'lidar.range_min']);
  });
});
