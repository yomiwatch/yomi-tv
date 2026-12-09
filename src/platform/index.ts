import { createDesktop } from "./desktop";
import type { Key, Platform } from "./keys";
import { createTitan } from "./titan";
import { createTizen } from "./tizen";

export type { Key, Platform } from "./keys";
export type { KeyValueStore } from "@yomiwatch/sdk/storage";

export function detectPlatform(userAgent: string): Platform {
  if (/TitanOS/i.test(userAgent)) return createTitan(userAgent);
  if (/Tizen/i.test(userAgent)) return createTizen();
  return createDesktop();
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

/** One global keyup listener for mapped keys (the long press of OK). Returns an unsubscribe function. */
export function onKeyUp(handler: (k: Key, e: KeyboardEvent) => void): () => void {
  const listener = (e: KeyboardEvent) => {
    const k = platform.mapKey(e);
    if (k === null) return;
    handler(k, e);
  };
  window.addEventListener("keyup", listener);
  return () => window.removeEventListener("keyup", listener);
}

/**
 * Takes every mapped key before the onKey handlers (a modal, e.g. the exit question): a capture listener on
 * window that stops the event, so screens and the focus tree do not see it. Returns a stop function.
 */
export function captureKeys(handler: (k: Key, e: KeyboardEvent) => void): () => void {
  const listener = (e: KeyboardEvent) => {
    const k = platform.mapKey(e);
    if (k === null) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    handler(k, e);
  };
  window.addEventListener("keydown", listener, true);
  return () => window.removeEventListener("keydown", listener, true);
}
