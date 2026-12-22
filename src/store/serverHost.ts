export const DEFAULT_SERVER_HOST = 'smabo-app.local:9090';
const SERVER_PORT = '9090';

/** Where to connect when nothing is saved. When smabo-app (the server) served this
 *  page (it serves smabo-web on its WebSocket port, :9090), the server is the
 *  page's own host; otherwise (vite, a file, another server) the old default. */
export function defaultServerHost(loc: { protocol: string; host: string; port: string } | undefined): string {
  if (loc && (loc.protocol === 'http:' || loc.protocol === 'https:') && loc.port === SERVER_PORT) return loc.host;
  return DEFAULT_SERVER_HOST;
}
