// What the web does with messages and connection changes from the server.
// Registered once by the useServer store; updates the store via set / get.
import type { StoreApi } from 'zustand';
import { server } from '../ws/server';
import { esp32, phone } from '../ws/esp32';
import * as webrtc from '../rtc/webrtc';
import type {
  ConnStatus, Detection2DArrayMsg, GpsMsg, ImuMsg, OdomMsg, RosbridgeMsg, StringMsg, VisionConfigMsg,
  LaserScanMsg, WheelVelMsg,
} from '../ws/types';
import { addWheelVel, gpsFromMsg, imuFromMsg, odomFromMsg, scanFromMsg } from './convert';
import type { ServerStore } from './useServer';
import { PROTOCOL_VERSION, WEB_VERSION } from '../version';
import { tr } from '../i18n';

type Set = StoreApi<ServerStore>['setState'];
type Get = StoreApi<ServerStore>['getState'];

const TRAIL_MAX = 2000;
const RECOGNIZED_MAX = 50;

// High-frequency topics with large payloads are excluded from the log, which
// would otherwise re-render the Log panel on every frame.
// /config_url and /phone/config_url repeat every 5 s with the same value.
const LOG_SKIP_TOPICS = new Set(['/vision/detections', '/config_url', '/phone/config_url']);

// The ESP32 waits 3 s before reconnecting, so allow up to 6 s before showing it
// as disconnected; a "connected" notice in the meantime cancels it.
const ESP32_DISCONNECT_DEBOUNCE_MS = 6000;
// Smooth brief drops of the app.
const APP_DISCONNECT_DEBOUNCE_MS = 3000;

/** The pending WS ping (/ping → ESP32 → /pong), shared with the pingEsp32Ws action. */
export const pendingPing: {
  current: { token: string; sentAt: number; timer: ReturnType<typeof setTimeout> } | null;
} = { current: null };

// /hello client names → the notice sources the toasts use (a plain rosbridge server)
const HELLO_SOURCE: Record<string, 'esp32' | 'app'> = { 'smabo-esp32': 'esp32', 'smabo-app': 'app' };

