import { describe, expect, it } from "vitest";
import { trackChoice } from "./trackChoice";

describe("trackChoice", () => {
  const d = {
    audio: [
      { index: 1, codec: "aac", language: " ENG ", channels: 2, default: true },
      { index: 2, codec: "aac", language: "und", channels: 2, default: false },
      { index: 6, codec: "aac", language: "MUL", channels: 2, default: false },
      { index: 7, codec: "aac", channels: 2, default: false },
    ],
    subtitles: [
      { index: 3, codec: "subrip", language: "Dut", image: false, default: false, forced: false },
      { index: 4, codec: "subrip", language: "zxx", image: false, default: false, forced: false },
      { index: 5, codec: "subrip", image: false, default: false, forced: false },
      { index: 8, codec: "subrip", language: "mis", image: false, default: false, forced: false },
    ],
  };

  it("stores a track's language code as the server gets it: trimmed, lower case", () => {
    expect(trackChoice(d, 1, 3)).toEqual({ audioLanguage: "eng", subtitleLanguage: "dut" });
    expect(trackChoice(d, 1, null)).toEqual({ audioLanguage: "eng", subtitleLanguage: "" });
  });

  it("stores untagged audio (none, und, mul, zxx, mis) as Original", () => {
    expect(trackChoice(d, 2, null)).toEqual({ audioLanguage: "", subtitleLanguage: "" });
    expect(trackChoice(d, 6, 3)).toEqual({ audioLanguage: "", subtitleLanguage: "dut" });
    expect(trackChoice(d, 7, null)).toEqual({ audioLanguage: "", subtitleLanguage: "" });
  });

  it("stores nothing for an untagged subtitle", () => {
    expect(trackChoice(d, 1, 4)).toBeNull();
    expect(trackChoice(d, 1, 5)).toBeNull();
    expect(trackChoice(d, 1, 8)).toBeNull();
  });
});
