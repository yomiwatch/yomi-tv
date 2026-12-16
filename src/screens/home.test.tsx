import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NetworkError } from "@yomiwatch/sdk/api/errors";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Home as HomeData, Item } from "@yomiwatch/sdk/api/types";
import { App } from "../App";
import { t } from "../i18n";
import { FocusRoot } from "../nav/solid";
import type { KeyValueStore, Platform } from "../platform";
import { AppContext, type AppState } from "../state/app";
import { Home } from "./Home";

const flush = () => new Promise((r) => setTimeout(r, 0));
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
afterEach(cleanup);

function item(id: number, over: Partial<Item> = {}): Item {
  return {
    id,
    kind: "movie",
    title: `Title ${id}`,
    year: 2026,
    overview: `Overview ${id}`,
    addedAt: 0,
    images: { poster: "", backdrop: `/b${id}`, logo: "", still: "" },
    favorite: false,
    ...over,
  };
}

const progress = { positionS: 60, durationS: 1500, watched: false };
const full: HomeData = {
  continueWatching: [
    item(11, { kind: "episode", title: "Ep", seriesTitle: "MobLand", season: 1, episode: 4, progress }),
    item(12, { progress: { positionS: 600, durationS: 1200, watched: false } }),
  ],
  recentlyAdded: [item(21), item(22), item(23, { kind: "series" })],
};

function fakeApp(data: HomeData, restore: string | null = null) {
  const api = { home: vi.fn(async () => data), absolute: (p: string) => `http://s${p}` };
  const app = {
    go: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
    api: () => api as unknown as TvApi,
    profile: () => ({ id: 1, name: "Jesse", color: "amber", hasPin: false }),
    locked: () => false,
    handleError: vi.fn(),
    handleLoadError: vi.fn(),
    restoreFocus: vi.fn(() => restore),
    cached: (_k: string, _ttl: number, load: () => Promise<unknown>) => load(),
  };
  return { app, api };
}

function mount(data: HomeData, restore: string | null = null) {
  const { app, api } = fakeApp(data, restore);
  const r = render(() => (
    <FocusRoot>
      <AppContext.Provider value={app as unknown as AppState}>
        <Home />
      </AppContext.Provider>
    </FocusRoot>
  ));
  return { app, api, ...r };
}

const wide = (c: HTMLElement) => c.querySelector(".block--wide")?.getAttribute("data-key");

