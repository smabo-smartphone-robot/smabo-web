import { create } from 'zustand';
import { server } from '../ws/server';
import type { CommandResult } from '../ws/commands';
import { mcu, phone } from '../ws/mcu';
import * as webrtc from '../rtc/webrtc';
import type { ConnStatus, VisionConfigMsg, Detection2DArrayMsg } from '../ws/types';
import {
  deepMerge, type Batteries, type GpsState, type ImuState, type OdomState, type JointStates, type Problems, type Ranges, ScanState,
  type SensorValues, type WheelState,
} from './convert';
import { pendingPing, registerServerHandlers } from './serverHandlers';
import { defaultServerHost } from './serverHost';
import { APP, hasRest, type Client } from './clients';
import { tr } from '../i18n';
import type { LlmReply } from '../ws/llm';
import type { Joint } from './joints';

const MCU_HOST_KEY = 'smabo-mcu-host';
const SERVER_HOST_KEY = 'smabo-server-host';
function storedServerHost(): string {
  const fallback = defaultServerHost(typeof location !== 'undefined' ? location : undefined);
  try {
    return localStorage.getItem(SERVER_HOST_KEY) || fallback;
  } catch { return fallback; }
}

interface LogEntry {
  id: number;
  type: 'recv' | 'sent' | 'info' | 'warn';   // warn: a problem from /diagnostics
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
  mcuHost: string;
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
  mcuConfig: Record<string, unknown> | null;
  /** The robot's joints from the server (/joint_info); null until they come. */
  joints: Joint[] | null;
  /** Whether the joints take commands now (/joint_info enabled; false: e.g. the servos are off in the settings); null until told. */
  jointsEnabled: boolean | null;
  /** Where each servo joint is now (rad, /joint_states); empty until it is told. */
  jointPositions: Record<string, number>;
  /** Whether the base drives now (/mobile_robot_info enabled; false: e.g. dc_drive is off in the settings); null: no base told. */
  driveEnabled: boolean | null;
  /** The wheels' radius (m) from what the server tells of the base (/mobile_robot_info). */
  wheelRadius: number | null;
  /** The left and the right wheel's joints in /joint_states (/mobile_robot_info); null: it sends none. */
  wheelJoints: [string, string] | null;
  /** How fast the base moves sideways (m/s, /mobile_robot_info max_lateral); null: it does not. */
  maxLateral: number | null;
  /** The smallest circle the base turns on (m); null: it turns on the spot. */
  minTurningRadius: number | null;
  /** Values of any sensor (/sensor_values), by who measured them and their name. */
  sensorValues: SensorValues;
  /** Batteries (/battery_state), by location. */
  batteries: Batteries;
  /** Parts that do not work (/diagnostics), by name. */
  problems: Problems;
  /** who moves each random-group joint now (smabo-mcu's /diagnostics `random motion`) */
  jointStates: JointStates;
  /** The emergency stop (/emergency_stop), as the server tells it; null: not known. */
  emergencyStop: boolean | null;
  /** smabo-app's (or smabo-sim's phone) settings, from its REST /config or /phone/config. */
  phoneConfig: Record<string, unknown> | null;

  /** Who is connected to the server (/server/clients); null until the list comes. */
  clients: Client[] | null;
  /** Whether a device of the robot, and smabo-app, are among them (smoothed over
   *  a quick reconnect); null = not known yet. */
  robotConnected: boolean | null;
  appConnected: boolean | null;

  serverInfo: { server: string; version: string; protocol: number; inApp: boolean } | null;
  // Who drives (the server's control notice, sent on connecting): null until it comes.
  control: { holder: string | null; you: boolean } | null;
  /** Who speaks another protocol than this smabo-web ('server') or than the server (by name). */
  protocolWarnings: Record<string, string>;

  // マイコン通信確認
  mcuPing: { ok: boolean; latencyMs: number; at: number } | null; // REST GET /config の結果（web↔マイコン）
  mcuWsPing: { ok: boolean; latencyMs: number; at: number } | null; // WS /ping→/pong エコーの往復結果（server↔マイコン）

