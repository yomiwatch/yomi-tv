import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TvApi } from "../api/tv";
import type { Item } from "../api/types";
import { t } from "../i18n";
import { FocusRoot, useFocusTree } from "../nav/solid";
import { AppContext, type AppState } from "../state/app";
import { Favorites, filterFavorites, type FavoritesMemory } from "./Favorites";

const flush = () => new Promise((r) => setTimeout(r, 0));
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
afterEach(cleanup);

function item(id: number, title: string, kind: "movie" | "series" = "movie"): Item {
  return {
    id,
    kind,
    title,
    year: 2026,
    seasonCount: 2,
    overview: "",
    addedAt: 0,
    images: { poster: `/p${id}`, backdrop: "", logo: "", still: "" },
    favorite: true,
  };
}

// Server order (newest favorite first).
const ITEMS = [item(1, "Zulu"), item(2, "Alpha", "series"), item(3, "Mike"), item(4, "Bravo", "series")];

describe("filterFavorites", () => {
  it("keeps server order for recent", () => {
    expect(filterFavorites(ITEMS, "all", "recent").map((i) => i.id)).toEqual([1, 2, 3, 4]);
  });
  it("filters by kind", () => {
    expect(filterFavorites(ITEMS, "movie", "recent").map((i) => i.id)).toEqual([1, 3]);
    expect(filterFavorites(ITEMS, "series", "recent").map((i) => i.id)).toEqual([2, 4]);
  });
  it("sorts by title, ties by id, without mutating the input", () => {
    const input = [item(9, "Same"), item(5, "Same"), item(7, "alpha")];
    expect(filterFavorites(input, "all", "title").map((i) => i.id)).toEqual([7, 5, 9]);
    expect(input.map((i) => i.id)).toEqual([9, 5, 7]);
    expect(filterFavorites(ITEMS, "series", "title").map((i) => i.title)).toEqual(["Alpha", "Bravo"]);
  });
});

function fakeApp(items: Item[] | (() => Item[]) = ITEMS) {
  const favorites = vi.fn(async () => ({ items: typeof items === "function" ? items() : items }));
  const api = { favorites, absolute: (p: string) => `http://s${p}` };
  const mem = new Map<string, unknown>();
  const stale = new Set<string>();
  const app = {
    go: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
    openSection: vi.fn(),
    api: () => api as unknown as TvApi,
    profile: () => ({ id: 1, name: "Jesse", color: "amber", hasPin: false }),
    handleError: vi.fn(),
    handleLoadError: vi.fn(),
    restoreFocus: vi.fn(() => null),
    memory: <T,>(key: string) => ({ get: () => mem.get(key) as T | undefined, set: (v: T) => void mem.set(key, v) }),
    isStale: (key: string) => stale.has(key),
    clearStale: vi.fn((key: string) => void stale.delete(key)),
  };
  return { app, favorites, mem, stale };
}

let current: () => string | null = () => null;
function Probe() {
  current = useFocusTree().current;
  return null;
}
function mount(f: ReturnType<typeof fakeApp>) {
  return render(() => (
    <FocusRoot>
      <Probe />
      <AppContext.Provider value={f.app as unknown as AppState}>
        <Favorites />
      </AppContext.Provider>
    </FocusRoot>
  ));
}
const pill = (c: HTMLElement, id: string) => c.querySelector<HTMLElement>(`.grid-screen__pill[data-pill="${id}"]`)!;
const focusedTitle = (c: HTMLElement) => c.querySelector(".poster--focused .poster__title")?.textContent;
const titles = (c: HTMLElement) => [...c.querySelectorAll(".poster-grid__cell")].map((e) => e.textContent);

