import { beforeEach, expect, it } from "vitest";
import { removeLegacyTrackChoices } from "./legacyTracks";

beforeEach(() => localStorage.clear());

it("removes yomi.tracks.* keys and leaves the rest", () => {
  localStorage.setItem("yomi.tracks.1", "{}");
  localStorage.setItem("yomi.tracks.22", "{}");
  localStorage.setItem("yomi.autoplay", "off");
  removeLegacyTrackChoices(localStorage);
  expect(localStorage.getItem("yomi.tracks.1")).toBeNull();
  expect(localStorage.getItem("yomi.tracks.22")).toBeNull();
  expect(localStorage.getItem("yomi.autoplay")).toBe("off");
});
