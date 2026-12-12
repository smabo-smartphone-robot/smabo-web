export const DEFAULT_SERVER_HOST = 'smabo-app.local:9090';
const HUB_PORT = '9090';

/** Where to connect when nothing is saved. When smabo-app (the server) served this
 *  page (it serves smabo-web on its WebSocket port, :9090), the hub is the
 *  page's own host; otherwise (vite, a file, another server) the old default. */
export function defaultServerHost(loc: { protocol: string; host: string; port: string } | undefined): string {
  if (loc && (loc.protocol === 'http:' || loc.protocol === 'https:') && loc.port === HUB_PORT) return loc.host;
  return DEFAULT_SERVER_HOST;
}

/** Where the Navigation / Motion Plan tabs connect: smabo-ros's rosbridge on the
 *  PC. Empty: the server host (an older setup, where smabo-ros's rosbridge was
 *  the server). With smabo-app as the server the header points at the phone,
 *  so set the PC here. */
export function rosHostOf(rosHost: string, serverHost: string): string {
  return rosHost.trim() || serverHost;
}
