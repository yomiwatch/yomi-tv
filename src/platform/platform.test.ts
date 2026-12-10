import { afterEach, describe, expect, it, vi } from "vitest";
import { captureAllKeys, captureKeys, detectPlatform, onKey, watchKeys } from "./index";
import { storage } from "@yomiwatch/sdk/storage";
import { createTizen, TIZEN_KEYS, type TizenGlobals } from "./tizen";

const TITAN_UA =
  "Mozilla/5.0 (Linux; Andr0id 9; TitanOS/3.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 Safari/537.36 Philips, OLED760";
const TITAN_NO_BRAND = "Mozilla/5.0 (Linux) Chrome/112.0.0.0 TitanOS/3.0";
const TIZEN_UA =
  "Mozilla/5.0 (SMART-TV; LINUX; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) 94.0.4606.31/7.0 TV Safari/537.36";
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const ev = (init: { key?: string; keyCode?: number }) =>
  ({ key: init.key ?? "", keyCode: init.keyCode ?? 0 }) as KeyboardEvent;

describe("detectPlatform", () => {
  it("detects Titan OS and desktop", () => {
    expect(detectPlatform(TITAN_UA).name).toBe("titan");
    expect(detectPlatform(TIZEN_UA).name).toBe("tizen");
    expect(detectPlatform(DESKTOP_UA).name).toBe("desktop");
  });

  it("names the device", () => {
    expect(detectPlatform(TITAN_UA).deviceName()).toBe("Philips TV");
    expect(detectPlatform(TITAN_NO_BRAND).deviceName()).toBe("TV");
    expect(detectPlatform(DESKTOP_UA).deviceName()).toBe("Browser");
  });
});

describe("titan mapKey", () => {
  const p = detectPlatform(TITAN_UA);
  it.each([
    [8, "back"],
    [461, "back"],
    [403, "red"],
    [404, "green"],
    [405, "yellow"],
    [406, "blue"],
    [37, "left"],
    [38, "up"],
    [39, "right"],
    [40, "down"],
    [13, "ok"],
    [179, "playPause"],
    [415, "play"],
    [19, "pause"],
    [413, "stop"],
    [417, "fastForward"],
    [412, "rewind"],
    [457, "info"],
    [48, "digit0"],
    [57, "digit9"],
  ])("keyCode %i -> %s", (keyCode, key) => {
    expect(p.mapKey(ev({ keyCode }))).toBe(key);
  });

  it.each([
    ["MediaPlayPause", "playPause"],
    ["MediaStop", "stop"],
    ["MediaFastForward", "fastForward"],
    ["MediaRewind", "rewind"],
  ])("maps %s by key name", (key, expected) => {
    expect(p.mapKey(ev({ key }))).toBe(expected);
  });

  it("returns null for unknown keys", () => {
    expect(p.mapKey(ev({ keyCode: 65 }))).toBeNull();
  });
});

