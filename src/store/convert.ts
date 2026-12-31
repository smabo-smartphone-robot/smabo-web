// Pure helpers: ROS message → the shapes the store keeps, and config merging.
import type { GpsMsg, ImuMsg, LaserScanMsg, RangeMsg, OdomMsg, Quat, JointStateMsg } from '../ws/types';

/** Quaternion → roll / pitch / yaw in degrees. */
export function toEuler(q: Quat) {
  const { x, y, z, w } = q;
  const roll  = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)) * 180 / Math.PI;
  const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x)))) * 180 / Math.PI;
  const yaw   = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * 180 / Math.PI;
  return { roll, pitch, yaw };
}

/** Recursively merge `over` into `base` (objects merge, everything else replaces). */
export function deepMerge(
  base: Record<string, unknown>,
  over: Record<string, unknown>
): Record<string, unknown> {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] =
      v && typeof v === 'object' && !Array.isArray(v) &&
      out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])
        ? deepMerge(out[k] as Record<string, unknown>, v as Record<string, unknown>)
        : v;
  }
  return out;
}

export interface OdomState { vx: number; wz: number; x: number; y: number; th: number }
/** The wheels' radius (m) in /mobile_robot_info, or null: no wheels to count. */
export function parseWheelRadius(msg: unknown): number | null {
  const r = (msg as { wheel_radius?: unknown } | null)?.wheel_radius;
  return typeof r === 'number' && r > 0 ? r : null;
}

/**
 * The left and the right wheel's joints in /joint_states, from `wheel_joints` of
 * /mobile_robot_info: `left_wheel_joint` and `right_wheel_joint` when it has them,
 * else its first two. null: it sends no wheels.
 */
export function parseWheelJoints(msg: unknown): [string, string] | null {
  const j = (msg as { wheel_joints?: unknown } | null)?.wheel_joints;
  const names = Array.isArray(j) ? j.filter((n): n is string => typeof n === 'string') : [];
  if (names.includes('left_wheel_joint') && names.includes('right_wheel_joint')) return ['left_wheel_joint', 'right_wheel_joint'];
  return names.length >= 2 ? [names[0], names[1]] : null;
}

/** How fast the base moves sideways (m/s) in /mobile_robot_info, or null: it does not. */
export function parseMaxLateral(msg: unknown): number | null {
  const v = (msg as { max_lateral?: unknown } | null)?.max_lateral;
  return typeof v === 'number' && v > 0 ? v : null;
}

/**
 * Each wheel's speed (m/s) and the revolutions counted since the last reset
 * (signed). `angles`: the wheels' last angles (rad), to count from.
 */
export interface WheelState { left: number; right: number; revLeft: number; revRight: number; angles: [number, number] }

/**
 * Add one /joint_states to the running wheel state. `joints`: the left and the
 * right wheel's (parseWheelJoints); `radius`: the wheels' (m). A /joint_states
 * without them (the servos') changes nothing.
 */
export function addWheelJoints(
  prev: WheelState | null, m: JointStateMsg, joints: [string, string], radius: number,
): WheelState | null {
  const names = m.name ?? [];
  const at = joints.map(j => names.indexOf(j));
  if (at.some(i => i < 0)) return prev;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const angles = at.map(i => num(m.position?.[i])) as [number, number];
  const speed = at.map(i => num(m.velocity?.[i]) * radius);
  const rev = (k: 0 | 1) => (prev ? (angles[k] - prev.angles[k]) / (2 * Math.PI) : 0);
  return {
    left: speed[0], right: speed[1],
    revLeft: (prev?.revLeft ?? 0) + rev(0),
    revRight: (prev?.revRight ?? 0) + rev(1),
    angles,
  };
}
export interface ImuState {
  roll: number; pitch: number; yaw: number;
  gx: number; gy: number; gz: number;
  ax: number; ay: number; az: number;
}
export interface GpsState { lat: number; lon: number; alt: number; accuracy: number | null }

export function odomFromMsg(m: OdomMsg): OdomState {
  const pos = m.pose.pose.position;
  return {
    vx: m.twist.twist.linear.x,
    wz: m.twist.twist.angular.z,
    x: pos.x,
    y: pos.y,
    th: toEuler(m.pose.pose.orientation).yaw,
  };
}

export function imuFromMsg(m: ImuMsg): ImuState {
  const { roll, pitch, yaw } = toEuler(m.orientation);
  return {
    roll, pitch, yaw,
    gx: m.angular_velocity.x, gy: m.angular_velocity.y, gz: m.angular_velocity.z,
    ax: m.linear_acceleration.x, ay: m.linear_acceleration.y, az: m.linear_acceleration.z,
  };
}

export function gpsFromMsg(m: GpsMsg): GpsState {
  const cov0 = m.position_covariance[0];
  return {
    lat: m.latitude,
    lon: m.longitude,
    alt: m.altitude,
    accuracy: (cov0 != null && cov0 >= 0) ? Math.sqrt(cov0) : null,
  };
}

/** One lidar revolution as points in the laser frame (x forward, y left, m). */
export interface ScanState {
  points: { x: number; y: number }[];
  frameId: string;
  rangeMax: number;   // the farthest valid return (m), for auto-zoom
  count: number;      // revolutions received, to show it is live
}

/** Valid returns of a LaserScan as x/y points; null (no return) and out-of-range readings are dropped. */
export function scanFromMsg(msg: LaserScanMsg, count = 0): ScanState {
  const lo = msg.range_min ?? 0;
  const hi = msg.range_max ?? Infinity;
  const points: { x: number; y: number }[] = [];
  let rangeMax = 0;
  (msg.ranges ?? []).forEach((r, i) => {
    if (!(typeof r === 'number' && Number.isFinite(r)) || r <= 0 || r < lo || r > hi) return;
    const a = msg.angle_min + i * msg.angle_increment;
    points.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
    if (r > rangeMax) rangeMax = r;
  });
  return { points, frameId: msg.header?.frame_id ?? 'laser', rangeMax, count };
}

