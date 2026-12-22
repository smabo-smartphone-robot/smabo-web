// The server's speech recognition settings (smabo-app's server, or `dart run smabo_server` on a PC):
//   GET  /speech/config         → the settings (the API key only as api_key_set and its last 4 characters)
//   POST /speech/config {patch} → change some of them → the settings
import { callServer } from './llm';

export interface SpeechConfig {
  source: 'phone' | 'api' | 'extension';
  url: string;
  model: string;
  api_key_set: boolean;
  api_key_hint: string;
}

/** Settings to change; the key is write-only. */
export type SpeechPatch = Partial<SpeechConfig> & { api_key?: string };

export const getSpeechConfig = (host: string) => callServer<SpeechConfig>(host, '/speech/config');
export const patchSpeechConfig = (host: string, patch: SpeechPatch) =>
  callServer<SpeechConfig>(host, '/speech/config', patch);
