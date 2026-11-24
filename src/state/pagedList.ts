import { createSignal } from "solid-js";
import { NetworkError } from "../api/errors";
import type { Item, ListResult } from "../api/types";

export interface PagedSnapshot {
  total: number | null;
  /** Keyed by page number (`offset / pageSize`). */
  pages: Record<number, Item[]>;
}

export interface PagedList {
  total(): number | null;
  item(i: number): Item | undefined;
  ensure(focusIndex: number): void;
  reset(): void;
  snapshot(): PagedSnapshot;
  dispose(): void;
}

export interface PagedListOptions {
  fetch: (offset: number, limit: number, signal: AbortSignal) => Promise<ListResult>;
  pageSize?: number;
  columns: number;
  onError: (e: unknown, retry: () => void) => void;
  initial?: PagedSnapshot;
}

function isAbort(e: unknown): boolean {
  return (e instanceof NetworkError && e.aborted) || (e instanceof Error && e.name === "AbortError");
}

export function createPagedList(opts: PagedListOptions): PagedList {
  const pageSize = opts.pageSize ?? 60;
  const [total, setTotal] = createSignal<number | null>(opts.initial?.total ?? null);
  const [pages, setPages] = createSignal<Record<number, Item[]>>({ ...(opts.initial?.pages ?? {}) });
  let ctrl: AbortController | null = null;

  /** Pages load in order, so the loaded items are the contiguous pages from 0. */
  const loadedPages = () => {
    const p = pages();
    let n = 0;
    while (p[n]) n++;
    return n;
  };

  function load(page: number): void {
    const c = new AbortController();
    ctrl = c;
    opts
      .fetch(page * pageSize, pageSize, c.signal)
      .then((res) => {
        if (c.signal.aborted) return;
        ctrl = null;
        setTotal(res.total);
        setPages((p) => ({ ...p, [page]: res.items }));
      })
      .catch((e) => {
        if (c.signal.aborted || isAbort(e)) return;
        ctrl = null;
        opts.onError(e, () => {
          if (!ctrl) load(page);
        });
      });
  }

  return {
    total,
    item: (i) => pages()[Math.floor(i / pageSize)]?.[i % pageSize],
    ensure(focusIndex) {
      if (ctrl) return;
      const n = loadedPages();
      const t = total();
      const loadedEnd = n * pageSize;
      if (n > 0 && t !== null && loadedEnd >= t) return;
      if (n === 0 || focusIndex + 3 * opts.columns - 1 >= loadedEnd) load(n);
    },
    reset() {
      ctrl?.abort();
      ctrl = null;
      setTotal(null);
      setPages({});
    },
    snapshot: () => ({ total: total(), pages: { ...pages() } }),
    dispose() {
      ctrl?.abort();
      ctrl = null;
    },
  };
}
