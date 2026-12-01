import type { ServerInfo } from "./api/types";

/**
 * The lowest server API level this TV app works with. A server that reports less is "too old" and the app
 * shows a full-screen message instead of the profiles.
 *
 * Rule: raise this only when a new app release needs something an older server lacks (a new endpoint or a
 * changed response), and only together with a server release that has it. Never raise it just because a
 * server release exists. A server without `apiLevel` (older than the level's introduction) counts as 1.
 */
export const MIN_SERVER_API_LEVEL = 1;

export function serverTooOld(info: ServerInfo): boolean {
  return (info.apiLevel ?? 1) < MIN_SERVER_API_LEVEL;
}
