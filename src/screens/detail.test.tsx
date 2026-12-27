import { cleanup, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "@yomiwatch/sdk/api/errors";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Detail as DetailData, Related } from "@yomiwatch/sdk/api/types";
import { App } from "../App";
import { errorText, t } from "../i18n";
import { FocusRoot, LONG_PRESS_MS } from "../nav/solid";
import type { KeyValueStore, Platform } from "../platform";
import { AppContext, type AppState, type Section } from "../state/app";
import { TOAST_MS } from "../ui/Toast";
import { Detail, episodeBlock } from "./Detail";
import { TRAILER_DELAY_MS, saveTrailerAutoplay } from "@yomiwatch/sdk/player/trailer";
import { platform } from "../platform";
import { TRAILER_FADE_MS } from "./detailTrailer";

/** The trailer's start (the SDK) and its <video> (hls.js) are mocked: each test drives them. */
const trailerMock = vi.hoisted(() => ({
  start: vi.fn(),
  video: vi.fn(),
}));
vi.mock("@yomiwatch/sdk/player/trailer", async (orig) => ({
  ...(await orig<typeof import("@yomiwatch/sdk/player/trailer")>()),
  startTrailer: (...a: unknown[]) => trailerMock.start(...a),
}));
vi.mock("../player/trailerVideo", () => ({
  playTrailerVideo: (...a: unknown[]) => trailerMock.video(...a),
}));

const flush = () => new Promise((r) => setTimeout(r, 0));
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));
const release = () => window.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter" }));
afterEach(cleanup);

