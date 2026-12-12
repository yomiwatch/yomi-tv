import type { Item } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";

/** "Movie" or "Series". */
export function kindLabel(item: Item): string {
  return item.kind === "movie" ? t("home.movie") : t("home.series");
}

/** The kind and the year ("Movie", "2026") for Meta; without a year only the kind. */
export function kindYear(item: Item): string[] {
  return item.year ? [kindLabel(item), String(item.year)] : [kindLabel(item)];
}
