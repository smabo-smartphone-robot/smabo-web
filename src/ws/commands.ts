// Commands with a result (smabo-protocol `commands`): /speech/say and
// /robot_face/expression carry an id and the arguments; the phone answers on /speech/say/result
// and /robot_face/expression/result with the same id (CommandResult; status: accepted,
// succeeded, aborted, rejected, as in ROS 2 actions).
import { server } from './server';

export interface CommandResult { status: string; reason?: string }

let seq = 0;

/** Send a command; returns its id, which its result carries. */
export function sendCommand(topic: '/speech/say' | '/robot_face/expression', args: Record<string, string>): string {
  seq += 1;
  const id = `web-${Date.now().toString(36)}-${seq}`;
  server.publish(topic, { id, ...args });
  return id;
}

/** A result message -> [id, result], or null when it is not one. */
export function parseResult(msg: unknown): [string, CommandResult] | null {
  const j = (msg ?? {}) as Record<string, unknown>;
  if (typeof j.id !== 'string' || !j.id || typeof j.status !== 'string') return null;
  return [j.id, typeof j.reason === 'string' && j.reason ? { status: j.status, reason: j.reason } : { status: j.status }];
}
