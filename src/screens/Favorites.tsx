// Favorites: all favorites are fetched at once; the kind filter and sort are applied in the app.
// Same layout as Movies/Series (GridScreen); the screen state lives in browse memory.
import { createEffect, createSignal, on, onCleanup, onMount, Show, untrack, type JSX } from "solid-js";
import type { Item } from "../api/types";
import { lang, t } from "../i18n";
import { useFocusTree } from "../nav/solid";
import { useApp } from "../state/app";
import { PosterGrid } from "../ui/PosterGrid";
import { GridScreen, type Pill } from "./GridScreen";
import { posterData } from "./posterData";

const COLUMNS = 6;
const KEY = "favorites";

type Kind = "all" | "movie" | "series";
type Sort = "recent" | "title";

export interface FavoritesMemory {
  kind: Kind;
  sort: Sort;
  items: Item[];
  index: number;
}

/** `recent` keeps the server order (newest favorite first); `title` sorts in the UI language, ties by id. */
export function filterFavorites(items: Item[], kind: Kind, sort: Sort): Item[] {
  const list = kind === "all" ? items.slice() : items.filter((i) => i.kind === kind);
  if (sort === "title") list.sort((a, b) => a.title.localeCompare(b.title, lang()) || a.id - b.id);
  return list;
}

export function Favorites(): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const api = app.api()!;
  const mem = app.memory<FavoritesMemory>(KEY);

  const saved = mem.get();
  // Stale (a heart was toggled or something was played): keep kind, sort and index, but fetch again.
  let restoring = !!saved && app.isStale(KEY);
  const [kind, setKind] = createSignal<Kind>(saved?.kind ?? "all");
  const [sort, setSort] = createSignal<Sort>(saved?.sort ?? "recent");
  const [all, setAll] = createSignal<Item[] | null>(saved && !restoring ? saved.items : null);
  const [index, setIndex] = createSignal(saved?.index ?? 0);
  // Bumped on a pill change: remounts the grid so it is entered at index 0 of the new list.
  const [generation, setGeneration] = createSignal(0);

  const shown = () => filterFavorites(all() ?? [], kind(), sort());
  const lastOf = (n: number, i: number) => Math.max(0, Math.min(i, n - 1));

  const save = () =>
    untrack(() => {
      const items = all();
      if (items) mem.set({ kind: kind(), sort: sort(), items, index: index() });
    });
  onCleanup(save);

  const focusContent = (n: number, i: number) => {
    if (!tree.current()?.startsWith("menu")) tree.focus(n > 0 ? `grid/${i}` : "pills");
  };

  if (all() === null) {
    const ctl = new AbortController();
    onCleanup(() => ctl.abort());
    api
      .favorites()
      .then(({ items }) => {
        if (ctl.signal.aborted) return;
        setAll(items);
        const n = shown().length;
        setIndex(lastOf(n, index()));
        if (restoring) {
          restoring = false;
          app.clearStale(KEY);
        }
        save();
        focusContent(n, index());
      })
      .catch((e) => {
        if (!ctl.signal.aborted) app.handleLoadError(e, () => app.replace({ name: "favorites" }));
      });
  }

  onMount(() => {
    if (all() !== null) tree.focus(shown().length > 0 ? `grid/${untrack(index)}` : "pills");
  });

  createEffect(on([kind, sort], () => save(), { defer: true }));

  function change(k: Kind, s: Sort): void {
    if (k === kind() && s === sort()) return;
    setKind(k);
    setSort(s);
    setIndex(0);
    setGeneration((g) => g + 1);
    save();
  }

  const pills = (): Pill[] => [
    { id: "all", label: t("favorites.all"), active: kind() === "all", onOk: () => change("all", sort()) },
    { id: "movies", label: t("favorites.movies"), active: kind() === "movie", onOk: () => change("movie", sort()) },
    { id: "series", label: t("favorites.series"), active: kind() === "series", onOk: () => change("series", sort()) },
    {
      id: "sort",
      label: t(sort() === "recent" ? "browse.sortRecent" : "browse.sortTitle"),
      active: false,
      onOk: () => change(kind(), sort() === "recent" ? "title" : "recent"),
    },
  ];

  const count = () => (all() === null ? "" : t("favorites.count", { count: shown().length }));
  const empty = (): JSX.Element =>
    all() !== null && shown().length === 0 ? (
      <>
        <span>{t("favorites.empty")}</span>
        <br />
        <span>{t("favorites.emptyHint")}</span>
      </>
    ) : undefined;

  return (
    <GridScreen
      section="favorites"
      heading={t("favorites.title")}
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
              total={shown().length}
              data={(i) => {
                const item = shown()[i];
                return item ? posterData(item, api, true) : undefined;
              }}
              startIndex={untrack(index)}
              onFocusIndex={(i) => {
                setIndex(i);
                save();
              }}
              onOk={(i) => {
                const item = shown()[i];
                if (item) app.go({ name: "detail", itemId: item.id, from: "favorites" });
              }}
            />
          )}
        </Show>
      }
    />
  );
}
