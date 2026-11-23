// Pairing with Yomi Connect: ask for a code, poll until a server claims it, then exchange the code
// with that server for a device token. No DOM and no Solid: the screen reads `state()` through `onState`.
import { ApiError, NetworkError } from "../api/errors";
import type { ConnectApi } from "../api/connect";
import type { TvApi } from "../api/tv";

export type ConnectState =
  | { kind: "loading" }
  | { kind: "waiting"; code: string; expiresAt: number }
  | { kind: "exchanging"; serverUrl: string }
  | { kind: "paired"; serverUrl: string; deviceToken: string }
  | { kind: "routerBlocked"; serverUrl: string }
  | { kind: "error"; code: string };

export interface ConnectFlowDeps {
  connect: Pick<ConnectApi, "startPairing" | "pollPairing">;
  makeTvApi: (serverUrl: string) => Pick<TvApi, "exchange">;
  deviceName: string;
  now: () => number;
  /** Runs `fn` after `ms`; returns a cancel function. */
  setTimer: (fn: () => void, ms: number) => () => void;
  /** Called after every state change. */
  onState?: (s: ConnectState) => void;
}

export interface ConnectFlow {
  state(): ConnectState;
  start(): void;
  newCode(): void;
  /** After routerBlocked: exchange the same code with the same server again (it is single-use only once exchanged). */
  retryExchange(): void;
  stop(): void;
}

const POLL_MS = 2000;
const DEFAULT_RETRY_S = 30;
const MAX_NETWORK_FAILURES = 5;

export function createConnectFlow(deps: ConnectFlowDeps): ConnectFlow {
  let state: ConnectState = { kind: "loading" };
  let cancel: (() => void) | null = null;
  /** Bumped by every start/newCode/stop; results of older runs are dropped. */
  let run = 0;
  let failures = 0;
  /** The code a server claimed, kept for retryExchange. */
  let claimed: { serverUrl: string; code: string } | null = null;

  const set = (s: ConnectState) => {
    state = s;
    deps.onState?.(s);
  };
  const later = (fn: () => void, ms: number) => {
    cancel?.();
    cancel = deps.setTimer(() => {
      cancel = null;
      fn();
    }, ms);
  };
  const isRetryable = (e: unknown): e is ApiError => e instanceof ApiError && (e.status === 429 || e.status === 503);
  const retryMs = (e: ApiError) => (e.retryAfterS ?? DEFAULT_RETRY_S) * 1000;

  function begin() {
    cancel?.();
    cancel = null;
    const my = ++run;
    failures = 0;
    set({ kind: "loading" });
    void requestCode(my);
  }

  async function requestCode(my: number) {
    try {
      const r = await deps.connect.startPairing();
      if (my !== run) return;
      const expiresAt = Date.parse(r.expiresAt);
      set({ kind: "waiting", code: r.code, expiresAt });
      later(() => void poll(my, r.pollToken, r.code, expiresAt), POLL_MS);
    } catch (e) {
      if (my !== run) return;
      if (isRetryable(e)) later(() => void requestCode(my), retryMs(e));
      else set({ kind: "error", code: e instanceof ApiError ? e.code : "network" });
    }
  }

  async function poll(my: number, token: string, code: string, expiresAt: number) {
    if (deps.now() > expiresAt) return begin();
    const again = (ms: number) => later(() => void poll(my, token, code, expiresAt), ms);
    try {
      const r = await deps.connect.pollPairing(token);
      if (my !== run) return;
      failures = 0;
      if (r.serverURL) return void exchange(my, r.serverURL, code);
      again(POLL_MS);
    } catch (e) {
      if (my !== run) return;
      if (e instanceof ApiError && (e.status === 410 || e.code === "pairing_code_expired" || e.code === "pairing_unknown")) {
        return begin();
      }
      if (isRetryable(e)) return again(retryMs(e));
      if (e instanceof NetworkError) {
        if (++failures >= MAX_NETWORK_FAILURES) set({ kind: "error", code: "network" });
        else again(POLL_MS);
        return;
      }
      set({ kind: "error", code: e instanceof ApiError ? e.code : "network" });
    }
  }

  async function exchange(my: number, serverUrl: string, code: string) {
    claimed = { serverUrl, code };
    set({ kind: "exchanging", serverUrl });
    try {
      const r = await deps.makeTvApi(serverUrl).exchange(code, deps.deviceName);
      if (my !== run) return;
      set({ kind: "paired", serverUrl, deviceToken: r.deviceToken });
    } catch (e) {
      if (my !== run) return;
      if (e instanceof NetworkError) set({ kind: "routerBlocked", serverUrl });
      else set({ kind: "error", code: e instanceof ApiError ? e.code : "network" });
    }
  }

  return {
    state: () => state,
    start: begin,
    newCode: begin,
    retryExchange() {
      if (state.kind !== "routerBlocked" || !claimed) return;
      cancel?.();
      cancel = null;
      void exchange(++run, claimed.serverUrl, claimed.code);
    },
    stop() {
      run++;
      cancel?.();
      cancel = null;
    },
  };
}