describe("Home", () => {
  it("shows the first continue item in the hero, with a bar and the minutes left above the button", async () => {
    const { container } = mount(full);
    await flush();
    const hero = container.querySelector(".home__hero")!;
    expect(hero.textContent).toContain("MobLand");
    expect(hero.textContent).toContain("Overview 11");
    const btn = screen.getByText((_, el) => el?.tagName === "BUTTON" && /Continue watching/.test(el.textContent ?? ""));
    expect(btn.textContent!.trim()).toBe("Continue watching");
    expect(hero.querySelector(".resume")!.textContent).toBe("24 min left");
    expect(hero.querySelector<HTMLElement>(".resume__bar > div")!.style.width).not.toBe("");
    expect(btn.classList.contains("btn--focused")).toBe(true);
    const rowTitles = [...container.querySelectorAll(".row__title")].map((h) => h.textContent);
    expect(rowTitles).toContain(t("home.continueWatching"));
    expect(rowTitles).toContain(t("home.recentlyAdded"));
    expect(container.querySelector(".home")!.classList.contains("home--rows")).toBe(false);
  });

  it("an unstarted next episode first in Continue watching: Play in the hero, no time left in its block", async () => {
    const next = item(11, { kind: "episode", title: "Ep", seriesTitle: "MobLand", season: 1, episode: 5 });
    const { container } = mount({ continueWatching: [next], recentlyAdded: [] });
    await flush();
    const play = screen.getByText(t("home.play"));
    expect(play.closest("button")!.classList.contains("btn--focused")).toBe(true);
    expect(container.textContent).not.toMatch(/\b0 min left/);
    expect(container.textContent).toContain("S1 · E5");
  });

  it("uses the first recently added item with Play when Continue watching is empty", async () => {
    const { container, app } = mount({ continueWatching: [], recentlyAdded: [item(21), item(22)] });
    await flush();
    expect(container.querySelector(".home__hero")!.textContent).toContain("Title 21");
    const play = screen.getByText(t("home.play"));
    expect(play.closest("button")!.classList.contains("btn--focused")).toBe(true);
    expect(screen.queryByText(t("home.continueWatching"))).toBeNull();
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "player", itemId: 21, startSeconds: 0 });
  });

  it("shows the empty message and no rows when both rows are empty", async () => {
    const { container, app } = mount({ continueWatching: [], recentlyAdded: [] });
    await flush();
    expect(screen.getByText(t("home.empty"))).toBeTruthy();
    expect(t("home.empty")).toBe("Your server has no titles yet. Add a library in the admin screen.");
    expect(container.querySelector(".row")).toBeNull();
    expect(container.querySelector(".home__hero")).toBeNull();
    // the rail stays closed on load; left opens it, Back closes it before exiting
    expect(container.querySelector(".menu")!.classList.contains("menu--open")).toBe(false);
    press("ArrowLeft");
    expect(container.querySelector(".menu")!.classList.contains("menu--open")).toBe(true);
    press("Escape");
    expect(container.querySelector(".menu")!.classList.contains("menu--open")).toBe(false);
    expect(app.back).not.toHaveBeenCalled();
    press("Escape");
    expect(app.back).toHaveBeenCalledTimes(1);
  });

  it("keeps the background black in step 2: no backdrop follows the focused item", async () => {
    const { container } = mount(full);
    await flush();
    const shown = () => container.querySelector(".home__bg.backdrop__layer--shown");
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowRight");
    await new Promise((r) => setTimeout(r, 250));
    expect(shown()).toBeNull();
    const srcs = [...container.querySelectorAll<HTMLImageElement>(".home__bg")].map((i) => i.getAttribute("src"));
    expect(srcs).not.toContain("http://s/b22?w=1920");
  });

  it("shows the hero's backdrop in step 1", async () => {
    const { container } = mount(full);
    await flush();
    const srcs = [...container.querySelectorAll<HTMLImageElement>(".home__bg")].map((i) => i.getAttribute("src"));
    expect(srcs).toContain("http://s/b11?w=1920");
  });

  it("down, down, OK on block 1 of Recently added opens its detail page", async () => {
    const { container, app } = mount(full);
    await flush();
    press("ArrowDown");
    expect(container.querySelector(".home")!.classList.contains("home--rows")).toBe(true);
    expect(wide(container)).toBe("11");
    press("ArrowDown");
    expect(wide(container)).toBe("21");
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "detail", itemId: 21 });
  });

  it("OK on a Continue watching block plays from the saved position", async () => {
    const { app } = mount(full);
    await flush();
    press("ArrowDown");
    press("ArrowRight");
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "player", itemId: 12, startSeconds: 600 });
  });

  it("hero buttons: continue plays, More info opens the detail page", async () => {
    const { app } = mount(full);
    await flush();
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 11, startSeconds: 60 });
    press("ArrowRight");
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "detail", itemId: 11 });
  });

  it("up from the first row and back in the rows return to the hero; back in the hero goes back", async () => {
    const { container, app } = mount(full);
    await flush();
    const home = container.querySelector(".home")!;
    press("ArrowDown");
    press("ArrowUp");
    expect(home.classList.contains("home--rows")).toBe(false);
    press("ArrowDown");
    press("ArrowDown");
    press("Escape");
    expect(home.classList.contains("home--rows")).toBe(false);
    expect(app.back).not.toHaveBeenCalled();
    press("Escape");
    expect(app.back).toHaveBeenCalledTimes(1);
  });

  it("dims the unfocused row in step 2", async () => {
    const { container } = mount(full);
    await flush();
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowRight");
    const rows = container.querySelectorAll<HTMLElement>(".home__row");
    expect(rows[0].style.opacity).toBe("0.4");
    expect(rows[1].style.opacity).toBe("1");
  });

  it("left opens the menu; profile goes to the profile picker", async () => {
    const { app } = mount(full);
    await flush();
    press("ArrowLeft"); // on Home, the active section
    press("ArrowUp");
    press("ArrowUp"); // past Search to the profile
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "profiles" });
  });

  it("loads through the cache with a 60 s TTL and routes errors to handleLoadError", async () => {
    const { app } = fakeApp(full);
    const err = new Error("boom");
    const cached = vi.fn(() => Promise.reject(err));
    render(() => (
      <FocusRoot>
        <AppContext.Provider value={{ ...app, cached } as unknown as AppState}>
          <Home />
        </AppContext.Provider>
      </FocusRoot>
    ));
    await flush();
    expect(cached).toHaveBeenCalledWith("home", 60000, expect.any(Function));
    expect(app.handleLoadError).toHaveBeenCalledWith(err, expect.any(Function));
    expect(app.handleError).not.toHaveBeenCalled();
    (app.handleLoadError.mock.calls[0] as unknown as [unknown, () => void])[1]();
    expect(app.replace).toHaveBeenCalledWith({ name: "home" });
  });

  it("a restored row id starts in step 2 on that block", async () => {
    const { container } = mount(full, "row-recent/22");
    await flush();
    expect(container.querySelector(".home")!.classList.contains("home--rows")).toBe(true);
    expect(wide(container)).toBe("22");
  });

  it("restores a block far down a long row (outside the initial window)", async () => {
    const recent = Array.from({ length: 30 }, (_, i) => item(100 + i));
    const { container } = mount({ continueWatching: full.continueWatching, recentlyAdded: recent }, "row-recent/125");
    await flush();
    expect(wide(container)).toBe("125");
    const rows = container.querySelectorAll<HTMLElement>(".home__row");
    expect(rows[1].style.opacity).toBe("1");
    expect(rows[0].style.opacity).toBe("0.4");
  });

  it("falls back to the hero when the restored title is gone", async () => {
    const { container } = mount(full, "row-recent/999");
    await flush();
    expect(container.querySelector(".home")!.classList.contains("home--rows")).toBe(false);
    expect(screen.getByText((_, el) => el?.tagName === "BUTTON" && el.textContent?.trim() === "Continue watching").classList.contains("btn--focused")).toBe(true);
  });
});

