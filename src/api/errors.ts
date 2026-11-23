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

/** The server could not be reached (offline, DNS, TLS, timeout). */
export class NetworkError extends Error {
  constructor(message = "network error") {
    super(message);
    this.name = "NetworkError";
  }
}

export function isUnauthorized(e: unknown): boolean {
  return e instanceof ApiError && e.status === 401;
}
