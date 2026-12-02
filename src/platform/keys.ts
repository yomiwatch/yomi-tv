import type { KeyValueStore } from "@yomiwatch/sdk/storage";

export type Digit = "digit0" | "digit1" | "digit2" | "digit3" | "digit4" | "digit5" | "digit6" | "digit7" | "digit8" | "digit9";

export type Key =
  | "up"
  | "down"
  | "left"
  | "right"
  | "ok"
  | "back"
  | "playPause"
  | "play"
  | "pause"
  | "stop"
  | "fastForward"
  | "rewind"
  | "info"
  | "red"
  | "green"
  | "yellow"
  | "blue"
  | Digit;

export interface Platform {
  name: "titan" | "tizen" | "desktop";
  mapKey(e: KeyboardEvent): Key | null;
  exit(): void;
  /** Keep the TV's screensaver off while video plays (true), allow it again (false). A no-op where the TV handles this itself. */
  keepAwake(on: boolean): void;
  deviceName(): string;
  storage: KeyValueStore;
}

export function digitKey(n: number): Digit {
  return `digit${n}` as Digit;
}

/** Media keys by `KeyboardEvent.key` name, the same on every platform that reports them. */
export const MEDIA_KEY_NAMES: Record<string, Key> = {
  MediaPlayPause: "playPause",
  MediaPlay: "play",
  MediaPause: "pause",
  MediaStop: "stop",
  MediaFastForward: "fastForward",
  MediaRewind: "rewind",
};
