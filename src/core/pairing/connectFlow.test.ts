import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../api/errors";
import { createHash } from "node:crypto";
import { createConnectFlow } from "./connectFlow";
import { base64url, sha256 } from "./secret";

// Without crypto.subtle the secret resolves in microtasks, which suits fake timers.
const testSecret = async () => {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const secret = base64url(bytes);
  return { secret, secretHash: base64url(sha256(new TextEncoder().encode(secret))) };
};
/** The secretHash for `secret`, computed independently with node's crypto. */
const hashOf = (secret: string) => createHash("sha256").update(secret, "utf8").digest("base64url");
const B64URL43 = /^[A-Za-z0-9_-]{43}$/;

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

function setup() {
  let t = 1_000_000;
  const connect = {
    startPairing: vi.fn(async (_h: string) => ({ code: "K7P4QX", pollToken: "p1", expiresAt: new Date(t + 600_000).toISOString() })),
    pollPairing: vi.fn(async (_: string): Promise<{ serverURL: string; lanURL?: string }> => ({ serverURL: "" })),
  };
  const tv = { exchange: vi.fn(async (_c: string, _n: string, _s: string, _t?: number) => ({ deviceToken: "dev-1" })) };
  const makeTvApi = vi.fn((_url: string) => tv);
  const flow = createConnectFlow({
    connect,
    makeTvApi,
    deviceName: "Living room",
    newSecret: testSecret,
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
    expect(tv.exchange).toHaveBeenCalledWith("K7P4QX", "Living room", expect.stringMatching(B64URL43), 15000);
    expect(connect.startPairing).toHaveBeenCalledWith(expect.stringMatching(B64URL43));
    expect(hashOf(tv.exchange.mock.calls[0][2])).toBe(connect.startPairing.mock.calls[0][0]);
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

  it("newCode starts a fresh pairing with a new secret", async () => {
    const { flow, connect, tv } = setup();
    flow.start();
    await flush();
    flow.newCode();
    await flush();
    expect(connect.startPairing).toHaveBeenCalledTimes(2);
    const [h1, h2] = connect.startPairing.mock.calls.map((c) => c[0]);
    expect(h1).toMatch(B64URL43);
    expect(h2).toMatch(B64URL43);
    expect(h1).not.toBe(h2);
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "https://s.yomi.watch" });
    await vi.advanceTimersByTimeAsync(2000);
    expect(hashOf(tv.exchange.mock.calls[0][2])).toBe(h2);
  });

  it("an expired code is renewed with a new secret", async () => {
    const { flow, connect, advance } = setup();
    flow.start();
    await flush();
    advance(600_001);
    await vi.advanceTimersByTimeAsync(2000);
    const [h1, h2] = connect.startPairing.mock.calls.map((c) => c[0]);
    expect(h1).not.toBe(h2);
  });

  it("keeps the secret out of the visible state", async () => {
    const states: unknown[] = [];
    const { connect, tv } = setup();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "https://s.yomi.watch" });
    tv.exchange.mockRejectedValueOnce(new NetworkError());
    const flow = createConnectFlow({
      connect,
      makeTvApi: () => tv,
      deviceName: "Living room",
      newSecret: testSecret,
      now: () => 1_000_000,
      setTimer: (fn, ms) => {
        const id = setTimeout(fn, ms);
        return () => clearTimeout(id);
      },
      onState: (s) => states.push(s),
    });
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    const secret = tv.exchange.mock.calls[0][2];
    expect(JSON.stringify(states)).not.toContain(secret);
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

  it("retryExchange after routerBlocked exchanges the same code again, without a new code", async () => {
    const { flow, connect, tv, makeTvApi } = setup();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "https://s.yomi.watch" });
    tv.exchange.mockRejectedValueOnce(new NetworkError());
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(flow.state().kind).toBe("routerBlocked");
    flow.retryExchange();
    expect(flow.state()).toEqual({ kind: "exchanging", serverUrl: "https://s.yomi.watch" });
    await flush();
    expect(tv.exchange).toHaveBeenCalledTimes(2);
    expect(tv.exchange).toHaveBeenLastCalledWith("K7P4QX", "Living room", tv.exchange.mock.calls[0][2], 15000);
    expect(hashOf(tv.exchange.mock.calls[1][2])).toBe(connect.startPairing.mock.calls[0][0]);
    expect(makeTvApi).toHaveBeenLastCalledWith("https://s.yomi.watch");
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
    expect(flow.state()).toEqual({ kind: "paired", serverUrl: "https://s.yomi.watch", deviceToken: "dev-1" });
  });

  it("retryExchange in any other state does nothing", async () => {
    const { flow, connect, tv } = setup();
    flow.start();
    await flush();
    expect(flow.state().kind).toBe("waiting");
    flow.retryExchange();
    await flush();
    expect(flow.state().kind).toBe("waiting");
    expect(tv.exchange).not.toHaveBeenCalled();
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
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

  function deferred<T>() {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  }
  const started = (t: number) => ({ code: "ZZZZZZ", pollToken: "p9", expiresAt: new Date(t + 600_000).toISOString() });

  it("stop while startPairing is pending drops its result", async () => {
    const { flow, connect } = setup();
    const d = deferred<ReturnType<typeof started>>();
    connect.startPairing.mockReturnValueOnce(d.promise);
    flow.start();
    await flush();
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
    flow.stop();
    d.resolve(started(1_000_000));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(flow.state()).toEqual({ kind: "loading" });
    expect(connect.pollPairing).not.toHaveBeenCalled();
  });

  it("newCode while startPairing is pending drops the old result", async () => {
    const { flow, connect } = setup();
    const d = deferred<ReturnType<typeof started>>();
    connect.startPairing.mockReturnValueOnce(d.promise);
    flow.start();
    await flush();
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
    flow.newCode();
    await flush();
    d.resolve(started(1_000_000));
    await flush();
    const s = flow.state();
    expect(s.kind === "waiting" && s.code).toBe("K7P4QX");
    await vi.advanceTimersByTimeAsync(2000);
    expect(connect.pollPairing).toHaveBeenCalledTimes(1);
    expect(connect.pollPairing).toHaveBeenCalledWith("p1");
  });

  it("stop while pollPairing is pending ignores a claimed code", async () => {
    const { flow, connect, tv } = setup();
    const d = deferred<{ serverURL: string }>();
    connect.pollPairing.mockReturnValueOnce(d.promise);
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    flow.stop();
    d.resolve({ serverURL: "http://nas" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(tv.exchange).not.toHaveBeenCalled();
    expect(flow.state().kind).toBe("waiting");
    expect(connect.pollPairing).toHaveBeenCalledTimes(1);
  });

  it("newCode while pollPairing is pending ignores the old poll result", async () => {
    const { flow, connect, tv } = setup();
    const d = deferred<{ serverURL: string }>();
    connect.pollPairing.mockReturnValueOnce(d.promise);
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    flow.newCode();
    await flush();
    d.resolve({ serverURL: "http://nas" });
    await flush();
    expect(tv.exchange).not.toHaveBeenCalled();
    expect(flow.state().kind).toBe("waiting");
  });

  it("stop while the exchange is pending keeps the state and makes no further calls", async () => {
    const { flow, connect, tv } = setup();
    const d = deferred<{ deviceToken: string }>();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "http://nas" });
    tv.exchange.mockReturnValueOnce(d.promise);
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    expect(flow.state().kind).toBe("exchanging");
    flow.stop();
    d.resolve({ deviceToken: "late" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(flow.state().kind).toBe("exchanging");
    expect(connect.pollPairing).toHaveBeenCalledTimes(1);
    expect(connect.startPairing).toHaveBeenCalledTimes(1);
  });

  it("newCode while the exchange is pending drops the old token", async () => {
    const { flow, connect, tv } = setup();
    const d = deferred<{ deviceToken: string }>();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "http://nas" });
    tv.exchange.mockReturnValueOnce(d.promise);
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    flow.newCode();
    await flush();
    d.resolve({ deviceToken: "late" });
    await flush();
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

  it("exchanges on the lanURL first", async () => {
    const { flow, connect, makeTvApi, tv } = setup();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "https://abc.s.yomi.watch:9443", lanURL: "https://lan.abc.s.yomi.watch:8098" });
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    await flush();
    expect(makeTvApi).toHaveBeenCalledTimes(1);
    expect(makeTvApi).toHaveBeenCalledWith("https://lan.abc.s.yomi.watch:8098");
    expect(tv.exchange.mock.calls[0][3]).toBe(3000);
    expect(flow.state()).toEqual({
      kind: "paired",
      serverUrl: "https://abc.s.yomi.watch:9443",
      lanUrl: "https://lan.abc.s.yomi.watch:8098",
      deviceToken: "dev-1",
    });
  });

  it("falls back to serverURL when the LAN URL fails", async () => {
    const { flow, connect, makeTvApi, tv } = setup();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "https://abc.s.yomi.watch:9443", lanURL: "https://lan.abc.s.yomi.watch:8098" });
    tv.exchange.mockRejectedValueOnce(new NetworkError());
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    await flush();
    expect(makeTvApi.mock.calls.map((c) => c[0])).toEqual(["https://lan.abc.s.yomi.watch:8098", "https://abc.s.yomi.watch:9443"]);
    expect(tv.exchange.mock.calls[1][3]).toBe(15000);
    expect(flow.state().kind).toBe("paired");
  });

  it("without a lanURL the paired state has none and a public failure is routerBlocked", async () => {
    const { flow, connect, tv } = setup();
    connect.pollPairing.mockResolvedValueOnce({ serverURL: "https://media.example" });
    tv.exchange.mockRejectedValueOnce(new NetworkError());
    flow.start();
    await vi.advanceTimersByTimeAsync(2000);
    await flush();
    expect(flow.state()).toEqual({ kind: "routerBlocked", serverUrl: "https://media.example" });
  });
});
