import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE_MS, watchIdle } from "./idle";

const press = (key = "ArrowDown") => window.dispatchEvent(new KeyboardEvent("keydown", { key }));

let stops: (() => void)[] = [];
function start(enabled: () => boolean = () => true) {
  const onIdle = vi.fn();
  const stop = createRoot(() => watchIdle({ ms: IDLE_MS, enabled, onIdle }));
  stops.push(stop);
  return { onIdle, stop };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  stops.forEach((s) => s());
  stops = [];
  vi.useRealTimers();
});

describe("watchIdle", () => {
  it("fires after 120 s without a key, once", () => {
    expect(IDLE_MS).toBe(120_000);
    const { onIdle } = start();
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * IDLE_MS);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("a key at 119 s postpones it by a full period; also an unmapped key", () => {
    const { onIdle } = start();
    vi.advanceTimersByTime(119_000);
    press();
    vi.advanceTimersByTime(IDLE_MS - 1);
    press("F13");
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("never fires while disabled, also after keys", () => {
    const { onIdle } = start(() => false);
    vi.advanceTimersByTime(IDLE_MS);
    press();
    vi.advanceTimersByTime(3 * IDLE_MS);
    expect(onIdle).not.toHaveBeenCalled();
  });

  it("enabled again: a full 120 s from then", () => {
    const [on, setOn] = createSignal(true);
    const { onIdle } = start(on);
    vi.advanceTimersByTime(100_000);
    setOn(false);
    vi.advanceTimersByTime(60_000);
    expect(onIdle).not.toHaveBeenCalled();
    setOn(true);
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it("stop: no timer and no key listener left", () => {
    const { onIdle, stop } = start();
    stop();
    vi.advanceTimersByTime(3 * IDLE_MS);
    press();
    vi.advanceTimersByTime(3 * IDLE_MS);
    expect(onIdle).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
