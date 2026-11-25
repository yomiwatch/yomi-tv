import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NetworkError } from "../api/errors";
import type { TvApi } from "../api/tv";
import type { Item, ListQuery, ListResult } from "../api/types";
import { t } from "../i18n";
import { FocusRoot, useFocusTree } from "../nav/solid";
import { AppContext, type AppState } from "../state/app";
import type { PagedSnapshot } from "../state/pagedList";
import { gridOffset } from "../ui/gridLayout";
import { Browse } from "./Browse";

const flush = () => new Promise((r) => setTimeout(r, 0));
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
afterEach(cleanup);

function item(id: number, kind: "movie" | "series" = "movie"): Item {
  return {
    id,
    kind,
    title: `Title ${id}`,
    year: 2026,
    overview: "",
    addedAt: 0,
    images: { poster: `/p${id}`, backdrop: "", logo: "", still: "" },
    favorite: false,
  };
}

/** A server with `total` titles; ids are 1000 + index. */
function page(total: number, q: ListQuery): ListResult {
  const items: Item[] = [];
  for (let i = q.offset; i < Math.min(total, q.offset + q.limit); i++) items.push(item(1000 + i, q.kind));
  return { total, items };
}

interface Memory {
  filter: "all" | "unwatched";
  sort: "recent" | "title";
  snapshot: PagedSnapshot;
  index: number;
}

function fakeApp(opts: { total?: (q: ListQuery) => number; items?: (q: ListQuery) => Promise<ListResult> } = {}) {
  const totalOf = opts.total ?? (() => 312);
  const items = vi.fn(opts.items ?? (async (q: ListQuery) => page(totalOf(q), q)));
  const api = { items, absolute: (p: string) => `http://s${p}` };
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
  return { app, api, items, mem, stale };
}

let current: () => string | null = () => null;
function Probe() {
  current = useFocusTree().current;
  return null;
}

function mount(f: ReturnType<typeof fakeApp>, kind: "movie" | "series" = "movie") {
  const r = render(() => (
    <FocusRoot>
      <Probe />
      <AppContext.Provider value={f.app as unknown as AppState}>
        <Browse kind={kind} />
      </AppContext.Provider>
    </FocusRoot>
  ));
  return r;
}

const query = (q: Partial<ListQuery>): ListQuery => ({ kind: "movie", filter: "all", sort: "recent", offset: 0, limit: 60, ...q });
const lastQuery = (f: ReturnType<typeof fakeApp>) => f.items.mock.calls[f.items.mock.calls.length - 1][0];
const focusedTitle = (c: HTMLElement) => c.querySelector(".poster--focused .poster__title")?.textContent;
/** A server with `total` titles minus the one with `id` (ids 1000 + original index). */
function withoutId(id: number, total: number, q: ListQuery): ListResult {
  const all = page(total, query({ ...q, offset: 0, limit: total })).items.filter((it) => it.id !== id);
  return { total: all.length, items: all.slice(q.offset, q.offset + q.limit) };
}
const pill = (c: HTMLElement, id: string) => c.querySelector<HTMLElement>(`.grid-screen__pill[data-pill="${id}"]`)!;

function snapshotOf(total: number, upTo: number): PagedSnapshot {
  const pages: Record<number, Item[]> = {};
  for (let pg = 0; pg * 60 < Math.min(total, upTo); pg++) pages[pg] = page(total, query({ offset: pg * 60 })).items;
  return { total, pages };
}

