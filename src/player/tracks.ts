// Audio and subtitle choice, remembered per profile by language.
import type { Detail, SubtitleTrack } from "../api/types";
import { platform } from "../platform";
import type { KeyValueStore } from "../platform/storage";

export interface RememberedTracks {
  audioLang?: string;
  /** A language, or "off" for no subtitles. */
  subtitleLang?: string | "off";
}

export interface TrackChoice {
  /** null = the server's default. */
  audioIndex: number | null;
  /** null = no subtitle / the server's default. */
  subtitleIndex: number | null;
}

/** Lower is better: text before image, non-forced before forced. */
function subtitleRank(s: SubtitleTrack): number {
  return (s.image ? 2 : 0) + (s.forced ? 1 : 0);
}

/**
 * The tracks to ask for, matched by remembered language. Within a language:
 * audio prefers the default track; subtitles prefer text over image and
 * non-forced over forced (an image track only when the language has no text
 * track). No match → null, so the server decides.
 */
export function chooseTracks(detail: Detail, remembered: RememberedTracks): TrackChoice {
  let audioIndex: number | null = null;
  if (remembered.audioLang) {
    const same = (detail.audio ?? []).filter((a) => a.language === remembered.audioLang);
    const pick = same.find((a) => a.default) ?? same[0];
    if (pick) audioIndex = pick.index;
  }

  let subtitleIndex: number | null = null;
  const subLang = remembered.subtitleLang;
  if (subLang && subLang !== "off") {
    const same = (detail.subtitles ?? []).filter((s) => s.language === subLang);
    // sort is stable, so file order breaks ties
    const pick = same.slice().sort((a, b) => subtitleRank(a) - subtitleRank(b))[0];
    if (pick) subtitleIndex = pick.index;
  }

  return { audioIndex, subtitleIndex };
}

const key = (profileId: number) => `tracks.${profileId}`; // stored as yomi.tracks.<id>

export function rememberTracks(
  profileId: number,
  choice: RememberedTracks,
  store: KeyValueStore = platform.storage,
): void {
  const value: RememberedTracks = {};
  if (choice.audioLang) value.audioLang = choice.audioLang;
  if (choice.subtitleLang) value.subtitleLang = choice.subtitleLang;
  store.set(key(profileId), JSON.stringify(value));
}

export function rememberedTracks(profileId: number, store: KeyValueStore = platform.storage): RememberedTracks {
  const raw = store.get(key(profileId));
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object") return {};
  const p = parsed as Record<string, unknown>;
  const out: RememberedTracks = {};
  if (typeof p.audioLang === "string" && p.audioLang) out.audioLang = p.audioLang;
  if (typeof p.subtitleLang === "string" && p.subtitleLang) out.subtitleLang = p.subtitleLang;
  return out;
}
