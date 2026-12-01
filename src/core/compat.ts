import type { ServerInfo } from "./api/types";

/**
 * The lowest server API level this TV app works with. A server that reports less is "too old" and the app
 * shows a full-screen message instead of the profiles.
 *
 * Rule: the minimum server API level (this constant) may only be raised to level L when the newest server
 * release below L is at least 12 months old. Announce the raise first in versions.json (`tv.planned` with
 * `from`) at least 3 months ahead; ship the raised constant only on or after `from`. A change that breaks
 * servers below some level is only allowed together with raising the minimum above that level. Raise it only
 * when the app needs something older servers lack, never just because a server release exists. A server
 * without `apiLevel` (older than the level's introduction) counts as 1.
 */
export const MIN_SERVER_API_LEVEL = 1;

export function serverTooOld(info: ServerInfo): boolean {
  return (info.apiLevel ?? 1) < MIN_SERVER_API_LEVEL;
}
