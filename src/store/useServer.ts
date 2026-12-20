import { create } from 'zustand';
import { server } from '../ws/server';
import type { CommandResult } from '../ws/commands';
import { esp32, phone } from '../ws/esp32';
import * as webrtc from '../rtc/webrtc';
import type { ConnStatus, VisionConfigMsg, Detection2DArrayMsg } from '../ws/types';
import { deepMerge, type GpsState, type ImuState, type OdomState, type Ranges, ScanState, type WheelState } from './convert';
import { pendingPing, registerServerHandlers } from './serverHandlers';
import { defaultServerHost } from './serverHost';
import type { ExtInfo } from './exts';
import { tr } from '../i18n';
import type { LlmReply } from '../ws/llm';
import { jointsFromEsp32, type Joint } from './joints';

const ESP32_HOST_KEY = 'smabo-esp32-host';
const PHONE_HOST_KEY = 'smabo-phone-host';
const SERVER_HOST_KEY = 'smabo-server-host';
function storedServerHost(): string {
  const fallback = defaultServerHost(typeof location !== 'undefined' ? location : undefined);
  try {
    return localStorage.getItem(SERVER_HOST_KEY) || fallback;
  } catch { return fallback; }
}

interface LogEntry {
  id: number;
  type: 'recv' | 'sent' | 'info';
  text: string;
  topic?: string;
}

interface Toast {
  id: number;
  msg: string;
  type: '' | 'ok' | 'err';
}

export interface ServerStore {
  status: ConnStatus;
  host: string;
  esp32Host: string;
  msgRate: number;

  // Drive
  odom: OdomState | null;
  wheel: WheelState | null;
  trail: { x: number; y: number }[];

  // Sensors
  imu: ImuState | null;
  gps: GpsState | null;
  scan: ScanState | null;      // the latest lidar revolution (/scan)
  ranges: Ranges;              // the distance sensors, by name (/range)
  webrtcStream: MediaStream | null;
  previewOn: boolean;          // server→web 映像中継を要求しているか

  // App からの文字列（/speech_to_text など、新しいものが先頭）
  recognized: { text: string; t: number }[];
  // the LLM conversation host's answers (/llm/response, newest first)
  llmReplies: (LlmReply & { t: number })[];
  // results of /speech/say and /robot_face/expression, by command id (the latest few)
  commandResults: Record<string, CommandResult>;

  // Vision（画像処理）
  visionConfig: VisionConfigMsg | null;        // server が配信する現在設定スナップショット
  detections: Detection2DArrayMsg | null;      // 直近の /vision/detections
  visionMarkers: { text: string; t: number } | null; // 直近の /vision/markers（AR番号/QR内容）

  // Config
  esp32Config: Record<string, unknown> | null;
  /** The robot's joints from the server (/joint_info); null until they come (see useJoints). */
  joints: Joint[] | null;
  /** The wheels' radius (m) from what the server tells of the base (/mobile_robot_info). */
  wheelRadius: number | null;
  /** smabo-app's (or smabo-sim's phone) settings, from its REST /config or /phone/config. */
  phoneHost: string;
  phoneConfig: Record<string, unknown> | null;

  // ESP32 ↔ server 接続状態（notice で追跡）
  // null = 未確認（server 接続直後など）、true/false = 確認済み
  esp32Connected: boolean | null;
  // smabo-app ↔ hub (the hub's connection notices); null = not known yet
  appConnected: boolean | null;

  // Protocol check (/server/info and the server's hello notices): who speaks a
  // different protocol number than this smabo-web, keyed by 'server' / 'app' / 'esp32'.
  // exts: the outside programs connected to the server (its list in /server/info).
  serverInfo: { server: string; version: string; protocol: number; ext: boolean; inApp: boolean; exts: ExtInfo[] } | null;
  // Who drives (the server's control notice, sent on connecting): null until it comes.
  control: { holder: string | null; you: boolean } | null;
  protocolWarnings: Record<string, string>;

  // ESP32 通信確認
  esp32Ping: { ok: boolean; latencyMs: number; at: number } | null; // REST GET /config の結果（web↔ESP32）
  esp32WsPing: { ok: boolean; latencyMs: number; at: number } | null; // WS /ping→/pong エコーの往復結果（server↔ESP32）

  // Log
  logs: LogEntry[];

  // Toasts
  toasts: Toast[];

