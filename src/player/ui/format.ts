// The player UI's own labels: times and the title. Track and playback labels come from the SDK (fmt in ../../i18n).
import type { Detail } from "@yomiwatch/sdk/api/types";
import { t } from "../../i18n";

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** 1:02:03 or 2:03. */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** The top-right title as Meta parts: a movie's title, or the series, the code (`S1 · E3`) and the episode title. */
export function playerTitle(d: Detail): string[] {
  if (d.kind !== "episode") return [d.title];
  const episodeTitle = d.title || t("player.episode", { n: d.episode ?? "" });
  const code = [d.season != null ? `S${d.season}` : "", d.episode != null ? `E${d.episode}` : ""].filter(Boolean).join(" · ");
  return [d.seriesTitle ?? "", code, episodeTitle].filter(Boolean);
}
