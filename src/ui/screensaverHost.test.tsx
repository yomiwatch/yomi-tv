import { cleanup, render } from "@solidjs/testing-library";
import { ApiError, NetworkError } from "@yomiwatch/sdk/api/errors";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Item } from "@yomiwatch/sdk/api/types";
import { createSignal, type JSX } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FocusTree } from "../nav/engine";
import { FocusNode, FocusRoot, useFocusTree } from "../nav/solid";
import { platform } from "../platform";
import { AppContext, type AppState, type Screen } from "../state/app";
import { awake } from "../state/awake";
import { IDLE_MS } from "../state/idle";
import { ExitDialog } from "./ExitDialog";
import { ScreensaverHost } from "./ScreensaverHost";

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
const release = (key: string) => window.dispatchEvent(new KeyboardEvent("keyup", { key }));
const overlay = () => document.querySelector(".ss");

function item(id: number): Item {
  return {
    id,
    kind: "movie",
    title: `Title ${id}`,
    year: 2026,
    addedAt: 0,
    images: { poster: "", backdrop: `/b${id}`, logo: "", still: "" },
    favorite: false,
  };
}

type Answer = () => Promise<{ items: Item[] }>;

function fakeApp(answers: Answer[] = [async () => ({ items: [item(1), item(2)] })]) {
  let n = 0;
  const api = {
    screensaver: vi.fn(() => answers[Math.min(n++, answers.length - 1)]()),
    absolute: (p: string) => `http://s${p}`,
  };
  const [screen, setScreen] = createSignal<Screen>({ name: "home" });
  const [profile, setProfile] = createSignal<{ id: number; name: string; color: string; hasPin: boolean } | null>({
    id: 1,
    name: "Jesse",
    color: "amber",
    hasPin: false,
  });
  const app = {
    api: () => api as unknown as TvApi,
    profile,
    screen,
    handleError: vi.fn(),
  };
  return { app, api, setScreen, setProfile };
}

function mount(f: ReturnType<typeof fakeApp>, extra?: () => JSX.Element) {
  let tree!: FocusTree;
  const Probe = () => {
    tree = useFocusTree();
    return null;
  };
  render(() => (
    <AppContext.Provider value={f.app as unknown as AppState}>
      <FocusRoot>
        <Probe />
        <FocusNode id="home" kind="column" index={0}>
          <FocusNode id="home/a" kind="leaf" index={0} />
          <FocusNode id="home/b" kind="leaf" index={1} />
        </FocusNode>
      </FocusRoot>
      {extra?.()}
      <ScreensaverHost />
    </AppContext.Provider>
  ));
  return { tree: () => tree };
}