  // Actions
  setHost(h: string): void;
  connect(): void;
  autoConnect(): void;
  setEsp32Host(h: string): void;
  refreshConfig(): void;
  /** Automatic load (startup): no error toast if the ESP32 is not reachable yet. */
  refreshConfigQuietly(): void;
  pingEsp32(): void;
  setPhoneHost(h: string): void;
  refreshPhoneConfig(): void;
  patchPhoneConfig(patch: Record<string, unknown>): void;
  pingEsp32Ws(): void;
  clearRecognized(): void;
  clearLlmReplies(): void;
  clearTrail(): void;
  resetWheel(): void;
  setVisionConfig(patch: Record<string, unknown>): void;
  setPreview(on: boolean): void;
  addLog(entry: Omit<LogEntry, 'id'>): void;
  clearLogs(): void;
  addSentLog(text: string): void;
  addToast(msg: string, type?: 'ok' | 'err'): void;
  patchConfig(patch: Record<string, unknown>): void;
  /** For Save buttons: shown only once the ESP32 has taken it; throws when it did not. */
  saveConfig: (patch: Record<string, unknown>) => Promise<void>;
  removeConfig(patch: Record<string, unknown>): void;
  setServoEnabled(name: string, enabled: boolean): void;
  setMode(modes: Record<string, unknown>): void;
}

