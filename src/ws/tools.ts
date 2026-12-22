// What the tools may do, for the LLM and the MCP server alike (smabo-app's server, or
// `dart run smabo_server` on a PC):
//   GET  /tools/config         → ToolPermissions
//   POST /tools/config {patch} → change some of them → ToolPermissions
import { callServer } from './llm';

export interface ToolPermissions {
  allow_motion: boolean;
  allow_camera: boolean;
  allow_location: boolean;
}

export const getToolPermissions = (host: string) => callServer<ToolPermissions>(host, '/tools/config');
export const patchToolPermissions = (host: string, patch: Partial<ToolPermissions>) =>
  callServer<ToolPermissions>(host, '/tools/config', patch);
