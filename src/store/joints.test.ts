import { describe, expect, it } from 'vitest';
import { fromShown, jointsFromEsp32, parseJoints, toShown, unit, type Joint } from './joints';

const config = {
  servos: {
    joints: {
      neck: { channel: 3, min_angle: -45, max_angle: 90, init_angle: 0, last_angle: 12.5, enabled: false },
      hand: {},
    },
  },
};

describe('joints', () => {
  it('reads /joint_info and leaves out what has no name or range', () => {
    const data = { enabled: true, joints: [
      { name: 'j1', type: 'revolute', min: -1, max: 2, has_home: true, home: 0.5, has_last: false, last: 0, enabled: true, reads_position: true },
      { name: 'lift', type: 'prismatic', min: 0, max: 0.2, has_home: false, home: 0, enabled: false },
      { name: 'broken' },
    ] };
    expect(parseJoints(data)).toEqual([
      { name: 'j1', type: 'revolute', min: -1, max: 2, home: 0.5, last: undefined, enabled: true },
      { name: 'lift', type: 'prismatic', min: 0, max: 0.2, home: undefined, last: undefined, enabled: false },
    ]);
    expect(parseJoints(undefined)).toBeNull();
    expect(parseJoints({ a: 1 })).toBeNull();
  });

  it('makes the same list from the ESP32\'s settings', () => {
    const [neck, hand] = jointsFromEsp32(config)!;
    expect([neck.min, neck.max, neck.home!, neck.last!].map(v => toShown(neck, v))).toEqual([-45, 90, 0, 12.5]);
    expect(neck.enabled).toBe(false);
    expect([toShown(hand, hand.min), toShown(hand, hand.max), hand.home, hand.enabled]).toEqual([-90, 90, undefined, true]);
    expect(jointsFromEsp32(null)).toBeNull();
    expect(jointsFromEsp32({})).toEqual([]);
  });

  it('shows degrees, and mm for a joint that slides', () => {
    const lift: Joint = { name: 'lift', type: 'prismatic', min: 0, max: 0.2, enabled: true };
    expect([toShown(lift, 0.2), unit(lift), fromShown(lift, 50)]).toEqual([200, ' mm', 0.05]);
  });
});