/** What the distance sensors read (m; null: nothing in reach), by name. */
export type Ranges = Record<string, number | null>;

/** `ranges` with one /range message in it; a malformed one changes nothing. */
export function addRange(ranges: Ranges, msg: RangeMsg): Ranges {
  const name = msg?.header?.frame_id;
  if (name && msg.range === null) return { ...ranges, [name]: null };
  if (!name || typeof msg.range !== 'number' || !Number.isFinite(msg.range)) return ranges;
  const nothing = typeof msg.max_range === 'number' && msg.max_range > 0 && msg.range >= msg.max_range;
  return { ...ranges, [name]: nothing ? null : msg.range };
}

/** Whether the base drives now (/mobile_robot_info enabled, true when left out). */
export function parseDriveEnabled(msg: unknown): boolean {
  return (msg as { enabled?: unknown } | null)?.enabled !== false;
}

/** The smallest circle the base turns on (m, /mobile_robot_info min_turning_radius); null: it turns on the spot. */
export function parseMinTurningRadius(msg: unknown): number | null {
  const v = (msg as { min_turning_radius?: unknown } | null)?.min_turning_radius;
  return typeof v === 'number' && v > 0 ? v : null;
}

/** One value of /sensor_values: who measured it, its name, and when it came (ms). */
export interface SensorValue { device: string; name: string; value: number; unit: string; t: number }
/** By `device` and `name`: a sender may send its values in as many messages as it likes. */
export type SensorValues = Record<string, SensorValue>;
const SENSOR_VALUES_MAX = 500;

/** The values of a /sensor_values message added to [prev]; the others stay as they are. */
export function addSensorValues(prev: SensorValues, msg: unknown, now: number): SensorValues {
  const m = (msg ?? {}) as { device?: unknown; values?: unknown };
  const device = typeof m.device === 'string' && m.device ? m.device : '?';
  if (!Array.isArray(m.values)) return prev;
  const next = { ...prev };
  for (const v of m.values as { name?: unknown; value?: unknown; unit?: unknown }[]) {
    if (!v || typeof v.name !== 'string' || typeof v.value !== 'number') continue;
    const key = `${device}\u0000${v.name}`;
    if (!(key in next) && Object.keys(next).length >= SENSOR_VALUES_MAX) continue;
    next[key] = { device, name: v.name, value: v.value, unit: typeof v.unit === 'string' ? v.unit : '', t: now };
  }
  return next;
}

/** [values] grouped by who measured them, each group by name. */
export function byDevice(values: SensorValues): [string, SensorValue[]][] {
  const out = new Map<string, SensorValue[]>();
  for (const v of Object.values(values)) out.set(v.device, [...(out.get(v.device) ?? []), v]);
  return [...out.entries()].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([d, vs]) => [d, vs.sort((a, b) => a.name.localeCompare(b.name))]);
}

/** A battery (/battery_state), by its location (the phone's is "phone"). */
export interface Battery { location: string; percent: number | null; voltage: number | null; charging: boolean; t: number }
export type Batteries = Record<string, Battery>;

export function addBattery(prev: Batteries, msg: unknown, now: number): Batteries {
  const m = (msg ?? {}) as Record<string, unknown>;
  const location = typeof m.location === 'string' && m.location ? m.location : '?';
  const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const p = finite(m.percentage);
  return { ...prev, [location]: {
    location, percent: p === null ? null : Math.round(p * 100), voltage: finite(m.voltage),
    charging: m.power_supply_status === 1, t: now,
  } };
}

/** Who moves a random-group joint now (smabo-mcu's /diagnostics `<host>: random motion`):
 * random motion, or nobody for `left` more seconds after a command (then random motion again). */
export type JointState = { state: 'random' } | { state: 'paused'; left: number };
export type JointStates = Record<string, JointState>;

/** The joint states in a /diagnostics message, or null when it has no `random motion` status. */
export function parseJointStates(msg: unknown): JointStates | null {
  const list = (msg as { status?: unknown } | null)?.status;
  if (!Array.isArray(list)) return null;
  const st = (list as { name?: unknown; values?: unknown }[])
    .find(s => typeof s?.name === 'string' && s.name.endsWith(': random motion'));
  if (!st) return null;
  const out: JointStates = {};
  for (const kv of Array.isArray(st.values) ? st.values as { key?: unknown; value?: unknown }[] : []) {
    if (typeof kv?.key !== 'string' || typeof kv.value !== 'string') continue;
    const m = /^paused (\d+)$/.exec(kv.value);
    if (m) out[kv.key] = { state: 'paused', left: Number(m[1]) };
    else if (kv.value === 'random') out[kv.key] = { state: 'random' };
  }
  return out;
}

/** A part that does not work (/diagnostics, level 1 warning or more), by its name. */
export interface Problem { name: string; level: number; message: string; t: number }
export type Problems = Record<string, Problem>;

/** Level 0 (OK) takes a part off the list. */
export function addDiagnostics(prev: Problems, msg: unknown, now: number): Problems {
  const list = (msg as { status?: unknown } | null)?.status;
  if (!Array.isArray(list)) return prev;
  const next = { ...prev };
  for (const s of list as { name?: unknown; level?: unknown; message?: unknown }[]) {
    if (!s || typeof s.name !== 'string') continue;
    const level = typeof s.level === 'number' ? s.level : 0;
    if (level <= 0) delete next[s.name];
    else next[s.name] = { name: s.name, level, message: typeof s.message === 'string' ? s.message : '', t: now };
  }
  return next;
}
