import { describe, expect, it } from "vitest";
import { backdropPath, displayTitle, minutesLeft, resumeAt } from "./items";
import type { Item } from "./types";

const item = (over: Partial<Item>): Item => ({
  id: 1,
  kind: "movie",
  title: "T",
  addedAt: 0,
  images: { poster: "", backdrop: "", logo: "", still: "" },
  favorite: false,
  ...over,
});

describe("items", () => {
  it("resumeAt gives a saved unfinished position, else 0", () => {
    expect(resumeAt({ positionS: 30, durationS: 100, watched: false })).toBe(30);
    expect(resumeAt({ positionS: 30, durationS: 100, watched: true })).toBe(0);
    expect(resumeAt(undefined)).toBe(0);
  });
  it("minutesLeft rounds up", () => {
    expect(minutesLeft({ positionS: 0, durationS: 61, watched: false })).toBe(2);
  });
  it("displayTitle uses the series title for an episode", () => {
    expect(displayTitle(item({ kind: "episode", seriesTitle: "S", title: "E" }))).toBe("S");
    expect(displayTitle(item({}))).toBe("T");
  });
  it("backdropPath falls back to the still for an episode", () => {
    expect(backdropPath(item({ kind: "episode", images: { poster: "", backdrop: "", logo: "", still: "s" } }))).toBe("s");
  });
});