export function registerServerHandlers(set: Set, get: Get): void {
  let helloSubscribed = false;
  let msgCount = 0;
  let esp32DisconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let appDisconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const cancelEsp32Disconnect = () => {
    if (esp32DisconnectTimer !== null) {
      clearTimeout(esp32DisconnectTimer);
      esp32DisconnectTimer = null;
    }
  };

  /** Set (text) or clear (null) the protocol warning for `key`; toast when it appears. */
  const setProtocolWarning = (key: string, text: string | null) => {
    const cur = get().protocolWarnings;
    if ((cur[key] ?? null) === text) return;
    const next = { ...cur };
    if (text === null) delete next[key]; else next[key] = text;
    set({ protocolWarnings: next });
    if (text !== null) {
      get().addToast(text, 'err');
      get().addLog({ type: 'info', text });
    }
  };

  // ── topics ───────────────────────────────────────────────────
  function onTopic(topic: string, raw: unknown): void {
    switch (topic) {
      case '/odom': {
        const odom = odomFromMsg(raw as OdomMsg);
        set(s => ({ odom, trail: [...s.trail, { x: odom.x, y: odom.y }].slice(-TRAIL_MAX) }));
        break;
      }
      case '/wheel_vel': {
        // the ESP32's wheel speeds; revolutions use the wheel radius from its config
        const dc = (get().esp32Config?.['dc'] ?? {}) as Record<string, unknown>;
        const radius = typeof dc['wheel_radius'] === 'number' ? dc['wheel_radius'] : 0.03;
        set(s => ({ wheel: addWheelVel(s.wheel, raw as WheelVelMsg, radius) }));
        break;
      }
      case '/scan': {
        // the lidar (ESP32 → server → web), drawn in the Sensors tab
        set(s => ({ scan: scanFromMsg(raw as LaserScanMsg, (s.scan?.count ?? 0) + 1) }));
        break;
      }
      case '/pong': {
        // ESP32 の ping エコー。token が一致したら往復時間(RTT)を確定する。
        const p = pendingPing.current;
        if (p && (raw as StringMsg)?.data === p.token) {
          clearTimeout(p.timer);
          pendingPing.current = null;
          set({ esp32WsPing: { ok: true, latencyMs: Math.round(performance.now() - p.sentAt), at: Date.now() } });
        }
        break;
      }
      case '/speech/recognized': {
        const text = (raw as StringMsg)?.data;
        if (typeof text === 'string' && text) {
          set(s => ({ recognized: [{ text, t: Date.now() }, ...s.recognized].slice(0, RECOGNIZED_MAX) }));
        }
        break;
      }
      case '/imu/data':
        set({ imu: imuFromMsg(raw as ImuMsg) });
        break;
      case '/gps/fix':
        set({ gps: gpsFromMsg(raw as GpsMsg) });
        break;
      case '/vision/config':
        // server が保持する画像処理設定のスナップショット。data は JSON 文字列。
        try {
          set({ visionConfig: JSON.parse((raw as StringMsg).data) as VisionConfigMsg });
        } catch {
          // ignore malformed config
        }
        break;
      case '/vision/detections':
        set({ detections: raw as Detection2DArrayMsg });
        break;
      case '/vision/markers': {
        const text = (raw as StringMsg)?.data;
        if (typeof text === 'string' && text) set({ visionMarkers: { text, t: Date.now() } });
        break;
      }
      case '/config_url': {
        // ESP32 (or smabo-sim) が知らせる REST config API の場所。ホスト欄を
        // 手で合わせなくても、つながっているロボットの config を読み書きできる。
        const url = (raw as StringMsg)?.data;
        if (typeof url === 'string' && url && url !== get().esp32Host) {
          get().setEsp32Host(url);
          get().addLog({ type: 'info', text: `ESP32 config API: ${url}` });
          get().refreshConfig();
        } else if (typeof url === 'string' && url && !get().esp32Config) {
          // same address as before but no config yet (the ESP32 was turned on
          // after this page opened): fetch it now; the 5 s repeat retries
          get().refreshConfigQuietly();
        }
        break;
      }
      case '/config':
        // ESP32 の設定が変わった（別の画面・smabo-sim のモデル切替など）→ REST で読み直す
        get().refreshConfigQuietly();
        break;
      case '/phone/config_url': {
        // スマホ（smabo-app / smabo-sim）が知らせる設定 REST API の場所
        const url = (raw as StringMsg)?.data;
        if (typeof url === 'string' && url && url !== get().phoneHost) {
          get().setPhoneHost(url);
          get().addLog({ type: 'info', text: `Phone config API: ${url}` });
          get().refreshPhoneConfig();
        }
        break;
      }
      case '/phone/config':
        // スマホの設定が変わった（アプリの画面・REST のどちらでも）: 全体が JSON で届く
        try {
          const cfg = JSON.parse((raw as StringMsg).data) as unknown;
          if (cfg && typeof cfg === 'object' && !Array.isArray(cfg)) {
            set({ phoneConfig: cfg as Record<string, unknown> });
          }
        } catch {
          // ignore malformed config
        }
        break;
      case '/server/info': {
        // The server's protocol number (on connect and after our /hello).
        try {
          const info = JSON.parse((raw as StringMsg).data) as Record<string, unknown>;
          if (typeof info['protocol'] !== 'number') break;
          const serverInfo = {
            server: String(info['server'] ?? 'server'),
            version: String(info['version'] ?? '?'),
            protocol: info['protocol'],
            relay: info['relay'] === true,
            control: info['control'] === true,
            ext: info['ext'] === true,      // a program outside the phone is connected
            inApp: info['in_app'] === true, // the hub runs inside smabo-app
          };
          const switched = (get().serverInfo?.relay ?? false) !== serverInfo.relay || !get().serverInfo;
          set({ serverInfo });
          // smabo-app relays the devices' settings (/devices/...); with a plain
          // rosbridge the web talks to the devices directly.
          const base = `http://${server.host}/devices`;
          esp32.setGateway(serverInfo.relay ? { base: `${base}/esp32` } : null);
          phone.setGateway(serverInfo.relay ? { base: `${base}/app` } : null);
          if (switched && serverInfo.relay) {
            get().refreshConfigQuietly();
            if (get().phoneHost) get().refreshPhoneConfig();
          }
          // smabo-ros's own rosbridge as the server (an older setup) sends no
          // connection notices: learn of the ESP32 / app
          // from the /hello each of them publishes when it connects
          if (serverInfo.server === 'smabo-ros' && !helloSubscribed) {
            helloSubscribed = true;
            server.send({ op: 'subscribe', topic: '/hello', type: 'std_msgs/msg/String' });
          }
          setProtocolWarning('server', serverInfo.protocol === PROTOCOL_VERSION ? null
            : `${serverInfo.server} ${serverInfo.version} speaks protocol ${serverInfo.protocol}; `
              + `this smabo-web ${WEB_VERSION} speaks ${PROTOCOL_VERSION}. Update the older one.`);
        } catch {
          // ignore malformed info
        }
        break;
      }
      case '/hello': {
        // smabo-ros's rosbridge as the server only (see /server/info): a client said hello on connecting
        try {
          const h = JSON.parse((raw as StringMsg).data) as Record<string, unknown>;
          const source = HELLO_SOURCE[String(h['client'])];
          if (!source) break;
          onNotice({
            source, event: 'hello', ok: h['protocol'] === PROTOCOL_VERSION,
            client: h['client'], version: h['version'], protocol: h['protocol'], expected: PROTOCOL_VERSION,
          });
          onNotice({ source, event: 'connected' });
        } catch {
          // ignore malformed hello
        }
        break;
      }
      case '/webrtc/web_offer': {
        // server が中継映像を offer してきた → answer を返す
        const sdp = (raw as StringMsg)?.data;
        if (sdp) webrtc.handleServerOffer(sdp);
        break;
      }
    }
  }

  // ── connection notices (smabo-app only: app / esp32 connect・disconnect) ──
  function onNotice(n: Record<string, unknown>): void {
    if (n['event'] === 'control') {
      // Who drives now (smabo-app: one browser at a time)
      set({ control: { holder: typeof n['holder'] === 'string' ? n['holder'] : null, you: n['you'] === true } });
      return;
    }
    if (!n['source'] || !n['event']) {
      if (typeof n['message'] === 'string') get().addToast(n['message']);
      return;
    }
    const source = String(n['source']);
    if (n['event'] === 'hello') {
      // smabo-app checked an app / ESP32's protocol number against its own
      setProtocolWarning(source, n['ok'] !== false ? null
        : `${String(n['client'] ?? source)} ${String(n['version'] ?? '?')} speaks protocol `
          + `${String(n['protocol'] ?? '?')}; the server speaks ${String(n['expected'] ?? '?')}. `
          + 'Update the older one.');
      return;
    }
    const connected = n['event'] === 'connected';
    if (!connected) setProtocolWarning(source, null);
    if (source === 'ext') {
      // a program outside the phone (e.g. smabo-ros's smabo_ros_bridge) joined / left
      if (connected) get().addToast(tr('External program connected'), 'ok');
      else get().addToast(tr('External program disconnected'));
      return;
    }
    if (n['source'] === 'esp32') {
      // Kept in the store (not only as toasts) so panels can show a steady
      // indicator without flashing on a quick reconnect.
      if (!connected) {
        cancelEsp32Disconnect();
        esp32DisconnectTimer = setTimeout(() => {
          esp32DisconnectTimer = null;
          set({ esp32Connected: false });
        }, ESP32_DISCONNECT_DEBOUNCE_MS);
        return;
      }
      cancelEsp32Disconnect();
      const was = get().esp32Connected;
      set({ esp32Connected: true });
      if (was !== true) get().addToast(tr('smabo-esp32 connected'), 'ok');
      return;
    }
    // app
    if (!connected) {
      appDisconnectTimer = setTimeout(() => {
        appDisconnectTimer = null;
        set({ appConnected: false });
        get().addToast(tr('smabo-app disconnected'));
      }, APP_DISCONNECT_DEBOUNCE_MS);
      return;
    }
    if (appDisconnectTimer !== null) {
      clearTimeout(appDisconnectTimer);
      appDisconnectTimer = null;
    }
    set({ appConnected: true });
    get().addToast(tr('smabo-app connected'), 'ok');
  }

  server.onMsg((msg: RosbridgeMsg) => {
    msgCount++;
    if (msg.op === 'notice') {
      onNotice(msg as unknown as Record<string, unknown>);
      return;
    }
    if (msg.op === 'publish' && msg.topic) onTopic(msg.topic, msg.msg);
    if (!msg.topic || !LOG_SKIP_TOPICS.has(msg.topic)) {
      get().addLog({ type: 'recv', text: JSON.stringify(msg), topic: msg.topic });
    }
  });

  // ── connection status ────────────────────────────────────────
  let wasConnected = false;
  server.onStatus((s: ConnStatus) => {
    helloSubscribed = false;   // a new connection subscribes again once /server/info says who it is
    set({ status: s });
    if (s === 'connected') {
      wasConnected = true;
      get().addLog({ type: 'info', text: 'Connected to smabo-app' });
      get().addToast(tr('Connected to smabo-app'), 'ok');
    } else if (s === 'disconnected') {
      get().addLog({ type: 'info', text: 'Disconnected from smabo-app' });
      if (wasConnected) get().addToast(tr('Disconnected from smabo-app'));
      wasConnected = false;
      // Server が切れたら ESP32 状態も不明に戻す。再接続時のスナップショットで確定する。
      cancelEsp32Disconnect();
      set({ previewOn: false, webrtcStream: null, esp32Connected: null, appConnected: null, serverInfo: null, control: null, protocolWarnings: {} });
    } else if (s === 'error') {
      if (wasConnected) get().addToast(tr('Connection error'), 'err');
    }
  });

  // Messages per second, shown in the header.
  setInterval(() => {
    set({ msgRate: msgCount });
    msgCount = 0;
  }, 1000);
}
