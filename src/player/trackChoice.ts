// What a track pick in the player stores for the title on the server. The same rule as the web app
// (web/app/src/household/languages.ts in yomi-server): two copies of a short function are simpler
// than a module shared between two apps.
import type { Detail } from "@yomiwatch/sdk/api/types";

/** Codes that say nothing about the language: such a track counts as untagged. */
const untagged = new Set(["", "und", "mul", "zxx", "mis"]);

/** A track's language code as the server takes it (trimmed, lower case); "" when untagged. */
function trackLanguage(code: string | undefined): string {
  const c = (code ?? "").trim().toLowerCase();
  return untagged.has(c) ? "" : c;
}

/**
 * What to remember for the title: the language codes of the picked tracks, 2 or 3 letters as the
 * file has them (the server normalizes them). Untagged audio is Original (""); no subtitles is "".
 * An untagged subtitle can't be remembered: null, nothing is stored.
 */
export function trackChoice(
  d: Pick<Detail, "audio" | "subtitles"> | null | undefined,
  audio: number | null,
  sub: number | null,
): { audioLanguage: string; subtitleLanguage: string } | null {
  const subtitleLanguage = sub === null ? "" : trackLanguage(d?.subtitles?.find((s) => s.index === sub)?.language);
  if (sub !== null && !subtitleLanguage) return null;
  return { audioLanguage: trackLanguage(d?.audio?.find((a) => a.index === audio)?.language), subtitleLanguage };
}
