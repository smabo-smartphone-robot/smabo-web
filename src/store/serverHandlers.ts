// What the web does with messages and connection changes from the server.
// Registered once by the useServer store; updates the store via set / get.
import type { StoreApi } from 'zustand';
import { parseResult } from '../ws/commands';
import { server } from '../ws/server';
import { mcu, phone } from '../ws/mcu';
import * as webrtc from '../rtc/webrtc';
import type {
  ConnStatus, Detection2DArrayMsg, GpsMsg, ImuMsg, OdomMsg, RosbridgeMsg, StringMsg, VisionConfigMsg,
  LaserScanMsg, RangeMsg, SessionDescriptionMsg, JointStateMsg,
} from '../ws/types';
import {
  addBattery, addDiagnostics, parseJointStates, addRange, addSensorValues, addWheelJoints, gpsFromMsg, imuFromMsg, odomFromMsg, parseMaxLateral,
  parseDriveEnabled, parseMinTurningRadius, parseWheelJoints, parseWheelRadius, scanFromMsg,
} from './convert';
import { parseJoints, parseJointsEnabled, servoPositions } from './joints';
import type { ServerStore } from './useServer';
import { APP, MCU, hasRest, names, parseClients, WEB, type Client } from './clients';
import { parseLlmReply } from '../ws/llm';
import { PROTOCOL_VERSION, WEB_VERSION } from '../version';
import { tr } from '../i18n';

type SetState = StoreApi<ServerStore>['setState'];
type Get = StoreApi<ServerStore>['getState'];

const TRAIL_MAX = 2000;
const RECOGNIZED_MAX = 50;
const LLM_REPLIES_MAX = 30;
const COMMAND_RESULTS_MAX = 20;

// High-frequency topics with large payloads are excluded from the log, which
// would otherwise re-render the Log panel on every frame.
const LOG_SKIP_TOPICS = new Set(['/vision/detections']);

// A device waits about 3 s before reconnecting, so allow up to 6 s before
// saying that one is gone; it is there again if it comes back in the meantime.
const GONE_DEBOUNCE_MS = 6000;
/** Key of the robot among the names being waited for (whatever its devices are called). */
const ROBOT = '\0robot';

/** The pending WS ping (/ping → smabo-mcu → /pong), shared with the pingMcuWs action. */
export const pendingPing: {
  current: { token: string; sentAt: number; timer: ReturnType<typeof setTimeout> } | null;
} = { current: null };

