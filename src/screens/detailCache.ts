import type { AppState } from "../state/app";

/** How many responses the detail pages keep: a page, its related rows and its seasons count one each. */
export const DETAIL_CACHE_SIZE = 40;

export interface DetailCache {
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown): void;
}

/**
 * What the detail pages loaded last, so Back to one shows it at once instead of a spinner and a rebuild; the page then
 * refreshes what can change (progress, watched). Least recently used first out. It lives in the app's memory, so a new
 * session (another profile) starts empty.
 */
export function detailCache(app: Pick<AppState, "memory">, size = DETAIL_CACHE_SIZE): DetailCache {
  const mem = app.memory<Map<string, unknown>>("detail-cache");
  const map = (): Map<string, unknown> => {
    let m = mem.get();
    if (!m) {
      m = new Map();
      mem.set(m);
    }
    return m;
  };
  return {
    get<T>(key: string): T | undefined {
      const m = map();
      if (!m.has(key)) return undefined;
      const v = m.get(key);
      m.delete(key);
      m.set(key, v);
      return v as T;
    },
    set(key: string, value: unknown): void {
      const m = map();
      m.delete(key);
      m.set(key, value);
      while (m.size > size) m.delete(m.keys().next().value!);
    },
  };
}

/** Same JSON: a refresh that brings nothing new leaves the page alone (no rebuilt rows, no reloaded images). */
export function sameData(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
