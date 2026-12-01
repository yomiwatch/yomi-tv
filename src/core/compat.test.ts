import { describe, expect, it } from "vitest";
import { MIN_SERVER_API_LEVEL, serverTooOld } from "./compat";

describe("serverTooOld", () => {
  const base = { name: "n", version: "1", profiles: [] };
  it("treats a missing apiLevel as 1", () => {
    expect(MIN_SERVER_API_LEVEL).toBe(1);
    expect(serverTooOld(base)).toBe(false);
  });
  it("is true below the minimum", () => {
    expect(serverTooOld({ ...base, apiLevel: 0 })).toBe(true);
  });
  it("is false at or above the minimum", () => {
    expect(serverTooOld({ ...base, apiLevel: 1 })).toBe(false);
    expect(serverTooOld({ ...base, apiLevel: 7 })).toBe(false);
  });
});