describe("Home in the app", () => {
  it("Back on the error after Home's own load failed asks to exit instead of reloading Home", async () => {
    const data = new Map<string, string>([
      ["serverUrl", "https://s.example.nl"],
      ["deviceToken", "t"],
    ]);
    const storage: KeyValueStore = {
      get: (k) => data.get(k) ?? null,
      set: (k, v) => void data.set(k, v),
      remove: (k) => void data.delete(k),
    };
    const platform: Platform = { name: "desktop", mapKey: () => null, exit: vi.fn(), keepAwake: () => {}, deviceName: () => "Browser", storage };
    const api = {
      server: vi.fn(async () => ({ name: "S", version: "1", profiles: [{ id: 1, name: "Jesse", color: "amber", hasPin: false }] })),
      putCapabilities: vi.fn(async () => undefined),
      selectProfile: vi.fn(async () => ({ sessionToken: "s" })),
      home: vi.fn(async (): Promise<HomeData> => {
        throw new NetworkError();
      }),
      absolute: (p: string) => `http://s${p}`,
    };
    const { container } = render(() => (
      <App
        deps={{
          platform,
          makeApi: () => api as unknown as TvApi,
          detectCaps: async () => ({ video: [], audio: [], hdr10: false, hlg: false, dolbyVision: false, maxWidth: 1920 }),
        }}
      />
    ));
    await flush();
    await flush();
    expect(screen.getByText(t("errors.network"))).toBeTruthy();
    press("Escape");
    await flush();
    expect(screen.getByText(t("exit.question"))).toBeTruthy();
    expect(api.home).toHaveBeenCalledTimes(1);
    press("ArrowRight");
    press("Enter");
    expect(platform.exit).toHaveBeenCalledTimes(1);
    // Try again still reloads Home
    api.home.mockResolvedValueOnce(full);
    press("Enter");
    await flush();
    await flush();
    expect(api.home).toHaveBeenCalledTimes(2);
    expect(container.querySelector(".home__hero")).not.toBeNull();
  });

  it("back from a detail page restores focus to the same block", async () => {
    const data = new Map<string, string>([
      ["serverUrl", "https://s.example.nl"],
      ["deviceToken", "t"],
    ]);
    const storage: KeyValueStore = {
      get: (k) => data.get(k) ?? null,
      set: (k, v) => void data.set(k, v),
      remove: (k) => void data.delete(k),
    };
    const platform: Platform = { name: "desktop", mapKey: () => null, exit: vi.fn(), keepAwake: () => {}, deviceName: () => "Browser", storage };
    const api = {
      server: vi.fn(async () => ({ name: "S", version: "1", profiles: [{ id: 1, name: "Jesse", color: "amber", hasPin: false }] })),
      putCapabilities: vi.fn(async () => undefined),
      selectProfile: vi.fn(async () => ({ sessionToken: "s" })),
      home: vi.fn(async () => full),
      item: vi.fn(async (id: number) => item(id)),
      related: vi.fn(async () => ({ similar: [] })),
      absolute: (p: string) => `http://s${p}`,
    };
    const { container } = render(() => (
      <App
        deps={{
          platform,
          makeApi: () => api as unknown as TvApi,
          detectCaps: async () => ({ video: [], audio: [], hdr10: false, hlg: false, dolbyVision: false, maxWidth: 1920 }),
        }}
      />
    ));
    await flush();
    await flush();
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowRight");
    expect(wide(container)).toBe("22");
    press("Enter");
    await flush();
    expect(container.querySelector(".detail")).not.toBeNull();
    press("Escape");
    await flush();
    expect(container.querySelector(".home")!.classList.contains("home--rows")).toBe(true);
    expect(wide(container)).toBe("22");
    const rows = container.querySelectorAll<HTMLElement>(".home__row");
    expect(rows[1].style.opacity).toBe("1");
    // the cache served the second visit
    expect(api.home).toHaveBeenCalledTimes(1);
  });
});

