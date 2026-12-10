// One keep-awake for the TV's own screensaver: the player ("playback") and our screensaver both
// need it off, so the platform call follows the union of the reasons instead of the last caller.
import { createSignal } from "solid-js";
import { platform, type Platform } from "../platform";

export type AwakeReason = "playback" | "screensaver";

export interface Awake {
  hold(reason: AwakeReason, on: boolean): void;
  /** True while "playback" is held (reactive). */
  playing(): boolean;
}

export function createAwake(target: Pick<Platform, "keepAwake">): Awake {
  const held = new Set<AwakeReason>();
  const [playing, setPlaying] = createSignal(false);
  return {
    hold(reason, on) {
      const was = held.size > 0;
      if (on) held.add(reason);
      else held.delete(reason);
      setPlaying(held.has("playback"));
      const now = held.size > 0;
      if (now !== was) target.keepAwake(now);
    },
    playing,
  };
}

export const awake: Awake = createAwake(platform);
