import { isUnauthorized } from "@yomiwatch/sdk/api/errors";
import type { Item } from "@yomiwatch/sdk/api/types";
import { createEffect, createMemo, createSignal, onCleanup, Show, untrack, type JSX } from "solid-js";
import { watchKeys } from "../platform";
import { useApp, type Screen } from "../state/app";
import { awake } from "../state/awake";
import { IDLE_MS, watchIdle } from "../state/idle";
import { Screensaver } from "./Screensaver";

const [shown, setShown] = createSignal(false);
/** True while the screensaver covers the screen (reactive): a title page stops its trailer. */
export const screensaverShown = shown;

/** Screens without a profile session (or where one is being chosen): never a screensaver there. */
const NEVER_ON: ReadonlySet<Screen["name"]> = new Set(["pairing", "manualAddress", "profiles", "pin"]);

/**
 * Shows the screensaver after IDLE_MS without the remote, with a profile session, outside playback, while the
 * app is in front (in the background the timer stops and the overlay closes; back in front, a full period). While it
 * can work, the TV's own screensaver is held off; a failed list (an older server, the network) or an empty
 * one turns the TV's own back on until a later list arrives. Only a 401 goes to the app's error handling.
 */
export function ScreensaverHost(): JSX.Element {
  const app = useApp();
  const [items, setItems] = createSignal<Item[] | null>(null);
  const session = () => app.api() !== null && app.profile() !== null;
  /** Ours can work: a session, outside pairing, profiles and PIN (those are also reached with a session, through Switch profile). */
  const canWork = createMemo(() => session() && !NEVER_ON.has(app.screen().name));
  /** The app is in the background (another app, source or the TV's home): no timer, no overlay. */
  const [hidden, setHidden] = createSignal(document.hidden);
  const onVisibility = () => setHidden(document.hidden);
  document.addEventListener("visibilitychange", onVisibility);
  onCleanup(() => document.removeEventListener("visibilitychange", onVisibility));
  const allowed = () => canWork() && !awake.playing() && !hidden();

  /** The idle request in flight; a key (the viewer is back) or a close cancels it. */
  let loading: AbortController | null = null;
  /** The refetch after the last title; cancelled when the overlay closes. */
  let refetching: AbortController | null = null;

  /** The next list, or null after an error (a 401 also goes to the app) or for an empty list. */
  async function load(signal: AbortSignal): Promise<Item[] | null> {
    const api = app.api();
    if (!api) return null;
    try {
      const { items } = await api.screensaver(signal);
      return items.length > 0 ? items : null;
    } catch (e) {
      if (!signal.aborted && isUnauthorized(e)) app.handleError(e, () => {});
      return null;
    }
  }

  async function onIdle(): Promise<void> {
    loading?.abort();
    const c = new AbortController();
    loading = c;
    const list = await load(c.signal);
    if (c.signal.aborted) return;
    loading = null;
    if (list && untrack(allowed)) {
      awake.hold("screensaver", true);
      setItems(list);
    } else if (!list) {
      awake.hold("screensaver", false); // the TV's own screensaver, until a later list arrives
    }
  }

  async function more(): Promise<Item[] | null> {
    refetching?.abort();
    const c = new AbortController();
    refetching = c;
    const list = await load(c.signal);
    if (refetching === c) refetching = null;
    return c.signal.aborted ? null : list;
  }

  /** Idempotent: a held key may close it more than once. */
  function close(): void {
    refetching?.abort();
    refetching = null;
    if (items() !== null) setItems(null);
  }

  // Off while ours can work; on pairing, profiles and PIN the TV's own screensaver is on. Only when canWork
  // changes (a memo): a screen change does not undo the release after a failed or empty list.
  createEffect(() => awake.hold("screensaver", canWork()));
  createEffect(() => setShown(items() !== null));
  // The session gone, another screen (a 401 re-check), playback or the app in the background: the overlay goes.
  createEffect(() => {
    if (!allowed()) untrack(close);
  });
  onCleanup(
    watchKeys(() => {
      loading?.abort();
      loading = null;
    }),
  );
  onCleanup(watchIdle({ ms: IDLE_MS, enabled: () => allowed() && items() === null, onIdle: () => void onIdle() }));
  onCleanup(() => {
    loading?.abort();
    refetching?.abort();
    awake.hold("screensaver", false);
    setShown(false);
  });

  return (
    <Show when={items()}>
      {(list) => {
        const api = untrack(app.api)!; // allowed() implies a session; it closes before the api goes
        return <Screensaver items={list()} api={api} more={more} onClose={close} />;
      }}
    </Show>
  );
}
