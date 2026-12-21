import { describe, expect, it } from 'vitest';
import { parseExts } from './exts';

describe('parseExts', () => {
  it('reads the hub\'s list and leaves out what is malformed', () => {
    expect(parseExts([
      { name: 'ros', addr: '192.168.1.30', client: 'smabo-ros-bridge', version: '0.1.0', since: 1700000000,
        publishes: ['/cmd_vel'], reads: ['/odom', 1] },
      { addr: '192.168.1.31', since: 1700000100 },
      { client: 'no address' },
      'junk',
    ])).toEqual([
      { name: 'ros', addr: '192.168.1.30', client: 'smabo-ros-bridge', version: '0.1.0', since: 1700000000,
        publishes: ['/cmd_vel'], reads: ['/odom'] },
      { name: '', addr: '192.168.1.31', client: '', version: '', since: 1700000100, publishes: [], reads: [] },
    ]);
    expect(parseExts(undefined)).toEqual([]);
  });
});
