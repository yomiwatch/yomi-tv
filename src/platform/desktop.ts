import { digitKey, MEDIA_KEY_NAMES, type Key, type Platform } from "./keys";
import { storage } from "@yomiwatch/sdk/storage";

const KEYS: Record<string, Key> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Enter: "ok",
  Backspace: "back",
  Escape: "back",
  " ": "playPause",
  i: "info",
};

export function createDesktop(): Platform {
  return {
    name: "desktop",
    mapKey(e) {
      if (/^[0-9]$/.test(e.key)) return digitKey(Number(e.key));
      return KEYS[e.key] ?? MEDIA_KEY_NAMES[e.key] ?? null;
    },
    exit() {},
    keepAwake() {},
    deviceName: () => "Browser",
    storage,
  };
}
