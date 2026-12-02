import type { KeyValueStore } from "@yomiwatch/sdk/storage";

const KEY = "motion";

function valid(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 3 ? n : null;
}

export function parseMotion(
  search: string,
  stored: string | null,
): { scale: number; persist: string | null } {
  const fromQuery = new URLSearchParams(search).get("motion");
  const q = valid(fromQuery);
  if (q !== null) return { scale: q, persist: String(q) };
  return { scale: valid(stored) ?? 1, persist: null };
}

export function applyMotion(store: KeyValueStore, search: string, root: HTMLElement): number {
  const { scale, persist } = parseMotion(search, store.get(KEY));
  if (persist !== null) store.set(KEY, persist);
  root.style.setProperty("--motion-scale", String(scale));
  return scale;
}
