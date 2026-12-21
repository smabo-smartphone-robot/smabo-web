// Who is connected to the server (smabo-app's hub): its list, /server/clients.
// Everyone is in it the same way, this page too. A name is what a program
// called itself in /hello; what it is or speaks is not smabo-web's business.

export interface Client {
  /** what it called itself, or its address until it has */
  name: string;
  version: string;
  /** the smabo protocol it speaks (0: it did not say) */
  protocol: number;
  /** its address as the server sees it */
  addr: string;
  /** the port of its REST API (0: none) */
  httpPort: number;
  /** when it connected (unix seconds, the server's clock) */
  since: number;
  /** the server takes it for (a part of) the robot: it said what it is of it */
  robot: boolean;
  /** topics it has sent, and those it asked for */
  publishes: string[];
  reads: string[];
}

/** The names smabo's own programs give, for the screens that are about them. */
export const APP = 'smabo-app';
export const ESP32 = 'smabo-esp32';
export const WEB = 'smabo-web';

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

/** /server/clients' message; anything malformed is left out. */
export function parseClients(msg: unknown): Client[] {
  const list = (msg as { clients?: unknown } | null | undefined)?.clients;
  if (!Array.isArray(list)) return [];
  return list.flatMap((c: unknown) => {
    if (!c || typeof c !== 'object') return [];
    const r = c as Record<string, unknown>;
    if (!text(r.addr)) return [];
    return [{
      name: text(r.name) || text(r.addr), version: text(r.version), protocol: num(r.protocol), addr: text(r.addr),
      httpPort: num(r.http_port), since: num(r.since), robot: r.robot === true,
      publishes: strings(r.publishes), reads: strings(r.reads),
    }];
  });
}

/** The names of the others that have introduced themselves, each once. */
export const names = (clients: Client[]): string[] =>
  [...new Set(clients.filter(c => c.name !== c.addr && c.name !== WEB).map(c => c.name))];

/** Whether the program called `name` is there with a REST API (settings go to it through the server). */
export const hasRest = (clients: Client[] | null, name: string): boolean =>
  (clients ?? []).some(c => c.name === name && c.httpPort > 0);
