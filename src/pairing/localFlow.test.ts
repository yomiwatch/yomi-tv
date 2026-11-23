import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../api/errors";
import { createLocalFlow, validateAddress } from "./localFlow";

describe("validateAddress", () => {
  it("normalises host case and the trailing slash", () => {
    expect(validateAddress("https://Media.Example.nl/", false)).toBe("https://media.example.nl");
    expect(validateAddress("  https://media.example.nl  ", false)).toBe("https://media.example.nl");
  });
  it("keeps a port", () => {
    expect(validateAddress("https://media.example.nl:8443", false)).toBe("https://media.example.nl:8443");
  });
  it("accepts an IP address", () => {
    expect(validateAddress("https://192.168.1.5:8443", false)).toBe("https://192.168.1.5:8443");
  });
  it("rejects http unless allowed", () => {
    expect(validateAddress("http://x.nl", false)).toBeNull();
    expect(validateAddress("http://x.nl", true)).toBe("http://x.nl");
  });
  it("rejects a host without a dot", () => {
    expect(validateAddress("https://x", false)).toBeNull();
  });
  it("rejects paths, queries, fragments and garbage", () => {
    expect(validateAddress("https://x.nl/path", false)).toBeNull();
    expect(validateAddress("https://x.nl/?a=1", false)).toBeNull();
    expect(validateAddress("https://x.nl?a=1", false)).toBeNull();
    expect(validateAddress("https://x.nl/#a", false)).toBeNull();
    expect(validateAddress("https://", false)).toBeNull();
    expect(validateAddress("", false)).toBeNull();
    expect(validateAddress("x.nl", false)).toBeNull();
    expect(validateAddress("https://u:p@x.nl", false)).toBeNull();
  });
});

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup() {
  const tv = {
    requestCode: vi.fn(async (_n: string) => ({ code: "ABC123", expiresAt: new Date(Date.now() + 600_000).toISOString() })),
    exchange: vi.fn(async (_c: string, _n: string): Promise<{ deviceToken: string }> => {
      throw new ApiError(400, "invalid_pairing_code", "x");
    }),
  };
  const makeTvApi = vi.fn((_url: string) => tv);
  const flow = createLocalFlow({
    makeTvApi,
    deviceName: "Living room",
    setTimer: (fn, ms) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    },
  });
  return { tv, makeTvApi, flow };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("localFlow", () => {
  it("requests a code and waits", async () => {
    const { flow, tv, makeTvApi } = setup();
    expect(flow.state().kind).toBe("idle");
    flow.connect("https://media.example.nl");
    expect(flow.state().kind).toBe("connecting");
    await flush();
    expect(makeTvApi).toHaveBeenCalledWith("https://media.example.nl");
    expect(tv.requestCode).toHaveBeenCalledWith("Living room");
    const s = flow.state();
    expect(s.kind).toBe("waiting");
    if (s.kind === "waiting") expect(s.code).toBe("ABC123");
    flow.stop();
  });

  it("tries the exchange every 7 s and never more than 9 times in 60 s", async () => {
    const { flow, tv } = setup();
    flow.connect("https://media.example.nl");
    await vi.advanceTimersByTimeAsync(6999);
    expect(tv.exchange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(tv.exchange).toHaveBeenCalledTimes(1);
    expect(tv.exchange).toHaveBeenCalledWith("ABC123", "Living room");
    await vi.advanceTimersByTimeAsync(53_000);
    expect(tv.exchange.mock.calls.length).toBeLessThanOrEqual(9);
    expect(tv.exchange.mock.calls.length).toBe(8);
    expect(flow.state().kind).toBe("waiting");
    flow.stop();
  });

  it("pairs on success", async () => {
    const { flow, tv } = setup();
    tv.exchange.mockResolvedValueOnce({ deviceToken: "dev-1" });
    flow.connect("https://media.example.nl");
    await vi.advanceTimersByTimeAsync(7000);
    expect(flow.state()).toEqual({ kind: "paired", serverUrl: "https://media.example.nl", deviceToken: "dev-1" });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(tv.exchange).toHaveBeenCalledTimes(1);
  });

  it("waits 60 s after a 429", async () => {
    const { flow, tv } = setup();
    tv.exchange.mockRejectedValueOnce(new ApiError(429, "rate_limited", "x"));
    flow.connect("https://media.example.nl");
    await vi.advanceTimersByTimeAsync(7000);
    expect(tv.exchange).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(tv.exchange).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(tv.exchange).toHaveBeenCalledTimes(2);
    flow.stop();
  });

  it("requests a new code once the old one has expired", async () => {
    const { flow, tv } = setup();
    tv.requestCode.mockResolvedValueOnce({ code: "OLD111", expiresAt: new Date(Date.now() + 10_000).toISOString() });
    flow.connect("https://media.example.nl");
    await vi.advanceTimersByTimeAsync(7000);
    expect(tv.requestCode).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(7000);
    expect(tv.requestCode).toHaveBeenCalledTimes(2);
    const s = flow.state();
    expect(s.kind === "waiting" && s.code).toBe("ABC123");
    flow.stop();
  });

  it("reports a network error from requestCode", async () => {
    const { flow, tv } = setup();
    tv.requestCode.mockRejectedValueOnce(new NetworkError());
    flow.connect("https://media.example.nl");
    await flush();
    expect(flow.state()).toEqual({ kind: "error", code: "network" });
  });

  it("reports a server error code from requestCode", async () => {
    const { flow, tv } = setup();
    tv.requestCode.mockRejectedValueOnce(new ApiError(500, "internal_error", "x"));
    flow.connect("https://media.example.nl");
    await flush();
    expect(flow.state()).toEqual({ kind: "error", code: "internal_error" });
  });

  it("treats an unreadable expiresAt as 10 minutes", async () => {
    const { flow, tv } = setup();
    tv.requestCode.mockResolvedValueOnce({ code: "ABC123", expiresAt: "garbage" });
    flow.connect("https://media.example.nl");
    await vi.advanceTimersByTimeAsync(7000);
    const s = flow.state();
    expect(s.kind === "waiting" && Number.isFinite(s.expiresAt)).toBe(true);
    expect(tv.requestCode).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(tv.requestCode).toHaveBeenCalledTimes(2);
    flow.stop();
  });

  it("stop cancels polling", async () => {
    const { flow, tv } = setup();
    flow.connect("https://media.example.nl");
    await flush();
    flow.stop();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(tv.exchange).not.toHaveBeenCalled();
  });
});
