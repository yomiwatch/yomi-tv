// The player UI's own labels: the title. Track and playback labels come from the SDK (fmt in ../../i18n).
import type { Detail } from "@yomiwatch/sdk/api/types";
import { t } from "../../i18n";

/** The top-right title as Meta parts: a movie's title, or the series, the code (`S1 · E3`) and the episode title. */
export function playerTitle(d: Detail): string[] {
  if (d.kind !== "episode") return [d.title];
  const episodeTitle = d.title || t("player.episode", { n: d.episode ?? "" });
  const code = [d.season != null ? `S${d.season}` : "", d.episode != null ? `E${d.episode}` : ""].filter(Boolean).join(" · ");
  return [d.seriesTitle ?? "", code, episodeTitle].filter(Boolean);
}
