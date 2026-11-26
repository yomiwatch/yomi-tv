// LAN first, public address as the fallback: which base URL of the server answers.
import { NetworkError } from "./errors";

/** How long the LAN name gets before the public address is tried (a TV outside the LAN must not hang). */
export const LAN_TIMEOUT_MS = 3000;
const LAST_TIMEOUT_MS = 15000;

/** [lanUrl, serverUrl] deduped. Without lanUrl, a host <id>.s.yomi.watch with an explicit port derives https://lan.<id>.s.yomi.watch:<port>. */
export function serverCandidates(serverUrl: string, lanUrl?: string | null): string[] {
  const lan = lanUrl || deriveLan(serverUrl);
  return lan && lan !== serverUrl ? [lan, serverUrl] : [serverUrl];
}

function deriveLan(serverUrl: string): string | null {
  let u: URL;
  try {
    u = new URL(serverUrl);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || !u.port || !/^[^.]+\.s\.yomi\.watch$/.test(u.hostname)) return null;
  return `https://lan.${u.hostname}:${u.port}`;
}

/** Tries candidates in order (all but the last with LAN_TIMEOUT_MS, the last with 15000); only a NetworkError moves on, anything else rejects at once; all failing rejects with the last NetworkError. */
export async function pickBase<T>(
  candidates: string[],
  probe: (base: string, timeoutMs: number) => Promise<T>,
): Promise<{ base: string; value: T }> {
  let last: unknown = new NetworkError();
  for (let i = 0; i < candidates.length; i++) {
    const base = candidates[i];
    try {
      return { base, value: await probe(base, i < candidates.length - 1 ? LAN_TIMEOUT_MS : LAST_TIMEOUT_MS) };
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      last = e;
    }
  }
  throw last;
}
