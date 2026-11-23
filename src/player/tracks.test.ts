import { describe, expect, it } from "vitest";
import type { AudioTrack, Detail, SubtitleTrack } from "../api/types";
import type { KeyValueStore } from "../platform/storage";
import { chooseTracks, rememberTracks, rememberedTracks } from "./tracks";

function audio(index: number, language: string, channels: number, def = false): AudioTrack {
  return { index, codec: "aac", language, channels, default: def };
}

function sub(index: number, language: string, o: { image?: boolean; forced?: boolean } = {}): SubtitleTrack {
  return { index, codec: o.image ? "hdmv_pgs_subtitle" : "subrip", language, image: !!o.image, default: false, forced: !!o.forced };
}

function detail(a: AudioTrack[], s: SubtitleTrack[]): Detail {
  return {
    id: 1,
    kind: "movie",
    title: "T",
    addedAt: 0,
    images: { poster: "", backdrop: "", logo: "", still: "" },
    favorite: false,
    audio: a,
    subtitles: s,
  };
}

function memStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  };
}

const twoAudio = [audio(1, "eng", 6, true), audio(2, "nld", 2)];

describe("chooseTracks: audio", () => {
  it("picks the remembered language", () => {
    expect(chooseTracks(detail(twoAudio, []), { audioLang: "nld" }).audioIndex).toBe(2);
  });

  it("leaves the choice to the server without a match", () => {
    expect(chooseTracks(detail(twoAudio, []), { audioLang: "fra" }).audioIndex).toBeNull();
    expect(chooseTracks(detail(twoAudio, []), {}).audioIndex).toBeNull();
  });

  it("prefers the default track within the language", () => {
    const a = [audio(1, "eng", 2), audio(2, "eng", 6, true)];
    expect(chooseTracks(detail(a, []), { audioLang: "eng" }).audioIndex).toBe(2);
  });

  it("copes with a detail without track lists", () => {
    const d = detail([], []);
    delete d.audio;
    delete d.subtitles;
    expect(chooseTracks(d, { audioLang: "nld", subtitleLang: "nld" })).toEqual({ audioIndex: null, subtitleIndex: null });
  });
});

describe("chooseTracks: subtitles", () => {
  it("chooses no subtitle when remembered off", () => {
    const d = detail(twoAudio, [sub(3, "nld"), sub(4, "eng")]);
    expect(chooseTracks(d, { subtitleLang: "off" }).subtitleIndex).toBeNull();
  });

  it("picks the language even when it only has an image track", () => {
    const d = detail(twoAudio, [sub(3, "nld", { image: true }), sub(4, "eng")]);
    expect(chooseTracks(d, { subtitleLang: "nld" }).subtitleIndex).toBe(3);
  });

  it("prefers a text track over an image track in the same language", () => {
    const d = detail(twoAudio, [sub(3, "nld", { image: true }), sub(4, "nld")]);
    expect(chooseTracks(d, { subtitleLang: "nld" }).subtitleIndex).toBe(4);
  });

  it("prefers a non-forced text track", () => {
    const d = detail(twoAudio, [sub(3, "nld", { forced: true }), sub(4, "nld"), sub(5, "nld", { image: true })]);
    expect(chooseTracks(d, { subtitleLang: "nld" }).subtitleIndex).toBe(4);
  });

  it("takes a forced text track before an image track", () => {
    const d = detail(twoAudio, [sub(3, "nld", { image: true }), sub(4, "nld", { forced: true })]);
    expect(chooseTracks(d, { subtitleLang: "nld" }).subtitleIndex).toBe(4);
  });

  it("leaves the choice to the server without a match", () => {
    const d = detail(twoAudio, [sub(4, "eng")]);
    expect(chooseTracks(d, { subtitleLang: "nld" }).subtitleIndex).toBeNull();
    expect(chooseTracks(d, {}).subtitleIndex).toBeNull();
  });
});

describe("remembered tracks", () => {
  it("round-trips per profile under tracks.<profileId>", () => {
    const store = memStore();
    rememberTracks(7, { audioLang: "nld", subtitleLang: "off" }, store);
    expect(store.data.has("tracks.7")).toBe(true);
    expect(rememberedTracks(7, store)).toEqual({ audioLang: "nld", subtitleLang: "off" });
    expect(rememberedTracks(8, store)).toEqual({});
  });

  it("ignores a damaged entry", () => {
    const store = memStore();
    store.set("tracks.7", "{nope");
    expect(rememberedTracks(7, store)).toEqual({});
    store.set("tracks.7", JSON.stringify({ audioLang: 5, subtitleLang: "eng" }));
    expect(rememberedTracks(7, store)).toEqual({ subtitleLang: "eng" });
  });
});