describe("Favorites", () => {
  it("fetches once, shows heading, count and the kind-prefixed sub line", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await flush();
    expect(f.favorites).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".grid-screen__heading")!.textContent).toBe("Favorites");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("4 titles");
    expect(container.textContent).toContain("Movie · 2026");
    expect(container.textContent).toContain("Series · 2 seasons");
    expect(current()).toBe("grid/0");
  });

  it("pills filter and sort locally: no request, focus stays on the pill, grid focus resets to 0", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await flush();
    press("ArrowRight");
    expect(current()).toBe("grid/1");
    press("ArrowUp");
    expect(current()!.startsWith("pills/")).toBe(true);
    press("ArrowRight"); // Movies
    press("Enter");
    expect(current()).toBe("pills/movies");
    expect(pill(container, "movies").classList.contains("grid-screen__pill--active")).toBe(true);
    expect(pill(container, "all").classList.contains("grid-screen__pill--active")).toBe(false);
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("2 titles");
    expect(titles(container).join("|")).toContain("Zulu");
    expect(titles(container).join("|")).not.toContain("Alpha");
    press("ArrowRight");
    press("ArrowRight"); // sort
    expect(current()).toBe("pills/sort");
    expect(pill(container, "sort").textContent).toBe("Sort: recently added");
    press("Enter");
    expect(pill(container, "sort").textContent).toBe("Sort: title");
    expect(titles(container)[0]).toContain("Mike");
    press("ArrowDown");
    expect(current()).toBe("grid/0");
    expect(f.favorites).toHaveBeenCalledTimes(1);
  });

  it("filters and sorts once per change, not on every poster read or key press", async () => {
    const many = Array.from({ length: 40 }, (_, i) => item(i + 1, `T${(i * 7) % 40}`, i % 2 ? "series" : "movie"));
    const f = fakeApp(many);
    f.mem.set("favorites", { kind: "all", sort: "title", items: many, index: 0 } satisfies FavoritesMemory);
    const compare = vi.spyOn(String.prototype, "localeCompare");
    try {
      mount(f);
      await flush();
      const afterMount = compare.mock.calls.length;
      expect(afterMount).toBeGreaterThan(0);
      expect(afterMount).toBeLessThan(400); // one sort of 40 titles
      press("ArrowRight");
      press("ArrowDown");
      press("ArrowDown");
      press("ArrowLeft");
      expect(compare.mock.calls.length).toBe(afterMount);
    } finally {
      compare.mockRestore();
    }
  });

  it("OK on a poster opens the detail page", async () => {
    const f = fakeApp();
    mount(f);
    await flush();
    press("ArrowRight");
    press("Enter");
    expect(f.app.go).toHaveBeenCalledWith({ name: "detail", itemId: 2, from: "favorites" });
  });

  it("fresh memory restores without a request", async () => {
    const f = fakeApp();
    f.mem.set("favorites", { kind: "series", sort: "title", items: ITEMS, index: 1 } satisfies FavoritesMemory);
    const { container } = mount(f);
    await flush();
    expect(f.favorites).not.toHaveBeenCalled();
    expect(current()).toBe("grid/1");
    expect(pill(container, "series").classList.contains("grid-screen__pill--active")).toBe(true);
    expect(pill(container, "sort").textContent).toBe("Sort: title");
  });

  it("keeps memory current: leaving and coming back restores the focus", async () => {
    const f = fakeApp();
    const first = mount(f);
    await flush();
    press("ArrowRight");
    press("ArrowRight");
    first.unmount();
    mount(f);
    await flush();
    expect(f.favorites).toHaveBeenCalledTimes(1);
    expect(current()).toBe("grid/2");
  });

  it("stale memory: fetches again, keeps kind/sort, clamps the index to the new length", async () => {
    const f = fakeApp([item(1, "Zulu"), item(2, "Alpha", "series"), item(3, "Mike")]);
    f.mem.set("favorites", { kind: "all", sort: "recent", items: ITEMS, index: 3 } satisfies FavoritesMemory);
    f.stale.add("favorites");
    mount(f);
    expect(f.favorites).toHaveBeenCalledTimes(1);
    await flush();
    expect(current()).toBe("grid/2");
    expect(f.app.clearStale).toHaveBeenCalledWith("favorites");
  });

  it("stale memory: shows the saved posters and focuses the saved index before the answer, then swaps and clamps", async () => {
    const f = fakeApp();
    let answer: (items: Item[]) => void = () => {};
    f.favorites.mockImplementationOnce(() => new Promise((r) => (answer = (items) => r({ items }))));
    f.mem.set("favorites", { kind: "all", sort: "recent", items: ITEMS, index: 2 } satisfies FavoritesMemory);
    f.stale.add("favorites");
    const { container } = mount(f);
    await flush();
    expect(current()).toBe("grid/2");
    expect(focusedTitle(container)).toBe("Mike");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("4 titles");
    // a key press before the answer moves within the grid
    press("ArrowRight");
    expect(current()).toBe("grid/3");
    expect(f.app.clearStale).not.toHaveBeenCalled();
    answer([item(1, "Zulu"), item(3, "Mike")]); // Alpha and Bravo were removed
    await flush();
    expect(current()).toBe("grid/1");
    expect(focusedTitle(container)).toBe("Mike");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("2 titles");
    expect(f.app.clearStale).toHaveBeenCalledWith("favorites");
    expect((f.mem.get("favorites") as FavoritesMemory).items.map((i) => i.id)).toEqual([1, 3]);
  });

  it("empty → message and hint, focus on the pills", async () => {
    const f = fakeApp([]);
    mount(f);
    await flush();
    expect(screen.getByText(t("favorites.empty"))).toBeTruthy();
    expect(screen.getByText(t("favorites.emptyHint"))).toBeTruthy();
    expect(current()).toBe("pills/all");
  });

  it("a kind with no favorites says so; the add-with-the-heart text is only for no favorites at all", async () => {
    const f = fakeApp([item(1, "Zulu"), item(3, "Mike")]);
    const { container } = mount(f);
    await flush();
    press("ArrowUp");
    press("ArrowRight");
    press("ArrowRight"); // Series
    press("Enter");
    expect(screen.getByText(t("favorites.emptyKind.series"))).toBeTruthy();
    expect(screen.queryByText(t("favorites.empty"))).toBeNull();
    expect(screen.queryByText(t("favorites.emptyHint"))).toBeNull();
    expect(container.querySelector(".poster-grid__cell")).toBeNull();
    cleanup();
    const g = fakeApp([item(2, "Alpha", "series")]);
    g.mem.set("favorites", { kind: "movie", sort: "recent", items: [item(2, "Alpha", "series")], index: 0 } satisfies FavoritesMemory);
    mount(g);
    await flush();
    expect(screen.getByText(t("favorites.emptyKind.movie"))).toBeTruthy();
    expect(t("favorites.emptyKind.movie")).toBe("No movies in your favorites.");
    expect(t("favorites.emptyKind.series")).toBe("No series in your favorites.");
  });

  it("a failed load goes to handleLoadError with a retry that reopens Favorites", async () => {
    const f = fakeApp();
    const err = new Error("x");
    f.favorites.mockRejectedValueOnce(err);
    mount(f);
    await flush();
    expect(f.app.handleLoadError).toHaveBeenCalledTimes(1);
    expect(f.app.handleLoadError.mock.calls[0][0]).toBe(err);
    (f.app.handleLoadError.mock.calls[0] as unknown as [unknown, () => void])[1]();
    expect(f.app.replace).toHaveBeenCalledWith({ name: "favorites" });
  });

  it("a failed refresh of a stale list keeps the saved list and goes through handleError", async () => {
    const f = fakeApp();
    f.favorites.mockRejectedValueOnce(new Error("x"));
    f.mem.set("favorites", { kind: "all", sort: "recent", items: ITEMS, index: 1 } satisfies FavoritesMemory);
    f.stale.add("favorites");
    const { container } = mount(f);
    await flush();
    expect(f.app.handleError).toHaveBeenCalledTimes(1);
    expect(f.app.handleLoadError).not.toHaveBeenCalled();
    expect(focusedTitle(container)).toBe("Alpha");
  });

  it("menu: the open section only closes the menu", async () => {
    const f = fakeApp();
    mount(f);
    await flush();
    press("ArrowLeft");
    expect(current()!.startsWith("menu/")).toBe(true);
    for (let i = 0; i < 5; i++) press("ArrowDown");
    expect(current()).toBe("menu/favorites");
    press("Enter");
    expect(f.app.openSection).not.toHaveBeenCalled();
    expect(current()).toBe("grid/0");
  });
});
