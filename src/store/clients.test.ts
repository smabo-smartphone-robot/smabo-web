import { describe, expect, it } from 'vitest';
import { hasRest, names, parseClients } from './clients';

describe('/server/clients', () => {
  const list = parseClients({ clients: [
    { name: 'smabo-esp32', version: '0.3.0', protocol: 7, addr: '192.168.1.30', http_port: 80, since: 1700000000,
      robot: true, publishes: ['/scan'], reads: ['/cmd_vel', 1] },
    { addr: '192.168.1.31', since: 1700000100 },
    { name: 'mine', addr: '192.168.1.32' }, { name: 'mine', addr: '192.168.1.33' },
    { name: 'smabo-web', addr: '192.168.1.34' },
    { name: 'no address' },
    'junk',
  ] });

  it('reads the list and leaves out what is malformed', () => {
    expect(list).toHaveLength(5);
    expect(list[0]).toEqual({ name: 'smabo-esp32', version: '0.3.0', protocol: 7, addr: '192.168.1.30', httpPort: 80,
      since: 1700000000, robot: true, publishes: ['/scan'], reads: ['/cmd_vel'] });
    expect(list[1]).toEqual({ name: '192.168.1.31', version: '', protocol: 0, addr: '192.168.1.31', httpPort: 0,
      since: 1700000100, robot: false, publishes: [], reads: [] });
    expect(parseClients(undefined)).toEqual([]);
  });

  it('names the others that said who they are, and knows who has a REST API', () => {
    expect(names(list)).toEqual(['smabo-esp32', 'mine']);
    expect([hasRest(list, 'smabo-esp32'), hasRest(list, 'mine'), hasRest(null, 'mine')]).toEqual([true, false, false]);
  });
});
