// Item → BlockData for the Home rows (and the detail pages' rows, Task 11).
import { imageUrl } from "@yomiwatch/sdk/api/images";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import { backdropPath, displayTitle, minutesLeft, resumeAt } from "@yomiwatch/sdk/api/items";
import type { CollectionCard, Item } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import type { BlockData } from "../ui/Block";
import { kindYear } from "../ui/labels";

type ImageApi = Pick<TvApi, "absolute">;

/** The episode's own title, or "Episode N" when it has none. */
export function episodeTitle(item: Item): string {
  return item.title || t("item.episodeN", { n: item.episode ?? "" });
}

export function toBlock(item: Item, row: "continue" | "new" | "plain", api: ImageApi): BlockData {
  let line1 = item.title;
  let line2: string[];
  let badge: string | undefined;
  const code = () => t("home.episodeCode", { season: item.season ?? "", episode: item.episode ?? "" });
  if (row === "continue") {
    // The next episode to watch has not started: no time left to show.
    const started = resumeAt(item.progress) > 0;
    const left = started ? [t("home.minLeft", { min: minutesLeft(item.progress!) })] : [];
    if (item.kind === "episode") {
      line1 = episodeTitle(item);
      line2 = [code(), ...left];
    } else {
      line2 = [t("home.movie"), ...left];
    }
  } else if (row === "new" && item.kind === "episode") {
    line1 = episodeTitle(item);
    line2 = [code()];
    badge = t("home.new");
  } else {
    line2 = kindYear(item);
  }
  const p = row === "continue" ? item.progress : undefined;
  return {
    key: String(item.id),
    title: displayTitle(item),
    line1,
    line2,
    badge,
    backdrop: imageUrl(api, backdropPath(item), 960),
    logo: imageUrl(api, item.images.logo, 300),
    progress: p && p.durationS > 0 ? p.positionS / p.durationS : undefined,
  };
}

/** A collection card as a Home block: its name and how many films it holds. */
export function collectionBlock(c: CollectionCard, api: ImageApi): BlockData {
  return {
    key: `c${c.id}`,
    title: c.name,
    line1: c.name,
    line2: [t("home.collectionCount", { count: c.count })],
    backdrop: imageUrl(api, c.images.backdrop, 960),
    logo: null,
  };
}
