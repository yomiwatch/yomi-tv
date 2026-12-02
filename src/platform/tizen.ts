import { digitKey, MEDIA_KEY_NAMES, type Key, type Platform } from "./keys";
import { storage } from "@yomiwatch/sdk/storage";

// Samsung Tizen TV. Arrows, OK and Return always reach the app; the media, color, Info and digit keys only
// after tizen.tvinputdevice registration (names from the Tizen TV key list). Exit is never registered: the TV
// closes the app with it. NOTE: unconfirmed until tested on a real Samsung TV.
const CODES: Record<number, Key> = {
  10009: "back", // Return
  13: "ok",
  37: "left",
  38: "up",
  39: "right",
  40: "down",
  10252: "playPause",
  415: "play",
  19: "pause",
  413: "stop",
  417: "fastForward",
  412: "rewind",
  457: "info",
  403: "red",
  404: "green",
  405: "yellow",
  406: "blue",
};

export const TIZEN_KEYS = [
  "MediaPlayPause",
  "MediaPlay",
  "MediaPause",
  "MediaStop",
  "MediaFastForward",
  "MediaRewind",
  "Info",
  "ColorF0Red",
  "ColorF1Green",
  "ColorF2Yellow",
  "ColorF3Blue",
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
];

/** The parts of the Tizen and Samsung product APIs the app uses; absent outside a packaged Tizen app. */
export interface TizenGlobals {
  tizen?: {
    tvinputdevice?: { registerKeyBatch?(keys: string[]): void; registerKey?(key: string): void };
    application?: { getCurrentApplication(): { exit(): void } };
  };
  webapis?: {
    appcommon?: {
      setScreenSaver(state: number, ok?: () => void, err?: (e: unknown) => void): void;
      AppCommonScreenSaverState: { SCREEN_SAVER_OFF: number; SCREEN_SAVER_ON: number };
    };
  };
}

function registerKeys(g: TizenGlobals): void {
  const input = g.tizen?.tvinputdevice;
  if (!input) return;
  try {
    if (input.registerKeyBatch) {
      input.registerKeyBatch(TIZEN_KEYS);
      return;
    }
  } catch (e) {
    console.warn("registerKeyBatch failed, registering one by one", e);
  }
  for (const k of TIZEN_KEYS) {
    try {
      input.registerKey?.(k);
    } catch {
      /* a key this model lacks */
    }
  }
}

export function createTizen(g: TizenGlobals = globalThis as TizenGlobals): Platform {
  registerKeys(g);
  return {
    name: "tizen",
    mapKey(e) {
      const named = MEDIA_KEY_NAMES[e.key];
      if (named) return named;
      const code = e.keyCode;
      if (code >= 48 && code <= 57) return digitKey(code - 48);
      return CODES[code] ?? null;
    },
    exit() {
      try {
        g.tizen?.application?.getCurrentApplication().exit();
      } catch (e) {
        console.warn("tizen exit failed", e);
        window.close();
      }
    },
    keepAwake(on) {
      const common = g.webapis?.appcommon;
      if (!common) return;
      const s = common.AppCommonScreenSaverState;
      try {
        common.setScreenSaver(on ? s.SCREEN_SAVER_OFF : s.SCREEN_SAVER_ON, undefined, (e) => console.warn("setScreenSaver", e));
      } catch (e) {
        console.warn("setScreenSaver", e);
      }
    },
    deviceName: () => "Samsung TV",
    storage,
  };
}
