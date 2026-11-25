// Pairing with a server whose address the user typed: ask it for a local code, show the code, and
// poll the exchange until the admin approves it. No DOM and no Solid: the screen reads `state()`
// through `onState`.
import { ApiError, NetworkError } from "../api/errors";
import type { TvApi } from "../api/tv";
import { newPairingSecret, type PairingSecret } from "./secret";

export type LocalState =
  | { kind: "idle" }
  | { kind: "connecting" }
  | { kind: "waiting"; code: string; expiresAt: number }
  | { kind: "paired"; serverUrl: string; deviceToken: string }
  | { kind: "error"; code: string };

export interface LocalFlowDeps {
  makeTvApi: (serverUrl: string) => Pick<TvApi, "requestCode" | "exchange">;
  deviceName: string;
  /** Runs `fn` after `ms`; returns a cancel function. */
  setTimer: (fn: () => void, ms: number) => () => void;
  now?: () => number;
  /** Called after every state change. */
  onState?: (s: LocalState) => void;
  /** Makes the per-code pairing secret; defaults to `newPairingSecret`. */
  newSecret?: () => Promise<PairingSecret>;
}

export interface LocalFlow {
  state(): LocalState;
  connect(baseUrl: string): void;
  stop(): void;
}

// The server allows 10 exchange attempts per IP per minute; 7 s keeps us at 8.
const POLL_MS = 7000;
const RATE_LIMIT_WAIT_MS = 60_000;
const MAX_NETWORK_FAILURES = 5;
const DEFAULT_TTL_MS = 600_000;

/** The normalised base URL (lower-case host, no trailing slash), or null when `input` is not a usable server address. */
export function validateAddress(input: string, allowHttp: boolean): string | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && !(allowHttp && u.protocol === "http:")) return null;
  if (u.username || u.password || u.search || u.hash || u.pathname !== "/") return null;
  // URL accepts a trailing "?" or "#" without content; refuse those too
  if (/[?#]/.test(input)) return null;
  const host = u.hostname;
  if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return null;
  return `${u.protocol}//${u.host}`;
}

export function createLocalFlow(deps: LocalFlowDeps): LocalFlow {
  const now = deps.now ?? Date.now;
  const newSecret = deps.newSecret ?? newPairingSecret;
  let state: LocalState = { kind: "idle" };
  let cancel: (() => void) | null = null;
  /** Bumped by every connect/stop; results of older runs are dropped. */
  let run = 0;

  const set = (s: LocalState) => {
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
  const errorCode = (e: unknown) => (e instanceof ApiError ? e.code : "network");

  async function requestCode(my: number, baseUrl: string) {
    try {
      // a new secret for every code; it stays in this closure and is sent only to exchange it
      const { secret, secretHash } = await newSecret();
      if (my !== run) return;
      const r = await deps.makeTvApi(baseUrl).requestCode(deps.deviceName, secretHash);
      if (my !== run) return;
      const parsed = Date.parse(r.expiresAt);
      // an unreadable expiry counts as the usual 10 minutes, then the code is renewed
      const expiresAt = Number.isNaN(parsed) ? now() + DEFAULT_TTL_MS : parsed;
      set({ kind: "waiting", code: r.code, expiresAt });
      later(() => void exchange(my, baseUrl, r.code, secret, expiresAt), POLL_MS);
    } catch (e) {
      if (my !== run) return;
      set({ kind: "error", code: errorCode(e) });
    }
  }

  async function exchange(my: number, baseUrl: string, code: string, secret: string, expiresAt: number, failures = 0) {
    if (now() > expiresAt) return void requestCode(my, baseUrl);
    const again = (ms: number, f = 0) => later(() => void exchange(my, baseUrl, code, secret, expiresAt, f), ms);
    try {
      const r = await deps.makeTvApi(baseUrl).exchange(code, deps.deviceName, secret);
      if (my !== run) return;
      set({ kind: "paired", serverUrl: baseUrl, deviceToken: r.deviceToken });
    } catch (e) {
      if (my !== run) return;
      if (e instanceof ApiError && e.status === 400 && e.code === "invalid_pairing_code") return again(POLL_MS);
      if (e instanceof ApiError && e.status === 429) return again(RATE_LIMIT_WAIT_MS);
      if (e instanceof NetworkError) {
        if (failures + 1 >= MAX_NETWORK_FAILURES) set({ kind: "error", code: "network" });
        else again(POLL_MS, failures + 1);
        return;
      }
      set({ kind: "error", code: errorCode(e) });
    }
  }

  return {
    state: () => state,
    connect(baseUrl) {
      cancel?.();
      cancel = null;
      const my = ++run;
      set({ kind: "connecting" });
      void requestCode(my, baseUrl);
    },
    stop() {
      run++;
      cancel?.();
      cancel = null;
    },
  };
}
