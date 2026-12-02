// Search: on-screen keyboard on the left, results as a 4-column poster grid on the right. The results follow
// the typed term after a short pause; without a term the grid shows Home's Recently added.
import { batch, createEffect, createSignal, onCleanup, onMount, Show, untrack, type JSX } from "solid-js";
import type { Item } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { onKey } from "../platform";
import { useApp } from "../state/app";
import { gridOffset } from "../ui/gridLayout";
import { Keyboard } from "../ui/Keyboard";
import { MenuRail } from "../ui/MenuRail";
import { PosterGrid } from "../ui/PosterGrid";
import { posterData } from "./posterData";
import "./Search.css";

export const SEARCH_DEBOUNCE_MS = 300;
const COLUMNS = 4;
const KEY = "search";
/** The server returns at most this many results (and no total). */
const MAX_RESULTS = 50;
/** Same cache entry as Home. */
const HOME_TTL_MS = 60000;
/** Results grid top and focused-row top on screen (canvas: Search). */
const RESULTS_TOP = 256;

const LAYOUT: string[][] = [
  ["a", "b", "c", "d", "e", "f"],
  ["g", "h", "i", "j", "k", "l"],
  ["m", "n", "o", "p", "q", "r"],
  ["s", "t", "u", "v", "w", "x"],
  ["y", "z", "1", "2", "3", "4"],
  ["5", "6", "7", "8", "9", "0"],
  [" ", "del", "clear"],
];
const SPANS = { " ": 3, del: 2, clear: 1 };

export interface SearchMemory {
  term: string;
  /** The results for `term`; null when its answer had not landed (e.g. the request failed): searched again on return. */
  items: Item[] | null;
  index: number;
}

/** What the results area shows: the answer for `q` (the trimmed term; "" is Recently added). */
interface Shown {
  q: string;
  items: Item[];
}