describe("Browse", () => {
  it("shows the heading and count from total, and requests the first page", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await flush();
    expect(container.querySelector(".grid-screen__heading")!.textContent).toBe("Movies");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("312 movies");
    expect(f.items.mock.calls[0][0]).toEqual(query({}));
    expect(current()).toBe("grid/0");
    expect(pill(container, "all").classList.contains("grid-screen__pill--active")).toBe(true);
    expect(pill(container, "all").textContent).toBe(t("browse.allMovies"));
  });

  it("Series: heading, count and kind=series", async () => {
    const f = fakeApp({ total: () => 48 });
    const { container } = mount(f, "series");
    await flush();
    expect(container.querySelector(".grid-screen__heading")!.textContent).toBe("Series");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("48 series");
    expect(f.items.mock.calls[0][0]).toEqual(query({ kind: "series" }));
    expect(pill(container, "all").textContent).toBe("All series");
  });

  it("OK on Unwatched reloads from offset 0 and keeps focus on the pill; the sort pill toggles", async () => {
    const f = fakeApp({ total: (q) => (q.filter === "unwatched" ? 20 : 312) });
    const { container } = mount(f);
    await flush();
    press("ArrowUp");
    expect(current()).toBe("pills/all");
    press("ArrowRight");
    press("Enter");
    expect(lastQuery(f)).toEqual(query({ filter: "unwatched" }));
    expect(current()).toBe("pills/unwatched");
    await flush();
    expect(current()).toBe("pills/unwatched");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("20 movies");
    expect(pill(container, "unwatched").classList.contains("grid-screen__pill--active")).toBe(true);
    expect(pill(container, "all").classList.contains("grid-screen__pill--active")).toBe(false);

    expect(pill(container, "sort").textContent).toBe("Sort: recently added");
    press("ArrowRight");
    press("Enter");
    expect(pill(container, "sort").textContent).toBe("Sort: title");
    expect(lastQuery(f)).toEqual(query({ filter: "unwatched", sort: "title" }));
    await flush();
    expect(current()).toBe("pills/sort");
  });

  it("ArrowUp from row 0 → pills, ArrowLeft from column 0 → menu, OK on a poster → detail", async () => {
    const f = fakeApp();
    mount(f);
    await flush();
    press("ArrowRight");
    press("ArrowDown");
    expect(current()).toBe("grid/7");
    press("Enter");
    expect(f.app.go).toHaveBeenCalledWith({ name: "detail", itemId: 1007, from: "movies" });
    press("ArrowUp");
    press("ArrowUp");
    expect(current()!.startsWith("pills/")).toBe(true);
    press("ArrowDown");
    press("ArrowLeft");
    expect(current()).toBe("grid/0");
    press("ArrowLeft");
    expect(current()!.startsWith("menu/")).toBe(true);
  });

  it("moves heading, pills and grid together so the focused row sits at y 56", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await flush();
    const track = container.querySelector<HTMLElement>(".grid-screen__track")!;
    expect(track.style.transform).toBe("translateY(0px)");
    press("ArrowDown");
    expect(track.style.transform).toBe("translateY(-675px)");
  });

  it("remount with fresh memory: no request, focus on the saved index, same filter", async () => {
    const f = fakeApp();
    f.mem.set("browse:movie", { filter: "unwatched", sort: "title", snapshot: snapshotOf(100, 100), index: 20 } satisfies Memory);
    const { container } = mount(f);
    await flush();
    expect(f.items).not.toHaveBeenCalled();
    expect(current()).toBe("grid/20");
    expect(pill(container, "unwatched").classList.contains("grid-screen__pill--active")).toBe(true);
    expect(pill(container, "sort").textContent).toBe("Sort: title");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("100 movies");
  });

  it("keeps memory up to date, so leaving and coming back restores without a request", async () => {
    const f = fakeApp();
    const first = mount(f);
    await flush();
    press("ArrowDown");
    press("ArrowRight");
    expect(current()).toBe("grid/7");
    const calls = f.items.mock.calls.length;
    first.unmount();
    mount(f);
    await flush();
    expect(f.items.mock.calls.length).toBe(calls);
    expect(current()).toBe("grid/7");
  });

  it("stale memory: refetches the page at the saved index under the saved filter; focus clamps to the new end", async () => {
    const f = fakeApp({ total: () => 65 });
    f.mem.set("browse:movie", { filter: "unwatched", sort: "recent", snapshot: snapshotOf(100, 100), index: 70 } satisfies Memory);
    f.stale.add("browse:movie");
    const { container } = mount(f);
    expect(pill(container, "unwatched").classList.contains("grid-screen__pill--active")).toBe(true);
    expect(f.items.mock.calls[0][0]).toEqual(query({ filter: "unwatched", offset: 60 }));
    await flush();
    expect(current()).toBe("grid/64");
    expect(focusedTitle(container)).toBe("Title 1064");
    expect(f.app.clearStale).toHaveBeenCalledWith("browse:movie");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("65 movies");
  });

  it("stale memory: the finished title is gone and focus stays on the same index (its successor)", async () => {
    // Under Unwatched the server no longer returns 1020 (just finished).
    const f = fakeApp({ items: async (q) => withoutId(1020, 100, q) });
    f.mem.set("browse:movie", { filter: "unwatched", sort: "recent", snapshot: snapshotOf(100, 100), index: 20 } satisfies Memory);
    f.stale.add("browse:movie");
    const { container } = mount(f);
    expect(f.items.mock.calls[0][0]).toEqual(query({ filter: "unwatched", offset: 0 }));
    await flush();
    expect(current()).toBe("grid/20");
    expect(focusedTitle(container)).toBe("Title 1021");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("99 movies");
    expect(f.app.clearStale).toHaveBeenCalledWith("browse:movie");
  });

  it("stale memory: shows the saved posters and focuses the saved poster before the server answers", async () => {
    let answer: (r: ListResult) => void = () => {};
    const f = fakeApp({ items: () => new Promise<ListResult>((r) => (answer = r)) });
    f.mem.set("browse:movie", { filter: "unwatched", sort: "recent", snapshot: snapshotOf(100, 100), index: 20 } satisfies Memory);
    f.stale.add("browse:movie");
    const { container } = mount(f);
    await flush();
    expect(current()).toBe("grid/20");
    expect(focusedTitle(container)).toBe("Title 1020");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("100 movies");
    expect(container.querySelector<HTMLElement>(".grid-screen__track")!.style.transform).toBe(`translateY(${gridOffset(3, 250, 56)}px)`); // row 3 at y 56
    // a key press before the answer moves within the grid, not on a pill
    press("ArrowRight");
    expect(current()).toBe("grid/21");
    expect(f.app.clearStale).not.toHaveBeenCalled();
    answer(withoutId(1020, 100, query({ filter: "unwatched", offset: 0 })));
    await flush();
    expect(current()).toBe("grid/21");
    expect(focusedTitle(container)).toBe("Title 1022");
    expect(container.querySelector(".grid-screen__count")!.textContent).toBe("99 movies");
    expect(f.app.clearStale).toHaveBeenCalledWith("browse:movie");
    // the stale page 1 is not saved as current
    expect(Object.keys((f.mem.get("browse:movie") as Memory).snapshot.pages)).toEqual(["0"]);
  });

  it("stale memory: an empty answer shows the empty text and moves focus to the pills", async () => {
    const f = fakeApp({ total: () => 0 });
    f.mem.set("browse:movie", { filter: "unwatched", sort: "recent", snapshot: snapshotOf(100, 100), index: 0 } satisfies Memory);
    f.stale.add("browse:movie");
    const { container } = mount(f);
    await flush();
    expect(container.querySelector(".poster-grid__cell")).toBeNull();
    expect(screen.getByText(t("browse.emptyUnwatched"))).toBeTruthy();
    expect(current()).toBe("pills/all");
  });

  it("empty library and empty Unwatched show their messages", async () => {
    const f = fakeApp({ total: () => 0 });
    const { container } = mount(f);
    await flush();
    expect(screen.getByText(t("browse.emptyMovies"))).toBeTruthy();
    expect(container.querySelector(".poster-grid__cell")).toBeNull();
    expect(current()).toBe("pills/all");
    press("ArrowRight");
    press("Enter");
    await flush();
    expect(screen.getByText(t("browse.emptyUnwatched"))).toBeTruthy();
    expect(screen.queryByText(t("browse.emptyMovies"))).toBeNull();
  });

  it("Back in the menu returns to main; Back otherwise calls app.back()", async () => {
    const f = fakeApp();
    mount(f);
    await flush();
    press("ArrowRight");
    press("ArrowLeft");
    press("ArrowLeft");
    expect(current()!.startsWith("menu/")).toBe(true);
    press("Escape");
    expect(current()).toBe("grid/0");
    expect(f.app.back).not.toHaveBeenCalled();
    press("Escape");
    expect(f.app.back).toHaveBeenCalledTimes(1);
  });

  it("menu: the open section just closes the menu; another section opens it; profile → profiles", async () => {
    const f = fakeApp();
    mount(f);
    await flush();
    press("ArrowLeft");
    expect(current()).toBe("menu/profile");
    for (let i = 0; i < 3; i++) press("ArrowDown");
    expect(current()).toBe("menu/movies");
    press("Enter");
    expect(f.app.openSection).not.toHaveBeenCalled();
    expect(current()).toBe("grid/0");
    press("ArrowLeft");
    press("ArrowDown");
    expect(current()).toBe("menu/series");
    press("Enter");
    expect(f.app.openSection).toHaveBeenCalledWith("series");
    press("ArrowUp");
    press("ArrowUp");
    press("ArrowUp");
    press("ArrowUp");
    expect(current()).toBe("menu/profile");
    press("Enter");
    expect(f.app.go).toHaveBeenCalledWith({ name: "profiles" });
  });

  it("the first page failing is a load error whose retry reopens the screen", async () => {
    const f = fakeApp({ items: async () => Promise.reject(new NetworkError("down")) });
    mount(f);
    await flush();
    expect(f.app.handleLoadError).toHaveBeenCalledTimes(1);
    expect(f.app.handleError).not.toHaveBeenCalled();
    f.app.handleLoadError.mock.calls[0][1]();
    expect(f.app.replace).toHaveBeenCalledWith({ name: "movies" });
  });

  it("a later page failing goes through handleError; its retry reopens the screen from memory", async () => {
    const f = fakeApp({
      items: async (q) => (q.offset === 0 ? page(312, q) : Promise.reject(new NetworkError("down"))),
    });
    mount(f);
    await flush();
    for (let i = 0; i < 8; i++) press("ArrowDown"); // within 2 rows of the end of page 0
    await flush();
    expect(f.app.handleError).toHaveBeenCalledTimes(1);
    expect(f.app.handleLoadError).not.toHaveBeenCalled();
    f.app.handleError.mock.calls[0][1]();
    expect(f.app.replace).toHaveBeenCalledWith({ name: "movies" });
    expect((f.mem.get("browse:movie") as Memory).index).toBe(48);
  });
});
