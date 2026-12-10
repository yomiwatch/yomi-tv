import { describe, expect, it, vi } from "vitest";
import { createAwake } from "./awake";

describe("awake", () => {
  it("playback on keeps the TV awake", () => {
    const keepAwake = vi.fn();
    const a = createAwake({ keepAwake });
    a.hold("playback", true);
    expect(keepAwake).toHaveBeenCalledOnce();
    expect(keepAwake).toHaveBeenCalledWith(true);
  });

  it("stays awake while the screensaver is held, even when playback ends", () => {
    const keepAwake = vi.fn();
    const a = createAwake({ keepAwake });
    a.hold("screensaver", true);
    a.hold("playback", true);
    a.hold("playback", false);
    expect(keepAwake).toHaveBeenCalledTimes(1);
    expect(keepAwake).not.toHaveBeenCalledWith(false);
  });

  it("releases once when both are off, and only on a change", () => {
    const keepAwake = vi.fn();
    const a = createAwake({ keepAwake });
    a.hold("playback", true);
    a.hold("screensaver", true);
    a.hold("playback", false);
    a.hold("screensaver", false);
    a.hold("screensaver", false);
    expect(keepAwake.mock.calls).toEqual([[true], [false]]);
  });

  it("playing() follows playback only", () => {
    const a = createAwake({ keepAwake: vi.fn() });
    expect(a.playing()).toBe(false);
    a.hold("screensaver", true);
    expect(a.playing()).toBe(false);
    a.hold("playback", true);
    expect(a.playing()).toBe(true);
    a.hold("playback", false);
    expect(a.playing()).toBe(false);
  });
});
