// Commands with a result (smabo-protocol `commands`): /speech/say and
// /expression carry JSON {"id", <args>}; the phone answers on /speech/say/result
// and /expression/result with {"id", "status", "reason"?} (status: accepted,
// succeeded, aborted, rejected, as in ROS 2 actions).
import { server } from './server';

export interface CommandResult { status: string; reason?: string }

let seq = 0;

/** Send a command; returns its id, which its result carries. */
export function sendCommand(topic: '/speech/say' | '/expression', args: Record<string, string>): string {
  seq += 1;
  const id = `web-${Date.now().toString(36)}-${seq}`;
  server.publish(topic, { data: JSON.stringify({ id, ...args }) });
  return id;
}

/** A result message -> [id, result], or null when it is not one. */
export function parseResult(data: unknown): [string, CommandResult] | null {
  if (typeof data !== 'string') return null;
  try {
    const j = JSON.parse(data) as Record<string, unknown>;
    if (typeof j.id !== 'string' || typeof j.status !== 'string') return null;
    return [j.id, typeof j.reason === 'string' ? { status: j.status, reason: j.reason } : { status: j.status }];
  } catch {
    return null;
  }
}
