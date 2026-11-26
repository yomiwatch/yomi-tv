import { describe, expect, it } from "vitest";
import type { KeyValueStore } from "../storage";
import { BANDWIDTH_KEY, countsAsSample, createThroughput, rememberBandwidth, rememberedBandwidth } from "./throughput";

function memStore(init: Record<string, string> = {}): KeyValueStore {
  const data = new Map(Object.entries(init));
  return {
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
}

describe("throughput", () => {
  it("is unknown until three fragments", () => {
    const t = createThroughput();
    t.sample(500_000, 1000);
    t.sample(500_000, 1000);
    expect(t.kbps()).toBeNull();
    t.sample(500_000, 1000);
    expect(t.kbps()).toBe(4000);
  });

  it("averages bits over time of the last five", () => {
    const t = createThroughput();
    for (let i = 0; i < 5; i++) t.sample(1_000_000, 1000);
    expect(t.kbps()).toBe(8000);
    t.sample(1_000_000, 4000);
    // The oldest (1 MB in 1 s) dropped: 5 MB in 8 s.
    expect(t.kbps()).toBe(Math.round((5_000_000 * 8) / 8000));
  });

  it("remembers for thirty minutes", () => {
    const store = memStore();
    const t = 1_000_000_000;
    rememberBandwidth(store, 3000, t);
    expect(rememberedBandwidth(store, t + 29 * 60_000)).toBe(3000);
    expect(rememberedBandwidth(store, t + 31 * 60_000)).toBeNull();
    expect(rememberedBandwidth(memStore({ [BANDWIDTH_KEY]: "x" }), t)).toBeNull();
    expect(rememberedBandwidth(memStore(), t)).toBeNull();
  });
});

describe("countsAsSample", () => {
  it("takes a media fragment that took real download time", () => {
    expect(countsAsSample(0, 250)).toBe(true);
    expect(countsAsSample(7, 20)).toBe(true);
  });

  it("skips fragments under 20 ms (served from a cache)", () => {
    expect(countsAsSample(3, 19)).toBe(false);
    expect(countsAsSample(3, 0)).toBe(false);
  });

  it("skips the init segment", () => {
    expect(countsAsSample("initSegment", 500)).toBe(false);
  });
});