function base(id: number, over: Partial<DetailData> = {}): DetailData {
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

function episode(id: number, season: number, n: number, seasonId: number, over: Partial<DetailData> = {}): DetailData {
  return base(id, {
    kind: "episode",
    title: `Episode title ${n}`,
    season,
    episode: n,
    parentId: seasonId,
    seriesId: 100,
    seriesTitle: "MobLand",
    images: { poster: "", backdrop: "", logo: "", still: `/still${id}` },
    durationS: 3000,
    ...over,
  });
}

/** The server's side of setWatched on the test catalogue: progress, counts and the series' next episode. */
function markIn(items: Record<number, DetailData>, id: number, watched: boolean): void {
  const target = items[id];
  if (!target) throw new ApiError(404, "item_not_found");
  const set = (ep: DetailData) => {
    ep.progress = watched ? { positionS: 0, durationS: ep.durationS ?? 0, watched: true } : undefined;
  };
  const episodesOf = (season: DetailData) => (season.episodes ?? []).map((e) => items[e.id] as DetailData);
  if (target.kind === "movie" || target.kind === "episode") set(target);
  if (target.kind === "season") episodesOf(target).forEach(set);
  const series = Object.values(items).find((d) => d.kind === "series");
  if (target.kind === "series") (target.seasons ?? []).forEach((s) => episodesOf(items[s.id]).forEach(set));
  if (series && target.kind !== "movie") {
    const all = (series.seasons ?? []).flatMap((s) => episodesOf(items[s.id]));
    for (const s of series.seasons ?? []) items[s.id].episodes = episodesOf(items[s.id]);
    series.episodeCount = all.length;
    series.watchedCount = all.filter((e) => e.progress?.watched).length;
    series.nextEpisode = all.find((e) => !e.progress?.watched);
  }
}

const movieProgress = { positionS: 600, durationS: 2040, watched: false };

function seriesData(over: Partial<DetailData> = {}): Record<number, DetailData> {
  const s1 = base(201, { kind: "season", title: "Season 1", season: 1, parentId: 100, seriesId: 100 });
  const s2 = base(202, { kind: "season", title: "Season 2", season: 2, parentId: 100, seriesId: 100 });
  const s3 = base(203, { kind: "season", title: "Season 3", season: 3, parentId: 100, seriesId: 100 });
  const eps1 = [1, 2, 3, 4, 5, 6].map((n) =>
    episode(300 + n, 1, n, 201, {
      progress:
        n < 4
          ? { positionS: 3000, durationS: 3000, watched: true }
          : n === 4
            ? { positionS: 1560, durationS: 3000, watched: false }
            : undefined,
    }),
  );
  const eps2 = [1, 2].map((n) => episode(400 + n, 2, n, 202));
  const eps3 = [1, 2].map((n) => episode(500 + n, 3, n, 203));
  const series = base(100, {
    kind: "series",
    title: "MobLand",
    year: 2025,
    seasonCount: 3,
    seasons: [s1, s2, s3],
    nextEpisode: eps1[3],
    ...over,
  });
  const map: Record<number, DetailData> = {
    100: series,
    201: { ...s1, episodes: eps1 },
    202: { ...s2, episodes: eps2 },
    203: { ...s3, episodes: eps3 },
  };
  for (const e of [...eps1, ...eps2, ...eps3]) map[e.id] = e;
  return map;
}

const relatedData: Related = {
  collection: { id: 7, name: "The Saga", items: [base(21), base(22)] },
  similar: [base(31), base(32), base(33)],
};

function fakeApp(
  items: Record<number, DetailData>,
  opts: {
    restore?: string | null;
    related?: Related | Error | Promise<Related>;
    hideSpoilers?: boolean;
    /** The app's memory; share one between mounts to come back to a page (its cache). */
    memory?: Map<string, unknown>;
  } = {},
) {
  const mem = opts.memory ?? new Map<string, unknown>();
  const api = {
    item: vi.fn(async (id: number) => {
      const d = items[id];
      if (!d) throw new ApiError(404, "item_not_found");
      return structuredClone(d); // a fresh object per answer, as from the server
    }),
    setWatched: vi.fn(async (id: number, watched: boolean) => markIn(items, id, watched)),
    related: vi.fn(async (_id: number, _signal?: AbortSignal) => {
      if (opts.related instanceof Error) throw opts.related;
      if (opts.related instanceof Promise) return opts.related;
      return structuredClone(opts.related ?? relatedData);
    }),
    home: vi.fn(async () => ({ continueWatching: [], recentlyAdded: [] })),
    addFavorite: vi.fn(async (_id: number) => undefined as void),
    removeFavorite: vi.fn(async (_id: number) => undefined as void),
    absolute: (p: string) => `http://s${p}`,
  };
  const app = {
    go: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
    api: () => api as unknown as TvApi,
    profile: () => ({ id: 1, name: "Jesse", color: "amber", hasPin: false, hideSpoilers: opts.hideSpoilers }),
    locked: () => false,
    handleError: vi.fn(),
    restoreFocus: vi.fn(() => opts.restore ?? null),
    cached: (_k: string, _ttl: number, load: () => Promise<unknown>) => load(),
    openSection: vi.fn(),
    markStale: vi.fn(),
    invalidate: vi.fn(),
    memory: <T,>(key: string) => ({ get: () => mem.get(key) as T | undefined, set: (v: T) => void mem.set(key, v) }),
  };
  return { app, api };
}

function mount(
  itemId: number,
  items: Record<number, DetailData>,
  opts: {
    restore?: string | null;
    related?: Related | Error | Promise<Related>;
    from?: Section;
    hideSpoilers?: boolean;
    memory?: Map<string, unknown>;
  } = {},
) {
  const { app, api } = fakeApp(items, opts);
  const r = render(() => (
    <FocusRoot>
      <AppContext.Provider value={app as unknown as AppState}>
        <Detail itemId={itemId} from={opts.from} />
      </AppContext.Provider>
    </FocusRoot>
  ));
  return { app, api, ...r };
}

const wide = (c: HTMLElement) => c.querySelector(".block--wide")?.getAttribute("data-key");
const buttons = (c: HTMLElement) =>
  Array.from(c.querySelectorAll(".detail__hero button:not(.btn--icon)")).map((b) => b.textContent?.trim());
const focusedButton = (c: HTMLElement) => c.querySelector(".detail__hero .btn--focused")?.textContent?.trim();

describe("Detail · movie", () => {
  it("with progress: meta, progress bar with minutes left, Continue watching + Play from start", async () => {
    const { container, app } = mount(1, { 1: base(1, { durationS: 8040, progress: movieProgress }) });
    await flush();
    const hero = container.querySelector(".detail__hero")!;
    expect(hero.textContent).toContain("Title 1");
    expect(hero.textContent).toContain("Overview 1");
    expect(container.querySelector(".detail__meta")!.textContent).toBe("Movie, 2026, 2 h 14 min");
    expect(hero.textContent).toContain("24 min left");
    expect(container.querySelector<HTMLElement>(".resume__bar > div")!.style.width).toBe("29%");
    expect(buttons(container)).toEqual(["Continue watching", "Play from start"]);
    expect(focusedButton(container)).toBe("Continue watching");
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 1, startSeconds: 600 });
    press("ArrowRight");
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 1, startSeconds: 0 });
  });

  it("without progress: only Play, no minutes left", async () => {
    const { container, app } = mount(1, { 1: base(1, { durationS: 2700 }) });
    await flush();
    expect(buttons(container)).toEqual(["Play"]);
    expect(container.textContent).not.toContain("min left");
    expect(container.querySelector(".resume__bar")).toBeNull();
    expect(container.querySelector(".detail__meta")!.textContent).toBe("Movie, 2026, 45 min");
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "player", itemId: 1, startSeconds: 0 });
  });

  it("a watched movie counts as no progress", async () => {
    const { container } = mount(1, {
      1: base(1, { durationS: 2700, progress: { positionS: 2700, durationS: 2700, watched: true } }),
    });
    await flush();
    expect(buttons(container)).toEqual(["Play"]);
    expect(container.querySelector(".resume__bar")).toBeNull();
  });

  it("logo at 640 when there is one, title as text otherwise", async () => {
    const { container } = mount(1, { 1: base(1, { images: { poster: "", backdrop: "/b1", logo: "/l1", still: "" } }) });
    await flush();
    expect(container.querySelector<HTMLImageElement>(".detail__logo")!.getAttribute("src")).toBe("http://s/l1?w=640");
    expect(container.querySelector<HTMLImageElement>(".detail__bg")!.getAttribute("src")).toBe("http://s/b1?w=1920");
    cleanup();
    const r = mount(1, { 1: base(1) });
    await flush();
    expect(r.container.querySelector(".detail__logo")).toBeNull();
    expect(r.container.querySelector(".detail__title")!.textContent).toBe("Title 1");
  });

  const rowTitles = (c: HTMLElement) => Array.from(c.querySelectorAll(".row__title")).map((e) => e.textContent);
  const rowKeys = (c: HTMLElement) =>
    Array.from(c.querySelectorAll(".row")).map((r) =>
      Array.from(r.querySelectorAll(".block")).map((b) => b.getAttribute("data-key")),
    );

  it("rows: the collection (titled with its name), then More like this; one request, no Recently added", async () => {
    const { container, app, api } = mount(1, { 1: base(1) });
    await flush();
    expect(api.related).toHaveBeenCalledTimes(1);
    expect(api.related).toHaveBeenCalledWith(1, expect.any(AbortSignal));
    expect(api.home).not.toHaveBeenCalled();
    expect(rowTitles(container)).toEqual(["The Saga", t("detail.moreLikeThis")]);
    expect(rowKeys(container)).toEqual([
      ["21", "22"],
      ["31", "32", "33"],
    ]);
    expect(screen.queryByText(t("home.recentlyAdded"))).toBeNull();
    press("ArrowDown");
    expect(container.querySelector(".detail")!.classList.contains("detail--rows")).toBe(true);
    expect(wide(container)).toBe("21");
    press("ArrowRight");
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "detail", itemId: 22 });
    press("ArrowDown");
    expect(wide(container)).toBe("31");
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "detail", itemId: 33 });
    press("Escape");
    expect(container.querySelector(".detail")!.classList.contains("detail--rows")).toBe(false);
    expect(app.back).not.toHaveBeenCalled();
    press("Escape");
    expect(app.back).toHaveBeenCalledTimes(1);
  });

  it("a title opened from a row keeps the section the page was opened from", async () => {
    const { app } = mount(1, { 1: base(1) }, { from: "movies" });
    await flush();
    press("ArrowDown");
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "detail", itemId: 21, from: "movies" });
  });

  it("only similar movies: one row, More like this", async () => {
    const { container, app } = mount(1, { 1: base(1) }, { related: { similar: [base(31), base(32)] } });
    await flush();
    expect(rowTitles(container)).toEqual([t("detail.moreLikeThis")]);
    press("ArrowDown");
    expect(wide(container)).toBe("31");
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "detail", itemId: 31 });
  });

  it("only a collection: one row with its name", async () => {
    const { container } = mount(1, { 1: base(1) }, { related: { collection: { id: 7, name: "The Saga", items: [base(21)] }, similar: [] } });
    await flush();
    expect(rowTitles(container)).toEqual(["The Saga"]);
  });

  it("nothing related: no rows, the page still works", async () => {
    const { container, app } = mount(1, { 1: base(1) }, { related: { similar: [] } });
    await flush();
    expect(container.querySelector(".row")).toBeNull();
    press("ArrowDown");
    expect(container.querySelector(".detail")!.classList.contains("detail--rows")).toBe(false);
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 1, startSeconds: 0 });
  });

  it("the related rows fail to load: no rows, no error, the page still works", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const { container, app } = mount(1, { 1: base(1) }, { related: new NetworkError() });
      await flush();
      expect(container.querySelector(".row")).toBeNull();
      expect(app.handleError).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalled();
      press("Enter");
      expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 1, startSeconds: 0 });
    } finally {
      warn.mockRestore();
    }
  });

  it("back from a movie opened from More like this: focus returns to that block", async () => {
    const { container } = mount(1, { 1: base(1) }, { restore: "row-similar/32" });
    await flush();
    expect(container.querySelector(".detail")!.classList.contains("detail--rows")).toBe(true);
    expect(wide(container)).toBe("32");
    press("ArrowUp");
    expect(wide(container)).toBe("21");
  });

  it("back to More like this when there is no collection row: focus returns to that block", async () => {
    const { container } = mount(1, { 1: base(1) }, { restore: "row-similar/32", related: { similar: [base(31), base(32)] } });
    await flush();
    expect(container.querySelector(".detail")!.classList.contains("detail--rows")).toBe(true);
    expect(wide(container)).toBe("32");
    expect(container.querySelector<HTMLElement>(".detail__rows")!.style.transform).toBe("translateY(48px)");
  });

  it("back to More like this when it is gone but the collection is not: the hero, rows in their hero place", async () => {
    const { container } = mount(1, { 1: base(1) }, {
      restore: "row-similar/32",
      related: { collection: { id: 7, name: "The Saga", items: [base(21)] }, similar: [] },
    });
    await flush();
    expect(container.querySelector(".detail")!.classList.contains("detail--rows")).toBe(false);
    expect(focusedButton(container)).toBe("Play");
    expect(container.querySelector<HTMLElement>(".detail__row")!.style.opacity).toBe("1");
    expect(container.querySelector<HTMLElement>(".detail__rows")!.style.transform).toBe("translateY(960px)");
    press("ArrowDown");
    expect(wide(container)).toBe("21");
  });

  it("the viewer moved focus before the related rows arrived: focus stays where it is", async () => {
    let resolve!: (r: Related) => void;
    const later = new Promise<Related>((r) => (resolve = r));
    const { container } = mount(1, { 1: base(1) }, { restore: "row-similar/32", related: later });
    await flush();
    press("ArrowLeft");
    for (let i = 0; i < 3 && !focusedMenu(container); i++) press("ArrowLeft");
    expect(focusedMenu(container)).not.toBeNull();
    resolve({ similar: [] });
    await flush();
    expect(focusedMenu(container)).not.toBeNull();
  });

  it("the related request is aborted when the page closes", async () => {
    const { api, unmount } = mount(1, { 1: base(1) });
    await flush();
    const signal = api.related.mock.calls[0]![1];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal!.aborted).toBe(false);
    unmount();
    expect(signal!.aborted).toBe(true);
  });

  it("back to a related block that is gone: focus on the hero", async () => {
    const { container } = mount(1, { 1: base(1) }, { restore: "row-similar/32", related: { similar: [] } });
    await flush();
    expect(container.querySelector(".detail")!.classList.contains("detail--rows")).toBe(false);
    expect(focusedButton(container)).toBe("Play");
  });
});

