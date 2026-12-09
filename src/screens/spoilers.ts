// The profile's "hide spoilers" setting: an episode not watched and not started shows no still. Home keeps
// everything (it only holds what you are watching or about to watch); the series' episode rows and the player's
// next-episode card hide it.
import type { Item, Profile } from "@yomiwatch/sdk/api/types";

/** The profile's "hide spoilers" setting (the server sends it; newer than the SDK's Profile type). */
export function hidesSpoilers(p: Profile | null | undefined): boolean {
  return (p as (Profile & { hideSpoilers?: boolean }) | null | undefined)?.hideSpoilers === true;
}

/** With the setting on: an episode not watched and not started keeps its still to itself. */
export function spoilerHidden(item: Item, hide: boolean): boolean {
  if (!hide || item.kind !== "episode") return false;
  const p = item.progress;
  return !p || (!p.watched && p.positionS <= 0);
}

/** The episode's still, or "" when it is a spoiler. */
export function safeStillPath(item: Item, hide: boolean): string {
  return spoilerHidden(item, hide) ? "" : item.images.still;
}
