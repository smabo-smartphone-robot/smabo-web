import { describe, expect, it } from 'vitest';
import { addRange, addSensorValues, addWheelJoints, byDevice, deepMerge, gpsFromMsg, imuFromMsg, odomFromMsg, parseJointStates, toEuler, scanFromMsg } from './convert';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('toEuler', () => {
  it('identity is zero', () => {
    const e = toEuler({ x: 0, y: 0, z: 0, w: 1 });
    close(e.roll, 0); close(e.pitch, 0); close(e.yaw, 0);
  });

  it('90° about z is yaw 90', () => {
    const s = Math.SQRT1_2;
    const e = toEuler({ x: 0, y: 0, z: s, w: s });
    close(e.roll, 0); close(e.pitch, 0); close(e.yaw, 90);
  });

  it('clamps pitch when rounding pushes asin past 1', () => {
    const s = Math.SQRT1_2 + 1e-9;
    expect(Number.isNaN(toEuler({ x: 0, y: s, z: 0, w: s }).pitch)).toBe(false);
  });
});

describe('deepMerge', () => {
  it('merges nested objects and keeps untouched keys', () => {
    const base = { motor: { left: 1, right: 2 }, name: 'a' };
    expect(deepMerge(base, { motor: { right: 3 } })).toEqual({ motor: { left: 1, right: 3 }, name: 'a' });
  });

  it('replaces arrays and scalars instead of merging them', () => {
    expect(deepMerge({ pins: [1, 2], n: { a: 1 } }, { pins: [3], n: 5 })).toEqual({ pins: [3], n: 5 });
  });

  it('keeps null so a removal patch reaches the store', () => {
    expect(deepMerge({ servos: { a: { x: 1 } } }, { servos: { a: null } })).toEqual({ servos: { a: null } });
  });

  it('does not mutate its inputs', () => {
    const base = { a: { b: 1 } };
    const over = { a: { c: 2 } };
    deepMerge(base, over);
    expect(base).toEqual({ a: { b: 1 } });
    expect(over).toEqual({ a: { c: 2 } });
  });
});

describe('message converters', () => {
  it('odomFromMsg takes velocity, position and yaw', () => {
    const s = Math.SQRT1_2;
    const o = odomFromMsg({
      pose: { pose: { position: { x: 1, y: 2, z: 0 }, orientation: { x: 0, y: 0, z: s, w: s } } },
      twist: { twist: { linear: { x: 0.3, y: 0, z: 0 }, angular: { x: 0, y: 0, z: -0.5 } } },
    } as never);
    expect(o).toMatchObject({ vx: 0.3, wz: -0.5, x: 1, y: 2 });
    close(o.th, 90);
  });

  it('imuFromMsg copies rates and accelerations', () => {
    const i = imuFromMsg({
      orientation: { x: 0, y: 0, z: 0, w: 1 },
      angular_velocity: { x: 1, y: 2, z: 3 },
      linear_acceleration: { x: 4, y: 5, z: 9.8 },
    } as never);
    expect(i).toMatchObject({ gx: 1, gy: 2, gz: 3, ax: 4, ay: 5, az: 9.8 });
  });

  it('gpsFromMsg turns variance into metres, unknown into null', () => {
    const base = { latitude: 35, longitude: 139, altitude: 10 };
    expect(gpsFromMsg({ ...base, position_covariance: [16, 0, 0, 0, 16, 0, 0, 0, 16] } as never).accuracy).toBe(4);
    expect(gpsFromMsg({ ...base, position_covariance: [-1] } as never).accuracy).toBeNull();
    expect(gpsFromMsg({ ...base, position_covariance: [] } as never).accuracy).toBeNull();
  });
});

