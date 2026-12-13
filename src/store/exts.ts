// The outside programs connected to the server (smabo-app's hub): its list in
// /server/info. smabo-web only shows who is connected, from where and since when.
// What the program is or speaks (ROS or anything else) is not smabo-web's business.

export interface ExtInfo {
  /** the program's address as the hub sees it */
  addr: string;
  /** what it called itself in /hello ('' if it has not said yet) */
  client: string;
  version: string;
  /** when it connected (unix seconds, the hub's clock) */
  since: number;
}

/** The list from /server/info's `exts`; anything malformed is left out. */
export function parseExts(raw: unknown): ExtInfo[] {
  if (!Array.isArray(raw)) return [];
  const out: ExtInfo[] = [];
  for (const e of raw) {
    if (!e || typeof e !== 'object') continue;
    const r = e as Record<string, unknown>;
    if (typeof r.addr !== 'string' || !r.addr) continue;
    out.push({
      addr: r.addr,
      client: typeof r.client === 'string' ? r.client : '',
      version: typeof r.version === 'string' ? r.version : '',
      since: typeof r.since === 'number' ? r.since : 0,
    });
  }
  return out;
}
