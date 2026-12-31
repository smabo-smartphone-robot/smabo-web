// The robot's joints (/joint_info): what the Arm and Vision tabs move. Told by
// the devices that drive the joints; the server puts them together.
// Units as in /joint_trajectory: rad (a prismatic joint: m). A joint moved by
// its speed (command "velocity", e.g. a 360° servo) has no range: it is moved
// with /joint_command (rad/s) instead.

import type { JointStateMsg } from '../ws/types';

export interface Joint {
  name: string;
  type: 'revolute' | 'prismatic' | 'continuous';
  /** Moved by its speed (/joint_command), not to an angle. */
  velocity?: boolean;
  /** Its fastest (rad/s), for a joint moved by its speed. */
  maxSpeed?: number;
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
    if (typeof j['name'] !== 'string') return [];
    if (j['command'] === 'velocity') {
      return [{
        name: j['name'], type: j['type'] === 'continuous' ? 'continuous' : 'revolute', velocity: true,
        maxSpeed: num(j['max_speed']), min: num(j['min']) ?? 0, max: num(j['max']) ?? 0, enabled: j['enabled'] !== false,
      } as Joint];
    }
    const min = num(j['min']), max = num(j['max']);
    if (min === undefined || max === undefined) return [];
    return [{
      name: j['name'], type: j['type'] === 'prismatic' ? 'prismatic' : 'revolute', min, max,
      home: j['has_home'] === true ? num(j['home']) : undefined,
      last: j['has_last'] === true ? num(j['last']) : undefined, enabled: j['enabled'] !== false,
    } as Joint];
  });
}

/** Whether the joints take commands now (/joint_info enabled, true when left out). */
export function parseJointsEnabled(msg: unknown): boolean {
  return rec(msg)['enabled'] !== false;
}

// What the screen shows: degrees, or mm for a joint that slides.
const scale = (j: Joint) => (j.type === 'prismatic' ? 1000 : 180 / Math.PI);
export const unit = (j: Joint): string => (j.type === 'prismatic' ? ' mm' : '°');
/** rad or m as shown (without the rounding error of the conversion). */
export const toShown = (j: Joint, v: number): number => Math.round(v * scale(j) * 1e6) / 1e6;
export const fromShown = (j: Joint, v: number): number => v / scale(j);

/** Where the servo [joints] in a /joint_states are now (rad), or null when it
 *  names none of them (the wheels' joints come on the same topic). */
export function servoPositions(m: JointStateMsg, joints: Joint[] | null): Record<string, number> | null {
  if (!joints || !Array.isArray(m?.name) || !Array.isArray(m?.position)) return null;
  const known = new Set(joints.map(j => j.name));
  const out: Record<string, number> = {};
  const pos = m.position;
  m.name.forEach((n, i) => {
    const p = pos[i];
    if (known.has(n) && typeof p === 'number' && Number.isFinite(p)) out[n] = p;
  });
  return Object.keys(out).length > 0 ? out : null;
}
