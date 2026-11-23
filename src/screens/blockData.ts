// Item → BlockData for the Home rows (and the detail pages' rows, Task 11).
import { imageUrl } from "../api/images";
import type { TvApi } from "../api/tv";
import type { Item, Progress } from "../api/types";
import { t } from "../i18n";
import type { BlockData } from "../ui/Block";

type ImageApi = Pick<TvApi, "absolute">;

/** Whole minutes left, rounded up; never negative. */
export function minutesLeft(p: Progress): number {
  return Math.max(0, Math.ceil((p.durationS - p.positionS) / 60));
}

/** Title shown for an item: the series title for an episode, else its own title. */
export function displayTitle(item: Item): string {
  return item.kind === "episode" ? item.seriesTitle || item.title : item.title;
}

/** The episode's own title, or "Episode N" when it has none. */
export function episodeTitle(item: Item): string {
  return item.title || t("item.episodeN", { n: item.episode ?? "" });
}

/** Backdrop path; an episode without one falls back to its still. */
export function backdropPath(item: Item): string {
  return item.images.backdrop || (item.kind === "episode" ? item.images.still : "");
}

function kindLabel(item: Item): string {
  return item.kind === "movie" ? t("home.movie") : t("home.series");
}

export function toBlock(item: Item, row: "continue" | "recent", api: ImageApi): BlockData {
  let line1 = item.title;
  let line2: string;
  if (row === "continue") {
    const min = item.progress ? minutesLeft(item.progress) : 0;
    if (item.kind === "episode") {
      line1 = episodeTitle(item);
      line2 = t("home.episodeLeft", { season: item.season ?? "", episode: item.episode ?? "", min });
    } else {
      line2 = t("home.movieLeft", { min });
    }
  } else {
    line2 = item.year ? `${kindLabel(item)} · ${item.year}` : kindLabel(item);
  }
  const p = row === "continue" ? item.progress : undefined;
  return {
    key: String(item.id),
    title: displayTitle(item),
    line1,
    line2,
    backdrop: imageUrl(api, backdropPath(item), 960),
    logo: imageUrl(api, item.images.logo, 300),
    progress: p && p.durationS > 0 ? p.positionS / p.durationS : undefined,
  };
}
