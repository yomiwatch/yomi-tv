import { describe, expect, it } from "vitest";
import type { Item } from "@yomiwatch/sdk/api/types";
import { hidesSpoilers, safeStillPath, spoilerHidden } from "./spoilers";

function ep(over: Partial<Item> = {}): Item {
  return {
    id: 1,
    kind: "episode",
    title: "E",
    overview: "Plot",
    addedAt: 0,
    images: { poster: "", backdrop: "", logo: "", still: "/still" },
    favorite: false,
    ...over,
  };
}

describe("spoilers", () => {
  it("reads the profile's setting; missing means off", () => {
    expect(hidesSpoilers({ id: 1, name: "A", color: "amber", hasPin: false })).toBe(false);
    expect(hidesSpoilers({ id: 1, name: "A", color: "amber", hasPin: false, hideSpoilers: true } as never)).toBe(true);
    expect(hidesSpoilers(null)).toBe(false);
  });

  it("hides an episode not started; a started or watched one, a movie, or the setting off shows all", () => {
    expect(spoilerHidden(ep(), true)).toBe(true);
    expect(spoilerHidden(ep({ progress: { positionS: 0, durationS: 100, watched: false } }), true)).toBe(true);
    expect(spoilerHidden(ep({ progress: { positionS: 10, durationS: 100, watched: false } }), true)).toBe(false);
    expect(spoilerHidden(ep({ progress: { positionS: 0, durationS: 100, watched: true } }), true)).toBe(false);
    expect(spoilerHidden(ep({ kind: "movie" }), true)).toBe(false);
    expect(spoilerHidden(ep(), false)).toBe(false);
  });

  it("drops the still only when it is a spoiler", () => {
    expect(safeStillPath(ep(), true)).toBe("");
    expect(safeStillPath(ep(), false)).toBe("/still");
  });
});
