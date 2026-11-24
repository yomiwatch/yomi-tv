import { createSignal, untrack } from "solid-js";
import { NetworkError } from "../api/errors";
import { gridWindow } from "../ui/gridLayout";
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

  let generation = 0;
  let lastFocus = 0;
  let disposed = false;

  /** First page missing from the range the grid window plus lookahead needs, or null when all is loaded. */
  function nextMissing(focusIndex: number): number | null {
    const t = total();
    const p = untrack(pages);
    if (t === null) {
      const first = Math.floor(focusIndex / pageSize);
      return p[first] ? null : first;
    }
    if (t === 0) return null;
    const [ws, we] = gridWindow(t, focusIndex, opts.columns);
    const end = Math.min(t, Math.max(we, focusIndex + 3 * opts.columns));
    for (let pg = Math.floor(ws / pageSize); pg <= Math.floor((end - 1) / pageSize); pg++) {
      if (!p[pg]) return pg;
    }
    return null;
  }

  function load(page: number): void {
    const c = new AbortController();
    const gen = generation;
    ctrl = c;
    opts
      .fetch(page * pageSize, pageSize, c.signal)
      .then((res) => {
        if (c.signal.aborted) return;
        ctrl = null;
        setTotal(res.total);
        setPages((p) => ({ ...p, [page]: res.items }));
        ensure(lastFocus);
      })
      .catch((e) => {
        if (c.signal.aborted || isAbort(e)) return;
        ctrl = null;
        opts.onError(e, () => {
          if (gen === generation && !ctrl && !disposed) load(page);
        });
      });
  }

  function ensure(focusIndex: number): void {
    lastFocus = focusIndex;
    if (ctrl || disposed) return;
    const next = nextMissing(focusIndex);
    if (next !== null) load(next);
  }

  return {
    total,
    item: (i) => pages()[Math.floor(i / pageSize)]?.[i % pageSize],
    ensure,
    reset() {
      generation++;
      ctrl?.abort();
      ctrl = null;
      setTotal(null);
      setPages({});
    },
    snapshot: () => untrack(() => ({ total: total(), pages: { ...pages() } })),
    dispose() {
      disposed = true;
      generation++;
      ctrl?.abort();
      ctrl = null;
    },
  };
}