describe("Detail · series", () => {
  it("nextEpisode S1E4 with progress: S1 · E4 continue watching + Play from start; down enters season 1 at episode 4", async () => {
    const { container, app } = mount(100, seriesData());
    await flush();
    await flush();
    expect(container.querySelector(".detail__meta")!.textContent).toBe("Series, 2025, 3 seasons");
    expect(buttons(container)).toEqual(["S1 · E4 continue watching", "Play from start"]);
    // The bar and the time left of the episode the button resumes, above the buttons, as for a movie.
    const resume = container.querySelector(".detail__hero .resume")!;
    expect(resume.textContent).toMatch(/^\d+ min left$/);
    expect(resume.nextElementSibling!.classList.contains("detail__buttons")).toBe(true);
    press("ArrowDown");
    expect(wide(container)).toBe("304");
    const row = container.querySelector(".row")!;
    expect(row.querySelector(".row__title")!.textContent).toBe("Season 1");
    const blocks = Array.from(row.querySelectorAll(".block"));
    expect(blocks.findIndex((b) => b.getAttribute("data-key") === "304")).toBe(3);
    press("Escape");
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 304, startSeconds: 1560 });
    press("ArrowRight");
    press("Enter");
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 304, startSeconds: 0 });
  });

  it("episode blocks: number, watched check, progress, titles and lines", async () => {
    const { container } = mount(100, seriesData());
    await flush();
    await flush();
    const block = (key: string) => container.querySelector(`.block[data-key="${key}"]`)!;
    expect(block("301").querySelector(".block__episode")!.textContent).toBe("1");
    expect(block("301").querySelector(".block__watched")).not.toBeNull();
    expect(block("301").querySelector(".block__progress")).toBeNull();
    expect(block("301").querySelector(".block__line2")!.textContent).toBe("S1 · E1, Watched");
    expect(block("304").querySelector(".block__watched")).toBeNull();
    expect(block("304").querySelector(".block__line1")!.textContent).toBe("Episode title 4");
    expect(block("304").querySelector(".block__line2")!.textContent).toBe("S1 · E4, 24 min left");
    expect(block("304").querySelector<HTMLElement>(".block__progress > div")!.style.width).toBe("52%");
    expect(block("305").querySelector(".block__line2")!.textContent).toBe("S1 · E5, 50 min");
    expect(block("304").querySelector<HTMLImageElement>(".block__backdrop")!.getAttribute("src")).toBe(
      "http://s/still304?w=960",
    );
  });

  it("hide spoilers: episodes not started show a small still, blurred; watched and started ones do not", async () => {
    const { container } = mount(100, seriesData(), { hideSpoilers: true });
    await flush();
    await flush();
    const src = (key: string) =>
      container.querySelector(`.block[data-key="${key}"] .block__backdrop`)?.getAttribute("src") ?? null;
    expect(src("301")).toBe("http://s/still301?w=960");
    expect(src("304")).toBe("http://s/still304?w=960");
    expect(src("305")).toBe("http://s/still305?w=248");
    const spoiler = (key: string) => container.querySelector(`.block[data-key="${key}"]`)!.classList.contains("block--spoiler");
    expect(spoiler("301")).toBe(false);
    expect(spoiler("304")).toBe(false);
    expect(spoiler("305")).toBe(true);
    expect(container.querySelector(`.block[data-key="305"] .block__line1`)!.textContent).toBe("Episode title 5");
  });

  it("an episode without title or duration: Episode N, no duration", async () => {
    const data = seriesData({ nextEpisode: undefined });
    data[202] = { ...data[202], episodes: [episode(401, 2, 1, 202, { title: "", durationS: undefined })] };
    const { container } = mount(100, data);
    await flush();
    await flush();
    const b = container.querySelector(`.block[data-key="401"]`)!;
    expect(b.querySelector(".block__line1")!.textContent).toBe("Episode 1");
    expect(b.querySelector(".block__line2")!.textContent).toBe("S2 · E1");
  });

  it("nextEpisode without progress: Play S1 · E5 only", async () => {
    const data = seriesData();
    data[100] = { ...data[100], nextEpisode: data[305] };
    const { container, app } = mount(100, data);
    await flush();
    expect(buttons(container)).toEqual(["Play S1 · E5"]);
    expect(container.querySelector(".resume")).toBeNull();
    press("Enter");
    expect(app.go).toHaveBeenCalledWith({ name: "player", itemId: 305, startSeconds: 0 });
  });

  it("no nextEpisode: Play from the start starts the first episode of season 1 at 0", async () => {
    const { container, app } = mount(100, seriesData({ nextEpisode: undefined }));
    await flush();
    expect(buttons(container)).toEqual(["Play from the start"]);
    press("Enter");
    await flush();
    expect(app.go).toHaveBeenCalledWith({ name: "player", itemId: 301, startSeconds: 0 });
    press("ArrowDown");
    expect(wide(container)).toBe("301");
  });

  it("a season with no episodes shows the no-episodes text and can be passed", async () => {
    const data = seriesData({ nextEpisode: undefined });
    data[202] = { ...data[202], episodes: [] };
    const { container } = mount(100, data);
    await flush();
    await flush();
    expect(screen.getByText(t("detail.noEpisodes"))).toBeTruthy();
    press("ArrowDown");
    press("ArrowDown");
    await flush();
    press("ArrowDown");
    await flush();
    expect(wide(container)).toBe("501");
  });

  it("loads episodes only for the row in view and its neighbours", async () => {
    const data = seriesData();
    const { api } = mount(100, data);
    await flush();
    await flush();
    const loaded = () => api.item.mock.calls.map((c) => c[0]);
    expect(loaded()).toEqual([100, 201, 202]);
    press("ArrowDown");
    press("ArrowDown");
    await flush();
    expect(loaded()).toContain(203);
  });

  it("a row still loading shows Loading; once loaded, focus enters it at its entry", async () => {
    const data = seriesData();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { container, api } = mount(100, data);
    api.item.mockImplementation(async (id: number) => {
      if (id === 201) await gate;
      return data[id];
    });
    await flush();
    await flush();
    expect(container.querySelector(".detail__wait")).not.toBeNull();
    press("ArrowDown");
    expect(container.querySelector(".detail--rows")).not.toBeNull();
    release();
    await flush();
    await flush();
    expect(wide(container)).toBe("304");
  });

  it("an episode id shows its series, with that episode's season entered at it", async () => {
    const data = seriesData();
    const { container, api } = mount(402, data);
    await flush();
    await flush();
    expect(api.item).toHaveBeenCalledWith(402);
    expect(api.item).toHaveBeenCalledWith(100);
    expect(container.querySelector(".detail__meta")!.textContent).toBe("Series, 2025, 3 seasons");
    expect(buttons(container)).toEqual(["S1 · E4 continue watching", "Play from start"]);
    press("ArrowDown");
    await flush();
    expect(wide(container)).toBe("402");
    press("ArrowUp");
    expect(wide(container)).toBe("304");
    press("ArrowUp");
    expect(container.querySelector(".detail--rows")).toBeNull();
  });

  it("a season id shows its series", async () => {
    const { container } = mount(202, seriesData());
    await flush();
    await flush();
    expect(container.querySelector(".detail__meta")!.textContent).toBe("Series, 2025, 3 seasons");
  });

  it("restores focus on an episode after coming back from the player", async () => {
    const { container } = mount(100, seriesData(), { restore: "season-202/402" });
    await flush();
    await flush();
    await flush();
    expect(container.querySelector(".detail--rows")).not.toBeNull();
    expect(wide(container)).toBe("402");
  });

  it("OK on an episode plays it from its position (0 when watched)", async () => {
    const { app } = mount(100, seriesData());
    await flush();
    await flush();
    press("ArrowDown");
    press("Enter");
    release(); // an episode acts on release (holding OK opens its menu)
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 304, startSeconds: 1560 });
    press("ArrowLeft");
    press("Enter");
    release(); // an episode acts on release (holding OK opens its menu)
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 303, startSeconds: 0 });
  });
});

