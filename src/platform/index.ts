import { createDesktop } from "./desktop";
import type { Key, Platform } from "./keys";
import { createTitan } from "./titan";

export type { Key, Platform } from "./keys";
export type { KeyValueStore } from "./storage";

export function detectPlatform(userAgent: string): Platform {
  return /TitanOS/i.test(userAgent) ? createTitan(userAgent) : createDesktop();
}

export const platform: Platform = detectPlatform(navigator.userAgent);

/** One global keydown listener; preventDefault for every mapped key. Returns an unsubscribe function. */
export function onKey(handler: (k: Key, e: KeyboardEvent) => void): () => void {
  const listener = (e: KeyboardEvent) => {
    const k = platform.mapKey(e);
    if (k === null) return;
    e.preventDefault();
    handler(k, e);
  };
  window.addEventListener("keydown", listener);
  return () => window.removeEventListener("keydown", listener);
}
