// Title time vs. media time. A playback session streams the title from
// `sessionStart` (title seconds); inside the stream, the engine counts media
// time, which begins at `mediaStart` (the first fragment's start).

/** Seconds kept clear of the playlist end: closer than this, the part is not made yet. */
const END_MARGIN_S = 2;

/** The title position for a media time in the session. */
export function titleTime(sessionStart: number, mediaTime: number, mediaStart: number): number {
  return sessionStart + mediaTime - mediaStart;
}

export type SeekPlan = { kind: "inSession"; mediaTime: number } | { kind: "restart"; startSeconds: number };

/**
 * How to get to `target` (title seconds): inside the session when that part is
 * already made, else with a new session from `target`.
 */
export function seekPlan(
  target: number,
  s: { sessionStart: number; mediaStart: number; playlistEnd: number },
): SeekPlan {
  const madeUntil = s.sessionStart + (s.playlistEnd - s.mediaStart) - END_MARGIN_S;
  if (target >= s.sessionStart && target <= madeUntil) {
    return { kind: "inSession", mediaTime: s.mediaStart + (target - s.sessionStart) };
  }
  return { kind: "restart", startSeconds: target };
}

/** Seconds per seek step for a key held `heldMs`: 10 s in the first second, 30 s up to 3 s, then 60 s. */
export function seekStep(heldMs: number): number {
  if (heldMs < 1000) return 10;
  if (heldMs < 3000) return 30;
  return 60;
}
