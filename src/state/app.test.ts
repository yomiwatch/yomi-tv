import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "@yomiwatch/sdk/api/errors";
import type { TokenSource, TvApi } from "@yomiwatch/sdk/api/tv";
import type { Capabilities, Profile, ServerInfo } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import type { KeyValueStore, Platform } from "../platform";
import { createAppState, type Screen } from "./app";

const CAPS: Capabilities = { video: ["h264"], audio: ["aac"], hdr10: false, hlg: false, dolbyVision: false, maxWidth: 1920 };
const anna: Profile = { id: 1, name: "Anna", color: "amber", hasPin: false };
const ben: Profile = { id: 2, name: "Ben", color: "blue", hasPin: true };
const info = (profiles: Profile[]): ServerInfo => ({ name: "Home server", version: "1.0", profiles });

function memoryStore(init: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(init));
  return {
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
}

const PAIRED = { serverUrl: "https://media.example.nl", deviceToken: "dev-1" };

function setup(opts: { stored?: Record<string, string>; profiles?: Profile[] } = {}) {
  const store = memoryStore(opts.stored ?? PAIRED);
  const platform: Platform = {
    name: "desktop",
    mapKey: () => null,
    exit: vi.fn(),
    keepAwake: () => {},
    deviceName: () => "Browser",
    storage: store,
  };
  const api = {
    server: vi.fn(async (_ms?: number) => info(opts.profiles ?? [anna, ben])),
    putCapabilities: vi.fn(async () => undefined),
    selectProfile: vi.fn(async () => ({ sessionToken: "sess-1" })),
  };
  let tokens: TokenSource | null = null;
  const makeApi = vi.fn((_base: string, src: TokenSource) => {
    tokens = src;
    return api as unknown as TvApi;
  });
  let focus: string | null = null;
  let clock = 1_000_000;
  const app = createAppState({
    platform,
    makeApi,
    detectCaps: async () => CAPS,
    currentFocus: () => focus,
    now: () => clock,
  });
  return {
    app,
    api,
    store,
    platform,
    makeApi,
    tokens: () => tokens,
    setFocus: (id: string | null) => (focus = id),
    advance: (ms: number) => (clock += ms),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));
const names = (stack: readonly Screen[]) =>
  stack.map((s) => ("itemId" in s ? `${s.name} ${s.itemId}` : s.name));

afterEach(() => vi.restoreAllMocks());

