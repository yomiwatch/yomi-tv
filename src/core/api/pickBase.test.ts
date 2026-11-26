import { describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "./errors";
import { LAN_TIMEOUT_MS, pickBase, serverCandidates } from "./pickBase";

const PUBLIC = "https://abc.s.yomi.watch:8098";
const LAN = "https://lan.abc.s.yomi.watch:8098";

describe("pickBase", () => {
  it("uses the first base that answers", async () => {
    const timeouts: number[] = [];
    const probe = vi.fn(async (_b: string, ms: number) => (timeouts.push(ms), "ok"));
    expect(await pickBase([LAN, PUBLIC], probe)).toEqual({ base: LAN, value: "ok" });
    expect(timeouts).toEqual([LAN_TIMEOUT_MS]);
    expect(LAN_TIMEOUT_MS).toBe(3000);
  });

  it("moves on only after a network error", async () => {
    const err = new ApiError(401, "unauthorized");
    const probe = vi.fn(async () => {
      throw err;
    });
    await expect(pickBase([LAN, PUBLIC], probe)).rejects.toBe(err);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("moves on to the public URL after a network error on the LAN", async () => {
    const probe = vi.fn(async (b: string) => {
      if (b === LAN) throw new NetworkError();
      return 7;
    });
    expect(await pickBase([LAN, PUBLIC], probe)).toEqual({ base: PUBLIC, value: 7 });
  });

  it("throws the last network error when none answer", async () => {
    const timeouts: number[] = [];
    const last = new NetworkError("last");
    const probe = vi.fn(async (b: string, ms: number) => {
      timeouts.push(ms);
      throw b === LAN ? new NetworkError("first") : last;
    });
    await expect(pickBase([LAN, PUBLIC], probe)).rejects.toBe(last);
    expect(timeouts).toEqual([3000, 15000]);
  });
});

describe("serverCandidates", () => {
  it("puts the stored LAN URL first", () => {
    expect(serverCandidates(PUBLIC, LAN)).toEqual([LAN, PUBLIC]);
  });
  it("derives the LAN name for a yomi.watch host", () => {
    expect(serverCandidates(PUBLIC)).toEqual([LAN, PUBLIC]);
    expect(serverCandidates(PUBLIC, "")).toEqual([LAN, PUBLIC]);
  });
  it("leaves custom URLs and port-less URLs alone", () => {
    expect(serverCandidates("https://media.example")).toEqual(["https://media.example"]);
    expect(serverCandidates("https://abc.s.yomi.watch")).toEqual(["https://abc.s.yomi.watch"]);
    expect(serverCandidates("http://192.168.1.5:8098")).toEqual(["http://192.168.1.5:8098"]);
  });
  it("does not repeat a LAN URL equal to the public one", () => {
    expect(serverCandidates(PUBLIC, PUBLIC)).toEqual([PUBLIC]);
  });
});
