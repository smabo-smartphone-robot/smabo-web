// The robot's joints (/joint_info): what the Arm and Vision tabs move. Made by the
// server from the ESP32's settings, or sent by the device that drives the joints.
// Units as in /joint_trajectory: rad (a prismatic joint: m).

export interface Joint {
  name: string;
  type: 'revolute' | 'prismatic';
  min: number;
  max: number;
  home?: number;
  last?: number;
  enabled: boolean;
}

const rec = (v: unknown): Record<string, unknown> =>
  (v && typeof v === 'object' && !Array.isArray(v)) ? v as Record<string, unknown> : {};
const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);

/** /joint_info; null when it is not a list of joints. */
export function parseJoints(msg: unknown): Joint[] | null {
  const list = rec(msg)['joints'];
  if (!Array.isArray(list)) return null;
  return list.map(rec).flatMap(j => {
    const min = num(j['min']), max = num(j['max']);
    if (typeof j['name'] !== 'string' || min === undefined || max === undefined) return [];
    return [{
      name: j['name'], type: j['type'] === 'prismatic' ? 'prismatic' : 'revolute', min, max,
      home: j['has_home'] === true ? num(j['home']) : undefined,
      last: j['has_last'] === true ? num(j['last']) : undefined, enabled: j['enabled'] !== false,
    } as Joint];
  });
}

/** The same from the ESP32's settings, for a server too old to send /joint_info. */
export function jointsFromEsp32(config: Record<string, unknown> | null): Joint[] | null {
  if (!config) return null;
  const rad = (v: unknown) => (typeof v === 'number' ? v * Math.PI / 180 : undefined);
  return Object.entries(rec(rec(config['servos'])['joints'])).map(([name, v]) => {
    const s = rec(v);
    return {
      name, type: 'revolute', min: rad(s['min_angle']) ?? -Math.PI / 2, max: rad(s['max_angle']) ?? Math.PI / 2,
      home: rad(s['init_angle']), last: rad(s['last_angle']), enabled: s['enabled'] !== false,
    };
  });
}

// What the screen shows: degrees, or mm for a joint that slides.
const scale = (j: Joint) => (j.type === 'prismatic' ? 1000 : 180 / Math.PI);
export const unit = (j: Joint): string => (j.type === 'prismatic' ? ' mm' : '°');
/** rad or m as shown (without the rounding error of the conversion). */
export const toShown = (j: Joint, v: number): number => Math.round(v * scale(j) * 1e6) / 1e6;
export const fromShown = (j: Joint, v: number): number => v / scale(j);
