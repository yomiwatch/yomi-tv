import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Item } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import { FocusRoot, useFocusTree } from "../nav/solid";
import { AppContext, type AppState } from "../state/app";
import { Search, SEARCH_DEBOUNCE_MS, type SearchMemory } from "./Search";

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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
    favorite: false,
  };
}

const RECENT = [item(1, "Recent One"), item(2, "Recent Two", "series"), item(3, "Recent Three")];
const THE = [item(10, "The Odyssey"), item(11, "The Rings of Power", "series")];

type Answer = { items: Item[] } | Error;

function fakeApp(answer: (q: string) => Answer | Promise<Answer> = () => ({ items: THE })) {
  const signals: AbortSignal[] = [];
  const search = vi.fn((q: string, signal?: AbortSignal) => {
    signals.push(signal!);
    return Promise.resolve(answer(q)).then((a) => {
      if (a instanceof Error) throw a;
      return a;
    });
  });
  const home = vi.fn(async () => ({ continueWatching: [], recentlyAdded: RECENT }));
  const api = { search, home, absolute: (p: string) => `http://s${p}` };
  const mem = new Map<string, unknown>();
  const stale = new Set<string>();
  const app = {
    go: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
    openSection: vi.fn(),
    api: () => api as unknown as TvApi,
    profile: () => ({ id: 1, name: "Jesse", color: "amber", hasPin: false }),
    locked: () => false,
    handleError: vi.fn(),
    handleLoadError: vi.fn(),
    cached: vi.fn(<T,>(_key: string, _ttl: number, load: () => Promise<T>) => load()),
    memory: <T,>(key: string) => ({ get: () => mem.get(key) as T | undefined, set: (v: T) => void mem.set(key, v) }),
    isStale: (key: string) => stale.has(key),
    clearStale: vi.fn((key: string) => void stale.delete(key)),
  };
  return { app, search, home, signals, mem, stale };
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
        <Search />
      </AppContext.Provider>
    </FocusRoot>
  ));
}

const heading = (c: HTMLElement) => c.querySelector(".search__heading")!.textContent;
const field = (c: HTMLElement) => c.querySelector(".search__field")!.textContent;
const titles = (c: HTMLElement) => [...c.querySelectorAll(".poster-grid__cell .poster__title")].map((e) => e.textContent);
const type = (keys: string) => {
  // querySelector, not getByTestId: the space key's test id ends in a space, which the matcher trims
  for (const k of keys) document.querySelector<HTMLElement>(`[data-testid="key-${k}"]`)!.click();
};