describe("Detail · review fixes", () => {
  it("Play from the start pressed twice while season 1 loads starts the player once", async () => {
    const data = seriesData({ nextEpisode: undefined });
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const { app, api } = mount(100, data);
    api.item.mockImplementation(async (id: number) => {
      if (id === 201) await gate;
      return data[id];
    });
    await flush();
    press("Enter");
    press("Enter");
    release();
    await flush();
    await flush();
    expect(app.go).toHaveBeenCalledTimes(1);
    expect(app.go).toHaveBeenCalledWith({ name: "player", itemId: 301, startSeconds: 0 });
  });

  it("Play from the start uses the lowest season number, not the list order", async () => {
    const data = seriesData({ nextEpisode: undefined });
    const [s1, s2, s3] = data[100].seasons!;
    const s0 = base(200, { kind: "season", title: "Specials", season: 0, parentId: 100, seriesId: 100 });
    data[200] = { ...s0, episodes: [episode(600, 0, 1, 200)] };
    data[100] = { ...data[100], seasons: [s0, s3, s2, s1] };
    const { app } = mount(100, data);
    await flush();
    press("Enter");
    await flush();
    await flush();
    expect(app.go).toHaveBeenCalledWith({ name: "player", itemId: 301, startSeconds: 0 });
  });

  it("movie rows step: the background stays the movie's own, whichever item has focus", async () => {
    const { container } = mount(1, { 1: base(1) }, { related: { similar: [base(21), base(22), base(23)] } });
    await flush();
    const bg = () => container.querySelector<HTMLImageElement>(".detail__bg")!.getAttribute("src");
    expect(bg()).toBe("http://s/b1?w=1920");
    press("ArrowDown");
    await flush();
    expect(container.querySelector(".detail")!.classList.contains("detail--rows")).toBe(true);
    expect(bg()).toBe("http://s/b1?w=1920");
    press("ArrowRight");
    press("ArrowRight");
    await new Promise((r) => setTimeout(r, 250));
    expect(bg()).toBe("http://s/b1?w=1920");
  });

  it("a season id enters its series at that season's row", async () => {
    const { container } = mount(203, seriesData());
    await flush();
    await flush();
    press("ArrowDown");
    await flush();
    expect(container.querySelector(".row .row__title")).toBeTruthy();
    expect(wide(container)).toBe("501");
  });

  it("an episode without seriesId finds its series through its season", async () => {
    const data = seriesData();
    data[402] = { ...data[402], seriesId: undefined };
    const { container, api } = mount(402, data);
    await flush();
    await flush();
    expect(api.item.mock.calls.slice(0, 3).map((c) => c[0])).toEqual([402, 202, 100]);
    expect(container.querySelector(".detail__meta")!.textContent).toBe("Series, 2025, 3 seasons");
    press("ArrowDown");
    await flush();
    expect(wide(container)).toBe("402");
  });

  it("an episode with no way to its series is never shown as a movie", async () => {
    const data = seriesData();
    data[402] = { ...data[402], seriesId: undefined, parentId: undefined };
    const { container, app } = mount(402, data);
    await flush();
    expect(container.querySelector(".detail__hero")).toBeNull();
    expect(app.handleError).toHaveBeenCalledWith(
      expect.objectContaining({ code: "item_not_found" }),
      expect.any(Function),
    );
  });

  it("a failed neighbour prefetch marks the row and retries when it is focused", async () => {
    const data = seriesData();
    let fail202 = 1;
    const { container, app, api } = mount(100, data);
    api.item.mockImplementation(async (id: number) => {
      if (id === 202 && fail202-- > 0) throw new NetworkError();
      return data[id];
    });
    await flush();
    await flush();
    expect(app.handleError).not.toHaveBeenCalled();
    expect(screen.getByText(t("detail.seasonFailed"))).toBeTruthy();
    press("ArrowDown");
    press("ArrowDown");
    await flush();
    await flush();
    expect(app.handleError).not.toHaveBeenCalled();
    expect(api.item.mock.calls.filter((c) => c[0] === 202).length).toBe(2);
    expect(wide(container)).toBe("401");
    expect(screen.queryByText(t("detail.seasonFailed"))).toBeNull();
  });

  it("a focused season that fails again goes to the error handling", async () => {
    const data = seriesData();
    const { app, api } = mount(100, data);
    api.item.mockImplementation(async (id: number) => {
      if (id === 202) throw new NetworkError();
      return data[id];
    });
    await flush();
    await flush();
    expect(app.handleError).not.toHaveBeenCalled();
    press("ArrowDown");
    press("ArrowDown");
    await flush();
    expect(app.handleError).toHaveBeenCalledWith(expect.any(NetworkError), expect.any(Function));
  });
});

describe("Detail · errors", () => {
  it("routes a failed item() to handleError with a retry that reloads the page", async () => {
    const { app } = mount(9, {});
    await flush();
    expect(app.handleError).toHaveBeenCalledWith(expect.any(ApiError), expect.any(Function));
    (app.handleError.mock.calls[0] as unknown as [unknown, () => void])[1]();
    expect(app.replace).toHaveBeenCalledWith({ name: "detail", itemId: 9 });
  });

  it("item_not_found in the app: error screen with the message and only Back", async () => {
    const data = new Map<string, string>([
      ["serverUrl", "https://s.example.nl"],
      ["deviceToken", "t"],
    ]);
    const storage: KeyValueStore = {
      get: (k) => data.get(k) ?? null,
      set: (k, v) => void data.set(k, v),
      remove: (k) => void data.delete(k),
    };
    const platform: Platform = {
      name: "desktop",
      mapKey: () => null,
      exit: vi.fn(),
      keepAwake: () => {},
      deviceName: () => "Browser",
      storage,
    };
    const api = {
      server: vi.fn(async () => ({
        name: "S",
        version: "1",
        profiles: [{ id: 1, name: "Jesse", color: "amber", hasPin: false }],
      })),
      putCapabilities: vi.fn(async () => undefined),
      selectProfile: vi.fn(async () => ({ sessionToken: "s" })),
      home: vi.fn(async () => ({ continueWatching: [], recentlyAdded: [base(21), base(22)] })),
      item: vi.fn(async () => {
        throw new ApiError(404, "item_not_found");
      }),
      absolute: (p: string) => `http://s${p}`,
    };
    const { container } = render(() => (
      <App
        deps={{
          platform,
          makeApi: () => api as unknown as TvApi,
          detectCaps: async () => ({
            video: [],
            audio: [],
            hdr10: false,
            hlg: false,
            dolbyVision: false,
            maxWidth: 1920,
          }),
        }}
      />
    ));
    await flush();
    await flush();
    press("ArrowDown");
    press("Enter");
    await flush();
    await flush();
    expect(api.item).toHaveBeenCalledWith(21);
    expect(screen.getByText(t("errors.item_not_found"))).toBeTruthy();
    expect(screen.queryByText(t("common.tryAgain"))).toBeNull();
    expect(screen.getByText(t("common.back")).classList.contains("btn--focused")).toBe(true);
    press("Enter");
    await flush();
    expect(container.querySelector(".home")).not.toBeNull();
  });
});

