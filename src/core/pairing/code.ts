export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{6}$`);

/** Upper-cases, drops spaces and one dash; null unless 6 characters of CODE_ALPHABET. */
export function normalizeCode(input: string): string | null {
  const code = input.replace(/\s+/g, "").replace("-", "").toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

/** A code from scanned text: a URL whose path is /p/<code> (any host), or a bare code; else null. */
export function codeFromScan(text: string): string | null {
  const t = text.trim();
  try {
    const url = new URL(t);
    const m = /^\/p\/([^/]+)\/?$/.exec(url.pathname);
    return m ? normalizeCode(m[1]) : null;
  } catch {
    return normalizeCode(t);
  }
}

/** `${connectBase}/p/${code}` without a double slash. */
export function pairUrl(connectBase: string, code: string): string {
  return `${connectBase.replace(/\/+$/, "")}/p/${code}`;
}
