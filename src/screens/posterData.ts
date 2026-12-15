// Item → PosterData for the poster grids (Movies, Series, Favorites, Search).
import { imageUrl } from "@yomiwatch/sdk/api/images";
import { progressFraction } from "@yomiwatch/sdk/api/items";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Item } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import type { PosterData } from "../ui/Poster";

/** `withKind` starts the sub line with Movie / Series (lists that mix both). */
export function posterData(item: Item, api: Pick<TvApi, "absolute">, withKind: boolean): PosterData {
  const movie = item.kind === "movie";
  const detail = movie
    ? item.year
      ? String(item.year)
      : ""
    : item.seasonCount
      ? t("poster.seasons", { count: item.seasonCount })
      : "";
  const kind = withKind ? t(movie ? "poster.movieKind" : "poster.seriesKind") : "";
  const sub = [kind, detail].filter(Boolean);
  const p = item.progress;
  const episodes = item.episodeCount ?? 0;
  const watched = movie ? !!p?.watched : episodes > 0 && item.watchedCount === episodes;
  return {
    key: String(item.id),
    title: item.title,
    sub,
    poster: imageUrl(api, item.images.poster, 248),
    watched,
    progress: movie ? progressFraction(p) || undefined : undefined,
  };
}