const menuOpen = (c: HTMLElement) => c.querySelector(".menu")!.classList.contains("menu--open");
const focusedMenu = (c: HTMLElement) => c.querySelector(".menu__item--focused");
const heart = (c: HTMLElement) => c.querySelector(".detail__heart")!.closest("button")!;
const heartOn = (c: HTMLElement) => heart(c).querySelector(".detail__heart--on") !== null;
/** Opens the menu from the hero and moves to `label` (from the top: the menu remembers its place). */
function menuTo(c: HTMLElement, label: string): void {
  press("ArrowLeft");
  for (let i = 0; i < 8; i++) press("ArrowUp");
  for (let i = 0; i < 8 && focusedMenu(c)?.textContent !== label; i++) press("ArrowDown");
  expect(focusedMenu(c)?.textContent).toBe(label);
}

describe("Detail · menu bar", () => {
  it("left from the hero's first button opens the menu; right goes back to the hero", async () => {
    const { container } = mount(1, { 1: base(1) });
    await flush();
    expect(menuOpen(container)).toBe(false);
    press("ArrowLeft");
    expect(menuOpen(container)).toBe(true);
    expect(focusedMenu(container)).not.toBeNull();
    expect(focusedButton(container)).toBeUndefined();
    press("ArrowRight");
    expect(menuOpen(container)).toBe(false);
    expect(focusedButton(container)).toBe("Play");
  });

  it("left from a row's first block opens the menu", async () => {
    const { container } = mount(1, { 1: base(1) });
    await flush();
    press("ArrowDown");
    press("ArrowLeft");
    expect(menuOpen(container)).toBe(true);
  });

  it("the section it was opened from is active (Home when unknown)", async () => {
    const { container } = mount(1, { 1: base(1) }, { from: "movies" });
    await flush();
    press("ArrowLeft");
    expect(container.querySelector(".menu__item--active")!.textContent).toBe(t("menu.movies"));
    cleanup();
    const r = mount(1, { 1: base(1) });
    await flush();
    press("ArrowLeft");
    expect(r.container.querySelector(".menu__item--active")!.textContent).toBe(t("menu.home"));
  });

  it("OK on a section opens it; Home opens Home", async () => {
    const { container, app } = mount(1, { 1: base(1) }, { from: "movies" });
    await flush();
    menuTo(container, t("menu.movies"));
    press("Enter");
    expect(app.openSection).toHaveBeenLastCalledWith("movies");
    press("Escape");
    menuTo(container, t("menu.home"));
    press("Enter");
    expect(app.openSection).toHaveBeenLastCalledWith("home");
    expect(app.go).not.toHaveBeenCalled();
  });

  it("Back with focus in the menu returns focus to the hero, not leaving the page", async () => {
    const { container, app } = mount(1, { 1: base(1, { progress: movieProgress }) });
    await flush();
    press("ArrowRight"); // Play from start
    press("ArrowLeft");
    press("ArrowLeft");
    expect(menuOpen(container)).toBe(true);
    press("Escape");
    expect(menuOpen(container)).toBe(false);
    expect(focusedButton(container)).toBe("Continue watching");
    expect(app.back).not.toHaveBeenCalled();
    press("Escape");
    expect(app.back).toHaveBeenCalledTimes(1);
  });

  it("Back from the menu entered from the rows step returns to the hero", async () => {
    const { container, app } = mount(1, { 1: base(1) });
    await flush();
    press("ArrowDown");
    press("ArrowLeft");
    press("Escape");
    expect(container.querySelector(".detail--rows")).toBeNull();
    expect(focusedButton(container)).toBe("Play");
    expect(app.back).not.toHaveBeenCalled();
  });
});

describe("Detail · favorite heart", () => {
  it("after the play buttons; outline when off, filled when on, with an aria label", async () => {
    const { container } = mount(1, { 1: base(1, { progress: movieProgress }) });
    await flush();
    const all = Array.from(container.querySelectorAll(".detail__hero button"));
    expect(all.length).toBe(4);
    expect(all[3]).toBe(heart(container));
    expect(heartOn(container)).toBe(false);
    expect(heart(container).getAttribute("aria-label")).toBe(t("detail.favoriteAdd"));
    cleanup();
    const r = mount(1, { 1: base(1, { favorite: true }) });
    await flush();
    expect(heartOn(r.container)).toBe(true);
    expect(heart(r.container).getAttribute("aria-label")).toBe(t("detail.favoriteRemove"));
  });

  it("OK flips it at once, calls removeFavorite, marks the grids stale at once and again on success", async () => {
    const { container, api, app } = mount(1, { 1: base(1, { favorite: true }) });
    await flush();
    press("ArrowRight"); // past the check button
    press("ArrowRight");
    expect(heart(container).classList.contains("btn--focused")).toBe(true);
    press("Enter");
    expect(heartOn(container)).toBe(false);
    expect(api.removeFavorite).toHaveBeenCalledWith(1);
    expect(api.addFavorite).not.toHaveBeenCalled();
    // stale before the server answers: Back right away still refreshes Favorites
    expect(app.markStale).toHaveBeenCalledTimes(1);
    await flush();
    expect(app.markStale).toHaveBeenCalledTimes(2);
    press("Enter");
    expect(heartOn(container)).toBe(true);
    expect(api.addFavorite).toHaveBeenCalledWith(1);
    expect(app.markStale).toHaveBeenCalledTimes(3);
    await flush();
    expect(app.markStale).toHaveBeenCalledTimes(4);
  });

  it("invalidates the Home cache once the favorite is saved", async () => {
    const { app } = mount(1, { 1: base(1, { favorite: true }) });
    await flush();
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    expect(app.invalidate).not.toHaveBeenCalled();
    await flush();
    expect(app.invalidate).toHaveBeenCalledWith("home");
  });

  it("ignores OK while a toggle is in flight", async () => {
    const { container, api } = mount(1, { 1: base(1) });
    await flush();
    let release: () => void = () => {};
    api.addFavorite.mockImplementation(() => new Promise<void>((r) => (release = r)));
    press("ArrowRight"); // past the check button
    press("ArrowRight");
    press("Enter");
    press("Enter");
    expect(api.addFavorite).toHaveBeenCalledTimes(1);
    expect(api.removeFavorite).not.toHaveBeenCalled();
    expect(heartOn(container)).toBe(true);
    release();
    await flush();
    press("Enter");
    expect(api.removeFavorite).toHaveBeenCalledTimes(1);
  });

  it("a failed toggle flips back and shows the error in a toast for TOAST_MS", async () => {
    const { container, api, app } = mount(1, { 1: base(1) });
    await flush();
    api.addFavorite.mockRejectedValue(new ApiError(500, "internal_error"));
    vi.useFakeTimers();
    try {
      press("ArrowRight"); // past the check button
      press("ArrowRight");
      press("Enter");
      expect(heartOn(container)).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(heartOn(container)).toBe(false);
      expect(container.querySelector(".toast")!.textContent).toBe(errorText("internal_error"));
      expect(app.markStale).toHaveBeenCalledTimes(1); // only the one at toggle time
      expect(app.handleError).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(TOAST_MS - 1);
      expect(container.querySelector(".toast")).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(container.querySelector(".toast")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a network failure shows the network error", async () => {
    const { container, api } = mount(1, { 1: base(1, { favorite: true }) });
    await flush();
    api.removeFavorite.mockRejectedValue(new NetworkError());
    press("ArrowRight"); // past the check button
    press("ArrowRight");
    press("Enter");
    await flush();
    expect(heartOn(container)).toBe(true);
    expect(container.querySelector(".toast")!.textContent).toBe(t("errors.network"));
  });

  it("a 401 goes to the app's error handling, no toast", async () => {
    const { container, api, app } = mount(1, { 1: base(1) });
    await flush();
    const err = new ApiError(401, "unauthorized");
    api.addFavorite.mockRejectedValue(err);
    press("ArrowRight"); // past the check button
    press("ArrowRight");
    press("Enter");
    await flush();
    expect(app.handleError).toHaveBeenCalledWith(err, expect.any(Function));
    expect(container.querySelector(".toast")).toBeNull();
    expect(heartOn(container)).toBe(false);
  });

  it("an opened episode toggles its series", async () => {
    const data = seriesData({ favorite: true });
    const { container, api } = mount(402, data);
    await flush();
    await flush();
    expect(heartOn(container)).toBe(true);
    press("ArrowRight");
    press("ArrowRight"); // past the check button
    press("ArrowRight");
    press("Enter");
    expect(api.removeFavorite).toHaveBeenCalledWith(100);
  });
});

describe("Detail · More", () => {
  /** jsdom has no layout: make every clamped synopsis overflow (or not). */
  function overflow(on: boolean) {
    const h = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("detail__overview") && on ? 300 : 0;
    });
    const c = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("detail__overview") ? 150 : 0;
    });
    return () => {
      h.mockRestore();
      c.mockRestore();
    };
  }

  it("no More button when the synopsis fits", async () => {
    const restore = overflow(false);
    try {
      const { container } = mount(1, { 1: base(1) });
      await flush();
      expect(buttons(container)).not.toContain(t("detail.more"));
    } finally {
      restore();
    }
  });

  it("a cut-off synopsis gets More after the heart; it opens the full text, Back closes it and keeps the page", async () => {
    const restore = overflow(true);
    try {
      const long = "A synopsis far too long for four lines. ".repeat(20).trim();
      const { container, app } = mount(1, { 1: base(1, { overview: long }) });
      await flush();
      expect(buttons(container)).toEqual([t("detail.play"), t("detail.more")]);
      press("ArrowRight"); // the check button
      press("ArrowRight"); // the heart
      press("ArrowRight"); // More
      expect(focusedButton(container)).toBe(t("detail.more"));
      press("Enter");
      expect(screen.getByTestId("overview-text").textContent).toBe(long);
      expect(screen.getByRole("dialog")).toBeTruthy();
      press("Escape");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(app.back).not.toHaveBeenCalled(); // Back closed the dialog, not the page
      expect(focusedButton(container)).toBe(t("detail.more"));
    } finally {
      restore();
    }
  });
});

