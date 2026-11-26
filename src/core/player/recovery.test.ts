import { describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../api/errors";
import { createRecovery, MAX_STALL_RESTARTS } from "./recovery";

const noHeavier = () => new ApiError(409, "no_heavier_step");

describe("recovery: fatal errors", () => {
  it("reports and restarts on the first three fatals, gives up on the fourth start", async () => {
    const report = vi.fn().mockResolvedValue(undefined);
    const r = createRecovery({ report });
    let plays = 1; // the first start
    expect(r.attempts()).toBe(1);

    for (let i = 1; i <= 3; i++) {
      expect(await r.onFatal("video")).toBe("restart");
      expect(report).toHaveBeenCalledTimes(i);
      expect(report).toHaveBeenLastCalledWith("video");
      plays++;
      expect(r.attempts()).toBe(plays);
    }

    expect(await r.onFatal("video")).toBe("giveUp");
    expect(plays).toBe(4);
    expect(report).toHaveBeenCalledTimes(3);
  });

  it("honours a custom maxAttempts", async () => {
    const r = createRecovery({ report: vi.fn().mockResolvedValue(undefined) }, 2);
    expect(await r.onFatal()).toBe("restart");
    expect(await r.onFatal()).toBe("giveUp");
  });

  it("retries the report once without a stage on 409 no_heavier_step", async () => {
    const report = vi.fn().mockRejectedValueOnce(noHeavier()).mockResolvedValueOnce(undefined);
    const r = createRecovery({ report });
    expect(await r.onFatal("audio")).toBe("restart");
    expect(report.mock.calls.map((c) => c[0])).toEqual(["audio", undefined]);
  });

  it("gives up when the stageless retry also has no heavier step", async () => {
    const report = vi.fn().mockRejectedValue(noHeavier());
    const r = createRecovery({ report });
    expect(await r.onFatal("audio")).toBe("giveUp");
    expect(report).toHaveBeenCalledTimes(2);
  });

  it("gives up right away on 409 without a stage", async () => {
    const report = vi.fn().mockRejectedValue(noHeavier());
    const r = createRecovery({ report });
    expect(await r.onFatal()).toBe("giveUp");
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(undefined);
  });

  it("still restarts when the report fails for another reason", async () => {
    const report = vi.fn().mockRejectedValue(new NetworkError());
    const r = createRecovery({ report });
    expect(await r.onFatal("video")).toBe("restart");
    expect(r.attempts()).toBe(2);
  });
});

describe("recovery: stalls", () => {
  it("treats 3 stalls within 60 s as a failure", () => {
    const r = createRecovery({ report: vi.fn() });
    expect(r.onStall(0)).toBe(false);
    expect(r.onStall(30_000)).toBe(false);
    expect(r.onStall(60_000)).toBe(true);
  });

  it("does not count 3 stalls spread over 61 s", () => {
    const r = createRecovery({ report: vi.fn() });
    expect(r.onStall(0)).toBe(false);
    expect(r.onStall(30_500)).toBe(false);
    expect(r.onStall(61_000)).toBe(false);
  });

  it("starts counting afresh after a stall failure", () => {
    const r = createRecovery({ report: vi.fn() });
    r.onStall(0);
    r.onStall(1000);
    expect(r.onStall(2000)).toBe(true);
    expect(r.onStall(3000)).toBe(false);
  });

  it("restarts on a stall failure without reporting or counting a play attempt", () => {
    const report = vi.fn().mockResolvedValue(undefined);
    const r = createRecovery({ report });
    for (let i = 0; i < MAX_STALL_RESTARTS; i++) expect(r.onStallFailure()).toBe("restart");
    expect(report).not.toHaveBeenCalled();
    expect(r.attempts()).toBe(1);
  });

  it("gives up after MAX_STALL_RESTARTS stall restarts per title start", async () => {
    const report = vi.fn().mockResolvedValue(undefined);
    const r = createRecovery({ report });
    for (let i = 0; i < MAX_STALL_RESTARTS; i++) r.onStallFailure();
    expect(r.onStallFailure()).toBe("giveUp");
    expect(report).not.toHaveBeenCalled();
    // Real media fatals still have their own budget.
    expect(await r.onFatal("video")).toBe("restart");
  });

  it("forgets stalls after a restart", async () => {
    const r = createRecovery({ report: vi.fn().mockResolvedValue(undefined) });
    r.onStall(0);
    r.onStall(1000);
    await r.onFatal();
    expect(r.onStall(2000)).toBe(false);
  });
});
