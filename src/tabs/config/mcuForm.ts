// What the servo, drive and LiDAR sections send when Save is pressed, and what
// keeps them from being saved. Values being typed that are not numbers stay as
// text in the draft, so a wrong or empty field is caught here.
import { arr, rec, s } from './fields';

export type Obj = Record<string, unknown>;

/** A field's problem: its path in the config, and the text to translate. */
export interface FieldError { path: string; name: string; message: string }

/** What was typed in a number field: the number, or the text if it is not one. */
export function typedNum(text: string, isInt?: boolean): number | string {
  const t = text.trim();
  const v = Number(t);
  return t === '' || !Number.isFinite(v) || (isInt && !Number.isInteger(v)) ? text : v;
}

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

/** The part of [draft] that differs from [saved] (a list counts as one value). */
export function changed(saved: Obj, draft: Obj): Obj {
  const out: Obj = {};
  for (const [k, v] of Object.entries(draft)) {
    if (isObj(v) && isObj(saved[k])) {
      const c = changed(saved[k], v);
      if (Object.keys(c).length > 0) out[k] = c;
    } else if (JSON.stringify(v) !== JSON.stringify(saved[k])) out[k] = v;
  }
  return out;
}

/** [draft] without edits to servos that are not in [saved] any more (deleted
 *  meanwhile): sending them would bring back a servo with only those fields. */
export function withoutGoneJoints(saved: Obj, draft: Obj): Obj {
  const sv = rec(draft['servos']);
  if (!isObj(sv['joints'])) return draft;
  const have = rec(rec(saved['servos'])['joints']);
  const joints = Object.fromEntries(Object.entries(sv['joints']).filter(([name]) => name in have));
  return { ...draft, servos: { ...sv, joints } };
}

type Rule = (v: number) => boolean;
const any: Rule = () => true;
const pos: Rule = v => v > 0;
const zeroUp: Rule = v => v >= 0;

const NOT_NUMBER = 'Enter a number.';
const OUT_OF_RANGE = 'This value cannot be used.';
const EMPTY = 'This is required.';

/** Checks number fields; ones smabo-mcu did not send are left alone. */
function nums(at: Obj, path: string, name: string, rules: Record<string, Rule>): FieldError[] {
  const out: FieldError[] = [];
  for (const [k, ok] of Object.entries(rules)) {
    const v = at[k];
    if (v === undefined) continue;
    const label = name ? `${name} ${k}` : k;
    if (typeof v !== 'number') {
      out.push({ path: `${path}.${k}`, name: label, message: s(v).trim() === '' ? EMPTY : NOT_NUMBER });
    } else if (!ok(v)) out.push({ path: `${path}.${k}`, name: label, message: OUT_OF_RANGE });
  }
  return out;
}

function texts(at: Obj, path: string, keys: string[]): FieldError[] {
  return keys.filter(k => k in at && s(at[k]).trim() === '')
    .map(k => ({ path: `${path}.${k}`, name: k, message: EMPTY }));
}

/** [lo] must be below [hi]; only said when both are numbers. */
function order(at: Obj, path: string, name: string, lo: string, hi: string, message: string): FieldError[] {
  const [a, z] = [at[lo], at[hi]];
  return typeof a === 'number' && typeof z === 'number' && a >= z
    ? [{ path: `${path}.${lo}`, name: name ? `${name} ${lo}` : lo, message }] : [];
}