describe("start with a LAN address", () => {
  const LAN = "https://lan.abc.yomi.direct:8098";
  const PUB = "https://abc.yomi.direct:8098";
  const stored = { serverUrl: PUB, deviceToken: "dev-1", lanUrl: LAN };

  it("starts on the LAN URL when it answers", async () => {
    const { app, makeApi } = setup({ stored });
    await app.start();
    expect(makeApi.mock.calls.map((c) => c[0])).toEqual([LAN]);
    expect(app.screen().name).toBe("profiles");
  });

  it("falls back to the public URL", async () => {
    const { app, api, makeApi } = setup({ stored });
    api.server.mockRejectedValueOnce(new NetworkError());
    await app.start();
    await flush();
    expect(makeApi.mock.calls.map((c) => c[0])).toEqual([LAN, PUB]);
    expect(app.screen().name).toBe("profiles");
    expect(api.server.mock.calls.map((c) => c[0])).toEqual([3000, 15000]);
  });

  it("derives the LAN name for a TV paired before the LAN name existed", async () => {
    const { app, makeApi } = setup({ stored: { serverUrl: PUB, deviceToken: "dev-1" } });
    await app.start();
    expect(makeApi.mock.calls[0][0]).toBe(LAN);
  });

  it("all addresses failing shows the error screen", async () => {
    const { app, api } = setup({ stored });
    api.server.mockRejectedValue(new NetworkError());
    await app.start();
    expect(app.screen()).toMatchObject({ name: "error", code: "network" });
  });

  it("stores the url and lanUrl the server reports", async () => {
    const { app, api, store } = setup({ stored });
    api.server.mockResolvedValueOnce({ ...info([anna, ben]), url: "https://abc.yomi.direct:9443", lanUrl: "https://lan.abc.yomi.direct:9443" });
    await app.start();
    expect(store.data.get("serverUrl")).toBe("https://abc.yomi.direct:9443");
    expect(store.data.get("lanUrl")).toBe("https://lan.abc.yomi.direct:9443");
  });

  it("never stores a reported url or lanUrl that is not https", async () => {
    const { app, api, store } = setup({ stored });
    api.server.mockResolvedValueOnce({ ...info([anna, ben]), url: "http://abc.yomi.direct:9443", lanUrl: "http://192.168.1.5:8098" });
    await app.start();
    expect(store.data.get("serverUrl")).toBe(PUB);
    expect(store.data.get("lanUrl")).toBe(LAN);
  });

  it("keeps a stored external port when the server reports the TV-port fallback", async () => {
    const EXT = "https://abc.yomi.direct:9443";
    const { app, api, store } = setup({ stored: { ...stored, serverUrl: EXT } });
    api.server.mockResolvedValueOnce({ ...info([anna, ben]), url: PUB, lanUrl: LAN });
    await app.start();
    expect(store.data.get("serverUrl")).toBe(EXT);
  });

  it("an empty lanUrl removes the stored one", async () => {
    const { app, api, store } = setup({ stored });
    api.server.mockResolvedValueOnce({ ...info([anna, ben]), url: PUB, lanUrl: "" });
    await app.start();
    expect(store.data.has("lanUrl")).toBe(false);
    expect(store.data.get("serverUrl")).toBe(PUB);
  });

  it("savePairing stores the lanUrl; clearPairing removes it", () => {
    const { app, store } = setup({ stored: {} });
    app.savePairing(PUB, "dev-2", LAN);
    expect(store.data.get("lanUrl")).toBe(LAN);
    app.clearPairing();
    expect(store.data.has("lanUrl")).toBe(false);
  });
});

describe("minimum server API level", () => {
  it("shows the too-old screen, with a retry that starts again", async () => {
    const { app, api } = setup();
    api.server.mockResolvedValueOnce({ ...info([anna, ben]), apiLevel: 0 });
    await app.start();
    await flush();
    const s = app.screen();
    expect(s).toMatchObject({ name: "error", code: "server_too_old" });
    expect(api.selectProfile).not.toHaveBeenCalled();
    (s as { retry?: () => void }).retry!();
    await flush();
    expect(app.screen().name).toBe("profiles");
  });

  it("lets a server without apiLevel through", async () => {
    const { app } = setup();
    await app.start();
    expect(app.screen().name).toBe("profiles");
  });
});

describe("start", () => {
  it("goes to pairing without a stored pairing", async () => {
    const { app, api } = setup({ stored: {} });
    await app.start();
    expect(app.screen().name).toBe("pairing");
    expect(app.api()).toBeNull();
    expect(api.server).not.toHaveBeenCalled();
  });

  it("shows profiles for a server with 2 profiles and reports the capabilities once", async () => {
    const { app, api, makeApi, tokens } = setup();
    await app.start();
    await flush();
    expect(app.screen().name).toBe("profiles");
    expect(app.server()?.profiles).toHaveLength(2);
    expect(api.putCapabilities).toHaveBeenCalledTimes(1);
    expect(api.putCapabilities).toHaveBeenCalledWith(CAPS);
    expect(makeApi).toHaveBeenCalledWith(PAIRED.serverUrl, expect.anything());
    expect(tokens()!.device()).toBe("dev-1");
    expect(tokens()!.session()).toBeNull();
  });

  it("only warns when reporting the capabilities fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { app, api } = setup();
    api.putCapabilities.mockRejectedValueOnce(new NetworkError());
    await app.start();
    await flush();
    expect(app.screen().name).toBe("profiles");
    expect(warn).toHaveBeenCalled();
  });

  it("selects a single profile without PIN and goes home", async () => {
    const { app, api, tokens } = setup({ profiles: [anna] });
    await app.start();
    expect(api.selectProfile).toHaveBeenCalledWith(1);
    expect(app.screen().name).toBe("home");
    expect(app.profile()).toEqual(anna);
    expect(tokens()!.session()).toBe("sess-1");
  });

  it("shows profiles for a single profile with a PIN", async () => {
    const { app, api } = setup({ profiles: [ben] });
    await app.start();
    expect(api.selectProfile).not.toHaveBeenCalled();
    expect(app.screen().name).toBe("profiles");
  });

  it("clears the pairing on 401 and shows the unpaired notice", async () => {
    const { app, api, store } = setup();
    api.server.mockRejectedValueOnce(new ApiError(401, "unauthorized"));
    await app.start();
    expect(store.data.size).toBe(0);
    expect(app.screen().name).toBe("pairing");
    expect(app.api()).toBeNull();
    expect(app.notice()).toBe(t("pairing.unpaired"));
  });

  it("shows the network error and retries with start", async () => {
    const { app, api } = setup();
    api.server.mockRejectedValueOnce(new NetworkError());
    await app.start();
    const s = app.screen();
    expect(s).toMatchObject({ name: "error", code: "network", detail: PAIRED.serverUrl });
    if (s.name !== "error") throw new Error("expected error screen");
    s.retry!();
    await flush();
    expect(api.server).toHaveBeenCalledTimes(2);
    expect(app.screen().name).toBe("profiles");
  });

  it("reports starting() while the server check runs", async () => {
    const { app, api } = setup();
    let resolve!: (v: ServerInfo) => void;
    api.server.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const done = app.start();
    expect(app.starting()).toBe(true);
    resolve(info([anna, ben]));
    await done;
    expect(app.starting()).toBe(false);
  });
});

