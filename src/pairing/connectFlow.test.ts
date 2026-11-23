import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../api/errors";
import { createConnectFlow } from "./connectFlow";

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup() {
  let t = 1_000_000;
  const connect = {
    startPairing: vi.fn(async () => ({ code: "K7P4QX", pollToken: "p1", expiresAt: new Date(t + 600_000).toISOString() })),
    pollPairing: vi.fn(async (_: string) => ({ serverURL: "" })),
  };
  const tv = { exchange: vi.fn(async (_c: string, _n: string) => ({ deviceToken: "dev-1" })) };
  const makeTvApi = vi.fn((_url: string) => tv);
  const flow = createConnectFlow({
    connect,
    makeTvApi,
    deviceName: "Living room",
    now: () => t,
    setTimer: (fn, ms) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    },
  });
  return { connect, tv, makeTvApi, flow, advance: (ms: number) => (t += ms) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("connectFlow", () => {
  it("shows the code after start", async () => {
    const { flow } = setup();
    flow.start();
    expect(flow.state().kind).toBe("loading");
    await flush();
    const s = flow.state();
    expect(s.kind).toBe("waiting");
    if (s.kind === "waiting") expect(s.code).toBe("K7P4QX");
  });

  it("polls every 2000 ms", async () => {
    const { flow, connect } = setup();
    flow.start();
    await flush();
    expect(connect.pollPairing).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1999);
    expect(connect.pollPairing).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(connect.pollPairing).toHaveBeenCalledTimes(1);
    expect(connect.pollPairing).toHaveBeenCalledWith("p1");
    await vi.advanceTimersByTimeAsync(2000);
    expect(connect.pollPairing).toHaveBeenCalledTimes(2);
  });

  it("exchanges the code on a serverURL and ends paired", async () => {
    const { flow, connect, tv, makeTvApi } = setup();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "http://192.168.1.5:8080" });
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(makeTvApi).toHaveBeenCalledWith("http://192.168.1.5:8080");
    expect(tv.exchange).toHaveBeenCalledWith("K7P4QX", "Living room");
    expect(flow.state()).toEqual({ kind: "paired", serverUrl: "http://192.168.1.5:8080", deviceToken: "dev-1" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(connect.pollPairing).toHaveBeenCalledTimes(1);
  });

  it("gets a new code when the old one has expired", async () => {
    const { flow, connect, advance } = setup();
    flow.start();
    await flush();
    advance(600_001);
    await vi.advanceTimersByTimeAsync(2000);
    expect(connect.startPairing).toHaveBeenCalledTimes(2);
    expect(connect.pollPairing).not.toHaveBeenCalled();
  });

  it("gets a new code on 410 pairing_code_expired", async () => {
    const { flow, connect } = setup();
    connect.pollPairing.mockRejectedValueOnce(new ApiError(410, "pairing_code_expired"));
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(connect.startPairing).toHaveBeenCalledTimes(2);
    expect(flow.state().kind).toBe("waiting");
  });

  it("newCode starts a fresh pairing", async () => {
    const { flow, connect } = setup();
    flow.start();
    await flush();
    flow.newCode();
    await flush();
    expect(connect.startPairing).toHaveBeenCalledTimes(2);
  });

  it("waits retryAfterS on 503 before the next request", async () => {
    const { flow, connect } = setup();
    connect.pollPairing.mockRejectedValueOnce(new ApiError(503, "internal_error", undefined, 10));
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(connect.pollPairing).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(9999);
    expect(connect.pollPairing).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connect.pollPairing).toHaveBeenCalledTimes(2);
  });

  it("waits 30 s on 429 without retryAfterS", async () => {
    const { flow, connect } = setup();
    connect.startPairing.mockRejectedValueOnce(new ApiError(429, "rate_limited"));
    flow.start();
    await flush();
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connect.startPairing).toHaveBeenCalledTimes(2);
  });

  it("reports routerBlocked when the exchange cannot reach the server", async () => {
    const { flow, connect, tv } = setup();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "https://s.yomi.watch" });
    tv.exchange.mockRejectedValueOnce(new NetworkError());
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(flow.state()).toEqual({ kind: "routerBlocked", serverUrl: "https://s.yomi.watch" });
  });

  it("keeps polling over a blip, errors after 5 consecutive network failures", async () => {
    const { flow, connect } = setup();
    connect.pollPairing.mockRejectedValue(new NetworkError());
    flow.start();
    await vi.advanceTimersByTimeAsync(2000 * 4);
    expect(flow.state().kind).toBe("waiting");
    await vi.advanceTimersByTimeAsync(2000);
    expect(flow.state()).toEqual({ kind: "error", code: "network" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(connect.pollPairing).toHaveBeenCalledTimes(5);
  });

  it("a successful poll resets the failure count", async () => {
    const { flow, connect } = setup();
    connect.pollPairing
      .mockRejectedValueOnce(new NetworkError())
      .mockRejectedValueOnce(new NetworkError())
      .mockRejectedValueOnce(new NetworkError())
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValueOnce({ serverURL: "" })
      .mockRejectedValueOnce(new NetworkError());
    flow.start();
    await vi.advanceTimersByTimeAsync(2000 * 6);
    expect(flow.state().kind).toBe("waiting");
  });

  it("stop cancels timers and ignores in-flight results", async () => {
    const { flow, connect } = setup();
    flow.start();
    await flush();
    flow.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(connect.pollPairing).not.toHaveBeenCalled();
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
  });
});
