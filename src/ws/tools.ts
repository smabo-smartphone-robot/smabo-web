// What the tools may do, for the LLM and the MCP server alike (smabo-app's hub, or
// `dart run smabo_hub` on a PC):
//   GET  /tools/config         → ToolPermissions
//   POST /tools/config {patch} → change some of them → ToolPermissions
import { callHub } from './llm';

export interface ToolPermissions {
  allow_motion: boolean;
  allow_camera: boolean;
  allow_location: boolean;
}

export const getToolPermissions = (host: string) => callHub<ToolPermissions>(host, '/tools/config');
export const patchToolPermissions = (host: string, patch: Partial<ToolPermissions>) =>
  callHub<ToolPermissions>(host, '/tools/config', patch);