describe("Home extra rows", () => {
  const all: HomeData = {
    continueWatching: [item(11, { progress })],
    recentlyAdded: [item(21)],
    newEpisodes: [item(31, { kind: "episode", title: "Pilot", seriesTitle: "Show", season: 2, episode: 5 })],
    collections: [{ id: 7, name: "Saga", images: { poster: "", backdrop: "" }, count: 3 }],
    favorites: [item(41)],
    discover: [item(51)],
  };

  it("shows the rows in order, empty and absent ones left out", async () => {
    const { container } = mount(all);
    await flush();
    const titles = [...container.querySelectorAll(".row__title")].map((e) => e.textContent);
    expect(titles).toEqual(["Continue watching", "New episodes", "Collections", "Favorites", "Discover", "Recently added"]);
  });

  it("an older server without the new fields: two rows", async () => {
    const { container } = mount(full);
    await flush();
    expect(container.querySelectorAll(".row").length).toBe(2);
  });

  it("the hero falls back to the first new episode", async () => {
    const { container } = mount({ ...all, continueWatching: [] });
    await flush();
    expect(container.querySelector(".home__hero")!.textContent).toContain("Show");
  });

  it("OK on a collection block opens the collection", async () => {
    const { app } = mount(all, "row-collections/c7");
    await flush();
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "collection", id: 7 });
  });

  it("OK on a discover block opens its detail; focus restores there", async () => {
    const { app, container } = mount(all, "row-discover/51");
    await flush();
    expect(container.querySelector(".home")!.classList.contains("home--rows")).toBe(true);
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "detail", itemId: 51 });
  });
});

describe("Home · rows out of view", () => {
  // Five rows: Continue watching, New episodes, Favorites, Discover, Recently added.
  const five: HomeData = {
    continueWatching: [item(11, { progress }), item(12, { progress })],
    newEpisodes: [item(31), item(32)],
    favorites: [item(41), item(42)],
    discover: [item(51), item(52)],
    recentlyAdded: [item(21), item(22)],
  };
  const drawn = (c: HTMLElement) =>
    [...c.querySelectorAll(".home__row")].map((r) => r.querySelectorAll(".block").length > 0);

  it("draws blocks only in the row in view and its neighbours; titles stay for all", async () => {
    const { container } = mount(five);
    await flush();
    expect(container.querySelectorAll(".home__row .row__title")).toHaveLength(5);
    expect(drawn(container)).toEqual([true, true, false, false, false]);
    press("ArrowDown"); // hero → Continue watching
    press("ArrowDown"); // → New episodes
    expect(drawn(container)).toEqual([true, true, true, false, false]);
    press("ArrowDown"); // → Favorites
    expect(drawn(container)).toEqual([false, true, true, true, false]);
    press("ArrowDown"); // → Discover
    press("ArrowDown"); // → Recently added
    expect(drawn(container)).toEqual([false, false, false, true, true]);
    expect(wide(container)).toBe("21");
    press("ArrowUp"); // back up: the row above was drawn already
    expect(wide(container)).toBe("51");
    expect(drawn(container)).toEqual([false, false, true, true, true]);
  });

  it("back to a block in a far row draws that row", async () => {
    const { container } = mount(five, "row-recent/22");
    await flush();
    expect(drawn(container)).toEqual([false, false, false, true, true]);
    expect(wide(container)).toBe("22");
  });
});

