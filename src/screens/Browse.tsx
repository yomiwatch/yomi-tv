// Movies and Series overviews: a paged poster grid with the All/Unwatched filter and the sort toggle.
// The screen state lives in browse memory, so coming back (e.g. from a detail page) restores it.
import { createEffect, createSignal, on, onCleanup, onMount, Show, untrack, type JSX } from "solid-js";
import { t } from "../i18n";
import { useFocusTree } from "../nav/solid";
import { useApp } from "../state/app";
import { createPagedList, type PagedList, type PagedSnapshot } from "../state/pagedList";
import { PosterGrid } from "../ui/PosterGrid";
import { GridScreen, type Pill } from "./GridScreen";
import { posterData } from "./posterData";

const COLUMNS = 6;

type Filter = "all" | "unwatched";
type Sort = "recent" | "title";

export interface BrowseMemory {
  filter: Filter;
  sort: Sort;
  snapshot: PagedSnapshot;
  index: number;
}

export function Browse(props: { kind: "movie" | "series" }): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const kind = props.kind;
  const movie = kind === "movie";
  const section = movie ? "movies" : "series";
  const key = `browse:${kind}`;
  const mem = app.memory<BrowseMemory>(key);
  const api = app.api()!;

  const saved = mem.get();
  // Stale (after playback or a favorite change): the saved posters, filter, sort and index come back at once,
  // and the pages around the index are fetched again and replace the old ones as they land.
  let restoring = !!saved && app.isStale(key);
  const [filter, setFilter] = createSignal<Filter>(saved?.filter ?? "all");
  const [sort, setSort] = createSignal<Sort>(saved?.sort ?? "recent");
  const initial = saved?.snapshot;
  const lastOf = (total: number | null | undefined, i: number) => (total == null ? i : Math.max(0, Math.min(i, total - 1)));
  const [index, setIndex] = createSignal(lastOf(initial?.total, saved?.index ?? 0));
  // Bumped on a filter/sort change: remounts the grid so it is entered at index 0 of the new list.
  const [generation, setGeneration] = createSignal(0);

  // The screen is unmounted while an error shows, so a retry reopens it; memory brings back what was there.
  const reopen = () => app.replace({ name: section });
  const list: PagedList = createPagedList({
    columns: COLUMNS,
    initial,
    stale: restoring,
    fetch: (offset, limit, signal) => api.items({ kind, filter: untrack(filter), sort: untrack(sort), offset, limit }, signal),
    onError: (e) => {
      // Nothing to show yet: the screen's own load failed.
      if (list.total() === null) app.handleLoadError(e, reopen);
      else app.handleError(e, reopen);
    },
  });

  const save = () => untrack(() => mem.set({ filter: filter(), sort: sort(), snapshot: list.snapshot(), index: index() }));
  // item() reads the whole page map: this runs whenever a page lands (and when the total changes).
  createEffect(() => {
    list.total();
    list.item(0);
    save();
  });
  onCleanup(() => {
    save();
    list.dispose();
  });

  // The first answer after a stale restore: the list may have shrunk past the saved index.
  createEffect(
    on(list.fresh, (fresh) => {
      if (!restoring || !fresh) return;
      restoring = false;
      const total = untrack(list.total) ?? 0;
      const i = lastOf(total, index());
      if (i !== index() || total === 0) {
        setIndex(i);
        save();
        if (!tree.current()?.startsWith("menu")) tree.focus(total > 0 ? `grid/${i}` : "pills");
      }
      app.clearStale(key);
    }),
  );

  list.ensure(index());
  onMount(() => {
    // A grid leaf that is not mounted yet stays pending until its page lands; meanwhile auto-focus is on the pills.
    tree.focus(list.total() === 0 ? "pills" : `grid/${index()}`);
  });

  function change(f: Filter, s: Sort): void {
    if (f === filter() && s === sort()) return;
    restoring = false;
    setFilter(f);
    setSort(s);
    setIndex(0);
    list.reset();
    setGeneration((g) => g + 1);
    list.ensure(0);
    save();
  }

  const pills = (): Pill[] => [
    { id: "all", label: t(movie ? "browse.allMovies" : "browse.allSeries"), active: filter() === "all", onOk: () => change("all", sort()) },
    { id: "unwatched", label: t("browse.unwatched"), active: filter() === "unwatched", onOk: () => change("unwatched", sort()) },
    {
      id: "sort",
      label: t(sort() === "recent" ? "browse.sortRecent" : "browse.sortTitle"),
      active: false,
      onOk: () => change(filter(), sort() === "recent" ? "title" : "recent"),
    },
  ];

  const total = () => list.total();
  const count = () => {
    const n = total();
    return n === null ? "" : t(movie ? "browse.count.movies" : "browse.count.series", { count: n });
  };
  const empty = () => {
    if (total() !== 0) return undefined;
    if (filter() === "unwatched") return t("browse.emptyUnwatched");
    return t(movie ? "browse.emptyMovies" : "browse.emptySeries");
  };

  return (
    <GridScreen
      section={section}
      heading={t(movie ? "browse.movies" : "browse.series")}
      count={count()}
      pills={pills()}
      focusRow={() => Math.floor(index() / COLUMNS)}
      empty={empty()}
      grid={
        <Show when={generation() + 1} keyed>
          {(_generation) => (
            <PosterGrid
              id="grid"
              index={1}
              columns={COLUMNS}
              total={total() ?? 0}
              data={(i) => {
                const item = list.item(i);
                return item ? posterData(item, api, false) : undefined;
              }}
              startIndex={untrack(index)}
              onFocusIndex={(i) => {
                setIndex(i);
                list.ensure(i);
                save();
              }}
              onOk={(i) => {
                const item = list.item(i);
                if (item) app.go({ name: "detail", itemId: item.id, from: section });
              }}
            />
          )}
        </Show>
      }
    />
  );
}
