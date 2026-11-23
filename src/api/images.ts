import type { TvApi } from "./tv";

export type ImageWidth = 1920 | 960 | 640 | 300 | 248;

/** Absolute image URL with the wanted width, or null when the item has no such image. */
export function imageUrl(api: Pick<TvApi, "absolute">, path: string, width: ImageWidth): string | null {
  return path ? `${api.absolute(path)}?w=${width}` : null;
}
