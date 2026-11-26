import type { KeyValueStore } from "../core/storage";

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
  | "info"
  | "red"
  | "green"
  | "yellow"
  | "blue"
  | Digit;

export interface Platform {
  name: "titan" | "desktop";
  mapKey(e: KeyboardEvent): Key | null;
  exit(): void;
  deviceName(): string;
  storage: KeyValueStore;
}

export function digitKey(n: number): Digit {
  return `digit${n}` as Digit;
}