describe("pairing and session", () => {
  it("savePairing stores both keys and creates the api", () => {
    const { app, store, makeApi } = setup({ stored: {} });
    app.savePairing("https://tv.example.nl", "dev-9");
    expect(store.data.get("serverUrl")).toBe("https://tv.example.nl");
    expect(store.data.get("deviceToken")).toBe("dev-9");
    expect(makeApi).toHaveBeenCalledWith("https://tv.example.nl", expect.anything());
    expect(app.api()).not.toBeNull();
  });

  it("keeps the session token in memory only", async () => {
    const { app, store, tokens } = setup();
    await app.start();
    app.setSession(anna, "sess-7");
    expect(tokens()!.session()).toBe("sess-7");
    expect(app.profile()).toEqual(anna);
    expect([...store.data.values()]).not.toContain("sess-7");
  });
});

describe("handleError", () => {
  async function onHome() {
    const ctx = setup({ profiles: [anna] });
    await ctx.app.start();
    expect(ctx.app.screen().name).toBe("home");
    return ctx;
  }

  it("401 with the device still valid → profiles", async () => {
    const { app, api } = await onHome();
    api.server.mockResolvedValue(info([anna, ben])); // a second profile appeared: the list is shown
    app.handleError(new ApiError(401, "unauthorized"), () => {});
    await flush();
    expect(api.server).toHaveBeenCalledTimes(2);
    expect(app.screen().name).toBe("profiles");
    expect(app.profile()).toBeNull();
  });

  it("401 with the device revoked → pairing with the unpaired notice", async () => {
    const { app, api, store } = await onHome();
    api.server.mockRejectedValueOnce(new ApiError(401, "unauthorized"));
    app.handleError(new ApiError(401, "unauthorized"), () => {});
    await flush();
    expect(app.screen().name).toBe("pairing");
    expect(store.data.size).toBe(0);
    expect(app.notice()).toBe(t("pairing.unpaired"));
  });

  it("NetworkError → error screen with the given retry", async () => {
    const { app } = await onHome();
    const retry = vi.fn();
    app.handleError(new NetworkError(), retry);
    const s = app.screen();
    expect(s).toMatchObject({ name: "error", code: "network" });
    if (s.name === "error") s.retry!();
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("other ApiError → error screen with its code", async () => {
    const { app } = await onHome();
    app.handleError(new ApiError(503, "transcoder_busy"), () => {});
    expect(app.screen()).toMatchObject({ name: "error", code: "transcoder_busy" });
    const s = app.screen();
    expect(s.name === "error" && typeof s.retry).toBe("function");
  });

  it.each(["item_not_found", "age_restricted"])("%s can never succeed on a retry: the error has no retry", async (code) => {
    const { app } = await onHome();
    app.go({ name: "detail", itemId: 7 });
    app.handleLoadError(new ApiError(404, code), () => {});
    const s = app.screen();
    expect(s).toMatchObject({ name: "error", code });
    expect(s.name === "error" && s.retry).toBeUndefined();
  });

  it("ignores a failure of a request the caller aborted itself", async () => {
    const { app } = await onHome();
    const ctrl = new AbortController();
    ctrl.abort();
    app.handleError(new NetworkError(), () => {}, ctrl.signal);
    app.handleError(new DOMException("aborted", "AbortError"), () => {});
    expect(app.screen().name).toBe("home");
  });

  it("ignores an aborted NetworkError without a signal", async () => {
    const { app } = await onHome();
    app.handleError(new NetworkError("aborted", true), () => {});
    expect(app.screen().name).toBe("home");
    expect(names(app.stack())).toEqual(["home"]);
  });

  it("pushes the error over the bottom screen, so back returns to it", async () => {
    const { app, platform } = await onHome();
    app.handleError(new NetworkError(), () => {});
    expect(names(app.stack())).toEqual(["home", "error"]);
    app.back();
    expect(app.screen().name).toBe("home");
    expect(platform.exit).not.toHaveBeenCalled();
  });

  it("a bottom screen's own failed load: the error replaces it, so Back asks to exit instead of reloading", async () => {
    const { app } = await onHome();
    const retry = vi.fn(() => app.replace({ name: "home" }));
    app.handleLoadError(new NetworkError(), retry);
    expect(names(app.stack())).toEqual(["error"]);
    app.back();
    expect(app.exitPrompt()).toBe(true);
    app.cancelExit();
    const s = app.screen();
    if (s.name !== "error") throw new Error("expected error screen");
    s.retry!();
    expect(names(app.stack())).toEqual(["home"]);
  });

  it("a failed load above the bottom replaces the failing screen, so Back returns below it", async () => {
    const { app, platform } = await onHome();
    app.go({ name: "detail", itemId: 7 });
    app.handleLoadError(new ApiError(500, "internal_error"), () => {});
    expect(names(app.stack())).toEqual(["home", "error"]);
    app.back();
    expect(app.screen().name).toBe("home");
    expect(platform.exit).not.toHaveBeenCalled();
  });

  it("handleLoadError ignores aborted requests and re-checks the device on 401", async () => {
    const { app, api } = await onHome();
    app.handleLoadError(new NetworkError("aborted", true), () => {});
    expect(names(app.stack())).toEqual(["home"]);
    api.server.mockResolvedValue(info([anna, ben]));
    app.handleLoadError(new ApiError(401, "unauthorized"), () => {});
    await flush();
    expect(api.server).toHaveBeenCalledTimes(2);
    expect(app.screen().name).toBe("profiles");
  });

  it("a load 401 whose re-check cannot reach the server: Back on the error asks to exit", async () => {
    const { app, api } = await onHome();
    api.server.mockRejectedValueOnce(new NetworkError());
    app.handleLoadError(new ApiError(401, "unauthorized"), () => {});
    await flush();
    expect(names(app.stack())).toEqual(["error"]);
    app.back();
    expect(app.exitPrompt()).toBe(true);
  });

  it("an error that is not from the API or the network shows code unknown", async () => {
    const { app } = await onHome();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    app.handleError(new TypeError("x is undefined"), () => {});
    expect(app.screen()).toMatchObject({ name: "error", code: "unknown" });
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("an error pushed over the bottom profiles screen: go(profiles) pops back to the one entry", async () => {
    const { app } = setup({ profiles: [anna, ben] });
    await app.start();
    expect(names(app.stack())).toEqual(["profiles"]);
    app.handleError(new NetworkError(), () => app.go({ name: "profiles" }));
    expect(names(app.stack())).toEqual(["profiles", "error"]);
    const s = app.screen();
    if (s.name === "error") s.retry!();
    expect(names(app.stack())).toEqual(["profiles"]);
  });

  it("an error that replaced profiles above home: go(profiles) takes the error's place", async () => {
    const { app } = await onHome();
    app.go({ name: "profiles" });
    app.handleError(new NetworkError(), () => app.go({ name: "profiles" }));
    expect(names(app.stack())).toEqual(["home", "error"]);
    const s = app.screen();
    if (s.name === "error") s.retry!();
    expect(names(app.stack())).toEqual(["home", "profiles"]);
  });

  it("go() from an error that is the only entry replaces it", async () => {
    const { app } = await onHome();
    app.handleLoadError(new NetworkError(), () => app.go({ name: "profiles" }));
    expect(names(app.stack())).toEqual(["error"]);
    const s = app.screen();
    if (s.name === "error") s.retry!();
    expect(names(app.stack())).toEqual(["profiles"]);
  });

  it("replaces a failing screen above the bottom", async () => {
    const { app } = await onHome();
    app.go({ name: "detail", itemId: 7 });
    app.handleError(new ApiError(404, "item_not_found"), () => {});
    expect(names(app.stack())).toEqual(["home", "error"]);
  });
});

describe("navigation stack", () => {
  async function onHome() {
    const ctx = setup({ profiles: [anna] });
    await ctx.app.start();
    return ctx;
  }

  it("back() on the bottom screen asks to exit; confirmExit() exits", async () => {
    const { app, platform } = await onHome();
    expect(app.exitPrompt()).toBe(false);
    app.back();
    expect(app.exitPrompt()).toBe(true);
    expect(platform.exit).not.toHaveBeenCalled();
    expect(app.screen().name).toBe("home");
    app.confirmExit();
    expect(platform.exit).toHaveBeenCalledTimes(1);
  });

  it("cancelExit() closes the question and stays", async () => {
    const { app, platform } = await onHome();
    app.back();
    app.cancelExit();
    expect(app.exitPrompt()).toBe(false);
    expect(platform.exit).not.toHaveBeenCalled();
    expect(app.screen().name).toBe("home");
  });

  it("back() pops a pushed screen", async () => {
    const { app, platform } = await onHome();
    app.go({ name: "detail", itemId: 7 });
    expect(app.screen()).toEqual({ name: "detail", itemId: 7 });
    app.back();
    expect(app.screen().name).toBe("home");
    expect(platform.exit).not.toHaveBeenCalled();
  });

  it("replace() swaps the top screen", async () => {
    const { app } = await onHome();
    app.go({ name: "detail", itemId: 7 });
    app.replace({ name: "player", itemId: 7, startSeconds: 0 });
    expect(names(app.stack())).toEqual(["home", "player 7"]);
  });

  it("restores the focus once after back()", async () => {
    const { app, setFocus } = await onHome();
    setFocus("row-recent/3");
    app.go({ name: "detail", itemId: 7 });
    expect(app.restoreFocus()).toBeNull();
    setFocus("detail/play");
    app.back();
    expect(app.restoreFocus()).toBe("row-recent/3");
    expect(app.restoreFocus()).toBeNull();
  });

  it("go() to a screen already on the stack pops back to it", async () => {
    const { app } = await onHome();
    app.go({ name: "detail", itemId: 7 });
    app.go({ name: "detail", itemId: 9 });
    app.go({ name: "home" });
    expect(names(app.stack())).toEqual(["home"]);

    app.go({ name: "detail", itemId: 7 });
    app.go({ name: "detail", itemId: 9 });
    expect(names(app.stack())).toEqual(["home", "detail 7", "detail 9"]);
    app.go({ name: "detail", itemId: 7 });
    expect(names(app.stack())).toEqual(["home", "detail 7"]);
  });

  it("go() tells collections apart by id", async () => {
    const { app } = await onHome();
    app.go({ name: "collection", id: 1 });
    app.go({ name: "collection", id: 2 });
    expect(app.stack().length).toBe(3);
    app.go({ name: "collection", id: 1 });
    expect(app.stack().length).toBe(2);
  });

  it("keeps the focus of the entry go() pops back to", async () => {
    const { app, setFocus } = await onHome();
    setFocus("row-recent/3");
    app.go({ name: "detail", itemId: 7 });
    app.go({ name: "detail", itemId: 9 });
    app.go({ name: "home" });
    expect(app.restoreFocus()).toBe("row-recent/3");
  });

  it("caps the stack at 10 entries and never drops home", async () => {
    const { app } = await onHome();
    for (let i = 1; i <= 12; i++) app.go({ name: "detail", itemId: i });
    const stack = app.stack();
    expect(stack).toHaveLength(10);
    expect(stack[0].name).toBe("home");
    expect(names(stack).slice(1)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => `detail ${i}`));
  });

  it("starts home at its first focus after switching profile", async () => {
    const { app, setFocus } = await onHome();
    setFocus("row-recent/3");
    app.go({ name: "profiles" });
    app.setSession(ben, "sess-2");
    app.go({ name: "home" });
    expect(app.restoreFocus()).toBeNull();
  });

  it("makes home the bottom of the stack when coming from profiles", async () => {
    const { app } = setup();
    await app.start();
    app.go({ name: "pin", profile: ben });
    app.setSession(ben, "sess-2");
    app.go({ name: "home" });
    expect(names(app.stack())).toEqual(["home"]);
  });
});

describe("cached", () => {
  it("serves within the TTL and reloads after it and after setSession", async () => {
    const { app, advance } = setup();
    await app.start();
    let n = 0;
    const load = vi.fn(async () => ++n);
    expect(await app.cached("home", 60_000, load)).toBe(1);
    advance(59_000);
    expect(await app.cached("home", 60_000, load)).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
    advance(2_000);
    expect(await app.cached("home", 60_000, load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
    app.setSession(anna, "sess-3");
    expect(await app.cached("home", 60_000, load)).toBe(3);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("invalidate(key) makes the next cached() load again, only for that key", async () => {
    const { app } = setup();
    await app.start();
    let n = 0;
    const home = vi.fn(async () => ++n);
    const other = vi.fn(async () => "o");
    await app.cached("home", 60_000, home);
    await app.cached("other", 60_000, other);
    app.invalidate("home");
    expect(await app.cached("home", 60_000, home)).toBe(2);
    await app.cached("other", 60_000, other);
    expect(home).toHaveBeenCalledTimes(2);
    expect(other).toHaveBeenCalledTimes(1);
    app.invalidate("nothing-there"); // no-op
  });

  it("does not keep a failed load", async () => {
    const { app } = setup();
    const load = vi.fn().mockRejectedValueOnce(new NetworkError()).mockResolvedValueOnce("ok");
    await expect(app.cached("home", 60_000, load)).rejects.toBeInstanceOf(NetworkError);
    expect(await app.cached("home", 60_000, load)).toBe("ok");
  });

  it("is cleared by clearPairing", async () => {
    const { app } = setup();
    const load = vi.fn(async () => "x");
    await app.cached("home", 60_000, load);
    app.clearPairing();
    await app.cached("home", 60_000, load);
    expect(load).toHaveBeenCalledTimes(2);
    expect(app.notice()).toBeNull();
    expect(app.screen().name).toBe("pairing");
  });
});

describe("sections and browse memory", () => {
  async function onHome() {
    const ctx = setup({ profiles: [anna] });
    await ctx.app.start();
    return ctx;
  }

  it("sections are siblings: [home, section] or [home]", async () => {
    const { app } = await onHome();
    app.openSection("movies");
    expect(names(app.stack())).toEqual(["home", "movies"]);
    app.openSection("series");
    expect(names(app.stack())).toEqual(["home", "series"]);
    app.openSection("home");
    expect(names(app.stack())).toEqual(["home"]);
  });

  it("pops from a detail back to its own section, keeping the section's focus", async () => {
    const { app, setFocus } = await onHome();
    app.openSection("movies");
    setFocus("grid/12");
    app.go({ name: "detail", itemId: 7, from: "movies" });
    setFocus("detail/play");
    app.openSection("movies");
    expect(names(app.stack())).toEqual(["home", "movies"]);
    expect(app.restoreFocus()).toBe("grid/12");
  });

  it("opens another section fresh from a detail", async () => {
    const { app } = await onHome();
    app.openSection("movies");
    app.go({ name: "detail", itemId: 7, from: "movies" });
    app.openSection("favorites");
    expect(names(app.stack())).toEqual(["home", "favorites"]);
  });

  it("memory survives go/back and is cleared by setSession and clearPairing", async () => {
    const { app } = await onHome();
    const m = app.memory<number>("x");
    expect(m.get()).toBeUndefined();
    m.set(1);
    app.go({ name: "detail", itemId: 7 });
    app.back();
    expect(app.memory<number>("x").get()).toBe(1);
    app.setSession(anna, "s2");
    expect(app.memory<number>("x").get()).toBeUndefined();
    app.memory<number>("x").set(2);
    app.clearPairing();
    expect(app.memory<number>("x").get()).toBeUndefined();
  });

  it("markStale flags every entry until clearStale", async () => {
    const { app } = await onHome();
    app.memory("x").set(1);
    app.memory("y").set(1);
    expect(app.isStale("x")).toBe(false);
    app.markStale();
    expect(app.isStale("x")).toBe(true);
    expect(app.isStale("y")).toBe(true);
    app.clearStale("x");
    expect(app.isStale("x")).toBe(false);
    expect(app.isStale("y")).toBe(true);
  });
});

describe("a TV locked to a profile", () => {
  const tom: Profile = { id: 3, name: "Tom", color: "green", hasPin: true };
  const lockedInfo = (p: Profile): ServerInfo => ({ ...info([p]), lockedProfileId: p.id });

  it("a locked TV with a PIN starts on the PIN screen", async () => {
    const { app, api } = setup();
    api.server.mockResolvedValue(lockedInfo(tom));
    await app.start();
    expect(app.stack()).toEqual([{ name: "pin", profile: tom }]);
  });

  it("a locked TV without a PIN starts at home", async () => {
    const free = { ...tom, hasPin: false };
    const { app, api } = setup();
    api.server.mockResolvedValue(lockedInfo(free));
    await app.start();
    expect(api.selectProfile).toHaveBeenCalledWith(free.id);
    expect(app.screen().name).toBe("home");
  });

  it("an unlocked single profile with a PIN still shows the list", async () => {
    const { app, api } = setup();
    api.server.mockResolvedValue({ ...info([tom]), lockedProfileId: null });
    await app.start();
    expect(names(app.stack())).toEqual(["profiles"]);
  });

  it("a 401 on a locked TV goes to the locked profile, not the list", async () => {
    const { app, api } = setup({ profiles: [anna] });
    await app.start();
    expect(app.screen().name).toBe("home");
    api.server.mockResolvedValue(lockedInfo(tom));
    app.handleError(new ApiError(401, "unauthorized"), () => {});
    await flush();
    expect(app.stack()).toEqual([{ name: "pin", profile: tom }]);
  });

  it("a locked profile missing from the list shows an error, never the list", async () => {
    const { app, api } = setup();
    api.server.mockResolvedValue({ ...info([anna, ben]), lockedProfileId: 99 });
    await app.start();
    expect(app.screen().name).toBe("error");
    expect(names(app.stack())).not.toContain("profiles");
  });

  it("a failed select on a locked no-PIN profile shows an error with retry, never the list", async () => {
    const free = { ...tom, hasPin: false };
    const { app, api } = setup();
    api.server.mockResolvedValue(lockedInfo(free));
    api.selectProfile.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    await app.start();
    expect(names(app.stack())).toEqual(["error"]);
    const s = app.screen();
    expect(s.name === "error" && typeof s.retry).toBe("function");
  });

  it("Back on the bottom PIN screen of a locked TV asks to exit", async () => {
    const { app, api } = setup();
    api.server.mockResolvedValue(lockedInfo(tom));
    await app.start();
    app.back();
    expect(app.exitPrompt()).toBe(true);
    expect(names(app.stack())).toEqual(["pin"]);
  });

  it("locked() follows the server", async () => {
    const { app, api } = setup();
    expect(app.locked()).toBe(false);
    await app.start();
    expect(app.locked()).toBe(false);
    api.server.mockResolvedValue(lockedInfo(tom));
    await app.start();
    expect(app.locked()).toBe(true);
  });
});
