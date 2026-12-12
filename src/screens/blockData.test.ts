import { describe, expect, it } from "vitest";
import type { Item } from "@yomiwatch/sdk/api/types";
import { minutesLeft } from "@yomiwatch/sdk/api/items";
import { collectionBlock, toBlock } from "./blockData";
import { posterData } from "./posterData";

const api = { absolute: (p: string) => `http://s${p}` };

function item(over: Partial<Item>): Item {
  return {
    id: 1,
    kind: "movie",
    title: "T",
    addedAt: 0,
    images: { poster: "", backdrop: "", logo: "", still: "" },
    favorite: false,
    ...over,
  };
}

describe("minutesLeft", () => {
  it("rounds the remaining time up to whole minutes", () => {
    expect(minutesLeft({ positionS: 60, durationS: 1500, watched: false })).toBe(24);
    expect(minutesLeft({ positionS: 0, durationS: 61, watched: false })).toBe(2);
    expect(minutesLeft({ positionS: 100, durationS: 50, watched: false })).toBe(0);
  });
});

describe("toBlock", () => {
  const progress = { positionS: 60, durationS: 1500, watched: false };

  it("continue + episode: episode title, season/episode and minutes left", () => {
    const b = toBlock(
      item({
        id: 7,
        kind: "episode",
        title: "The Fall",
        seriesTitle: "MobLand",
        season: 1,
        episode: 4,
        progress,
        images: { poster: "", backdrop: "/img/b", logo: "/img/l", still: "/img/s" },
      }),
      "continue",
      api,
    );
    expect(b.key).toBe("7");
    expect(b.title).toBe("MobLand");
    expect(b.line1).toBe("The Fall");
    expect(b.line2).toEqual(["S1 · E4", "24 min left"]);
    expect(b.backdrop).toBe("http://s/img/b?w=960");
    expect(b.logo).toBe("http://s/img/l?w=300");
    expect(b.progress).toBeCloseTo(60 / 1500);
  });

  it("continue + episode without a title: Episode N; no backdrop: the still", () => {
    const b = toBlock(
      item({ kind: "episode", title: "", season: 2, episode: 3, progress, images: { poster: "", backdrop: "", logo: "", still: "/s" } }),
      "continue",
      api,
    );
    expect(b.line1).toBe("Episode 3");
    expect(b.line2).toEqual(["S2 · E3", "24 min left"]);
    expect(b.backdrop).toBe("http://s/s?w=960");
    expect(b.logo).toBeNull();
  });

  it("continue + movie: title, Movie and minutes left", () => {
    const b = toBlock(item({ title: "The Odyssey", progress }), "continue", api);
    expect(b.line1).toBe("The Odyssey");
    expect(b.line2).toEqual(["Movie", "24 min left"]);
    expect(b.backdrop).toBeNull();
  });

  it("continue + the next episode, not started: season/episode, no time left", () => {
    for (const p of [undefined, { positionS: 0, durationS: 1500, watched: false }]) {
      const b = toBlock(item({ kind: "episode", title: "Next", season: 1, episode: 5, progress: p }), "continue", api);
      expect(b.line2).toEqual(["S1 · E5"]);
    }
  });

  it("recent movie: Movie and the year", () => {
    const b = toBlock(item({ title: "Avengers", year: 2026 }), "plain", api);
    expect(b.line1).toBe("Avengers");
    expect(b.line2).toEqual(["Movie", "2026"]);
    expect(b.progress).toBeUndefined();
  });

  it("recent series: Series and the year, or just the kind without a year", () => {
    expect(toBlock(item({ kind: "series", title: "MobLand", year: 2025 }), "plain", api).line2).toEqual(["Series", "2025"]);
    expect(toBlock(item({ kind: "series", title: "MobLand" }), "plain", api).line2).toEqual(["Series"]);
  });
});

describe("posterData", () => {
  const images = { poster: "/img/p", backdrop: "", logo: "", still: "" };

  it("movie: the year as sub, Movie and the year with the kind", () => {
    const m = item({ id: 3, title: "Dune", year: 2026, images });
    expect(posterData(m, api, false).sub).toEqual(["2026"]);
    expect(posterData(m, api, true).sub).toEqual(["Movie", "2026"]);
    const d = posterData(m, api, false);
    expect(d.key).toBe("3");
    expect(d.title).toBe("Dune");
    expect(d.poster).toBe("http://s/img/p?w=248");
  });

  it("series: the season count as sub, Series and N seasons with the kind", () => {
    expect(posterData(item({ kind: "series", seasonCount: 1 }), api, false).sub).toEqual(["1 season"]);
    expect(posterData(item({ kind: "series", seasonCount: 2 }), api, false).sub).toEqual(["2 seasons"]);
    expect(posterData(item({ kind: "series", seasonCount: 2 }), api, true).sub).toEqual(["Series", "2 seasons"]);
  });

  it("no poster path: null", () => {
    expect(posterData(item({}), api, false).poster).toBeNull();
  });

  it("movie: watched from progress; progress only while not watched", () => {
    const part = posterData(item({ progress: { positionS: 300, durationS: 1200, watched: false } }), api, false);
    expect(part.watched).toBe(false);
    expect(part.progress).toBeCloseTo(0.25);
    const done = posterData(item({ progress: { positionS: 1190, durationS: 1200, watched: true } }), api, false);
    expect(done.watched).toBe(true);
    expect(done.progress).toBeUndefined();
    expect(posterData(item({}), api, false).watched).toBe(false);
    expect(posterData(item({}), api, false).progress).toBeUndefined();
  });

  it("series: watched when every episode is watched, never with zero episodes", () => {
    const s = (watchedCount: number, episodeCount: number) =>
      posterData(item({ kind: "series", seasonCount: 1, watchedCount, episodeCount }), api, false);
    expect(s(10, 10).watched).toBe(true);
    expect(s(9, 10).watched).toBe(false);
    expect(s(0, 0).watched).toBe(false);
    expect(s(10, 10).progress).toBeUndefined();
  });
});

describe("toBlock new", () => {
  it("new + episode: episode title and a New line", () => {
    const b = toBlock(item({ kind: "episode", title: "Pilot", seriesTitle: "Show", season: 2, episode: 5 }), "new", api);
    expect(b.line1).toBe("Pilot");
    expect(b.line2).toEqual(["S2 · E5"]);
    expect(b.badge).toBe("New");
    expect(b.progress).toBeUndefined();
  });
});

describe("collectionBlock", () => {
  it("name, film count, no logo", () => {
    const b = collectionBlock({ id: 7, name: "Saga", images: { poster: "", backdrop: "" }, count: 3 }, api);
    expect(b).toMatchObject({ key: "c7", title: "Saga", line1: "Saga", line2: ["3 films"], backdrop: null, logo: null });
  });
  it("one film is singular; backdrop at 960", () => {
    const b = collectionBlock({ id: 8, name: "S", images: { poster: "", backdrop: "/b" }, count: 1 }, api);
    expect(b.line2).toEqual(["1 film"]);
    expect(b.backdrop).toBe("http://s/b?w=960");
  });
});
