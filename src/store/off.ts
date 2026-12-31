import type { VisionConfigMsg } from '../ws/types';

// What the settings turn off, so that a tab does not look as if it works when
// it is off. Only what is told to be off counts (not known: on).

const rec = (v: unknown): Record<string, unknown> =>
  (v && typeof v === 'object' && !Array.isArray(v)) ? v as Record<string, unknown> : {};

export interface Off {
  /** smabo-mcu's lidar (its modes). */
  lidar: boolean;
  /** The phone's sensors (smabo-app's settings). */
  imu: boolean;
  gps: boolean;
  camera: boolean;
}

/** What is off in smabo-mcu's settings (`mcuConfig`) and the phone's (`phoneConfig`). */
export function offInSettings(mcuConfig: unknown, phoneConfig: unknown): Off {
  const modes = rec(rec(mcuConfig)['modes']);
  const sensors = rec(rec(phoneConfig)['sensors']);
  const phoneOff = (name: string) => rec(sensors[name])['enabled'] === false;
  return {
    lidar: modes['lidar'] === false,
    imu: phoneOff('imu'),
    gps: phoneOff('gps'),
    camera: phoneOff('camera'),
  };
}

/** Whether vision moves something by `behavior` now: it is on and the phone's camera is not off (no camera, no vision). */
export function visionDoes(
  cfg: Pick<VisionConfigMsg, 'enabled' | 'mode' | 'behaviors'> | null,
  phoneConfig: unknown,
  behavior: 'look_at' | 'servo' | 'drive',
): boolean {
  return !!(cfg && cfg.enabled && cfg.mode !== 'off' && cfg.behaviors[behavior]
    && !offInSettings(null, phoneConfig).camera);
}

/** The random groups that move now: listed in servos.random_groups while servos.behavior is random. */
export function randomGroupsMoving(mcuConfig: unknown, busy: readonly string[] = []): string[] {
  const sv = rec(rec(mcuConfig)['servos']);
  const groups = sv['random_groups'];
  if (sv['behavior'] !== 'random' || !Array.isArray(groups)) return [];
  return groups.map(rec)
    // a group whose joints are all commanded by something else waits (pause_on_command)
    .filter(g => !(Array.isArray(g['joints']) && g['joints'].length > 0
      && (g['joints'] as unknown[]).every(j => busy.includes(j as string))))
    .map(g => g['name']).filter((n): n is string => typeof n === 'string' && n !== '');
}

export type OperatorKind = 'vision' | 'random';
export interface Operator {
  /** what moves: shown first, e.g. "neck" or "Drive" */
  part: string;
  kind: OperatorKind;
  /** the tab where it is explained and changed */
  tab: 'servo' | 'drive' | 'face';
}

/** What moves on its own now (not by hand), for the header: vision first, then random groups. */
export function operatorsNow(
  visionCfg: Pick<VisionConfigMsg, 'enabled' | 'mode' | 'behaviors'> & { target_joints?: { pan: string; tilt: string } } | null,
  phoneConfig: unknown,
  mcuConfig: unknown,
  servosOff: boolean,
  /** joints smabo-mcu says wait after a command (random motion does not move them now) */
  paused: readonly string[] = [],
): Operator[] {
  const out: Operator[] = [];
  const servoByVision = !servosOff && visionDoes(visionCfg, phoneConfig, 'servo');
  if (visionDoes(visionCfg, phoneConfig, 'look_at')) out.push({ part: 'Gaze', kind: 'vision', tab: 'face' });
  if (servoByVision) out.push({ part: 'Joints', kind: 'vision', tab: 'servo' });
  if (visionDoes(visionCfg, phoneConfig, 'drive')) out.push({ part: 'Drive', kind: 'vision', tab: 'drive' });
  const visionJoints = servoByVision && visionCfg?.target_joints
    ? [visionCfg.target_joints.pan, visionCfg.target_joints.tilt].filter(Boolean) : [];
  if (!servosOff) for (const g of randomGroupsMoving(mcuConfig, [...visionJoints, ...paused])) out.push({ part: g, kind: 'random', tab: 'servo' });
  return out;
}