describe("tizen", () => {
  const fake = () => {
    const g = {
      registerKeyBatch: vi.fn(),
      exit: vi.fn(),
      setScreenSaver: vi.fn(),
    };
    const globals: TizenGlobals = {
      tizen: {
        tvinputdevice: { registerKeyBatch: g.registerKeyBatch },
        application: { getCurrentApplication: () => ({ exit: g.exit }) },
      },
      webapis: { appcommon: { setScreenSaver: g.setScreenSaver, AppCommonScreenSaverState: { SCREEN_SAVER_OFF: 0, SCREEN_SAVER_ON: 1 } } },
    };
    return { g, p: createTizen(globals) };
  };

  it.each([
    [10009, "back"],
    [13, "ok"],
    [37, "left"],
    [10252, "playPause"],
    [415, "play"],
    [19, "pause"],
    [413, "stop"],
    [417, "fastForward"],
    [412, "rewind"],
    [457, "info"],
    [403, "red"],
    [53, "digit5"],
  ])("keyCode %i -> %s", (keyCode, key) => {
    expect(fake().p.mapKey(ev({ keyCode }))).toBe(key);
  });

  it("does not map Backspace (8) as back: Return is 10009 on Tizen", () => {
    expect(fake().p.mapKey(ev({ keyCode: 8 }))).toBeNull();
  });

  it("registers the media, color, Info and digit keys, never Exit", () => {
    const { g } = fake();
    expect(g.registerKeyBatch).toHaveBeenCalledWith(TIZEN_KEYS);
    expect(TIZEN_KEYS).toContain("MediaStop");
    expect(TIZEN_KEYS).not.toContain("Exit");
  });

  it("exits through the Tizen application API", () => {
    const { g, p } = fake();
    p.exit();
    expect(g.exit).toHaveBeenCalledOnce();
  });

  it("turns the screensaver off while awake and on again after", () => {
    const { g, p } = fake();
    p.keepAwake(true);
    expect(g.setScreenSaver).toHaveBeenLastCalledWith(0, undefined, expect.any(Function));
    p.keepAwake(false);
    expect(g.setScreenSaver).toHaveBeenLastCalledWith(1, undefined, expect.any(Function));
  });

  it("works without the Tizen APIs (a browser that only claims Tizen)", () => {
    const p = createTizen({});
    expect(() => p.keepAwake(true)).not.toThrow();
    expect(p.mapKey(ev({ keyCode: 10009 }))).toBe("back");
  });
});

describe("desktop mapKey", () => {
  const p = detectPlatform(DESKTOP_UA);
  it.each([
    ["ArrowUp", "up"],
    ["ArrowDown", "down"],
    ["ArrowLeft", "left"],
    ["ArrowRight", "right"],
    ["Enter", "ok"],
    ["Backspace", "back"],
    ["Escape", "back"],
    [" ", "playPause"],
    ["i", "info"],
    ["0", "digit0"],
    ["7", "digit7"],
    ["MediaStop", "stop"],
    ["MediaFastForward", "fastForward"],
    ["MediaRewind", "rewind"],
  ])("%s -> %s", (key, expected) => {
    expect(p.mapKey(ev({ key }))).toBe(expected);
  });

  it("returns null for other keys", () => {
    expect(p.mapKey(ev({ key: "a" }))).toBeNull();
    expect(p.mapKey(ev({ key: "F5" }))).toBeNull();
  });
});

describe("exit", () => {
  afterEach(() => vi.restoreAllMocks());

  it("titan closes the window, desktop does nothing", () => {
    const close = vi.spyOn(window, "close").mockImplementation(() => {});
    detectPlatform(DESKTOP_UA).exit();
    expect(close).not.toHaveBeenCalled();
    detectPlatform(TITAN_UA).exit();
    expect(close).toHaveBeenCalledOnce();
  });
});

describe("storage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("round-trips with a yomi. prefix", () => {
    expect(storage.get("a")).toBeNull();
    storage.set("a", "1");
    expect(storage.get("a")).toBe("1");
    expect(localStorage.getItem("yomi.a")).toBe("1");
    storage.remove("a");
    expect(storage.get("a")).toBeNull();
  });

  it("survives a throwing localStorage", () => {
    for (const m of ["getItem", "setItem", "removeItem"] as const) {
      vi.spyOn(Storage.prototype, m).mockImplementation(() => {
        throw new Error("denied");
      });
    }
    expect(storage.get("a")).toBeNull();
    expect(() => storage.set("a", "1")).not.toThrow();
    expect(() => storage.remove("a")).not.toThrow();
  });
});

describe("onKey", () => {
  it("handles mapped keys with preventDefault only, and unsubscribes", () => {
    const handler = vi.fn();
    const off = onKey(handler);
    const mapped = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    window.dispatchEvent(mapped);
    expect(handler).toHaveBeenCalledWith("ok", mapped);
    expect(mapped.defaultPrevented).toBe(true);

    const unmapped = new KeyboardEvent("keydown", { key: "a", cancelable: true });
    window.dispatchEvent(unmapped);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(unmapped.defaultPrevented).toBe(false);

    off();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(handler).toHaveBeenCalledTimes(1);
  });
});

