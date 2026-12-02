import { cleanup, render, screen } from "@solidjs/testing-library";
import { createSignal, Show, type Component } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusNode, FocusRoot } from "./nav/solid";
import { NetworkError } from "@yomiwatch/sdk/api/errors";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import { App, loadPlayer, PlayerScreen } from "./App";
import type { PlayerProps } from "./screens/Player";
import { AppContext, type AppState } from "./state/app";
import { errorText, t } from "./i18n";
import type { KeyValueStore, Platform } from "./platform";

function deps(stored: Record<string, string>, server: () => Promise<unknown>) {
  const data = new Map(Object.entries(stored));
  const storage: KeyValueStore = {
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
  const platform: Platform = { name: "desktop", mapKey: () => null, exit: vi.fn(), keepAwake: () => {}, deviceName: () => "Browser", storage };
  const api = { server: vi.fn(server), putCapabilities: vi.fn(async () => undefined) };
  return {
    platform,
    api,
    makeApi: () => api as unknown as TvApi,
    detectCaps: async () => ({ video: [], audio: [], hdr10: false, hlg: false, dolbyVision: false, maxWidth: 1920 }),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("App", () => {
  it("shows the pairing placeholder without a stored pairing", async () => {
    // the real Pairing screen asks Connect for a code; keep that request pending, off the network
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const d = deps({}, async () => ({}));
    render(() => <App deps={d} />);
    await flush();
    expect(screen.getByTestId("screen-pairing")).toBeTruthy();
  });

  it("a new screen fades in: its wrapper has the fade-in class", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    const d = deps({}, async () => ({}));
    render(() => <App deps={d} />);
    await flush();
    expect(screen.getByTestId("screen-pairing").closest(".screen")!.classList.contains("screen--fade")).toBe(true);
  });

  it("unmounts the old screen before mounting the next one (same focus ids do not collide)", () => {
    const [s, setS] = createSignal({ n: 1 });
    render(() => (
      <FocusRoot>
        <FocusNode id="app" kind="column" index={0}>
          <Show when={s()} keyed>
            {(v) => (
              <FocusNode id="error/retry" kind="leaf" index={0}>
                <span>{`screen ${v.n}`}</span>
              </FocusNode>
            )}
          </Show>
        </FocusNode>
      </FocusRoot>
    ));
    expect(() => setS({ n: 2 })).not.toThrow();
    expect(screen.getByText("screen 2")).toBeTruthy();
  });

  describe("PlayerScreen (the player is loaded on demand: hls.js is a separate chunk)", () => {
    function fakeApp() {
      return { back: vi.fn(), replace: vi.fn(), handleError: vi.fn() } as unknown as AppState & {
        back: ReturnType<typeof vi.fn>;
        replace: ReturnType<typeof vi.fn>;
        handleError: ReturnType<typeof vi.fn>;
      };
    }
    function mountScreen(app: AppState, load: () => Promise<{ Player: Component<PlayerProps> }>) {
      render(() => (
        <AppContext.Provider value={app}>
          <FocusRoot>
            <PlayerScreen itemId={7} startSeconds={100} load={load} />
          </FocusRoot>
        </AppContext.Provider>
      ));
    }
    const Stub: Component<PlayerProps> = (p) => <div data-testid="stub-player">{`${p.itemId} ${p.startSeconds}`}</div>;

    it("shows Loading until the module is there, then the player", async () => {
      vi.useFakeTimers();
      let resolve!: (m: { Player: Component<PlayerProps> }) => void;
      mountScreen(fakeApp(), () => new Promise((r) => (resolve = r)));
      await vi.advanceTimersByTimeAsync(400);
      expect(document.querySelector(".loading__spinner")).not.toBeNull();
      resolve({ Player: Stub });
      await vi.advanceTimersByTimeAsync(0);
      expect(screen.getByTestId("stub-player").textContent).toBe("7 100");
      expect(document.querySelector(".loading")).toBeNull();
    });

    it("the default loader imports the real player module", async () => {
      const mod = await loadPlayer();
      expect(typeof mod.Player).toBe("function");
    });

    it("Back while loading goes back", async () => {
      const app = fakeApp();
      mountScreen(app, () => new Promise(() => undefined));
      await flush();
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      expect(app.back).toHaveBeenCalledTimes(1);
    });

    it("a failed load is a network error whose retry reopens the player", async () => {
      const app = fakeApp();
      mountScreen(app, () => Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
      await flush();
      expect(app.handleError).toHaveBeenCalledTimes(1);
      const [e, retry] = app.handleError.mock.calls[0] as [unknown, () => void];
      expect(e).toBeInstanceOf(NetworkError);
      retry();
      expect(app.replace).toHaveBeenCalledWith({ name: "player", itemId: 7, startSeconds: 100 });
    });
  });

  it("shows the error screen when the server is unreachable and retries", async () => {
    const d = deps({ serverUrl: "https://s.example.nl", deviceToken: "t" }, async () => {
      throw new NetworkError();
    });
    render(() => <App deps={d} />);
    await flush();
    expect(screen.getByText(errorText("network"))).toBeTruthy();
    d.api.server.mockResolvedValueOnce({ name: "S", version: "1", profiles: [] });
    screen.getByText(t("common.tryAgain"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await flush();
    expect(d.api.server).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("screen-profiles")).toBeTruthy();
  });

  it("Back on the bottom screen asks to exit over the screen; Cancel stays, Exit closes the app", async () => {
    const d = deps({ serverUrl: "https://s.example.nl", deviceToken: "t" }, async () => {
      throw new NetworkError();
    });
    render(() => <App deps={d} />);
    await flush();
    const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    press("Escape");
    expect(screen.getByText(t("exit.question"))).toBeTruthy();
    expect(screen.getByText(errorText("network"))).toBeTruthy(); // the screen stays below
    press("Enter"); // Cancel is focused
    expect(screen.queryByText(t("exit.question"))).toBeNull();
    expect(d.api.server).toHaveBeenCalledTimes(1); // the OK did not reach the screen's Try again
    expect(d.platform.exit).not.toHaveBeenCalled();
    press("Escape");
    press("ArrowRight");
    press("Enter");
    expect(d.platform.exit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(t("exit.question"))).toBeNull();
  });
});
