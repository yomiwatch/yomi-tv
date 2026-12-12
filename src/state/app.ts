// Central app state: pairing (device token, persisted), the profile session (in memory only),
// the in-memory screen stack with per-entry focus snapshots, a small cache, startup and error
// routing. No DOM here: the focus tree reaches this module only through `deps.currentFocus`.
import { createContext, createSignal, useContext } from "solid-js";
import { serverTooOld } from "@yomiwatch/sdk/compat";
import { ApiError, NetworkError, isUnauthorized } from "@yomiwatch/sdk/api/errors";
import { nextServerUrl, pickBase, secureServerUrl, serverCandidates } from "@yomiwatch/sdk/api/pickBase";
import type { createTvApi, TvApi } from "@yomiwatch/sdk/api/tv";
import type { Capabilities, Profile, ServerInfo } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import type { Platform } from "../platform";

/** A menu section; sections are siblings on the stack (home, or home plus one section). */
export type Section = "search" | "home" | "movies" | "series" | "favorites";

export type Screen =
  | { name: "pairing" }
  | { name: "manualAddress" }
  | { name: "profiles" }
  | { name: "pin"; profile: Profile }
  | { name: "home" }
  | { name: "movies" }
  | { name: "series" }
  | { name: "favorites" }
  | { name: "search" }
  | { name: "collection"; id: number }
  /** `from`: the section it was opened from, so choosing that section in the menu pops back to it. */
  | { name: "detail"; itemId: number; from?: Section }
  | { name: "player"; itemId: number; startSeconds: number }
  /** No `retry` for an error a retry can never fix (see FINAL_CODES): the screen shows only Back. */
  | { name: "error"; code: string; retry?: () => void; detail?: string };

export interface AppDeps {
  platform: Platform;
  makeApi: typeof createTvApi;
  detectCaps: () => Promise<Capabilities>;
  /** The focused leaf id (the focus tree's `current`). Saved into the top stack entry before go/replace. */
  currentFocus?: () => string | null;
  /** Clock for the cache; defaults to Date.now. */
  now?: () => number;
}

export interface AppState {
  /** The top of the stack: the only mounted screen. */
  screen(): Screen;
  /** The whole stack, bottom first (read-only view, for diagnostics and tests). */
  stack(): readonly Screen[];
  /** True while start() runs; the app shows Loading instead of the screen. */
  starting(): boolean;
  /**
   * Push `s`; if an equal screen is already on the stack, pop back to it instead. `home` is always the bottom.
   * Leaving an error screen this way (its retry) drops it: Back never returns to an error.
   */
  go(s: Screen): void;
  /** Pop the top screen; on the bottom screen ask whether to exit (exitPrompt). */
  back(): void;
  /** True while the exit question is shown (Titan requires one before the app closes). */
  exitPrompt(): boolean;
  confirmExit(): void;
  cancelExit(): void;
  /** Swap the top screen. */
  replace(s: Screen): void;
  /** The focus id saved for the top entry (set when a screen above it was opened); returns it once, then null. */
  restoreFocus(): string | null;
  /**
   * Switch to a menu section: the stack becomes `[home]` or `[home, section]`. From a detail opened from that
   * same section, it pops back to the section (its saved focus kept) instead of opening it fresh.
   */
  openSection(s: Section): void;
  api(): TvApi | null;
  server(): ServerInfo | null;
  profile(): Profile | null;
  /** True when the server reports a lock for this TV: it never shows the profile list. */
  locked(): boolean;
  start(): Promise<void>;
  savePairing(baseUrl: string, deviceToken: string, lanUrl?: string): void;
  /** Forget the pairing and go to the pairing screen; "unpaired" sets the notice. */
  clearPairing(reason?: "unpaired"): void;
  setSession(profile: Profile, token: string): void;
  /**
   * Route a failed request. 401 → re-check the device (profiles or pairing); NetworkError and other
   * ApiErrors → the error screen, which replaces the failing screen (or is pushed over it when it is the
   * bottom entry, so Back returns to it instead of exiting). The failing screen is unmounted while the
   * error shows, so `retry` must navigate (e.g. `() => app.replace({name: "detail", itemId})`).
   * A request the caller cancelled itself (`NetworkError.aborted`, or an aborted `signal`) is ignored.
   */
  handleError(e: unknown, retry: () => void, signal?: AbortSignal): void;
  /**
   * Like handleError, for the failing screen's own load (it has nothing to show without it): the error
   * always replaces the screen, also the bottom one. Back on the error then never lands on a screen that
   * reloads and fails again; on the bottom it asks to exit. `retry` re-opens the screen.
   */
  handleLoadError(e: unknown, retry: () => void, signal?: AbortSignal): void;
  /** One-line message for the pairing screen (e.g. after the device was unpaired). */
  notice(): string | null;
  /** In-memory cache; cleared by setSession and clearPairing. Failed loads are not kept. */
  cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T>;
  /** Drops `key` from the cache, so the next cached() loads it again (e.g. "home" after playback). */
  invalidate(key: string): void;
  /** Browse memory: values that outlive screen changes (a grid's items and place); cleared by setSession and clearPairing. */
  memory<T>(key: string): { get(): T | undefined; set(v: T): void };
  /** Marks every memory entry stale (e.g. after playback changed what the grids show). */
  markStale(): void;
  isStale(key: string): boolean;
  clearStale(key: string): void;
}