describe("Detail · mark as watched", () => {
  const tap = () => {
    press("Enter");
    release();
  };
  /** Hold OK on the focused leaf past the long press. */
  const hold = async () => {
    press("Enter");
    await new Promise((r) => setTimeout(r, LONG_PRESS_MS + 20));
    release();
  };
  const settle = async () => {
    for (let i = 0; i < 4; i++) await flush();
  };
  const focusedLabel = (c: HTMLElement) => c.querySelector(".detail__hero .btn--focused")?.getAttribute("aria-label");
  const block = (c: HTMLElement, key: string) => c.querySelector(`.block[data-key="${key}"]`)!;
  const toast = (c: HTMLElement) => c.querySelector(".toast")?.textContent;

  it("the check button marks the movie watched, then reads Mark as not watched and the primary button becomes Play", async () => {
    const { container, api, app } = mount(1, { 1: base(1, { durationS: 2040, progress: movieProgress }) });
    await flush();
    press("ArrowRight");
    press("ArrowRight");
    expect(focusedLabel(container)).toBe("Mark as watched");
    press("Enter");
    await settle();
    expect(api.setWatched).toHaveBeenCalledWith(1, true);
    expect(focusedLabel(container)).toBe("Mark as not watched");
    expect(buttons(container)).toEqual(["Play"]);
    expect(toast(container)).toBe("Title 1 marked as watched");
    expect(app.markStale).toHaveBeenCalled();
    expect(container.querySelector(".detail__check--on")).not.toBeNull();
  });

  it("a series with every episode watched offers Mark as not watched", async () => {
    const items = seriesData();
    items[100].episodeCount = 10;
    items[100].watchedCount = 10;
    const { container } = mount(100, items);
    await flush();
    const check = container.querySelector('.detail__hero button[aria-label="Mark as not watched"]');
    expect(check).not.toBeNull();
  });

  it("holding OK on an episode opens the menu; the episode action marks it and the row shows it watched", async () => {
    const { container, api, app } = mount(100, seriesData());
    await settle();
    press("ArrowDown");
    press("ArrowRight");
    expect(wide(container)).toBe("305");
    await hold();
    expect(container.querySelector(".epmenu__title")!.textContent).toBe("Episode title 5");
    expect(container.querySelector(".epmenu__heading")!.textContent).toBe("MobLand, S1 · E5");
    expect(app.go).not.toHaveBeenCalled();
    tap();
    await settle();
    expect(api.setWatched).toHaveBeenCalledWith(305, true);
    expect(container.querySelector(".epmenu__title")).toBeNull();
    expect(block(container, "305").querySelector(".block__watched")).not.toBeNull();
    expect(toast(container)).toBe("S1 · E5 marked as watched");
    expect(wide(container)).toBe("305");
  });

  it("the season action marks season 1", async () => {
    const { container, api } = mount(100, seriesData());
    await settle();
    press("ArrowDown");
    await hold();
    press("ArrowDown");
    tap();
    await settle();
    expect(api.setWatched).toHaveBeenCalledWith(201, true);
    expect(toast(container)).toBe("Season 1 marked as watched");
    expect(block(container, "306").querySelector(".block__watched")).not.toBeNull();
  });

  it("a watched episode offers Mark episode as not watched; Back closes the menu", async () => {
    const { container } = mount(100, seriesData());
    await settle();
    press("ArrowDown");
    press("ArrowLeft");
    expect(wide(container)).toBe("303");
    await hold();
    expect(screen.getByText("Mark episode as not watched")).toBeTruthy();
    press("Escape");
    expect(container.querySelector(".epmenu__title")).toBeNull();
  });

  it("a short OK on an episode still plays it", async () => {
    const { app } = mount(100, seriesData());
    await settle();
    press("ArrowDown");
    press("ArrowRight");
    tap();
    expect(app.go).toHaveBeenLastCalledWith({ name: "player", itemId: 305, startSeconds: 0 });
  });

  it("a failed setWatched shows the error toast and changes nothing", async () => {
    const { container, api } = mount(1, { 1: base(1, { progress: movieProgress }) });
    api.setWatched.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    await flush();
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    await settle();
    expect(toast(container)).toBe(errorText("internal_error"));
    expect(focusedLabel(container)).toBe("Mark as watched");
    expect(buttons(container)).toEqual(["Continue watching", "Play from start"]);
  });

  it("a 401 goes to the app's error handling", async () => {
    const { api, app } = mount(1, { 1: base(1) });
    const e = new ApiError(401, "unauthorized");
    api.setWatched.mockRejectedValueOnce(e);
    await flush();
    press("ArrowRight");
    press("Enter");
    await settle();
    expect(app.handleError).toHaveBeenCalledWith(e, expect.any(Function));
  });

  it("after marking the next episode watched the primary button names the following one; focus stays", async () => {
    const { container } = mount(100, seriesData());
    await settle();
    press("ArrowDown");
    expect(wide(container)).toBe("304");
    await hold();
    tap();
    await settle();
    expect(buttons(container)[0]).toBe("Play S1 · E5");
    expect(wide(container)).toBe("304");
    expect(container.querySelector(".detail--rows")).not.toBeNull();
  });

  it("focus on the play button survives the hero refresh after a change", async () => {
    const { container, api } = mount(1, { 1: base(1, { durationS: 2040, progress: movieProgress }) });
    await flush();
    let answer!: () => void;
    const original = api.item.getMockImplementation()!;
    api.item.mockImplementationOnce((id: number) => new Promise((r) => (answer = () => r(original(id)))));
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    await flush();
    press("ArrowLeft");
    press("ArrowLeft");
    expect(focusedButton(container)).toBe("Continue watching");
    answer();
    await settle();
    expect(buttons(container)).toEqual(["Play"]);
    expect(focusedButton(container)).toBe("Play");
  });

  it("OK on the check button again before the page has refreshed does nothing (no second mark the same way)", async () => {
    const { api } = mount(1, { 1: base(1, { progress: movieProgress }) });
    await flush();
    let answer!: () => void;
    const original = api.item.getMockImplementation()!;
    api.item.mockImplementationOnce((id: number) => new Promise((r) => (answer = () => r(original(id)))));
    press("ArrowRight");
    press("ArrowRight");
    press("Enter");
    await flush(); // the PUT is answered, the page refresh is not
    press("Enter");
    await flush();
    expect(api.setWatched.mock.calls).toEqual([[1, true]]);
    answer();
    await settle();
    press("Enter");
    await settle();
    expect(api.setWatched.mock.calls).toEqual([[1, true], [1, false]]);
  });
});