describe("captureKeys", () => {
  it("takes mapped keys before onKey handlers, and releases them when stopped", () => {
    const screen = vi.fn();
    const offScreen = onKey(screen);
    const dialog = vi.fn();
    const stop = captureKeys(dialog);
    const ev = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    window.dispatchEvent(ev);
    expect(dialog).toHaveBeenCalledTimes(2);
    expect(dialog).toHaveBeenLastCalledWith("back", expect.any(KeyboardEvent));
    expect(ev.defaultPrevented).toBe(true);
    expect(screen).not.toHaveBeenCalled();

    stop();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(dialog).toHaveBeenCalledTimes(2);
    expect(screen).toHaveBeenCalledTimes(1);
    offScreen();
  });
});

describe("key owners (captureKeys, captureAllKeys)", () => {
  it("the newest owner gets the key first, also when an older owner wants it", () => {
    const older = vi.fn();
    const stopOlder = captureKeys(older);
    const newer = vi.fn();
    const stopNewer = captureKeys(newer);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(newer).toHaveBeenCalledTimes(1);
    expect(older).not.toHaveBeenCalled();
    stopNewer();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(older).toHaveBeenCalledTimes(1);
    stopOlder();
  });

  it("captureAllKeys takes every keydown, mapped or not, before older owners and onKey", () => {
    const dialog = vi.fn();
    const stopDialog = captureKeys(dialog);
    const below = vi.fn();
    const offBelow = onKey(below);
    const raw = vi.fn();
    window.addEventListener("keydown", raw);
    const all = vi.fn();
    const stopAll = captureAllKeys(all);
    const unmapped = new KeyboardEvent("keydown", { key: "F13", cancelable: true });
    window.dispatchEvent(unmapped);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(all).toHaveBeenCalledTimes(2);
    expect(all).toHaveBeenCalledWith(unmapped);
    expect(unmapped.defaultPrevented).toBe(true);
    expect(dialog).not.toHaveBeenCalled();
    expect(below).not.toHaveBeenCalled();
    expect(raw).not.toHaveBeenCalled();
    stopAll();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(dialog).toHaveBeenCalledTimes(1);
    stopDialog();
    window.removeEventListener("keydown", raw);
    offBelow();
  });

  it("a captureAllKeys handler returning false leaves the key to the owners below", () => {
    const dialog = vi.fn();
    const stopDialog = captureKeys(dialog);
    const stopAll = captureAllKeys((e) => e.key !== "Enter");
    const ev = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    window.dispatchEvent(ev);
    expect(dialog).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(dialog).toHaveBeenCalledTimes(1);
    stopAll();
    stopDialog();
  });

  it("an unmapped key passes a captureKeys owner untouched", () => {
    const dialog = vi.fn();
    const stop = captureKeys(dialog);
    const raw = vi.fn();
    window.addEventListener("keydown", raw);
    const ev = new KeyboardEvent("keydown", { key: "F13", cancelable: true });
    window.dispatchEvent(ev);
    expect(dialog).not.toHaveBeenCalled();
    expect(raw).toHaveBeenCalledTimes(1);
    expect(ev.defaultPrevented).toBe(false);
    stop();
    window.removeEventListener("keydown", raw);
  });
});

describe("watchKeys", () => {
  it("sees every keydown, also one an owner takes, without stopping it", () => {
    const all = vi.fn();
    const stopAll = captureAllKeys(all);
    const seen = vi.fn();
    const off = watchKeys(seen);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "F13" }));
    expect(seen).toHaveBeenCalledTimes(1);
    expect(all).toHaveBeenCalledTimes(1);
    off();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "F13" }));
    expect(seen).toHaveBeenCalledTimes(1);
    stopAll();
  });
});
