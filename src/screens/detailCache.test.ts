import { describe, expect, it } from "vitest";
import { detailCache, sameData } from "./detailCache";

function fakeApp() {
  const mem = new Map<string, unknown>();
  return {
    memory: <T,>(key: string) => ({ get: () => mem.get(key) as T | undefined, set: (v: T) => void mem.set(key, v) }),
  };
}

describe("detailCache", () => {
  it("keeps values across instances of the same app memory", () => {
    const app = fakeApp();
    detailCache(app).set("page:1", { a: 1 });
    expect(detailCache(app).get("page:1")).toEqual({ a: 1 });
    expect(detailCache(fakeApp()).get("page:1")).toBeUndefined();
  });

  it("drops the least recently used beyond its size", () => {
    const c = detailCache(fakeApp(), 2);
    c.set("a", 1);
    c.set("b", 2);
    expect(c.get("a")).toBe(1); // a is now the most recent
    c.set("c", 3);
    expect(c.get("b")).toBeUndefined();
    expect(c.get("a")).toBe(1);
    expect(c.get("c")).toBe(3);
  });

  it("sameData compares by content", () => {
    expect(sameData({ a: [1, 2] }, { a: [1, 2] })).toBe(true);
    expect(sameData({ a: [1, 2] }, { a: [1, 3] })).toBe(false);
  });
});
