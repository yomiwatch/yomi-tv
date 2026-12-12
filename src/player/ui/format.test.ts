import { describe, expect, it } from "vitest";
import type { Detail, SubtitleTrack } from "@yomiwatch/sdk/api/types";
import { fmt } from "../../i18n";
import { playerTitle } from "./format";

const { audioDetail, subtitleDetail } = fmt;

const sub = (s: Partial<SubtitleTrack>): SubtitleTrack =>
  ({ index: 1, codec: "subrip", language: "nld", image: false, default: false, forced: false, ...s }) as SubtitleTrack;

describe("format: parts, no separator glyphs", () => {
  it("playerTitle: the series, the code with its dot, the episode title", () => {
    const d = { kind: "episode", title: "Pilot", seriesTitle: "Severance", season: 1, episode: 3 } as Detail;
    expect(playerTitle(d)).toEqual(["Severance", "S1 · E3", "Pilot"]);
    expect(playerTitle({ kind: "movie", title: "Arrival" } as Detail)).toEqual(["Arrival"]);
  });

  it("audioDetail: channels and codec as separate parts", () => {
    expect(audioDetail({ index: 1, codec: "eac3", language: "eng", channels: 6, default: true })).toEqual(["5.1", "Dolby Digital Plus"]);
  });

  it("subtitleDetail: forced is a flag, a title or the image note is text", () => {
    expect(subtitleDetail(sub({ forced: true }))).toEqual({ text: "Forced", forced: true });
    expect(subtitleDetail(sub({ forced: true, title: "Signs" }))).toEqual({ text: "Signs" });
    expect(subtitleDetail(sub({ image: true })).text).toBe("Image subtitles. The video will be transcoded.");
    expect(subtitleDetail(sub({})).text).toBe("");
  });
});
