import { digitKey, MEDIA_KEY_NAMES, type Key, type Platform } from "./keys";
import { storage } from "@yomiwatch/sdk/storage";

// NOTE: arrows, OK and media keys (keyCodes below) are unconfirmed until the DevView round on a real TV.
const CODES: Record<number, Key> = {
  8: "back", // Philips
  461: "back", // JVC (webOS-style code)
  13: "ok",
  37: "left",
  38: "up",
  39: "right",
  40: "down",
  19: "pause",
  179: "playPause",
  415: "play",
  413: "stop",
  417: "fastForward",
  412: "rewind",
  457: "info",
  403: "red",
  404: "green",
  405: "yellow",
  406: "blue",
};

export function createTitan(userAgent: string): Platform {
  return {
    name: "titan",
    mapKey(e) {
      const named = MEDIA_KEY_NAMES[e.key];
      if (named) return named;
      const code = e.keyCode;
      if (code >= 48 && code <= 57) return digitKey(code - 48);
      return CODES[code] ?? null;
    },
    exit() {
      window.close();
    },
    keepAwake() {},
    deviceName: () => (userAgent.includes("Philips") ? "Philips TV" : "TV"),
    storage,
  };
}