describe('addWheelJoints', () => {
  const r = 0.03, joints: [string, string] = ['left_wheel_joint', 'right_wheel_joint'];
  const js = (l: number, rr: number, vl = 0, vr = 0) =>
    ({ name: ['neck', ...joints], position: [0.3, l, rr], velocity: [0, vl, vr] });

  it('gives the speeds in m/s and counts revolutions from the angles since the first', () => {
    let w = addWheelJoints(null, js(10, 10, 2, -1), joints, r)!;
    expect([w.revLeft, w.revRight]).toEqual([0, 0]);
    w = addWheelJoints(w, js(10 + 2 * Math.PI, 10 - Math.PI, 2, -1), joints, r)!;
    close(w.left, 2 * r); close(w.right, -r);
    close(w.revLeft, 1); close(w.revRight, -0.5);
  });

  it("changes nothing for a /joint_states without the wheels (the servos')", () => {
    const w = addWheelJoints(null, js(1, 1), joints, r);
    expect(addWheelJoints(w, { name: ['neck'], position: [0.1] }, joints, r)).toBe(w);
    expect(addWheelJoints(null, { name: ['neck'], position: [0.1] }, joints, r)).toBeNull();
  });
});

describe('scanFromMsg', () => {
  const msg = {
    header: { frame_id: 'laser' },
    angle_min: 0, angle_increment: Math.PI / 2, range_min: 0.05, range_max: 12,
    ranges: [1, 2, 0, 0.5, 0.01, NaN, 20],
  };

  it('turns valid ranges into x-forward / y-left points', () => {
    const s = scanFromMsg(msg, 3);
    // 0 rad → ahead, π/2 → left, (π skipped: 0 = no return), 3π/2 → right
    expect(s.points).toHaveLength(3);
    expect(s.points[0].x).toBeCloseTo(1); expect(s.points[0].y).toBeCloseTo(0);
    expect(s.points[1].x).toBeCloseTo(0); expect(s.points[1].y).toBeCloseTo(2);
    expect(s.points[2].x).toBeCloseTo(0); expect(s.points[2].y).toBeCloseTo(-0.5);
    expect(s.rangeMax).toBe(2);
    expect(s.frameId).toBe('laser');
    expect(s.count).toBe(3);
  });

  it('copes with an empty scan', () => {
    const s = scanFromMsg({ angle_min: 0, angle_increment: 0.1, ranges: [] });
    expect(s.points).toEqual([]);
    expect(s.rangeMax).toBe(0);
  });
});

describe('addRange', () => {
  it('keeps each sensor by name; null and max_range are nothing there, nonsense is dropped', () => {
    let r = addRange({}, { header: { frame_id: 'front' }, max_range: 2, range: 0.4 });
    r = addRange(r, { header: { frame_id: 'rear' }, max_range: 2, range: 2 });
    expect(r).toEqual({ front: 0.4, rear: null });
    expect(addRange(r, { header: { frame_id: 'front' }, range: null })).toEqual({ front: null, rear: null });
    expect(addRange(r, { range: 1 })).toBe(r);
  });
});

describe('addSensorValues', () => {
  it('keeps each value by sender and name, and leaves out what is not a number', () => {
    let v = addSensorValues({}, { device: 'b', values: [{ name: 'z', value: 1, unit: '' }, { name: 'bad', value: 'x' }] }, 1);
    v = addSensorValues(v, { device: 'a', values: [{ name: 'y', value: 2 }] }, 2);
    v = addSensorValues(v, { device: 'b', values: [{ name: 'a', value: 3, unit: 'C' }] }, 3);
    expect(byDevice(v).map(([d, vs]) => [d, vs.map(x => [x.name, x.value, x.t])])).toEqual([
      ['a', [['y', 2, 2]]],
      ['b', [['a', 3, 3], ['z', 1, 1]]],
    ]);
    expect(addSensorValues(v, { device: 'a' }, 4)).toBe(v);
  });
});

describe('parseJointStates', () => {
  const diag = (values: unknown) => ({ status: [{ level: 0, name: 'smabo-mcu: random motion', message: 'OK', values }] });

  it('reads random and paused joints', () => {
    expect(parseJointStates(diag([{ key: 'head_pan', value: 'paused 2' }, { key: 'head_tilt', value: 'random' }])))
      .toEqual({ head_pan: { state: 'paused', left: 2 }, head_tilt: { state: 'random' } });
  });

  it('is null for other diagnostics, and skips unknown values', () => {
    expect(parseJointStates({ status: [{ level: 2, name: 'smabo-mcu: lidar' }] })).toBeNull();
    expect(parseJointStates(diag([{ key: 'x', value: 'odd' }]))).toEqual({});
  });
});
