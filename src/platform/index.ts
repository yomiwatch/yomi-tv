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

/** A key owner: takes the keydown (and stops it) when it returns true. */
type Owner = (e: KeyboardEvent) => boolean;

/** Key owners, oldest first: the newest one (the dialog or overlay on top) gets each key first. */
const owners: Owner[] = [];
const watchers = new Set<(e: KeyboardEvent) => void>();
let installed = false;

/**
 * One capture listener on window for all owners and watchers, so the order is ours and not the order in
 * which listeners were added: watchers see every keydown, then the newest owner that wants it takes it.
 */
function dispatch(e: KeyboardEvent): void {
  for (const w of [...watchers]) w(e);
  for (let i = owners.length - 1; i >= 0; i--) {
    if (owners[i](e)) return;
  }
}

function install(): void {
  if (installed) return;
  installed = true;
  window.addEventListener("keydown", dispatch, true);
}

function own(owner: Owner): () => void {
  install();
  owners.push(owner);
  return () => {
    const i = owners.indexOf(owner);
    if (i >= 0) owners.splice(i, 1);
  };
}

function take(e: KeyboardEvent): void {
  e.preventDefault();
  e.stopImmediatePropagation();
}

/**
 * Takes every mapped key before the onKey handlers (a modal, e.g. the exit question), so screens and the
 * focus tree do not see it. An owner added later (a dialog or the screensaver opened over this one) gets
 * keys first. Returns a stop function.
 */
export function captureKeys(handler: (k: Key, e: KeyboardEvent) => void): () => void {
  return own((e) => {
    const k = platform.mapKey(e);
    if (k === null) return false;
    take(e);
    handler(k, e);
    return true;
  });
}

/**
 * Like captureKeys, for every keydown, also keys the platform does not map (the screensaver). A handler that
 * returns false leaves that key to the owners below. Returns a stop function.
 */
export function captureAllKeys(handler: (e: KeyboardEvent) => boolean | void): () => void {
  return own((e) => {
    if (handler(e) === false) return false;
    take(e);
    return true;
  });
}

/** Sees every keydown before any owner takes it (activity, e.g. the idle timer); never stops it. Returns a stop function. */
export function watchKeys(handler: (e: KeyboardEvent) => void): () => void {
  install();
  watchers.add(handler);
  return () => void watchers.delete(handler);
}
