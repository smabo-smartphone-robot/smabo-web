export const DEFAULT_SERVER_HOST = 'smabo-app.local:9090';
const HUB_PORT = '9090';

/** Where to connect when nothing is saved. When smabo-app (the server) served this
 *  page (it serves smabo-web on its WebSocket port, :9090), the hub is the
 *  page's own host; otherwise (vite, a file, another server) the old default. */
export function defaultServerHost(loc: { protocol: string; host: string; port: string } | undefined): string {
  if (loc && (loc.protocol === 'http:' || loc.protocol === 'https:') && loc.port === HUB_PORT) return loc.host;
  return DEFAULT_SERVER_HOST;
}

/** smabo-ros publishes this name for its PC (mDNS; on Docker Desktop the PC's
 *  tools/announce_mdns.sh does). */
export const DEFAULT_ROS_HOST = 'smabo-ros.local:9090';

/** Where smabo-web connects to an outside device's rosbridge (smabo-ros on the
 *  PC; the Navigation / Motion Plan tabs use it): the address typed in, else
 *  smabo-ros.local. An address without a port gets :9090. */
export function rosHostOf(rosHost: string): string {
  const h = rosHost.trim() || DEFAULT_ROS_HOST;
  return /^wss?:\/\//.test(h) || /:\d+$/.test(h) ? h : `${h}:${HUB_PORT}`;
}
