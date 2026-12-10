import type { Item } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";

/** "Movie" or "Series". */
export function kindLabel(item: Item): string {
  return item.kind === "movie" ? t("home.movie") : t("home.series");
}

/** "Movie · 2026"; without a year only the kind. */
export function kindYear(item: Item): string {
  return item.year ? `${kindLabel(item)} · ${item.year}` : kindLabel(item);
}
