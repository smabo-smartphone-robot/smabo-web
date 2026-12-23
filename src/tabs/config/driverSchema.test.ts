import { describe, expect, it } from 'vitest';
import {
  itemErrors, jointKeys, labelOf, parseSchema, partItems, partsOf, patchAt, shown, typed, valueAt,
  type SchemaItem,
} from './driverSchema';

const answer = {
  version: 1,
  parts: [
    { part: 'dc', kind: 'motor', driver_key: 'dc.driver', driver: 'tb6612', drivers: ['example', 'tb6612'],
      settings: [{ key: 'dc.pins.stby', type: 'pin', reboot: true },
                 { key: 'dc.pwm_freq', type: 'int', min: 100, max: 40000, unit: 'Hz', help: 'PWM frequency' }] },
    { part: 'lidar', kind: 'lidar', driver_key: 'lidar.driver', driver: 'gone', drivers: ['ld06'], settings: null },
    { part: 'servos', kind: 'servo', driver_key: 'servos.driver', driver: 'pca9685', drivers: ['pca9685'],
      settings: [{ key: 'i2c.sda', type: 'pin' }, { key: 'servos.joints.neck.channel', type: 'int', min: 0, max: 15 }] },
    { part: 'servos.joints.hand', kind: 'servo', driver_key: 'servos.joints.hand.driver', driver: 'example',
      drivers: ['example', 'pca9685'], settings: [{ key: 'servos.joints.hand.pin', type: 'pin' }] },
    { part: 'sensors.front', kind: 'sensor', driver_key: 'sensors.front.driver', driver: 'example', drivers: ['example'],
      settings: [{ key: 'sensors.front.pin', type: 'pin', help: 'the switch' }, { key: 'sensors.front.odd', type: 'what' }] },
    { part: 'x' }, 7, { driver_key: 'y.driver' },
  ],
};

describe('the schema smabo-mcu tells', () => {
  const parts = parseSchema(answer)!;

  it('is read, with broken parts left out and unknown types made plain text', () => {
    expect(parts.map(p => p.part)).toEqual(['dc', 'lidar', 'servos', 'servos.joints.hand', 'sensors.front']);
    expect(parts[0]).toMatchObject({ driverKey: 'dc.driver', driver: 'tb6612', drivers: ['example', 'tb6612'] });
    expect(parts[0].settings![1]).toEqual({ key: 'dc.pwm_freq', type: 'int', min: 100, max: 40000, unit: 'Hz', help: 'PWM frequency' });
    expect(parts[1].settings).toBeNull();
    expect(parts[4].settings![1].type).toBe('str');
    expect(parseSchema({ error: 'not found' })).toBeNull();
    expect(parseSchema(null)).toBeNull();
  });

  it('goes to the sections; a servo\'s own settings go in the table, by joint', () => {
    expect(partsOf(parts, 'servos').map(p => p.part)).toEqual(['servos', 'servos.joints.hand']);
    expect(partsOf(parts, 'sensors').map(p => p.part)).toEqual(['sensors.front']);
    expect(partItems(parts[2]).map(i => i.key)).toEqual(['i2c.sda']);
    expect(jointKeys(parts)).toEqual({
      neck: [{ key: 'channel', type: 'int', min: 0, max: 15 }],
      hand: [{ key: 'pin', type: 'pin' }],
    });
    expect(labelOf(parts[0], parts[0].settings![0])).toBe('pins.stby');
    expect(labelOf(parts[2], parts[2].settings![0])).toBe('i2c.sda');
    expect(labelOf(parts[4], parts[4].settings![0])).toBe('pin');
  });
});

describe('values', () => {
  const pin: SchemaItem = { key: 'dc.pins.stby', type: 'pin' };
  const freq: SchemaItem = { key: 'dc.pwm_freq', type: 'int', min: 100, max: 40000 };
  const pins: SchemaItem = { key: 'dc.left_pins', type: 'pins' };

  it('by dotted path, there and back', () => {
    const cfg = { dc: { pins: { stby: 4 } } };
    expect(valueAt(cfg, 'dc.pins.stby')).toBe(4);
    expect(valueAt(cfg, 'dc.x.y')).toBeUndefined();
    expect(patchAt('dc.pins.stby', 5)).toEqual({ dc: { pins: { stby: 5 } } });
  });

  it('typed as the item says; a list of pins from text', () => {
    expect(typed(pin, '12')).toBe(12);
    expect(typed(pin, '1.5')).toBe('1.5');
    expect(typed({ key: 'a', type: 'float' }, '0.25')).toBe(0.25);
    expect(typed(pins, '32, 33')).toEqual([32, 33]);
    expect(typed(pins, '[25 26]')).toEqual([25, 26]);
    expect(typed(pins, '25, x')).toBe('25, x');
    expect(shown(pins, [32, 33])).toBe('32, 33');
    expect(shown(pin, undefined)).toBe('');
  });

  it('checked against the type and the range; -1 is a pin not used; missing ones are left alone', () => {
    expect(itemErrors({ dc: { pins: { stby: -1 }, pwm_freq: 1000 } }, [pin, freq])).toEqual([]);
    const bad = itemErrors({ dc: { pins: { stby: 'x' }, pwm_freq: 50, left_pins: [1, -3] } }, [pin, freq, pins]);
    expect(bad.map(e => [e.path, e.message])).toEqual([
      ['dc.pins.stby', 'Enter a number.'],
      ['dc.pwm_freq', 'This value cannot be used.'],
      ['dc.left_pins', 'This value cannot be used.'],
    ]);
    expect(itemErrors({}, [pin, freq])).toEqual([]);
  });
});