describe("Detail · back to a page seen before", () => {
  it("a series shows at once from the cache, checks the server and leaves unchanged rows alone", async () => {
    const memory = new Map<string, unknown>();
    const data = seriesData();
    const first = mount(100, data, { memory });
    await flush();
    await flush();
    first.unmount();

    const { container, api } = mount(100, data, { memory, restore: "season-201/304" });
    // No spinner: the page is there at once, its season row after the microtasks (before a frame is drawn),
    // so before any request answers.
    expect(container.querySelector(".detail")).not.toBeNull();
    expect(buttons(container)).toEqual(["S1 · E4 continue watching", "Play from start"]);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    // Season 1 (in view) and 2 (its neighbour) were loaded before; season 3 never was and still loads as before.
    const loadingRows = [...container.querySelectorAll(".detail__row")]
      .filter((r) => r.querySelector(".loading"))
      .map((r) => r.querySelector(".row__title, h2")?.textContent);
    expect(loadingRows).toEqual(["Season 3"]);
    const block = container.querySelector('.block[data-key="304"]');
    expect(block).not.toBeNull();
    await flush();
    await flush();
    // Checked against the server: the page and the cached seasons (1 and its neighbour 2), once each.
    expect(api.item.mock.calls.map(([id]) => id)).toEqual([100, 201, 202]);
    // Nothing changed: the same block element, so no image loads again.
    expect(container.querySelector('.block[data-key="304"]')).toBe(block);
  });

  it("a series catches up with progress made meanwhile", async () => {
    const memory = new Map<string, unknown>();
    const data = seriesData();
    const first = mount(100, data, { memory });
    await flush();
    await flush();
    first.unmount();

    // Episode 4 watched to the end elsewhere (the player): the next episode is now 5.
    markIn(data, 304, true);
    const { container } = mount(100, data, { memory });
    expect(buttons(container)).toEqual(["S1 · E4 continue watching", "Play from start"]);
    await flush();
    await flush();
    expect(buttons(container)).toEqual(["Play S1 · E5"]);
    expect(container.querySelector('.block[data-key="304"] .block__watched')).not.toBeNull();
  });

  it("a movie's related rows come from the cache, not a second request", async () => {
    const memory = new Map<string, unknown>();
    const first = mount(1, { 1: base(1) }, { memory });
    await flush();
    expect(first.api.related).toHaveBeenCalledTimes(1);
    first.unmount();

    const { container, api } = mount(1, { 1: base(1) }, { memory });
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(container.querySelector(".loading")).toBeNull();
    expect(container.querySelectorAll(".row__title").length).toBeGreaterThan(0);
    await flush();
    expect(api.related).not.toHaveBeenCalled();
    expect(container.querySelectorAll(".row__title").length).toBeGreaterThan(0);
  });

  it("a favorite set before leaving is still on when coming back", async () => {
    const memory = new Map<string, unknown>();
    const first = mount(1, { 1: base(1) }, { memory });
    await flush();
    press("ArrowRight"); // past the check button
    press("ArrowRight");
    press("Enter");
    await flush();
    expect(first.api.addFavorite).toHaveBeenCalledWith(1);
    first.unmount();

    const { container } = mount(1, { 1: base(1) }, { memory });
    expect(heartOn(container)).toBe(true);
  });
});

describe("Detail · season rows out of view", () => {
  it("a loaded season far from the row in view keeps its title but draws no blocks", async () => {
    const { container } = mount(100, seriesData());
    await flush();
    const drawn = () =>
      [...container.querySelectorAll(".detail__row")].map((r) => r.querySelectorAll(".block").length > 0);
    press("ArrowDown"); // hero → Season 1
    press("ArrowDown"); // → Season 2
    await flush();
    press("ArrowDown"); // → Season 3
    await flush();
    expect(drawn()).toEqual([false, true, true]);
    press("ArrowUp");
    press("ArrowUp"); // back to Season 1: Season 3 is loaded, but two rows away
    await flush();
    expect(drawn()).toEqual([true, true, false]);
    expect(container.querySelectorAll(".detail__row .row__title")).toHaveLength(3);
    expect(wide(container)).toBe("304");
  });
});


describe("episodeBlock", () => {
  const api = { absolute: (p: string) => p };
  const ep = (progress: { positionS: number; durationS: number; watched: boolean }) =>
    ({
      id: 7,
      kind: "episode",
      title: "E",
      season: 1,
      episode: 2,
      addedAt: 0,
      favorite: false,
      images: { poster: "", backdrop: "", logo: "", still: "" },
      progress,
    }) as DetailData;
  it("a watched episode started again shows the time left and its progress", () => {
    const b = episodeBlock(ep({ positionS: 600, durationS: 1800, watched: true }), api);
    expect(b.line2).toContain(t("home.minLeft", { min: 20 }));
    expect(b.progress).toBeCloseTo(1 / 3);
  });
  it("a finished episode says watched, without a bar", () => {
    const b = episodeBlock(ep({ positionS: 1800, durationS: 1800, watched: true }), api);
    expect(b.line2).toContain(t("detail.watched"));
    expect(b.progress).toBeUndefined();
  });
});