let keepAwake: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  keepAwake = vi.spyOn(platform, "keepAwake");
});
afterEach(() => {
  cleanup();
  awake.hold("playback", false);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("ScreensaverHost", () => {
  it("keeps the TV awake with a session, and lets go when removed", () => {
    mount(fakeApp());
    expect(keepAwake).toHaveBeenLastCalledWith(true);
    cleanup();
    expect(keepAwake).toHaveBeenLastCalledWith(false);
  });

  it("shows the overlay after 2 min on home; a key closes it and the home focus is unchanged", async () => {
    const f = fakeApp();
    const m = mount(f);
    m.tree().focus("home/b");
    expect(m.tree().current()).toBe("home/b");
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
    expect(overlay()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(f.api.screensaver).toHaveBeenCalledTimes(1);
    expect(overlay()).not.toBeNull();
    press("ArrowUp");
    expect(overlay()).toBeNull();
    expect(m.tree().current()).toBe("home/b");
    release("ArrowUp");
    // the idle timer starts again: a full period after the close
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
    expect(overlay()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(overlay()).not.toBeNull();
    expect(f.api.screensaver).toHaveBeenCalledTimes(2);
  });

  it.each<Screen>([
    { name: "profiles" },
    { name: "pin", profile: { id: 1, name: "Jesse", color: "amber", hasPin: true } },
  ])("on $name reached with a session (Switch profile) the TV's own screensaver is on; back on home it is off", async (s) => {
    const f = fakeApp();
    mount(f);
    expect(keepAwake).toHaveBeenLastCalledWith(true);
    f.setScreen(s);
    expect(keepAwake).toHaveBeenLastCalledWith(false);
    f.setScreen({ name: "home" });
    expect(keepAwake).toHaveBeenLastCalledWith(true);
  });

  it("a held key: its repeats after the close reach nothing; after its keyup keys work again", async () => {
    const f = fakeApp();
    const m = mount(f);
    m.tree().focus("home/a");
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(overlay()).not.toBeNull();
    press("ArrowDown");
    expect(overlay()).toBeNull();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", repeat: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", repeat: true }));
    expect(m.tree().current()).toBe("home/a");
    release("ArrowDown");
    press("ArrowDown");
    expect(m.tree().current()).toBe("home/b");
  });

  it("not while a title plays; after playback stops, a full period", async () => {
    const f = fakeApp();
    mount(f);
    awake.hold("playback", true);
    await vi.advanceTimersByTimeAsync(3 * IDLE_MS);
    expect(f.api.screensaver).not.toHaveBeenCalled();
    expect(overlay()).toBeNull();
    awake.hold("playback", false);
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
    expect(overlay()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(overlay()).not.toBeNull();
  });

  it.each<Screen>([
    { name: "profiles" },
    { name: "pairing" },
    { name: "manualAddress" },
    { name: "pin", profile: { id: 1, name: "Jesse", color: "amber", hasPin: true } },
  ])("never on the $name screen", async (s) => {
    const f = fakeApp();
    f.setScreen(s);
    mount(f);
    await vi.advanceTimersByTimeAsync(3 * IDLE_MS);
    expect(f.api.screensaver).not.toHaveBeenCalled();
    expect(overlay()).toBeNull();
  });

  it("never without a profile; the TV's own screensaver stays on", async () => {
    const f = fakeApp();
    f.setProfile(null);
    mount(f);
    await vi.advanceTimersByTimeAsync(3 * IDLE_MS);
    expect(f.api.screensaver).not.toHaveBeenCalled();
    expect(keepAwake).not.toHaveBeenCalledWith(true);
  });

  it("a 404 (older server): no overlay, the TV's own screensaver back on; a later success shows it", async () => {
    const f = fakeApp([
      async () => {
        throw new ApiError(404, "not_found");
      },
      async () => ({ items: [item(1)] }),
    ]);
    mount(f);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(overlay()).toBeNull();
    expect(keepAwake).toHaveBeenLastCalledWith(false);
    expect(f.app.handleError).not.toHaveBeenCalled();
    // no retry until the next idle period
    await vi.advanceTimersByTimeAsync(3 * IDLE_MS);
    expect(f.api.screensaver).toHaveBeenCalledTimes(1);
    press("ArrowDown");
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(keepAwake).toHaveBeenLastCalledWith(true);
    expect(overlay()).not.toBeNull();
  });

  it("a failed list keeps the TV's own screensaver on across screen changes, until a later success", async () => {
    const f = fakeApp([
      async () => {
        throw new NetworkError("down");
      },
      async () => ({ items: [item(1)] }),
    ]);
    mount(f);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(keepAwake).toHaveBeenLastCalledWith(false);
    keepAwake.mockClear();
    f.setScreen({ name: "movies" });
    f.setScreen({ name: "home" });
    expect(keepAwake).not.toHaveBeenCalledWith(true);
    press("ArrowDown"); // a new idle period
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(keepAwake).toHaveBeenLastCalledWith(true);
    expect(overlay()).not.toBeNull();
  });

  describe("in the background (another app, source or the TV's home)", () => {
    let isHidden = false;
    const setHidden = (h: boolean) => {
      isHidden = h;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    beforeEach(() => {
      isHidden = false;
      Object.defineProperty(document, "hidden", { configurable: true, get: () => isHidden });
    });
    afterEach(() => {
      delete (document as { hidden?: boolean }).hidden; // back to Document.prototype's getter
    });

    it("the timer pauses; back in front, a full period before the overlay", async () => {
      const f = fakeApp();
      mount(f);
      await vi.advanceTimersByTimeAsync(IDLE_MS / 2);
      setHidden(true);
      await vi.advanceTimersByTimeAsync(3 * 60_000);
      expect(f.api.screensaver).not.toHaveBeenCalled();
      setHidden(false);
      expect(overlay()).toBeNull();
      await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
      expect(f.api.screensaver).not.toHaveBeenCalled();
      expect(overlay()).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(overlay()).not.toBeNull();
    });

    it("an open overlay closes when the app goes to the background", async () => {
      const f = fakeApp();
      mount(f);
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect(overlay()).not.toBeNull();
      setHidden(true);
      expect(overlay()).toBeNull();
      setHidden(false);
      expect(overlay()).toBeNull();
    });
  });

  it("a network error: no overlay, the TV's own screensaver back on, no error screen", async () => {
    const f = fakeApp([
      async () => {
        throw new NetworkError("down");
      },
    ]);
    mount(f);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(overlay()).toBeNull();
    expect(keepAwake).toHaveBeenLastCalledWith(false);
    expect(f.app.handleError).not.toHaveBeenCalled();
  });

  it("an empty list: no overlay, the TV's own screensaver back on", async () => {
    const f = fakeApp([async () => ({ items: [] })]);
    mount(f);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(overlay()).toBeNull();
    expect(keepAwake).toHaveBeenLastCalledWith(false);
  });

  it("a 401 goes to the app's error handling (re-checks the device)", async () => {
    const e = new ApiError(401, "unauthorized");
    const f = fakeApp([
      async () => {
        throw e;
      },
    ]);
    mount(f);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(overlay()).toBeNull();
    expect(f.app.handleError).toHaveBeenCalledWith(e, expect.any(Function));
  });

  it("a key while the list loads: no overlay", async () => {
    let resolve!: (v: { items: Item[] }) => void;
    const f = fakeApp([() => new Promise((r) => (resolve = r))]);
    mount(f);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    press("ArrowDown");
    resolve({ items: [item(1)] });
    await vi.advanceTimersByTimeAsync(0);
    expect(overlay()).toBeNull();
  });

  it("over an open exit question: the closing key does not answer it", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    mount(fakeApp(), () => <ExitDialog onConfirm={onConfirm} onCancel={onCancel} />);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(overlay()).not.toBeNull();
    press("Enter");
    expect(overlay()).toBeNull();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", repeat: true }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
    release("Enter");
    press("Enter");
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("refetches after the last title with the same rules: an error keeps the same list", async () => {
    const f = fakeApp([
      async () => ({ items: [item(1)] }),
      async () => {
        throw new ApiError(404, "not_found");
      },
    ]);
    mount(f);
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(overlay()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(15_000);
    expect(f.api.screensaver).toHaveBeenCalledTimes(2);
    expect(overlay()).not.toBeNull();
    expect(f.app.handleError).not.toHaveBeenCalled();
  });
});