export const useServer = create<ServerStore>((set, get) => {
  // WebRTC 初期化（一度だけ）— server からの中継映像 stream を store に格納
  webrtc.init(
    (topic, msg) => {
      server.publish(topic, msg);
      get().addSentLog(topic);
    },
    (stream) => set({ webrtcStream: stream }),
  );

  registerServerHandlers(set, get);

  const initialEsp32Host =
    (typeof localStorage !== 'undefined' && localStorage.getItem(ESP32_HOST_KEY)) || 'smabo-esp32.local';
  esp32.setHost(initialEsp32Host);
  const initialPhoneHost =
    (typeof localStorage !== 'undefined' && localStorage.getItem(PHONE_HOST_KEY)) || '';
  phone.setHost(initialPhoneHost);

  return {
    status: 'disconnected',
    host: storedServerHost(),
    esp32Host: initialEsp32Host,
    msgRate: 0,

    odom: null,
    wheel: null,
    trail: [],

    imu: null,
    gps: null,
    scan: null,
    ranges: {},
    webrtcStream: null,
    previewOn: false,

    recognized: [],
    llmReplies: [],
    commandResults: {},

    visionConfig: null,
    detections: null,
    visionMarkers: null,

    esp32Config: null,
    joints: null,
    wheelRadius: null,
    phoneHost: initialPhoneHost,
    phoneConfig: null,
    esp32Connected: null,
    appConnected: null,
    serverInfo: null,
    control: null,
    protocolWarnings: {},

    esp32Ping: null,
    esp32WsPing: null,

    logs: [],
    toasts: [],

    setHost: (h) => {
      try { localStorage.setItem(SERVER_HOST_KEY, h); } catch { /* no storage */ }
      set({ host: h });
    },

    connect: () => {
      const { host, status } = get();
      if (status === 'connected' || status === 'connecting') {
        server.disconnect();
      } else {
        server.connect(host);
      }
    },

    autoConnect: () => {
      const { host } = get();
      server.connect(host);
    },

    setEsp32Host: (h) => {
      esp32.setHost(h);
      if (typeof localStorage !== 'undefined') localStorage.setItem(ESP32_HOST_KEY, h);
      set({ esp32Host: h });
    },

    refreshConfig: () => {
      esp32.getConfig()
        .then(config => {
          set({ esp32Config: config });
        })
        .catch(() => get().addToast(tr('Failed to load config'), 'err'));
    },

    refreshConfigQuietly: () => {
      esp32.getConfig()
        .then(config => set({ esp32Config: config }))
        .catch(() => {});
    },

    setPhoneHost: (h) => {
      phone.setHost(h);
      if (typeof localStorage !== 'undefined') localStorage.setItem(PHONE_HOST_KEY, h);
      set({ phoneHost: h });
    },

    refreshPhoneConfig: () => {
      if (!get().phoneHost) return;
      phone.getConfig()
        .then(config => set({ phoneConfig: config }))
        .catch(() => get().addToast(tr('Failed to load phone settings'), 'err'));
    },

    patchPhoneConfig: (patch) => {
      // 楽観的に即反映してからスマホへ直接 POST。結果は /phone/config でも届く
      set(s => ({ phoneConfig: s.phoneConfig ? deepMerge(s.phoneConfig, patch) : s.phoneConfig }));
      phone.setConfig(patch)
        .then(ignored => {
          if (ignored.length) {
            get().addToast(`Phone ignored: ${ignored.join(', ')}`, 'err');
            get().refreshPhoneConfig();
          }
        })
        .catch(() => {
          get().addToast(tr('Failed to send phone settings'), 'err');
          get().refreshPhoneConfig();
        });
    },

    pingEsp32: () => {
      esp32.ping()
        .then(latencyMs => {
          set({ esp32Ping: { ok: true, latencyMs, at: Date.now() } });
          get().addToast(`ESP32 responded ${latencyMs}ms`, 'ok');
        })
        .catch(() => {
          set({ esp32Ping: { ok: false, latencyMs: -1, at: Date.now() } });
          get().addToast(tr('ESP32 no response'), 'err');
        });
    },

    pingEsp32Ws: () => {
      // 能動的な end-to-end WS ping: /ping(token) を投げ、ESP32 の /pong エコーを
      // 待って RTT を測る（web→server→ESP32→server→web）。2 秒でタイムアウト。
      if (!server.isConnected) {
        get().addToast(tr('Not connected to smabo-app'), 'err');
        return;
      }
      const token = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      if (pendingPing.current) clearTimeout(pendingPing.current.timer);
      const timer = setTimeout(() => {
        if (pendingPing.current?.token === token) {
          pendingPing.current = null;
          set({ esp32WsPing: { ok: false, latencyMs: -1, at: Date.now() } });
          get().addToast(tr('ESP32 WS no response'), 'err');
        }
      }, 2000);
      pendingPing.current = { token, sentAt: performance.now(), timer };
      server.publish('/ping', { data: token });   // server が /web prefix を付与
      get().addSentLog(`ping ${token}`);
    },

    clearRecognized: () => set({ recognized: [] }),
    clearLlmReplies: () => set({ llmReplies: [] }),

    clearTrail: () => set({ trail: [] }),
    resetWheel: () => set({ wheel: null }),

    setVisionConfig: (patch) => {
      // 部分設定を /vision/config（std_msgs/String の data に JSON）で送る。
      // server が現在値に deep-merge し、正規化済みスナップショットを全 UI に返すので
      // 受信ハンドラ側で visionConfig が更新される（楽観反映＋確定）。
      set(s => ({
        visionConfig: s.visionConfig
          ? (deepMerge(
              s.visionConfig as unknown as Record<string, unknown>,
              patch,
            ) as unknown as VisionConfigMsg)
          : s.visionConfig,
      }));
      server.publish('/vision/config', { data: JSON.stringify(patch) });
      get().addSentLog(`vision/config ${JSON.stringify(patch)}`);
    },

    setPreview: (on) => {
      // server→web の映像中継を要求/停止。on のとき server が web_offer を返す。
      webrtc.setPreview(on);
      set({ previewOn: on });
      if (!on) set({ webrtcStream: null });
    },

    addLog: (entry) => {
      const id = Date.now() + Math.random();
      set(s => {
        const logs = [...s.logs, { ...entry, id }];
        // Keep last 500 entries
        return { logs: logs.length > 500 ? logs.slice(logs.length - 500) : logs };
      });
    },

    clearLogs: () => set({ logs: [] }),

    addSentLog: (text) => {
      get().addLog({ type: 'sent', text });
    },

    addToast: (msg, type) => {
      const id = Date.now() + Math.random();
      set(s => ({ toasts: [...s.toasts, { id, msg, type: type ?? '' }] }));
      setTimeout(() => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) })), 2500);
    },

    patchConfig: (patch) => {
      // 楽観的に即反映してから ESP32 へ直接 POST
      set(s => ({
        esp32Config: s.esp32Config ? deepMerge(s.esp32Config, patch) : patch,
      }));
      esp32.setConfig(patch)
        .catch(() => get().addToast(tr('Failed to send config'), 'err'));
    },

    saveConfig: async (patch) => {
      // 保存ボタン用: ESP32 が受け取ってから反映する（失敗は呼び出し側で扱う）
      await esp32.setConfig(patch);
      set(s => ({
        esp32Config: s.esp32Config ? deepMerge(s.esp32Config, patch) : patch,
      }));
    },

    removeConfig: (patch) => {
      // 削除（null 値）は楽観反映せず、送信後に再取得して正とする
      esp32.setConfig(patch)
        .then(() => get().refreshConfig())
        .catch(() => get().addToast(tr('Failed to send config'), 'err'));
    },

    setServoEnabled: (name, enabled) => {
      const patch = { servos: { joints: { [name]: { enabled } } } };
      // Optimistic update
      set(s => ({
        esp32Config: s.esp32Config ? deepMerge(s.esp32Config, patch) : patch,
        joints: s.joints && s.joints.map(j => (j.name === name ? { ...j, enabled } : j)),
      }));
      // Send to ESP32, then refresh to get last_angle written by ESP32
      esp32.setConfig(patch)
        .then(() => get().refreshConfig())
        .catch(() => get().addToast(tr('Failed to update servo'), 'err'));
    },

    setMode: (modes) => {
      esp32.setMode(modes)
        .then(() => get().refreshConfig())
        .catch(() => get().addToast(tr('Failed to send mode'), 'err'));
    },
  };
});

/** Settings go through the server (smabo-app relays /devices/...), so the
 *  ESP32's own address is not needed. */
export const selectViaServer = (s: ServerStore): boolean => s.serverInfo !== null;

/** The robot's joints: the server's list; until it comes, the ESP32's settings. */
export function useJoints(): Joint[] | null {
  const joints = useServer(s => s.joints);
  const esp32Config = useServer(s => s.esp32Config);
  return joints ?? jointsFromEsp32(esp32Config);
}
