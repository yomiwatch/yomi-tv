// The idle timer for the screensaver: no key for IDLE_MS while it may show.
import { createComputed, createMemo, createRoot } from "solid-js";
import { watchKeys } from "../platform";

/** Two minutes without the remote; fixed, no setting. */
export const IDLE_MS = 120_000;

/**
 * Calls onIdle after `ms` without any keydown (all keys, also those a dialog or the screensaver takes) while
 * enabled() is true; once per idle period. Restarts on every key and whenever enabled() becomes true.
 * Returns stop.
 */
export function watchIdle(opts: { ms: number; enabled: () => boolean; onIdle: () => void }): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  return createRoot((dispose) => {
    const enabled = createMemo(opts.enabled);
    const restart = () => {
      clear();
      if (!enabled()) return;
      timer = setTimeout(() => {
        timer = undefined;
        opts.onIdle();
      }, opts.ms);
    };
    createComputed(() => {
      if (enabled()) restart();
      else clear();
    });
    const off = watchKeys(() => restart());
    return () => {
      off();
      clear();
      dispose();
    };
  });
}
