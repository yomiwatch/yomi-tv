import { ApiError, NetworkError } from "./errors";

export interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
  /** Extra request headers (the TV client sends X-Yomi-Client). */
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export function joinUrl(base: string, path: string): string {
  return base.replace(/\/+$/, "") + path;
}

/** `aborted` only when the caller's signal fired; our own timeout abort stays a real network failure. */
function networkError(e: unknown, signal: AbortSignal | undefined): NetworkError {
  return new NetworkError(e instanceof Error ? e.message : undefined, signal?.aborted === true);
}

/** JSON in, JSON out. Failures are ApiError (server answered) or NetworkError (it did not). */
export async function request<T>(base: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, token, signal, timeoutMs = 15000 } = opts;
  const headers: Record<string, string> = { ...opts.headers };
  if (method !== "GET" && method !== "HEAD") headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener("abort", onAbort);
  }

  try {
    let res: Response;
    try {
      res = await fetch(joinUrl(base, path), {
        method,
        headers,
        credentials: "same-origin",
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw networkError(e, signal);
    }
    if (!res.ok) {
      let code = "internal_error";
      try {
        const j = await res.json();
        if (j && typeof j.code === "string" && j.code) code = j.code;
      } catch {
        // body is not JSON; keep the fallback code
      }
      const ra = Number(res.headers.get("Retry-After"));
      throw new ApiError(res.status, code, undefined, Number.isFinite(ra) && ra > 0 ? ra : undefined);
    }
    if (res.status === 204) return undefined as T;
    try {
      return (await res.json()) as T;
    } catch (e) {
      // body cut off (connection dropped or timed out while reading)
      throw networkError(e, signal);
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