describe("Detail · trailer", () => {
  type Events = { onPlaying: () => void; onEnd: () => void };
  let events: Events | null;
  let stop: ReturnType<typeof vi.fn>;
  let detach: ReturnType<typeof vi.fn>;
  let video: HTMLVideoElement | null;
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const withTrailer = (over: Partial<DetailData> = {}) => ({ 1: base(1, { trailer: { source: "local" }, ...over }) });
  const shown = (c: HTMLElement) => c.querySelector(".detail__trailer--shown") !== null;
  const soundButton = (c: HTMLElement) => c.querySelector<HTMLElement>('.detail__hero [aria-label="Sound on"], .detail__hero [aria-label="Sound off"]');

  beforeEach(() => {
    vi.useFakeTimers();
    events = null;
    video = null;
    stop = vi.fn();
    detach = vi.fn();
    trailerMock.start.mockReset().mockResolvedValue({ url: "http://s/trailer.m3u8", source: "local", stop });
    trailerMock.video.mockReset().mockImplementation((v: HTMLVideoElement, _url: string, ev: Events) => {
      video = v;
      events = ev;
      return detach;
    });
    saveTrailerAutoplay(platform.storage, true);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.removeItem("yomi.trailerAutoplay");
  });

  it("starts by itself, muted, after TRAILER_DELAY_MS on the hero; fades in once it plays, with a sound button", async () => {
    const { container, api } = mount(1, withTrailer());
    await advance(0);
    expect(container.querySelector("video.detail__trailer")).not.toBeNull();
    await advance(TRAILER_DELAY_MS - 1);
    expect(trailerMock.start).not.toHaveBeenCalled();
    await advance(1);
    expect(trailerMock.start).toHaveBeenCalledWith(api, 1);
    expect(trailerMock.video).toHaveBeenCalledWith(expect.any(HTMLVideoElement), "http://s/trailer.m3u8", expect.anything());
    expect(video!.muted).toBe(true);
    expect(shown(container)).toBe(false); // the backdrop stays until it plays
    expect(soundButton(container)).toBeNull();
    events!.onPlaying();
    await advance(0);
    expect(shown(container)).toBe(true);
    expect(soundButton(container)!.getAttribute("aria-label")).toBe("Sound on");
  });

  it("not by itself with reduced motion", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q }));
    const { container } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS * 3);
    expect(trailerMock.start).not.toHaveBeenCalled();
    expect(buttons(container)).toContain("Trailer"); // the button still plays it
  });

  it("not by itself with Play trailers automatically off", async () => {
    saveTrailerAutoplay(platform.storage, false);
    mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS * 3);
    expect(trailerMock.start).not.toHaveBeenCalled();
  });

  it("not by itself when the server plays trailers only with the button", async () => {
    const { container } = mount(1, withTrailer({ trailer: { source: "local", autoplay: false } }));
    await advance(TRAILER_DELAY_MS * 3);
    expect(trailerMock.start).not.toHaveBeenCalled();
    expect(buttons(container)).toContain("Trailer");
  });

  it("leaving the page stops it: the server session ends and hls.js is destroyed", async () => {
    const { unmount } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS);
    events!.onPlaying();
    unmount();
    expect(stop).toHaveBeenCalledOnce();
    expect(detach).toHaveBeenCalledOnce();
  });

  it("leaving while it is still starting stops the session it gets", async () => {
    let resolve!: (v: unknown) => void;
    trailerMock.start.mockReturnValue(new Promise((r) => (resolve = r)));
    const { unmount } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS);
    unmount();
    resolve({ url: "http://s/t.m3u8", source: "local", stop });
    await advance(0);
    expect(stop).toHaveBeenCalledOnce();
    expect(trailerMock.video).not.toHaveBeenCalled();
  });

  it("the rows step stops it and fades back to the backdrop", async () => {
    const { container } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS);
    events!.onPlaying();
    await advance(0);
    press("ArrowDown");
    await advance(0);
    expect(shown(container)).toBe(false);
    expect(stop).toHaveBeenCalledOnce();
    expect(detach).not.toHaveBeenCalled(); // still fading out
    await advance(TRAILER_FADE_MS);
    expect(detach).toHaveBeenCalledOnce();
  });

  it("at its end it fades back and does not start again by itself", async () => {
    const { container } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS);
    events!.onPlaying();
    await advance(0);
    events!.onEnd();
    await advance(TRAILER_FADE_MS);
    expect(shown(container)).toBe(false);
    expect(detach).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
    await advance(TRAILER_DELAY_MS * 3);
    expect(trailerMock.start).toHaveBeenCalledOnce();
  });

  it("trailer_unavailable by itself: silently stays on the backdrop", async () => {
    trailerMock.start.mockRejectedValue(new ApiError(404, "trailer_unavailable"));
    const { container, app } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS);
    await advance(0);
    expect(shown(container)).toBe(false);
    expect(container.querySelector(".toast")).toBeNull();
    expect(app.handleError).not.toHaveBeenCalled();
  });

  it("the Trailer button shows only with a trailer, after the play buttons", async () => {
    const { container } = mount(1, { 1: base(1) });
    await advance(0);
    expect(buttons(container)).toEqual(["Play"]);
    cleanup();
    const r = mount(1, withTrailer({ progress: movieProgress }));
    await advance(0);
    expect(buttons(r.container)).toEqual(["Continue watching", "Play from start", "Trailer"]);
    expect(t("detail.trailer")).toBe("Trailer");
  });

  it("the Trailer button plays it with sound, also with autoplay off; Back stops it and stays on the page", async () => {
    saveTrailerAutoplay(platform.storage, false);
    const { container, app } = mount(1, withTrailer());
    await advance(0);
    press("ArrowRight"); // Trailer
    expect(focusedButton(container)).toBe("Trailer");
    press("Enter");
    await advance(0);
    expect(trailerMock.start).toHaveBeenCalledOnce();
    expect(video!.muted).toBe(false);
    events!.onPlaying();
    await advance(0);
    expect(shown(container)).toBe(true);
    expect(soundButton(container)!.getAttribute("aria-label")).toBe("Sound off");
    press("Escape");
    await advance(0);
    expect(app.back).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
    expect(shown(container)).toBe(false);
    press("Escape");
    expect(app.back).toHaveBeenCalledOnce();
  });

  it("the Trailer button while it plays muted: sound on and from the start, no second start", async () => {
    const { container } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS);
    events!.onPlaying();
    await advance(0);
    const v = video!;
    v.play = vi.fn(async () => undefined);
    v.currentTime = 12;
    press("ArrowRight");
    press("Enter");
    expect(trailerMock.start).toHaveBeenCalledOnce();
    expect(v.muted).toBe(false);
    expect(v.currentTime).toBe(0);
    expect(soundButton(container)!.getAttribute("aria-label")).toBe("Sound off");
  });

  it("the sound button turns sound on without restarting; at the end focus goes back to Trailer", async () => {
    const { container } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS);
    events!.onPlaying();
    await advance(0);
    press("ArrowRight");
    press("ArrowRight"); // the sound button
    expect(container.querySelector(".detail__hero .btn--focused")!.getAttribute("aria-label")).toBe("Sound on");
    video!.currentTime = 12;
    press("Enter");
    expect(video!.muted).toBe(false);
    expect(video!.currentTime).toBe(12);
    expect(trailerMock.start).toHaveBeenCalledOnce();
    events!.onEnd();
    await advance(0);
    expect(soundButton(container)).toBeNull();
    expect(focusedButton(container)).toBe("Trailer");
  });

  it("the Trailer button when it is unavailable: says so in a toast", async () => {
    saveTrailerAutoplay(platform.storage, false);
    trailerMock.start.mockRejectedValue(new ApiError(404, "trailer_unavailable"));
    const { container } = mount(1, withTrailer());
    await advance(0);
    press("ArrowRight");
    press("Enter");
    await advance(0);
    expect(container.querySelector(".toast")!.textContent).toBe(errorText("trailer_unavailable"));
  });

  it("the app in the background stops it", async () => {
    const { container } = mount(1, withTrailer());
    await advance(TRAILER_DELAY_MS);
    events!.onPlaying();
    await advance(0);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    try {
      document.dispatchEvent(new Event("visibilitychange"));
      await advance(0);
      expect(stop).toHaveBeenCalledOnce();
      expect(shown(container)).toBe(false);
    } finally {
      delete (document as { hidden?: boolean }).hidden;
    }
  });
});
