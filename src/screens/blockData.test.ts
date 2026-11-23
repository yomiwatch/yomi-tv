import { describe, expect, it } from "vitest";
import type { Item } from "../api/types";
import { minutesLeft, toBlock } from "./blockData";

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
    expect(b.line2).toBe("S1 · E4 · 24 min left");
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
    expect(b.line2).toBe("S2 · E3 · 24 min left");
    expect(b.backdrop).toBe("http://s/s?w=960");
    expect(b.logo).toBeNull();
  });

  it("continue + movie: title and Movie · minutes left", () => {
    const b = toBlock(item({ title: "The Odyssey", progress }), "continue", api);
    expect(b.line1).toBe("The Odyssey");
    expect(b.line2).toBe("Movie · 24 min left");
    expect(b.backdrop).toBeNull();
  });

  it("recent movie: Movie · year", () => {
    const b = toBlock(item({ title: "Avengers", year: 2026 }), "recent", api);
    expect(b.line1).toBe("Avengers");
    expect(b.line2).toBe("Movie · 2026");
    expect(b.progress).toBeUndefined();
  });

  it("recent series: Series · year, or just the kind without a year", () => {
    expect(toBlock(item({ kind: "series", title: "MobLand", year: 2025 }), "recent", api).line2).toBe("Series · 2025");
    expect(toBlock(item({ kind: "series", title: "MobLand" }), "recent", api).line2).toBe("Series");
  });
});
