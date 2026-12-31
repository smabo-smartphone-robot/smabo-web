import { describe, expect, it } from 'vitest';
import { offInSettings, operatorsNow, randomGroupsMoving, visionDoes } from './off';
import { parseJointsEnabled } from './joints';
import { parseDriveEnabled } from './convert';

describe('offInSettings', () => {
  it('counts only what is told to be off', () => {
    expect(offInSettings(null, null)).toEqual({ lidar: false, imu: false, gps: false, camera: false });
    expect(offInSettings({ modes: {} }, { sensors: { imu: {} } }).imu).toBe(false);
  });
  it('reads smabo-mcu modes and the phone sensors', () => {
    const off = offInSettings({ modes: { lidar: false, servos: false } },
      { sensors: { imu: { enabled: false }, gps: { enabled: true }, camera: { enabled: false } } });
    expect(off).toEqual({ lidar: true, imu: true, gps: false, camera: true });
  });
});

describe('enabled in robot info', () => {
  it('is true unless told false', () => {
    expect(parseJointsEnabled({ enabled: false, joints: [] })).toBe(false);
    expect(parseJointsEnabled({ joints: [] })).toBe(true);
    expect(parseDriveEnabled({ enabled: false })).toBe(false);
    expect(parseDriveEnabled({})).toBe(true);
    expect(parseDriveEnabled(null)).toBe(true);
  });
});

describe('visionDoes', () => {
  const cfg = { enabled: true, mode: 'face', behaviors: { look_at: true, servo: true, drive: false } };
  it('is on when vision and the behavior are on', () => {
    expect(visionDoes(cfg, null, 'servo')).toBe(true);
    expect(visionDoes(cfg, null, 'drive')).toBe(false);
    expect(visionDoes({ ...cfg, mode: 'off' }, null, 'servo')).toBe(false);
    expect(visionDoes(null, null, 'servo')).toBe(false);
  });
  it('is off while the phone camera is off', () => {
    expect(visionDoes(cfg, { sensors: { camera: { enabled: false } } }, 'look_at')).toBe(false);
  });
});

describe('operatorsNow', () => {
  const vision = { enabled: true, mode: 'face', behaviors: { look_at: true, servo: true, drive: false } } as never;
  const mcu = { servos: { behavior: 'random', random_groups: [{ name: 'neck', joints: ['head_pan'] }] } };

  it('lists what vision moves, then the random groups', () => {
    expect(operatorsNow(vision, {}, mcu, false)).toEqual([
      { part: 'Gaze', kind: 'vision', tab: 'face' },
      { part: 'Joints', kind: 'vision', tab: 'servo' },
      { part: 'neck', kind: 'random', tab: 'servo' },
    ]);
  });

  it('shows no joints while the servos are off', () => {
    expect(operatorsNow(vision, {}, mcu, true)).toEqual([{ part: 'Gaze', kind: 'vision', tab: 'face' }]);
  });

  it('hides a random group while vision moves all its joints', () => {
    const v = { ...(vision as object), target_joints: { pan: 'head_pan', tilt: '' } } as never;
    expect(operatorsNow(v, {}, mcu, false).map(o => o.part)).toEqual(['Gaze', 'Joints']);
  });

  it('hides a random group while all its joints wait after a command', () => {
    expect(operatorsNow(null, {}, mcu, false, ['head_pan'])).toEqual([]);
  });

  it('shows no random group unless the mode is random', () => {
    expect(randomGroupsMoving({ servos: { behavior: 'hold', random_groups: [{ name: 'neck' }] } })).toEqual([]);
  });

  it('shows nothing from vision while the camera is off', () => {
    expect(operatorsNow(vision, { sensors: { camera: { enabled: false } } }, {}, false)).toEqual([]);
  });
});
