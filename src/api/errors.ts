/** A non-2xx answer from the server. `code` is a stable machine code. */
export class ApiError extends Error {
  status: number;
  code: string;
  retryAfterS?: number;
  constructor(status: number, code: string, message?: string, retryAfterS?: number) {
    super(message ?? code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfterS = retryAfterS;
  }
}

/** The server could not be reached (offline, DNS, TLS, timeout), or the caller cancelled the request. */
export class NetworkError extends Error {
  /** True when the caller's own AbortSignal cancelled the request (never shown as an error). A timeout is false. */
  aborted: boolean;
  constructor(message = "network error", aborted = false) {
    super(message);
    this.name = "NetworkError";
    this.aborted = aborted;
  }
}

export function isUnauthorized(e: unknown): boolean {
  return e instanceof ApiError && e.status === 401;
}