  // Log
  logs: LogEntry[];

  // Toasts
  toasts: Toast[];

  // Actions
  setHost(h: string): void;
  connect(): void;
  autoConnect(): void;
  setMcuHost(h: string): void;
  refreshConfig(): void;
  /** Automatic load (startup): no error toast if smabo-mcu is not reachable yet. */
  refreshConfigQuietly(): void;
  pingMcu(): void;
  refreshPhoneConfig(): void;
  patchPhoneConfig(patch: Record<string, unknown>): void;
  pingMcuWs(): void;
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
  /** For Save buttons: shown only once smabo-mcu has taken it; throws when it did not. */
  saveConfig: (patch: Record<string, unknown>) => Promise<void>;
  removeConfig(patch: Record<string, unknown>): void;
  setServoEnabled(name: string, enabled: boolean): void;
  /** Set the range a servo joint may move (deg), kept on smabo-mcu. */
  setServoRange(name: string, range: { min_angle: number; max_angle: number; init_angle?: number }): void;
  setMode(modes: Record<string, unknown>): void;
  /** Turn the emergency stop on (nothing moves) or release it. */
  setEmergencyStop(on: boolean): void;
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

  const initialMcuHost =
    (typeof localStorage !== 'undefined' && localStorage.getItem(MCU_HOST_KEY)) || 'smabo-mcu.local';
  mcu.setHost(initialMcuHost);
  return {
    status: 'disconnected',
    host: storedServerHost(),
    mcuHost: initialMcuHost,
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

    mcuConfig: null,
    joints: null,
    jointsEnabled: null,
    jointPositions: {},
    driveEnabled: null,
    wheelRadius: null,
    wheelJoints: null,
    maxLateral: null,
    minTurningRadius: null,
    sensorValues: {},
    batteries: {},
    problems: {},
    jointStates: {},
    emergencyStop: null,
    phoneConfig: null,
    clients: null,
    robotConnected: null,
    appConnected: null,
    serverInfo: null,
    control: null,
    protocolWarnings: {},

    mcuPing: null,
    mcuWsPing: null,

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

    setMcuHost: (h) => {
      mcu.setHost(h);
      if (typeof localStorage !== 'undefined') localStorage.setItem(MCU_HOST_KEY, h);
      set({ mcuHost: h });
    },

    refreshConfig: () => {
      mcu.getConfig()
        .then(config => {
          set({ mcuConfig: config });
        })
        .catch(() => get().addToast(tr('Failed to load config'), 'err'));
    },

    refreshConfigQuietly: () => {
      mcu.getConfig()
        .then(config => set({ mcuConfig: config }))
        .catch(() => {});
    },

    refreshPhoneConfig: () => {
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

    pingMcu: () => {
      mcu.ping()
        .then(latencyMs => {
          set({ mcuPing: { ok: true, latencyMs, at: Date.now() } });
          get().addToast(`smabo-mcu responded ${latencyMs}ms`, 'ok');
        })
        .catch(() => {
          set({ mcuPing: { ok: false, latencyMs: -1, at: Date.now() } });
          get().addToast(tr('smabo-mcu no response'), 'err');
        });
    },

    pingMcuWs: () => {
      // 能動的な end-to-end WS ping: /ping(token) を投げ、マイコンの /pong エコーを
      // 待って RTT を測る（web→server→マイコン→server→web）。2 秒でタイムアウト。
      if (!server.isConnected) {
        get().addToast(tr('Not connected to smabo-app'), 'err');
        return;
      }
      const token = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      if (pendingPing.current) clearTimeout(pendingPing.current.timer);
      const timer = setTimeout(() => {
        if (pendingPing.current?.token === token) {
          pendingPing.current = null;
          set({ mcuWsPing: { ok: false, latencyMs: -1, at: Date.now() } });
          get().addToast(tr('smabo-mcu WS no response'), 'err');
        }
      }, 2000);
      pendingPing.current = { token, sentAt: performance.now(), timer };
      server.publish('/ping', { data: token });
      get().addSentLog(`ping ${token}`);
    },

    clearRecognized: () => set({ recognized: [] }),
    clearLlmReplies: () => set({ llmReplies: [] }),

    clearTrail: () => set({ trail: [] }),

    setEmergencyStop: (on) => {
      server.publish('/emergency_stop', { data: on });
      get().addSentLog('/emergency_stop');
    },
    resetWheel: () => set({ wheel: null }),

    setVisionConfig: (patch) => {
      // 部分設定を /vision/config/set（std_msgs/String の data に JSON）で送る。
      // app が現在値に deep-merge し、結果を /vision/config で全 UI に返すので
      // 受信ハンドラ側で visionConfig が更新される（楽観反映＋確定）。
      set(s => ({
        visionConfig: s.visionConfig
          ? (deepMerge(
              s.visionConfig as unknown as Record<string, unknown>,
              patch,
            ) as unknown as VisionConfigMsg)
          : s.visionConfig,
      }));
      server.publish('/vision/config/set', { data: JSON.stringify(patch) });
      get().addSentLog(`vision/config/set ${JSON.stringify(patch)}`);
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
      // 楽観的に即反映してからマイコンへ直接 POST
      set(s => ({
        mcuConfig: s.mcuConfig ? deepMerge(s.mcuConfig, patch) : patch,
      }));
      mcu.setConfig(patch)
        .catch(() => get().addToast(tr('Failed to send config'), 'err'));
    },

    saveConfig: async (patch) => {
      // 保存ボタン用: マイコンが受け取ってから反映する（失敗は呼び出し側で扱う）
      await mcu.setConfig(patch);
      set(s => ({
        mcuConfig: s.mcuConfig ? deepMerge(s.mcuConfig, patch) : patch,
      }));
    },

    removeConfig: (patch) => {
      // 削除（null 値）は楽観反映せず、送信後に再取得して正とする
      mcu.setConfig(patch)
        .then(() => get().refreshConfig())
        .catch(() => get().addToast(tr('Failed to send config'), 'err'));
    },

    setServoRange: (name, range) => {
      const patch = { servos: { joints: { [name]: range } } };
      const rad = Math.PI / 180;
      set(s => ({
        mcuConfig: s.mcuConfig ? deepMerge(s.mcuConfig, patch) : patch,
        joints: s.joints && s.joints.map(j => (j.name === name
          ? { ...j, min: range.min_angle * rad, max: range.max_angle * rad, ...(range.init_angle !== undefined ? { home: range.init_angle * rad } : {}) }
          : j)),
      }));
      // smabo-mcu keeps the range within what the servo turns: read back what it kept
      mcu.setConfig(patch)
        .then(() => get().refreshConfig())
        .catch(() => get().addToast(tr('Failed to update servo'), 'err'));
    },

    setServoEnabled: (name, enabled) => {
      const patch = { servos: { joints: { [name]: { enabled } } } };
      // Optimistic update
      set(s => ({
        mcuConfig: s.mcuConfig ? deepMerge(s.mcuConfig, patch) : patch,
        joints: s.joints && s.joints.map(j => (j.name === name ? { ...j, enabled } : j)),
      }));
      // Send to smabo-mcu, then refresh to get last_angle written by smabo-mcu
      mcu.setConfig(patch)
        .then(() => get().refreshConfig())
        .catch(() => get().addToast(tr('Failed to update servo'), 'err'));
    },

    setMode: (modes) => {
      mcu.setMode(modes)
        .then(() => get().refreshConfig())
        .catch(() => get().addToast(tr('Failed to send mode'), 'err'));
    },
  };
});

/** Settings go through the server (smabo-app relays /devices/...), so the
 *  smabo-mcu's own address is not needed. */
export const selectViaServer = (s: ServerStore): boolean => s.serverInfo !== null;

/** Whether the phone's REST API can be reached (through the server). */
export const selectPhoneRest = (s: ServerStore): boolean => hasRest(s.clients, APP);