interface Entry {
  screen: Screen;
  focusId: string | null;
}

const KEY_URL = "serverUrl"; // stored as yomi.serverUrl (storage adds the prefix)
const KEY_LAN = "lanUrl"; // stored as yomi.lanUrl
const KEY_TOKEN = "deviceToken"; // stored as yomi.deviceToken
const MAX_STACK = 10;
/** Errors "Try again" can never fix: the title is gone or hidden for this profile. */
const FINAL_CODES = new Set(["item_not_found", "age_restricted"]);

function sameScreen(a: Screen, b: Screen): boolean {
  if (a.name !== b.name) return false;
  if ((a.name === "detail" || a.name === "player") && (b.name === "detail" || b.name === "player")) {
    return a.itemId === b.itemId;
  }
  if (a.name === "collection" && b.name === "collection") return a.id === b.id;
  return true;
}

/** A failure of a request the caller cancelled itself: never an error screen. */
function isAbort(e: unknown): boolean {
  if (e instanceof NetworkError) return e.aborted;
  return typeof e === "object" && e !== null && (e as { name?: unknown }).name === "AbortError";
}

export function createAppState(deps: AppDeps): AppState {
  const { platform } = deps;
  const store = platform.storage;
  const now = deps.now ?? Date.now;
  const currentFocus = deps.currentFocus ?? (() => null);

  const [entries, setEntries] = createSignal<Entry[]>([{ screen: { name: "pairing" }, focusId: null }]);
  const [starting, setStarting] = createSignal(false);
  const [api, setApi] = createSignal<TvApi | null>(null);
  const [server, setServer] = createSignal<ServerInfo | null>(null);
  const [profile, setProfile] = createSignal<Profile | null>(null);
  const [notice, setNotice] = createSignal<string | null>(null);

  let deviceToken: string | null = null;
  let sessionToken: string | null = null;
  let cache = new Map<string, { at: number; value: Promise<unknown> }>();
  let mem = new Map<string, { value: unknown; stale: boolean }>();
  let startRun = 0;
  let recheck: Promise<void> | null = null;

  const top = () => entries()[entries().length - 1];
  const reset = (s: Screen) => setEntries([{ screen: s, focusId: null }]);

  /** Save the current focus into the top entry before leaving it. */
  function snapshot(list: Entry[]): Entry[] {
    const copy = list.slice();
    copy[copy.length - 1] = { ...copy[copy.length - 1], focusId: currentFocus() };
    return copy;
  }

  function makeApi(baseUrl: string): TvApi {
    return deps.makeApi(baseUrl, { device: () => deviceToken, session: () => sessionToken });
  }

  function clearSession(): void {
    sessionToken = null;
    setProfile(null);
    cache = new Map();
    mem = new Map();
  }

  function setSession(p: Profile, token: string): void {
    sessionToken = token;
    setProfile(p);
    cache = new Map();
    mem = new Map();
    // Saved focus belongs to the previous profile's screens: the new profile's home starts at the hero.
    setEntries(entries().map((en) => ({ ...en, focusId: null })));
  }

  function clearPairing(reason?: "unpaired"): void {
    startRun++; // a start() in flight must not overwrite this
    store.remove(KEY_URL);
    store.remove(KEY_LAN);
    store.remove(KEY_TOKEN);
    deviceToken = null;
    setApi(null);
    setServer(null);
    clearSession();
    setNotice(reason === "unpaired" ? t("pairing.unpaired") : null);
    setStarting(false);
    reset({ name: "pairing" });
  }

  function savePairing(baseUrl: string, token: string, lanUrl?: string): void {
    store.set(KEY_URL, baseUrl);
    if (lanUrl) store.set(KEY_LAN, lanUrl);
    else store.remove(KEY_LAN);
    store.set(KEY_TOKEN, token);
    deviceToken = token;
    setApi(makeApi(baseUrl));
    setServer(null);
    clearSession();
    setNotice(null);
  }

  function errorScreen(e: unknown, retry: () => void, detail?: string): Screen {
    // Anything else is a bug in this app, not the server's: the generic message with the code.
    const code = e instanceof NetworkError ? "network" : e instanceof ApiError ? e.code : "unknown";
    if (!(e instanceof NetworkError || e instanceof ApiError)) console.error(e);
    const s: Screen = FINAL_CODES.has(code) ? { name: "error", code } : { name: "error", code, retry };
    if (detail !== undefined) s.detail = detail;
    return s;
  }

  /** Mid-use error: replace the failing screen, but push over the bottom one so Back returns to it. */
  function showError(s: Screen): void {
    const list = entries();
    if (list.length === 1 && list[0].screen.name !== "error") setEntries(snapshot(list).concat({ screen: s, focusId: null }));
    else replace(s);
  }

  async function start(): Promise<void> {
    const run = ++startRun;
    const live = () => run === startRun;
    clearSession();
    const url = store.get(KEY_URL);
    const token = store.get(KEY_TOKEN);
    if (!url || !token) {
      deviceToken = null;
      setApi(null);
      setServer(null);
      setStarting(false);
      reset({ name: "pairing" });
      return;
    }
    deviceToken = token;
    setStarting(true);
    try {
      let info: ServerInfo;
      let tv: TvApi;
      try {
        // LAN first (a short timeout), then the public address; the session then lives on the base that answered
        const picked = await pickBase(serverCandidates(url, store.get(KEY_LAN)), (b, ms) => {
          const candidate = makeApi(b);
          return candidate.server(ms).then((value) => ({ candidate, value }));
        });
        tv = picked.value.candidate;
        info = picked.value.value;
      } catch (e) {
        if (!live()) return;
        if (isUnauthorized(e)) clearPairing("unpaired");
        else reset(errorScreen(e, () => void start(), url));
        return;
      }
      if (!live()) return;
      setApi(tv);
      setServer(info);
      const next = info.url ? nextServerUrl(url, store.get(KEY_LAN), info.url, info.lanUrl ?? null) : url;
      if (next !== url) store.set(KEY_URL, next);
      // A reported LAN URL that is not https is never stored: the device token only travels over https.
      const lan = secureServerUrl(info.lanUrl);
      if (lan && lan !== store.get(KEY_LAN)) store.set(KEY_LAN, lan);
      else if (info.lanUrl === "") store.remove(KEY_LAN);
      if (serverTooOld(info)) {
        // This app needs a newer server: no profiles; the owner updates Yomi, then "Try again".
        reset({ name: "error", code: "server_too_old", retry: () => void start() });
        return;
      }
      deps
        .detectCaps()
        .then((caps) => tv.putCapabilities(caps))
        .catch((e) => console.warn("capabilities not reported", e));

      try {
        await enterProfiles(tv, info, live);
      } catch (e) {
        if (!live()) return;
        if (isUnauthorized(e)) clearPairing("unpaired");
        else if (e instanceof NetworkError || info.lockedProfileId != null) reset(errorScreen(e, () => void start(), url));
        else reset({ name: "profiles" }); // a locked TV never falls back to the list
      }
    } finally {
      if (live()) setStarting(false);
    }
  }

  /**
   * After server(): one profile without PIN → select it and go home; a locked TV with a PIN → the PIN screen
   * as the bottom screen; else the profile list. Throws what selectProfile throws.
   */
  async function enterProfiles(tv: TvApi, info: ServerInfo, live: () => boolean = () => true): Promise<void> {
    const lockedId = info.lockedProfileId;
    // A locked TV only ever enters its own profile; a missing one is an error, never "the whole household".
    const only = lockedId != null ? info.profiles.find((p) => p.id === lockedId) : info.profiles.length === 1 ? info.profiles[0] : null;
    if (lockedId != null && !only) throw new ApiError(404, "profile_not_found");
    if (only && !only.hasPin) {
      const { sessionToken: s } = await tv.selectProfile(only.id);
      if (!live()) return;
      setSession(only, s);
      reset({ name: "home" });
      return;
    }
    if (!live()) return;
    reset(lockedId != null && only ? { name: "pin", profile: only } : { name: "profiles" });
  }

  /** A 401: the session is gone. Re-check the device token to tell "pick a profile" from "unpaired". */
  function recheckDevice(retry: () => void, show: (s: Screen) => void): void {
    if (recheck) return; // several requests of one screen fail together
    const tv = api();
    if (!tv) {
      clearPairing();
      return;
    }
    clearSession();
    const run = startRun; // start()/clearPairing() while we wait make this result stale
    const live = () => run === startRun;
    recheck = (async () => {
      try {
        const info = await tv.server();
        if (!live()) return;
        setServer(info);
        await enterProfiles(tv, info, live);
      } catch (e) {
        if (isUnauthorized(e)) clearPairing("unpaired");
        else show(errorScreen(e, retry));
      } finally {
        recheck = null;
      }
    })();
  }

  function route(show: (s: Screen) => void, e: unknown, retry: () => void, signal?: AbortSignal): void {
    if (signal?.aborted || isAbort(e)) return;
    if (isUnauthorized(e)) {
      recheckDevice(retry, show);
      return;
    }
    show(errorScreen(e, retry));
  }

  const handleError = (e: unknown, retry: () => void, signal?: AbortSignal) => route(showError, e, retry, signal);
  const handleLoadError = (e: unknown, retry: () => void, signal?: AbortSignal) => route(replace, e, retry, signal);

  function go(s: Screen): void {
    const list = snapshot(entries());
    if (list[list.length - 1].screen.name === "error") list.pop();
    if (s.name === "home") {
      // Home is the root of a session: everything below it is discarded.
      const home = list.find((en) => en.screen.name === "home");
      setEntries([{ screen: s, focusId: home ? home.focusId : null }]);
      return;
    }
    const at = list.findIndex((en) => sameScreen(en.screen, s));
    if (at >= 0) {
      // Pop back to that entry; its saved focus stays, the screen object is the new one.
      setEntries(list.slice(0, at).concat({ screen: s, focusId: list[at].focusId }));
      return;
    }
    list.push({ screen: s, focusId: null });
    if (list.length > MAX_STACK) {
      const drop = list.findIndex((en, i) => en.screen.name !== "home" && i < list.length - 1);
      list.splice(drop, 1);
    }
    setEntries(list);
  }

  function openSection(section: Section): void {
    const list = entries();
    const home = list.find((en) => en.screen.name === "home") ?? { screen: { name: "home" } as Screen, focusId: null };
    if (section === "home") {
      setEntries([home]);
      return;
    }
    const topEntry = list[list.length - 1];
    const below = list[list.length - 2];
    if (topEntry.screen.name === "detail" && topEntry.screen.from === section && below && below.screen.name === section) {
      setEntries(list.slice(0, -1)); // the section entry keeps its saved focus
      return;
    }
    setEntries([home, { screen: { name: section }, focusId: null }]);
  }

  function replace(s: Screen): void {
    if (s.name === "home") {
      go(s);
      return;
    }
    // The replaced entry's focus belongs to the old screen, so the new one starts fresh.
    setEntries(entries().slice(0, -1).concat({ screen: s, focusId: null }));
  }

  const [exitPrompt, setExitPrompt] = createSignal(false);

  function back(): void {
    const list = entries();
    if (list.length <= 1) {
      setExitPrompt(true);
      return;
    }
    setEntries(list.slice(0, -1));
  }

  function restoreFocus(): string | null {
    const entry = top();
    const id = entry.focusId;
    if (id !== null) {
      // Mutate in place: consuming the snapshot is not a navigation and must not remount the screen.
      entry.focusId = null;
    }
    return id;
  }

  function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value as Promise<T>;
    const owner = cache;
    const value = load();
    const entry = { at: now(), value };
    owner.set(key, entry);
    value.catch(() => {
      if (owner.get(key) === entry) owner.delete(key);
    });
    return value;
  }

  function invalidate(key: string): void {
    cache.delete(key);
  }

  function memory<T>(key: string): { get(): T | undefined; set(v: T): void } {
    return {
      get: () => mem.get(key)?.value as T | undefined,
      set: (v) => void mem.set(key, { value: v, stale: mem.get(key)?.stale ?? false }),
    };
  }

  function markStale(): void {
    for (const m of mem.values()) m.stale = true;
  }

  return {
    screen: () => top().screen,
    stack: () => entries().map((en) => en.screen),
    starting,
    go,
    back,
    exitPrompt,
    confirmExit: () => {
      setExitPrompt(false);
      platform.exit();
    },
    cancelExit: () => setExitPrompt(false),
    replace,
    restoreFocus,
    api,
    server,
    profile,
    locked: () => server()?.lockedProfileId != null,
    start,
    savePairing,
    clearPairing,
    setSession,
    handleError,
    handleLoadError,
    notice,
    cached,
    invalidate,
    memory,
    markStale,
    isStale: (key) => mem.get(key)?.stale ?? false,
    clearStale: (key) => {
      const m = mem.get(key);
      if (m) m.stale = false;
    },
    openSection,
  };
}

export const AppContext = createContext<AppState>();

/** The app state provided by App.tsx. */
export function useApp(): AppState {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp: no AppContext provider");
  return app;
}
