import { afterEach, describe, expect, it, vi } from "vitest";
import { captureKeys, detectPlatform, onKey } from "./index";
import { storage } from "../core/storage";

const TITAN_UA =
  "Mozilla/5.0 (Linux; Andr0id 9; TitanOS/3.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 Safari/537.36 Philips, OLED760";
const TITAN_NO_BRAND = "Mozilla/5.0 (Linux) Chrome/112.0.0.0 TitanOS/3.0";
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const ev = (init: { key?: string; keyCode?: number }) =>
  ({ key: init.key ?? "", keyCode: init.keyCode ?? 0 }) as KeyboardEvent;

describe("detectPlatform", () => {
  it("detects Titan OS and desktop", () => {
    expect(detectPlatform(TITAN_UA).name).toBe("titan");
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
    [457, "info"],
    [48, "digit0"],
    [57, "digit9"],
  ])("keyCode %i -> %s", (keyCode, key) => {
    expect(p.mapKey(ev({ keyCode }))).toBe(key);
  });

  it("maps MediaPlayPause by key name", () => {
    expect(p.mapKey(ev({ key: "MediaPlayPause" }))).toBe("playPause");
  });

  it("returns null for unknown keys", () => {
    expect(p.mapKey(ev({ keyCode: 65 }))).toBeNull();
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
    expect(dialog).toHaveBeenLastCalledWith("back");
    expect(ev.defaultPrevented).toBe(true);
    expect(screen).not.toHaveBeenCalled();

    stop();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(dialog).toHaveBeenCalledTimes(2);
    expect(screen).toHaveBeenCalledTimes(1);
    offScreen();
  });
});
