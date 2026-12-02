import { batch, createSignal, untrack } from "solid-js";
import { NetworkError } from "@yomiwatch/sdk/api/errors";
import { gridWindow } from "../ui/gridLayout";
import type { Item, ListResult } from "@yomiwatch/sdk/api/types";

export interface PagedSnapshot {
  total: number | null;
  /** Keyed by page number (`offset / pageSize`). */
  pages: Record<number, Item[]>;
}

export interface PagedList {
  total(): number | null;
  item(i: number): Item | undefined;
  /** False while a stale snapshot is shown and no fresh page has landed yet. */
  fresh(): boolean;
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
  /**
   * The initial snapshot is out of date: its pages are shown at once but fetched again around the focus, and
   * replaced as they land. Old pages the focus no longer needs are dropped once the window is fresh.
   */
  stale?: boolean;
}

function isAbort(e: unknown): boolean {
  return (e instanceof NetworkError && e.aborted) || (e instanceof Error && e.name === "AbortError");
}

export function createPagedList(opts: PagedListOptions): PagedList {
  const pageSize = opts.pageSize ?? 60;
  const [total, setTotal] = createSignal<number | null>(opts.initial?.total ?? null);
  const [pages, setPages] = createSignal<Record<number, Item[]>>({ ...(opts.initial?.pages ?? {}) });
  let ctrl: AbortController | null = null;
  // Pages from a stale snapshot that have not been fetched again.
  const old = new Set<number>(opts.stale ? Object.keys(opts.initial?.pages ?? {}).map(Number) : []);
  const [fresh, setFresh] = createSignal(old.size === 0);

  let generation = 0;
  let lastFocus = 0;
  let disposed = false;

  /** First page missing from the range the grid window plus lookahead needs, or null when all is loaded. */
  function nextMissing(focusIndex: number): number | null {
    const t = total();
    const p = untrack(pages);
    if (t === null) {
      const first = Math.floor(focusIndex / pageSize);
      return p[first] && !old.has(first) ? null : first;
    }
    if (t === 0) return null;
    const [ws, we] = gridWindow(t, focusIndex, opts.columns);
    const end = Math.min(t, Math.max(we, focusIndex + 3 * opts.columns));
    for (let pg = Math.floor(ws / pageSize); pg <= Math.floor((end - 1) / pageSize); pg++) {
      if (!p[pg] || old.has(pg)) return pg;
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
        old.delete(page);
        batch(() => {
          setTotal(res.total);
          setPages((p) => ({ ...p, [page]: res.items }));
          setFresh(true);
        });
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
    else if (old.size > 0 && untrack(fresh)) dropOld();
  }

  /** The window is fresh: stale pages outside it go, so they are neither shown nor saved. */
  function dropOld(): void {
    const drop = [...old];
    old.clear();
    setPages((p) => {
      const next = { ...p };
      for (const pg of drop) delete next[pg];
      return next;
    });
  }

  return {
    total,
    item: (i) => pages()[Math.floor(i / pageSize)]?.[i % pageSize],
    fresh,
    ensure,
    reset() {
      generation++;
      ctrl?.abort();
      ctrl = null;
      old.clear();
      setTotal(null);
      setPages({});
      setFresh(true);
    },
    // Once fresh pages are in, stale ones still on screen are left out: the next visit fetches them again.
    snapshot: () =>
      untrack(() => {
        const p = { ...pages() };
        if (fresh()) for (const pg of old) delete p[pg];
        return { total: total(), pages: p };
      }),
    dispose() {
      disposed = true;
      generation++;
      ctrl?.abort();
      ctrl = null;
    },
  };
}
