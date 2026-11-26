import type { Item, Progress } from "./types";

/** Whole minutes left, rounded up; never negative. */
export function minutesLeft(p: Progress): number {
  return Math.max(0, Math.ceil((p.durationS - p.positionS) / 60));
}

/** Title shown for an item: the series title for an episode, else its own title. */
export function displayTitle(item: Item): string {
  return item.kind === "episode" ? item.seriesTitle || item.title : item.title;
}

/** Backdrop path; an episode without one falls back to its still. */
export function backdropPath(item: Item): string {
  return item.images.backdrop || (item.kind === "episode" ? item.images.still : "");
}

/** Playable position: a saved, unfinished position, else 0. */
export function resumeAt(p: Progress | undefined): number {
  return p && !p.watched && p.positionS > 0 ? p.positionS : 0;
}