export function servoErrors(cfg: Obj): FieldError[] {
  const sv = rec(cfg['servos']);
  const out = nums(sv, 'servos', '', { joint_states_rate: pos });
  for (const [name, v] of Object.entries(rec(sv['joints']))) {
    const j = rec(v);
    const path = `servos.joints.${name}`;
    out.push(
      ...nums(j, path, name, {
        channel: c => c >= 0 && c <= 15, min_angle: any, max_angle: any, init_angle: any,
        max_speed: zeroUp /* 0: at once */, min_us: pos, max_us: pos,
      }),
      ...order(j, path, name, 'min_angle', 'max_angle', 'The minimum must be below the maximum.'),
      ...order(j, path, name, 'min_us', 'max_us', 'The minimum must be below the maximum.'),
    );
    const [lo, hi, init] = [j['min_angle'], j['max_angle'], j['init_angle']];
    if (typeof lo === 'number' && typeof hi === 'number' && typeof init === 'number' && lo < hi && (init < lo || init > hi)) {
      out.push({ path: `${path}.init_angle`, name: `${name} init_angle`, message: 'This must be between the minimum and the maximum.' });
    }
  }
  for (const g of arr<Obj>(sv['random_groups'])) {
    const name = s(g['name']);
    const path = `servos.random_groups.${name}`;
    const [lo, hi] = arr<unknown>(g['interval']);
    const iv: Obj = { 'interval min': lo, 'interval max': hi };
    const prob: Rule = v => v >= 0 && v <= 1;
    out.push(
      ...nums(iv, path, name, { 'interval min': zeroUp, 'interval max': zeroUp }),
      ...(typeof lo === 'number' && typeof hi === 'number' && lo > hi
        ? [{ path: `${path}.interval min`, name: `${name} interval min`, message: 'The minimum must be below the maximum.' }] : []),
      ...nums(g, path, name, { saccade_prob: prob, drift: any, center_pull: any, drift_speed: zeroUp, long_pause_prob: prob, saccade_spread: prob }),
    );
    // [smallest, largest] degrees of one move, per joint; [a, b] of the peak speed
    for (const [j, v] of Object.entries(rec(g['step']))) {
      const [a, z] = arr<unknown>(v);
      const bad = typeof a !== 'number' || typeof z !== 'number' ? (a === '' || z === '' ? EMPTY : NOT_NUMBER)
        : a < 0 || z < 0 ? OUT_OF_RANGE : a > z ? 'The minimum must be below the maximum.' : null;
      if (bad) out.push({ path: `${path}.step.${j}`, name: `${name} step ${j}`, message: bad });
    }
    if ('main_sequence' in g) {
      const [a, z] = arr<unknown>(g['main_sequence']);
      const bad = typeof a !== 'number' || typeof z !== 'number' ? (a === '' || z === '' ? EMPTY : NOT_NUMBER)
        : a < 0 || z < 0 || a + z <= 0 ? OUT_OF_RANGE : null;
      if (bad) out.push({ path: `${path}.main_sequence`, name: `${name} main_sequence`, message: bad });
    }
  }
  return out;
}

export function driveErrors(cfg: Obj): FieldError[] {
  const enc = rec(cfg['encoder']);
  return [
    ...nums(rec(cfg['dc']), 'dc', '', {
      max_linear: zeroUp, max_angular: zeroUp, max_lateral: zeroUp, min_turning_radius: zeroUp, wheel_radius: pos, wheel_separation: pos, pwm_freq: pos,
      cmd_timeout: pos, min_duty: v => v >= 0 && v <= 1, trim: any,
    }),
    ...nums(enc, 'encoder', '', { cpr: pos, publish_rate: pos }),
    ...texts(enc, 'encoder', ['odom_frame', 'base_frame']),
    ...nums(rec(enc['covariance']), 'encoder.covariance', '', {
      pose_xx: zeroUp, pose_yy: zeroUp, pose_aa: zeroUp, twist_vv: zeroUp, twist_ww: zeroUp,
    }),
  ];
}

export function lidarErrors(cfg: Obj): FieldError[] {
  const l = rec(cfg['lidar']);
  return [
    ...nums(l, 'lidar', '', {
      uart: zeroUp, rx: zeroUp, tx: v => v >= -1, baud: pos, bins: pos, range_min: zeroUp, range_max: pos, angle_offset: any, z: zeroUp,
    }),
    ...order(l, 'lidar', '', 'range_min', 'range_max', 'The minimum must be below the maximum.'),
    ...texts(l, 'lidar', ['frame_id']),
  ];
}

/** Where a sensor of the user's own is on the robot (`sensors.<name>`): m and degrees, pitch down is plus. */
export function sensorMountErrors(name: string) {
  return (cfg: Obj): FieldError[] => nums(rec(rec(cfg['sensors'])[name]), `sensors.${name}`, name, {
    x: any, y: any, z: zeroUp, yaw_deg: any, pitch_deg: v => v >= -90 && v <= 90,
  });
}
