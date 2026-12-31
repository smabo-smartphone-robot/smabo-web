import { describe, expect, it } from 'vitest';
import { fromShown, parseJoints, servoPositions, toShown, unit, type Joint } from './joints';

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

describe('servoPositions', () => {
  const joints = [{ name: 'head_pan', type: 'revolute', min: -1, max: 1 }] as Joint[];
  it('keeps the servo joints, not the wheels', () => {
    expect(servoPositions({ name: ['left_wheel_joint', 'head_pan'], position: [3, 0.2] }, joints)).toEqual({ head_pan: 0.2 });
    expect(servoPositions({ name: ['left_wheel_joint'], position: [3] }, joints)).toBeNull();
    expect(servoPositions({ name: ['head_pan'], position: [0.1] }, null)).toBeNull();
  });
});