export function registerServerHandlers(set: SetState, get: Get): void {
  let msgCount = 0;
  /** Those that just left, by name: said to be gone when their timer ends. */
  const leaving = new Map<string, ReturnType<typeof setTimeout>>();
  const stay = (key: string) => {
    clearTimeout(leaving.get(key));
    leaving.delete(key);
  };
  const leave = (key: string, gone: () => void) => {
    if (leaving.has(key)) return;
    leaving.set(key, setTimeout(() => { leaving.delete(key); gone(); }, GONE_DEBOUNCE_MS));
  };
  /** Who is there, by name, as told to the user; null until the first list. */
  let present: Set<string> | null = null;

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
      case '/joint_states': {
        // the wheels' joints (told on /mobile_robot_info); the servos' are drawn elsewhere
        const { wheelJoints, wheelRadius, joints } = get();
        if (wheelJoints) set(s => ({ wheel: addWheelJoints(s.wheel, raw as JointStateMsg, wheelJoints, wheelRadius ?? 0.03) }));
        // the servos' joints (told on /joint_info): where each is now
        const now = servoPositions(raw as JointStateMsg, joints);
        if (now) set(s => ({ jointPositions: { ...s.jointPositions, ...now } }));
        break;
      }
      case '/scan': {
        // the lidar (smabo-mcu → server → web), drawn in the Sensors tab
        set(s => ({ scan: scanFromMsg(raw as LaserScanMsg, (s.scan?.count ?? 0) + 1) }));
        break;
      }
      case '/range':
        set(s => ({ ranges: addRange(s.ranges, raw as RangeMsg) }));
        break;
      case '/pong': {
        // マイコンの ping エコー。token が一致したら往復時間(RTT)を確定する。
        const p = pendingPing.current;
        if (p && (raw as StringMsg)?.data === p.token) {
          clearTimeout(p.timer);
          pendingPing.current = null;
          set({ mcuWsPing: { ok: true, latencyMs: Math.round(performance.now() - p.sentAt), at: Date.now() } });
        }
        break;
      }
      case '/speech/say/result':
      case '/robot_face/expression/result': {
        const r = parseResult(raw);
        if (r) {
          set(s => {
            const all = { ...s.commandResults, [r[0]]: r[1] };
            const ids = Object.keys(all);
            for (const id of ids.slice(0, Math.max(0, ids.length - COMMAND_RESULTS_MAX))) delete all[id];
            return { commandResults: all };
          });
        }
        break;
      }
      case '/speech_to_text': {
        const text = (raw as { text?: unknown })?.text;
        if (typeof text === 'string' && text) {
          set(s => ({ recognized: [{ text, t: Date.now() }, ...s.recognized].slice(0, RECOGNIZED_MAX) }));
        }
        break;
      }
      case '/llm/response': {
        const r = parseLlmReply(raw);
        if (r) set(s => ({ llmReplies: [{ ...r, t: Date.now() }, ...s.llmReplies].slice(0, LLM_REPLIES_MAX) }));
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
        const values = (raw as { values?: unknown })?.values;
        const text = Array.isArray(values) ? values.join(',') : '';
        if (text) set({ visionMarkers: { text, t: Date.now() } });
        break;
      }
      case '/config':
        // マイコンの設定が変わった（別の画面・smabo-sim のモデル切替など）→ REST で読み直す
        get().refreshConfigQuietly();
        break;
      case '/mobile_robot_info':
        set({ driveEnabled: parseDriveEnabled(raw), wheelRadius: parseWheelRadius(raw), wheelJoints: parseWheelJoints(raw), maxLateral: parseMaxLateral(raw), minTurningRadius: parseMinTurningRadius(raw) });
        break;
      case '/sensor_values':
        set(s => ({ sensorValues: addSensorValues(s.sensorValues, raw, Date.now()) }));
        break;
      case '/battery_state':
        set(s => ({ batteries: addBattery(s.batteries, raw, Date.now()) }));
        break;
      case '/diagnostics': {
        const before = get().problems;
        const problems = addDiagnostics(before, raw, Date.now());
        const jointStates = parseJointStates(raw);
        set(jointStates ? { problems, jointStates } : { problems });
        for (const p of Object.values(problems)) {
          if (before[p.name]?.message !== p.message) get().addLog({ type: 'warn', text: `${p.name}: ${p.message}` });
        }
        break;
      }
      case '/emergency_stop': {
        const on = (raw as { data?: unknown })?.data === true;
        if (get().emergencyStop !== null && get().emergencyStop !== on) {
          get().addToast(on ? tr('Emergency stop: nothing moves') : tr('Emergency stop released'), on ? 'err' : 'ok');
        }
        set({ emergencyStop: on });
        break;
      }
      case '/joint_info': {
        const joints = parseJoints(raw);
        if (joints) set({ joints, jointsEnabled: parseJointsEnabled(raw) });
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
        // what the server is, on connecting
        const info = (raw ?? {}) as Record<string, unknown>;
        if (typeof info['protocol'] !== 'number') break;
        const serverInfo = {
          server: String(info['server'] || 'server'),
          version: String(info['version'] || '?'),
          protocol: info['protocol'],
          inApp: info['in_app'] === true, // the server runs inside smabo-app
        };
        set({ serverInfo });
        // the server relays the devices' settings (/devices/<name>/...)
        const base = `http://${server.host}/devices`;
        mcu.setGateway({ base: `${base}/${MCU}` });
        phone.setGateway({ base: `${base}/${APP}` });
        setProtocolWarning('server', serverInfo.protocol === PROTOCOL_VERSION ? null
          : `${serverInfo.server} ${serverInfo.version} speaks protocol ${serverInfo.protocol}; `
            + `this smabo-web ${WEB_VERSION} speaks ${PROTOCOL_VERSION}. Update the older one.`);
        break;
      }
      case '/server/clients':
        onClients(parseClients(raw));
        break;
      case '/webrtc/preview/offer': {
        // server が中継映像を offer してきた → answer を返す
        const offer = raw as SessionDescriptionMsg;
        if (offer?.sdp) webrtc.handleServerOffer(offer);
        break;
      }
    }
  }

  // ── who is connected (/server/clients) ───────────────────────
  function onClients(clients: Client[]): void {
    const hadPhone = hasRest(get().clients, APP);
    const hadMcu = hasRest(get().clients, MCU);
    set({ clients });
    // /phone/config and /config only tell of changes: read what they are now
    if (!hadPhone && hasRest(clients, APP)) get().refreshPhoneConfig();
    if (!hadMcu && hasRest(clients, MCU)) get().refreshConfigQuietly();

    // who came and who went (this page's own kind left out)
    const now = names(clients);
    if (present === null) present = new Set(now);
    const known = present;
    for (const name of now) {
      stay(name);
      if (!known.has(name)) get().addToast(tr('{name} connected', { name }), 'ok');
      known.add(name);
    }
    for (const name of known) {
      if (!now.includes(name)) {
        leave(name, () => {
          known.delete(name);
          get().addToast(tr('{name} disconnected', { name }));
        });
      }
    }

    // Kept in the store (not only as toasts) so panels can show a steady
    // indicator without flashing on a quick reconnect.
    const steady = (key: string, there: boolean, field: 'robotConnected' | 'appConnected') => {
      if (there) {
        stay(key);
        set({ [field]: true });
      } else if (get()[field] === null) {
        set({ [field]: false });
      } else if (get()[field]) {
        leave(key, () => set({ [field]: false }));
      }
    };
    steady(ROBOT, clients.some(c => c.robot), 'robotConnected');
    steady(`${ROBOT}app`, clients.some(c => c.name === APP), 'appConnected');

    // those that speak another protocol than the server
    const expected = get().serverInfo?.protocol;
    const others = clients.filter(c => c.name !== WEB);
    for (const key of Object.keys(get().protocolWarnings)) {
      if (key !== 'server' && !others.some(c => c.name === key)) setProtocolWarning(key, null);
    }
    for (const c of others) {
      setProtocolWarning(c.name, !expected || !c.protocol || c.protocol === expected ? null
        : `${c.name} ${c.version || '?'} speaks protocol ${c.protocol}; `
          + `the server speaks ${expected}. Update the older one.`);
    }
  }

  // ── notices (words for the people, and who drives) ───────────
  function onNotice(n: Record<string, unknown>): void {
    if (n['event'] === 'control') {
      // Who drives now (one browser at a time)
      set({ control: { holder: typeof n['holder'] === 'string' ? n['holder'] : null, you: n['you'] === true } });
      return;
    }
    if (typeof n['message'] !== 'string') return;
    if (n['source'] === 'speech') {
      get().addToast(`${tr('Speech could not be recognized')}: ${tr(n['message'])}`, 'err');
      return;
    }
    get().addToast(n['message']);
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
    set({ status: s });
    if (s === 'connected') {
      wasConnected = true;
      get().addLog({ type: 'info', text: 'Connected to smabo-app' });
      get().addToast(tr('Connected to smabo-app'), 'ok');
    } else if (s === 'disconnected') {
      get().addLog({ type: 'info', text: 'Disconnected from smabo-app' });
      if (wasConnected) get().addToast(tr('Disconnected from smabo-app'));
      wasConnected = false;
      // Server が切れたら誰がいるかも不明に戻す。再接続後の /server/clients で確定する。
      for (const key of [...leaving.keys()]) stay(key);
      present = null;
      set({ previewOn: false, webrtcStream: null, clients: null, robotConnected: null, appConnected: null, serverInfo: null, control: null, protocolWarnings: {}, joints: null, jointsEnabled: null, jointPositions: {}, driveEnabled: null, wheelRadius: null, wheelJoints: null, maxLateral: null, minTurningRadius: null, sensorValues: {}, batteries: {}, problems: {}, jointStates: {}, emergencyStop: null });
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