/** Focus tree: row [`menu`, `kbd` (index 1), `results` grid (index 2)]. */
export function Search(): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const api = app.api()!;
  const mem = app.memory<SearchMemory>(KEY);
  const profile = app.profile();

  const saved = mem.get();
  const [term, setTerm] = createSignal(saved?.term ?? "");
  const [shown, setShown] = createSignal<Shown | null>(saved?.items ? { q: saved.term.trim(), items: saved.items } : null);
  const [index, setIndex] = createSignal(saved?.items ? saved.index : 0);
  // Bumped when an answer lands: remounts the results (fade in, grid entered at index 0).
  const [generation, setGeneration] = createSignal(0);

  const save = () =>
    untrack(() => {
      const s = shown();
      mem.set({ term: term(), items: s && s.q === term().trim() ? s.items : null, index: index() });
    });

  // The q whose answer is shown or on its way.
  let wanted: string | null = shown()?.q ?? null;
  let ctl: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    clearTimeout(timer);
    ctl?.abort();
    save();
  });

  /** Last focused node outside the menu: Back or reselecting Search in the menu returns there. */
  let content = "kbd";
  createEffect(() => {
    const id = tree.current();
    if (id && !id.startsWith("menu")) content = id;
  });

  function land(q: string, items: Item[], keepIndex: boolean): void {
    const inResults = !!tree.current()?.startsWith("results");
    const i = keepIndex ? Math.max(0, Math.min(index(), items.length - 1)) : 0;
    batch(() => {
      setShown({ q, items });
      setIndex(i);
      setGeneration((g) => g + 1);
    });
    if (app.isStale(KEY)) app.clearStale(KEY);
    save();
    if (inResults) tree.focus(items.length > 0 ? `results/${i}` : "kbd");
  }

  function load(q: string, keepIndex = false): void {
    ctl?.abort();
    const c = new AbortController();
    ctl = c;
    wanted = q;
    const answer =
      q === ""
        ? app.cached("home", HOME_TTL_MS, () => api.home()).then((h) => h.recentlyAdded)
        : api.search(q, c.signal).then((r) => r.items);
    answer.then(
      (items) => {
        if (c.signal.aborted) return;
        ctl = null;
        land(q, items, keepIndex);
      },
      (e: unknown) => {
        if (c.signal.aborted) return;
        ctl = null;
        app.handleError(e, () => app.replace({ name: "search" }), c.signal);
      },
    );
  }

  /** The term changed: search for it after a pause, unless its answer is shown or on its way. */
  function want(q: string): void {
    clearTimeout(timer);
    if (q === wanted) return;
    ctl?.abort();
    ctl = null;
    wanted = untrack(shown)?.q ?? null;
    if (q === wanted) return;
    if (q === "") load("");
    else timer = setTimeout(() => load(q), SEARCH_DEBOUNCE_MS);
  }

  function press(k: string): void {
    setTerm((s) => (k === "del" ? s.slice(0, -1) : k === "clear" ? "" : s + k));
    save();
    want(term().trim());
  }

  // Nothing (usable) saved: load what the term shows. Stale: search the saved term again, keeping the place.
  if (!saved?.items) load(term().trim());
  else if (app.isStale(KEY)) load(term().trim(), true);

  onMount(() => {
    const s = untrack(shown);
    tree.focus(saved?.items && s && s.items.length > 0 ? `results/${untrack(index)}` : "kbd/0/0");
  });

  onCleanup(
    onKey((k) => {
      if (k !== "back") return;
      if (tree.current()?.startsWith("menu")) tree.focus(content);
      else app.back();
    }),
  );

  const heading = () => {
    const s = shown();
    if (!s) return "";
    if (s.q === "") return t("search.recent");
    if (s.items.length >= MAX_RESULTS) return t("search.resultsMax");
    return t("search.results", { count: s.items.length });
  };
  const nothing = () => {
    const s = shown();
    return s && s.q !== "" && s.items.length === 0 ? s.q : null;
  };
  const focusRow = () => Math.floor(index() / COLUMNS);

  return (
    <div class="search">
      {/* entry 1: with nothing focused yet, auto-focus lands on the keyboard, not on (and opening) the menu */}
      <FocusNode id="screen" kind="row" index={0} entry={() => 1}>
        <div class="search__field">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#A3A8B3" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <Show when={term() !== ""} fallback={<span class="search__placeholder">{t("search.placeholder")}</span>}>
            <span class="search__term">{term()}</span>
          </Show>
          <span class="search__caret" />
        </div>

        <div class="search__kbd">
          <Keyboard
            id="kbd"
            index={1}
            columns={6}
            layout={LAYOUT}
            spans={SPANS}
            labels={{ " ": t("search.space"), del: <DeleteIcon />, clear: <ClearIcon /> }}
            names={{ del: t("search.delete"), clear: t("search.clear") }}
            fontSizes={{ " ": 22 }}
            onKey={press}
          />
        </div>

        <Show when={shown() && generation() + 1} keyed>
          {(_generation) => (
            <div class="search__results">
              <h1 class="search__heading">{heading()}</h1>
              <Show when={nothing()}>
                {(q) => (
                  <p class="search__empty">
                    <span>{t("search.none", { q: q() })}</span>
                    <br />
                    <span>{t("search.noneHint")}</span>
                  </p>
                )}
              </Show>
              <div class="search__clip">
                <div class="search__track" style={{ transform: `translateY(${gridOffset(focusRow(), RESULTS_TOP, RESULTS_TOP)}px)` }}>
                  <PosterGrid
                    id="results"
                    index={2}
                    columns={COLUMNS}
                    total={shown()?.items.length ?? 0}
                    data={(i) => {
                      const item = shown()?.items[i];
                      return item ? posterData(item, api, true) : undefined;
                    }}
                    startIndex={untrack(index)}
                    onFocusIndex={(i) => {
                      setIndex(i);
                      save();
                    }}
                    onOk={(i) => {
                      const item = shown()?.items[i];
                      if (item) app.go({ name: "detail", itemId: item.id, from: "search" });
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </Show>

        {/* Last in the DOM and lifted: the rail and its dim cover the content. */}
        <div class="search__menu">
          <MenuRail
            active="search"
            profileName={profile?.name}
            profileColor={profile ? `var(--profile-${profile.color})` : undefined}
            onProfile={app.locked() ? undefined : () => app.go({ name: "profiles" })}
            onSelect={(s) => {
              if (s === "search") tree.focus(content);
              else app.openSection(s);
            }}
          />
        </div>
      </FocusNode>
    </div>
  );
}

function DeleteIcon(): JSX.Element {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#E5E7EB" stroke-width="2" aria-hidden="true">
      <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
      <path d="M17 9l-6 6M11 9l6 6" />
    </svg>
  );
}

function ClearIcon(): JSX.Element {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#E5E7EB" stroke-width="2" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
