import { describe, expect, it } from 'vitest';
import { fromShown, parseJoints, toShown, unit, type Joint } from './joints';

describe('joints', () => {
  it('reads /joint_info and leaves out what has no name or range', () => {
    const data = { enabled: true, joints: [
      { name: 'j1', type: 'revolute', min: -1, max: 2, has_home: true, home: 0.5, has_last: false, last: 0, enabled: true, reads_position: true },
      { name: 'lift', type: 'prismatic', min: 0, max: 0.2, has_home: false, home: 0, enabled: false },
      { name: 'broken' },
      { name: 'table', type: 'continuous', command: 'velocity', max_speed: 3, enabled: true },
    ] };
    expect(parseJoints(data)).toEqual([
      { name: 'j1', type: 'revolute', min: -1, max: 2, home: 0.5, last: undefined, enabled: true },
      { name: 'lift', type: 'prismatic', min: 0, max: 0.2, home: undefined, last: undefined, enabled: false },
      { name: 'table', type: 'continuous', velocity: true, maxSpeed: 3, min: 0, max: 0, enabled: true },
    ]);
    expect(parseJoints(undefined)).toBeNull();
    expect(parseJoints({ a: 1 })).toBeNull();
  });

  it('shows degrees, and mm for a joint that slides', () => {
    const lift: Joint = { name: 'lift', type: 'prismatic', min: 0, max: 0.2, enabled: true };
    expect([toShown(lift, 0.2), unit(lift), fromShown(lift, 50)]).toEqual([200, ' mm', 0.05]);
  });
});
