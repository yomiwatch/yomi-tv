import { describe, expect, it } from "vitest";
import type { KeyValueStore } from "@yomiwatch/sdk/storage";
import { applyMotion, parseMotion } from "./motion";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
}

describe("parseMotion", () => {
  it("takes the query value and asks to persist it", () => {
    expect(parseMotion("?motion=0.5", null)).toEqual({ scale: 0.5, persist: "0.5" });
  });
  it("falls back to the stored value, then 1", () => {
    expect(parseMotion("", "1.5")).toEqual({ scale: 1.5, persist: null });
    expect(parseMotion("", null)).toEqual({ scale: 1, persist: null });
  });
  it("accepts 0 (motion off)", () => {
    expect(parseMotion("?motion=0", null).scale).toBe(0);
  });
  it("ignores invalid values", () => {
    for (const bad of ["abc", "-1", "5", ""]) {
      expect(parseMotion(`?motion=${bad}`, "2")).toEqual({ scale: 2, persist: null });
      expect(parseMotion(`?motion=${bad}`, null)).toEqual({ scale: 1, persist: null });
    }
  });
  it("ignores an invalid stored value", () => {
    expect(parseMotion("", "9").scale).toBe(1);
  });
});

describe("applyMotion", () => {
  it("sets the CSS variable and stores the value", () => {
    const store = memoryStore();
    const el = document.createElement("div");
    expect(applyMotion(store, "?motion=1.5", el)).toBe(1.5);
    expect(el.style.getPropertyValue("--motion-scale")).toBe("1.5");
    expect(store.get("motion")).toBe("1.5");
  });
});