describe("Search", () => {
  it("without a term: placeholder, Recently added from the home cache, focus on 'a'", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await tick();
    expect(f.app.cached).toHaveBeenCalledWith("home", 60000, expect.any(Function));
    expect(f.search).not.toHaveBeenCalled();
    expect(field(container)).toBe(t("search.placeholder"));
    expect(heading(container)).toBe("Recently added");
    expect(titles(container)).toEqual(["Recent One", "Recent Two", "Recent Three"]);
    expect(container.textContent).toContain("Series · 2 seasons");
    expect(current()).toBe("kbd/0/0");
  });

  it("debounces typing: one request for the trimmed term after the last key; heading switches on the answer", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await tick();
    type("the ");
    expect(field(container)).toBe("the ");
    await tick(SEARCH_DEBOUNCE_MS - 1);
    expect(f.search).not.toHaveBeenCalled();
    expect(heading(container)).toBe("Recently added");
    await tick(1);
    expect(f.search).toHaveBeenCalledTimes(1);
    expect(f.search.mock.calls[0][0]).toBe("the");
    expect(heading(container)).toBe("2 results");
    expect(titles(container)).toEqual(["The Odyssey", "The Rings of Power"]);
  });

  it("an older term's late answer is dropped; the older request was aborted", async () => {
    let releaseOld!: () => void;
    const f = fakeApp((q) =>
      q === "th"
        ? new Promise<Answer>((r) => (releaseOld = () => r({ items: [item(99, "Old Answer")] })))
        : { items: THE },
    );
    const { container } = mount(f);
    await tick();
    type("th");
    await tick(SEARCH_DEBOUNCE_MS);
    expect(f.search).toHaveBeenCalledTimes(1);
    type("e");
    await tick(SEARCH_DEBOUNCE_MS);
    expect(f.search).toHaveBeenCalledTimes(2);
    expect(f.signals[0]!.aborted).toBe(true);
    expect(heading(container)).toBe("2 results");
    releaseOld();
    await tick();
    expect(heading(container)).toBe("2 results");
    expect(titles(container)).toEqual(["The Odyssey", "The Rings of Power"]);
  });

  it("exactly 50 results → '50+ results'; one → '1 result'", async () => {
    const fifty = Array.from({ length: 50 }, (_, i) => item(100 + i, `T${i}`));
    const f = fakeApp((q) => ({ items: q === "x" ? fifty : [item(5, "Solo")] }));
    const { container } = mount(f);
    await tick();
    type("x");
    await tick(SEARCH_DEBOUNCE_MS);
    expect(heading(container)).toBe("50+ results");
    screen.getByTestId("key-del").click();
    type("y");
    await tick(SEARCH_DEBOUNCE_MS);
    expect(heading(container)).toBe("1 result");
  });

  it("no results → the term in the message and the hint", async () => {
    const f = fakeApp(() => ({ items: [] }));
    const { container } = mount(f);
    await tick();
    type("zz");
    await tick(SEARCH_DEBOUNCE_MS);
    expect(container.textContent).toContain("Nothing found for “zz”.");
    expect(container.textContent).toContain(t("search.noneHint"));
    expect(container.querySelector(".poster-grid__cell")).toBeNull();
  });

  it("del removes the last character; clear empties the term and shows Recently added without a request", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await tick();
    type("the");
    await tick(SEARCH_DEBOUNCE_MS);
    screen.getByTestId("key-del").click();
    expect(field(container)).toBe("th");
    await tick(SEARCH_DEBOUNCE_MS);
    expect(f.search).toHaveBeenCalledTimes(2);
    expect(f.search.mock.calls[1][0]).toBe("th");
    screen.getByTestId("key-clear").click();
    expect(field(container)).toBe(t("search.placeholder"));
    await tick(SEARCH_DEBOUNCE_MS);
    expect(f.search).toHaveBeenCalledTimes(2);
    expect(heading(container)).toBe("Recently added");
    expect(titles(container)).toEqual(["Recent One", "Recent Two", "Recent Three"]);
  });

  it("only whitespace: no request, Recently added", async () => {
    const f = fakeApp();
    const { container } = mount(f);
    await tick();
    type("  ");
    await tick(SEARCH_DEBOUNCE_MS);
    expect(f.search).not.toHaveBeenCalled();
    expect(heading(container)).toBe("Recently added");
  });

  it("moves between keyboard, results and menu", async () => {
    const f = fakeApp();
    mount(f);
    await tick();
    for (let i = 0; i < 5; i++) press("ArrowRight");
    expect(current()).toBe("kbd/0/5");
    press("ArrowRight");
    expect(current()).toBe("results/0");
    press("ArrowLeft");
    expect(current()!.startsWith("kbd/")).toBe(true);
    for (let i = 0; i < 6; i++) press("ArrowLeft");
    expect(current()!.startsWith("menu/")).toBe(true);
  });

  it("menu: reselecting Search closes it; Back in the menu returns to the content, else goes back", async () => {
    const f = fakeApp();
    mount(f);
    await tick();
    press("ArrowLeft"); // the rail is entered at the active section
    expect(current()).toBe("menu/search");
    press("Enter");
    expect(f.app.openSection).not.toHaveBeenCalled();
    expect(current()).toBe("kbd/0/0");
    press("ArrowLeft");
    press("Escape");
    expect(current()).toBe("kbd/0/0");
    expect(f.app.back).not.toHaveBeenCalled();
    press("Escape");
    expect(f.app.back).toHaveBeenCalledTimes(1);
  });

  it("OK on a result opens its detail page; remounting restores term, results and focus without a request", async () => {
    const f = fakeApp();
    const first = mount(f);
    await tick();
    type("the");
    await tick(SEARCH_DEBOUNCE_MS);
    for (let i = 0; i < 6; i++) press("ArrowRight");
    press("ArrowRight");
    expect(current()).toBe("results/1");
    press("Enter");
    expect(f.app.go).toHaveBeenCalledWith({ name: "detail", itemId: 11, from: "search" });
    first.unmount();
    expect(f.mem.get("search")).toEqual({ term: "the", items: THE, index: 1 } satisfies SearchMemory);

    const { container } = mount(f);
    await tick(SEARCH_DEBOUNCE_MS);
    expect(f.search).toHaveBeenCalledTimes(1);
    expect(f.home).toHaveBeenCalledTimes(1);
    expect(field(container)).toBe("the");
    expect(heading(container)).toBe("2 results");
    expect(current()).toBe("results/1");
  });

  it("stale memory: searches the saved term again at once and clears the flag", async () => {
    const f = fakeApp(() => ({ items: [THE[0]!] }));
    f.mem.set("search", { term: "the", items: THE, index: 1 } satisfies SearchMemory);
    f.stale.add("search");
    const { container } = mount(f);
    await tick();
    expect(f.search).toHaveBeenCalledTimes(1);
    expect(f.search.mock.calls[0][0]).toBe("the");
    expect(f.app.clearStale).toHaveBeenCalledWith("search");
    expect(heading(container)).toBe("1 result");
    expect(current()).toBe("results/0");
  });

  it("a failed search goes to handleError with a retry that reopens Search; the term stays in memory", async () => {
    const err = new Error("boom");
    const f = fakeApp(() => err);
    const first = mount(f);
    await tick();
    type("ab");
    await tick(SEARCH_DEBOUNCE_MS);
    expect(f.app.handleError).toHaveBeenCalledTimes(1);
    expect(f.app.handleError.mock.calls[0][0]).toBe(err);
    (f.app.handleError.mock.calls[0] as unknown as [unknown, () => void])[1]();
    expect(f.app.replace).toHaveBeenCalledWith({ name: "search" });
    first.unmount();
    expect(f.mem.get("search")).toEqual({ term: "ab", items: null, index: 0 } satisfies SearchMemory);
    // the reopened screen searches the term again, at once
    const { container } = mount(f);
    expect(field(container)).toBe("ab");
    expect(f.search).toHaveBeenCalledTimes(2);
    expect(f.search.mock.calls[1][0]).toBe("ab");
  });

  it("an aborted request's failure is ignored", async () => {
    let rejectOld!: () => void;
    const f = fakeApp((q) =>
      q === "a" ? new Promise<Answer>((_r, rej) => (rejectOld = () => rej(new DOMException("aborted", "AbortError")))) : { items: THE },
    );
    mount(f);
    await tick();
    type("a");
    await tick(SEARCH_DEBOUNCE_MS);
    type("b");
    await tick(SEARCH_DEBOUNCE_MS);
    rejectOld();
    await tick();
    expect(f.app.handleError).not.toHaveBeenCalled();
  });
});
