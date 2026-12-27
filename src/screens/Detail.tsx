import {
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
  type Accessor,
  type JSX,
  type Setter,
} from "solid-js";
import { ApiError, isUnauthorized } from "@yomiwatch/sdk/api/errors";
import { imageUrl } from "@yomiwatch/sdk/api/images";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Detail as DetailData, Item, Progress, Related } from "@yomiwatch/sdk/api/types";
import { readTrailerAutoplay, trailerAutoplay } from "@yomiwatch/sdk/player/trailer";
import { errorText, t } from "../i18n";
import { FocusNode, useFocused, useFocusTree } from "../nav/solid";
import { onKey, platform } from "../platform";
import { useApp, type Section } from "../state/app";
import { Button } from "../ui/Button";
import type { BlockData } from "../ui/Block";
import { Loading } from "../ui/Loading";
import { MenuRail } from "../ui/MenuRail";
import { Meta } from "../ui/Meta";
import { OverviewDialog } from "../ui/OverviewDialog";
import { ResumeProgress } from "../ui/ResumeProgress";
import { Row, rowNear } from "../ui/Row";
import { createToast, Toast } from "../ui/Toast";
import { detailCache, sameData, type DetailCache } from "./detailCache";
import { Backdrop } from "../ui/Backdrop";
import { displayTitle, hidesSpoilers, minutesLeft, progressFraction, resumeAt, spoilerHidden } from "@yomiwatch/sdk/api/items";
import { EpisodeMenu } from "../ui/EpisodeMenu";
import { screensaverShown } from "../ui/ScreensaverHost";
import { createDetailTrailer } from "./detailTrailer";
import { episodeTitle, toBlock } from "./blockData";
import "./Detail.css";

const PRIMARY = "hero/primary";
const FAVORITE = "hero/favorite";
const WATCHED = "hero/watched";
const TRAILER = "hero/trailer";
const SOUND = "hero/sound";
/** Hero focus indices: the play buttons (at most two) first, then these, whatever the play buttons become. */
const TRAILER_INDEX = 5;
const SOUND_INDEX = 6;
const WATCHED_INDEX = 10;
const FAVORITE_INDEX = 11;
const MORE_INDEX = 12;
const MORE = "hero/more";
/** Rows column top in the hero step (a dimmed sliver under the hero) and the rows step. */
const ROWS_TOP_HERO_MOVIE = 960;
const ROWS_TOP_HERO_SERIES = 930;
const ROWS_TOP_LIST = 48;
/** One row (36 title + 20 gap + 610 blocks) plus the 96 px between rows. */
const ROW_PITCH = 762;
/** Rows-step background: changes this long after the last focus move (immediate on entering the rows step). */

/** What the page shows: the movie or series, plus the episode to enter its season row at (ruling R6). */
interface Loaded {
  item: DetailData;
  /** An episode id was opened: its series is shown, and this episode's season row enters at it. */
  target?: Item;
  /** A season id was opened: its series is shown, starting at this season's row. */
  targetSeason?: number;
}

interface HeroButton {
  label: string;
  primary: boolean;
  onOk: () => void;
}

/** One row of the page. `items` is null while loading. */
interface RowModel {
  id: string;
  title: string;
  items: Accessor<Item[] | null>;
  block: (it: Item) => BlockData;
  entry: Accessor<number>;
  setEntry: Setter<number>;
  onOk: (it: Item) => void;
  /** Holding OK on an item (the episode menu). */
  onLongOk?: (it: Item) => void;
  /** Fetch the items again and show them in place (after a watched change). */
  reload?: () => Promise<void>;
  /**
   * Start loading the items (seasons load lazily); returns them. `report`: a failure goes to the app's error
   * handling (the row is in focus, or the user asked for it); otherwise the row only shows it failed.
   */
  load?: (report: boolean) => Promise<Item[]>;
  /** True after a load failed that was not reported; focusing the row retries. */
  failed?: Accessor<boolean>;
  /** Set by RowView while mounted: true while the row's placeholder holds focus. */
  held?: () => boolean;
  /** Key of the item the row enters at once loaded. */
  enterAt?: string;
  /** Called with the items just before they are shown. */
  onLoaded?: (list: Item[]) => void;
  /** Set by RowView while mounted: swaps the items in and keeps focus in the row if its placeholder had it. */
  arrive?: (list: Item[], set: Setter<Item[] | null>) => void;
  /** Set by RowView while mounted: swaps new items in (a reload) and keeps focus on the item it was on. */
  swap?: (list: Item[], set: Setter<Item[] | null>) => void;
}

function hasResume(p: Progress | undefined): p is Progress {
  return resumeAt(p) > 0;
}

/** The device asks for less motion: no trailer by itself. */
function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The device saves data (Save-Data): no trailer by itself. */
function savesData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

function durationText(durationS: number): string {
  const total = Math.round(durationS / 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? t("detail.hoursMinutes", { h, m }) : t("detail.minutes", { m });
}

/**
 * Episode block: still as backdrop, number, watched check, progress, the code (`S1 · E4`) and a fact line. With "hide spoilers"
 * on, an episode not started shows its still blurred (a small one: it is blurred anyway).
 */
export function episodeBlock(ep: Item, api: Pick<TvApi, "absolute">, hide = false): BlockData {
  const se = { season: ep.season ?? "", episode: ep.episode ?? "" };
  const p = ep.progress;
  const spoiler = spoilerHidden(ep, hide);
  const durationS = (ep as DetailData).durationS;
  let fact = "";
  // Watched and started again: the time left, the check stays.
  if (p && resumeAt(p) > 0) fact = t("home.minLeft", { min: minutesLeft(p) });
  else if (p?.watched) fact = t("detail.watched");
  else if (durationS) fact = t("detail.minutes", { m: Math.round(durationS / 60) });
  const line2 = [t("detail.episode", se), fact].filter(Boolean);
  // Watched: the check alone, no full bar (progressFraction is 0).
  const progress = progressFraction(p) || undefined;
  return {
    key: String(ep.id),
    title: episodeTitle(ep),
    line1: episodeTitle(ep),
    line2,
    backdrop: imageUrl(api, ep.images.still, spoiler ? 248 : 960),
    spoiler,
    logo: null,
    progress,
    watched: !!p?.watched,
    episodeNumber: ep.episode,
  };
}

/**
 * Movie or series detail. An episode or season id shows its series (loaded in place, the stack entry keeps the
 * opened id); an episode id also makes its season row enter at that episode.
 */
export function Detail(props: { itemId: number; from?: Section }): JSX.Element {
  const app = useApp();
  // Back to a page seen before: it shows at once from the cache and refreshes itself (DetailView).
  const cache = detailCache(app);
  const pageKey = `page:${props.itemId}`;
  const cached = cache.get<Loaded>(pageKey);
  const [data, setData] = createSignal<Loaded | null>(cached ?? null);
  let alive = true;
  onCleanup(() => (alive = false));

  let onBack: () => void = () => app.back();
  onCleanup(
    onKey((k) => {
      if (k === "back") onBack();
    }),
  );

  const retry = () => app.replace({ name: "detail", itemId: props.itemId });
  const tv = app.api();
  const load = async (): Promise<Loaded> => {
    if (!tv) throw new Error("detail: no api");
    const d = await tv.item(props.itemId);
    if (d.kind === "season") {
      const seriesId = d.seriesId ?? d.parentId;
      if (seriesId === undefined) throw new ApiError(404, "item_not_found");
      return { item: await tv.item(seriesId), targetSeason: d.id };
    }
    if (d.kind === "episode") {
      let seriesId = d.seriesId;
      // No seriesId: go through the season (parentId) to its series. Never show an episode as a movie page.
      if (seriesId === undefined && d.parentId !== undefined) {
        const season = await tv.item(d.parentId);
        seriesId = season.seriesId ?? season.parentId;
      }
      if (seriesId === undefined) throw new ApiError(404, "item_not_found");
      return { item: await tv.item(seriesId), target: d };
    }
    return { item: d };
  };
  if (!cached)
    load().then(
      (d) => {
        cache.set(pageKey, d);
        if (alive) setData(d);
      },
      (e: unknown) => {
        if (alive) app.handleError(e, retry);
      },
    );

  return (
    <div class="detail-screen">
      <Show when={data()} fallback={<Loading />}>
        {(d) => (
          <DetailView
            data={d()}
            api={tv!}
            from={props.from}
            retry={retry}
            setBack={(fn) => (onBack = fn)}
            cache={cache}
            pageKey={pageKey}
            fromCache={!!cached}
          />
        )}
      </Show>
    </div>
  );
}

function DetailView(props: {
  data: Loaded;
  api: TvApi;
  /** The menu section the page was opened from (active in the menu). */
  from?: Section;
  retry: () => void;
  setBack: (fn: () => void) => void;
  cache: DetailCache;
  /** The cache key of `data`, to keep it current when the page refreshes. */
  pageKey: string;
  /** `data` came from the cache: refresh what can have changed since. */
  fromCache: boolean;
}): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const cache = props.cache;
  const api = props.api;
  const hide = hidesSpoilers(app.profile());
  const item = props.data.item;
  // The episode menu (OK held on an episode): the episode and its season row.
  const [menu, setMenu] = createSignal<{ ep: Item; row: RowModel } | null>(null);
  const isSeries = item.kind === "series";
  let alive = true;
  onCleanup(() => (alive = false));

  const play = (it: Item, startSeconds: number) => app.go({ name: "player", itemId: it.id, startSeconds });
  const onError = (e: unknown) => {
    if (alive) app.handleError(e, props.retry);
  };

  // Rows: the seasons of a series, or for a movie its collection and "More like this".
  let rows: Accessor<RowModel[]>;
  let models: RowModel[] = [];
  let startRow = 0;
  if (isSeries) {
    const next = item.nextEpisode;
    const target = props.data.target;
    models = (item.seasons ?? []).map((season) =>
      seasonRow(season, api, cache, hide, play, onError, () => alive, (ep, m) => setMenu({ ep, row: m })),
    );
    const seasonOf = (ep: Item | undefined) =>
      ep
        ? (item.seasons ?? []).findIndex((s) =>
            ep.parentId !== undefined ? s.id === ep.parentId : s.season === ep.season,
          )
        : -1;
    // Entry episodes per row: the next episode in its season, the opened episode in its own (later wins).
    const entryFor = new Map<number, Item>();
    for (const ep of [next, target]) {
      const ri = seasonOf(ep);
      if (ep && ri >= 0) entryFor.set(ri, ep);
    }
    models.forEach((m, ri) => {
      const ep = entryFor.get(ri);
      if (ep) m.enterAt = String(ep.id);
    });
    const seasonRowOf = (id: number | undefined) => (item.seasons ?? []).findIndex((s) => s.id === id);
    startRow = Math.max(
      0,
      target
        ? seasonOf(target)
        : props.data.targetSeason !== undefined
          ? seasonRowOf(props.data.targetSeason)
          : seasonOf(next),
    );
    rows = () => models;
  } else {
    // A movie: its collection (titled with the collection's name), then "More like this"; one request for both.
    const row = (id: string, title: string): RowModel & { set: Setter<Item[] | null> } => {
      const [items, set] = createSignal<Item[] | null>(null);
      const [entry, setEntry] = createSignal(0);
      return {
        id,
        title,
        items,
        set,
        block: (it) => toBlock(it, "plain", api),
        entry,
        setEntry,
        onOk: (it) => app.go({ name: "detail", itemId: it.id, from: props.from }),
      };
    };
    const collection = row("row-collection", "");
    const similar = row("row-similar", t("detail.moreLikeThis"));
    models = [collection, similar];
    const [shown, setShown] = createSignal<RowModel[]>([]);
    // Back to a block whose row is not shown: the hero, rows in their hero place; unless the viewer moved on.
    const restoreGone = () => {
      if (tree.pending() !== startId) return;
      setRowPos(0);
      tree.focus(PRIMARY);
    };
    const ctl = new AbortController();
    onCleanup(() => ctl.abort());
    // The related rows hardly change: from the cache they are not fetched again.
    const relatedKey = `related:${item.id}`;
    const cachedRelated = cache.get<Related>(relatedKey);
    (cachedRelated ? Promise.resolve(cachedRelated) : api.related(item.id, ctl.signal)).then(
      (r) => {
        cache.set(relatedKey, r);
        if (!alive) return;
        if (r.collection) collection.title = r.collection.name;
        const lists: [typeof collection, Item[]][] = [
          [collection, r.collection?.items ?? []],
          [similar, r.similar],
        ];
        const visible = lists.filter(([, list]) => list.length > 0);
        for (const [m, list] of visible) {
          restoreInto(m, list);
          m.set(list);
        }
        const now: RowModel[] = visible.map(([m]) => m);
        // Back to a block: its row may be the first one shown now; a row that is gone sends focus to the hero.
        if (restoreRow >= 0) {
          const ri = now.indexOf(models[restoreRow]!);
          if (ri >= 0) setRowPos(ri);
          else restoreGone();
        }
        setShown(now);
      },
      // The rows are extra: without them the page still works.
      (e: unknown) => {
        if (!alive) return;
        console.warn("detail: related rows not loaded", e);
        if (restoreRow >= 0) restoreGone();
      },
    );
    rows = shown;
  }

  // Restored focus (back from the player or from another detail page).
  const restored = app.restoreFocus();
  let startId = PRIMARY;
  let restoreRow = -1;
  let restoreKey = "";
  if (restored === PRIMARY || restored === "hero/secondary") startId = restored;
  models.forEach((m, ri) => {
    if (restored?.startsWith(`${m.id}/`)) {
      restoreRow = ri;
      restoreKey = restored.slice(m.id.length + 1);
      startId = restored;
    }
  });
  function restoreInto(m: RowModel, list: Item[]): void {
    if (models[restoreRow] !== m) return;
    const i = list.findIndex((it) => String(it.id) === restoreKey);
    if (i >= 0) m.setEntry(i);
  }
  for (const m of models) m.onLoaded = (list) => restoreInto(m, list);
  if (restoreRow >= 0) startRow = restoreRow;

  const [step, setStep] = createSignal<"hero" | "rows">(restoreRow >= 0 ? "rows" : "hero");
  const [rowPos, setRowPos] = createSignal(startRow);

  // Seasons load when their row, or a neighbouring one, is the one in view. Only the focused row's failure is
  // reported; a failed neighbour prefetch marks its row, which retries once it is focused.
  if (isSeries) {
    createEffect(() => {
      const p = rowPos();
      const inRows = step() === "rows";
      for (let i = p - 1; i <= p + 1; i++) models[i]?.load?.(inRows && i === p).catch(() => undefined);
    });
  }

  // The page's own backdrop, also behind the rows: it does not follow the focused item (as Home).
  const heroBg = imageUrl(api, item.images.backdrop, 1920);

  // Hero buttons, from the page item as it is now (a watched change moves them on).
  let starting: Promise<void> | null = null; // one start at a time: OK pressed again while season 1 loads
  function heroButtons(it: DetailData): HeroButton[] {
    const buttons: HeroButton[] = [];
    if (isSeries) {
      const next = it.nextEpisode;
      if (next) {
        const se = { season: next.season ?? "", episode: next.episode ?? "" };
        if (hasResume(next.progress)) {
          buttons.push({
            label: t("detail.continueEpisode", se),
            primary: true,
            onOk: () => play(next, resumeAt(next.progress)),
          });
          buttons.push({ label: t("detail.fromStart"), primary: false, onOk: () => play(next, 0) });
        } else {
          buttons.push({ label: t("detail.playEpisode", se), primary: true, onOk: () => play(next, 0) });
        }
      } else {
        buttons.push({
          label: t("detail.playFirst"),
          primary: true,
          onOk: () => {
            starting ??= playFirst().finally(() => (starting = null));
          },
        });
      }
    } else if (hasResume(it.progress)) {
      buttons.push({ label: t("detail.continue"), primary: true, onOk: () => play(it, resumeAt(it.progress)) });
      buttons.push({ label: t("detail.fromStart"), primary: false, onOk: () => play(item, 0) });
    } else {
      buttons.push({ label: t("detail.play"), primary: true, onOk: () => play(item, 0) });
    }
    return buttons;
  }
  const [page, setPage] = createSignal<DetailData>(item);
  /** Fetch the page item again (progress, next episode, watched) and show it in place if it changed. */
  async function refreshPage(): Promise<void> {
    const d = await api.item(item.id);
    if (!alive || sameData(d, page())) return;
    props.cache.set(props.pageKey, { ...props.data, item: d });
    if (!toggling) setFavorite(d.favorite);
    // New play buttons replace the old ones: keep focus on the same button (or wherever it was).
    const cur = tree.current();
    setPage(d);
    if (cur !== null && tree.current() !== cur) tree.focus(cur);
  }
  // Shown from the cache: catch up with what changed meanwhile (playback, another device). Season rows refresh themselves.
  if (props.fromCache) refreshPage().catch((e: unknown) => console.warn("detail: refresh of a cached page failed", e));
  const buttons = createMemo(() => heroButtons(page()));

  /** S1·E1: the first episode of the first season (specials, season 0, only when there is nothing else). */
  async function playFirst(): Promise<void> {
    const seasons = item.seasons ?? [];
    const rank = (s: Item) => (s.season === undefined || s.season === 0 ? Number.MAX_SAFE_INTEGER : s.season);
    const order = models.map((m, i) => ({ m, s: seasons[i] })).sort((a, b) => rank(a.s) - rank(b.s));
    try {
      for (const { m } of order) {
        const eps = await m.load!(true);
        if (!alive) return;
        if (eps.length > 0) {
          play(eps[0], 0);
          return;
        }
      }
    } catch {
      // the season load has already routed the error
    }
  }

  // "More": the full synopsis, when the hero clamps it.
  const [overviewOpen, setOverviewOpen] = createSignal(false);

  // Favorite heart (the series' own flag when an episode or season was opened): optimistic, one toggle at a time.
  const [favorite, setFavorite] = createSignal(item.favorite);
  const toast = createToast();
  let toggling = false;
  async function toggleFavorite(): Promise<void> {
    if (toggling) return;
    toggling = true;
    const on = !favorite();
    setFavorite(on);
    app.markStale(); // at once: Back before the server answers still refreshes the grids
    try {
      await (on ? api.addFavorite(item.id) : api.removeFavorite(item.id));
      // Back to this page later shows the heart as it is now.
      props.cache.set(props.pageKey, { ...props.data, item: { ...page(), favorite: on } });
      app.markStale(); // again once it is saved: a grid reopened meanwhile fetched the old state
      app.invalidate("home"); // the Favorites row on Home
    } catch (e) {
      if (!alive) return;
      setFavorite(!on);
      if (isUnauthorized(e)) app.handleError(e, props.retry);
      else toast.show([e instanceof ApiError ? errorText(e.code) : t("errors.network")]);
    } finally {
      toggling = false;
    }
  }

  // Watched: a movie by its progress, a series when every episode is.
  const watched = () => {
    const it = page();
    if (it.kind !== "series") return it.progress?.watched === true;
    const total = it.episodeCount ?? 0;
    return total > 0 && (it.watchedCount ?? 0) >= total;
  };
  /**
   * Mark `id` watched or not (one change at a time). Then: the toast, the grids and Home reload when shown
   * again, and this page's hero and the given rows show the new state in place.
   */
  let marking = false;
  async function mark(id: number, on: boolean, name: string, reload: RowModel[]): Promise<void> {
    if (marking) return;
    marking = true;
    try {
      try {
        await api.setWatched(id, on);
      } catch (e) {
        if (!alive) return;
        if (isUnauthorized(e)) app.handleError(e, props.retry);
        else toast.show([e instanceof ApiError ? errorText(e.code) : t("errors.network")]);
        return;
      }
      app.markStale();
      app.invalidate("home");
      if (!alive) return;
      toast.show([t(on ? "detail.marked.watched" : "detail.marked.unwatched", { name })]);
      // Until the page shows the new state, a second change would go by the old one: hold them off till then.
      await Promise.all([
        refreshPage(),
        ...reload.map((m) => m.reload?.()),
      ]).catch((e: unknown) => console.warn("detail: refresh after marking failed", e));
    } finally {
      marking = false;
    }
  }
  const loadedRows = () => models.filter((m) => m.reload && m.items() !== null);

  // The trailer over the backdrop: by itself (muted) while the hero is in view, or with the Trailer button.
  const [hidden, setHidden] = createSignal(document.hidden);
  const onVisibility = () => setHidden(document.hidden);
  document.addEventListener("visibilitychange", onVisibility);
  onCleanup(() => document.removeEventListener("visibilitychange", onVisibility));
  const trailer = createDetailTrailer({
    api,
    itemId: item.id,
    available: () => !!page().trailer,
    serverAutoplay: () => page().trailer?.autoplay !== false,
    autoplay: trailerAutoplay({
      setting: readTrailerAutoplay(platform.storage),
      reducedMotion: prefersReducedMotion(),
      saveData: savesData(),
    }),
    // Not behind the rows' veil, a dialog, the screensaver, or with the app in the background.
    shown: () => step() === "hero" && menu() === null && !overviewOpen() && !screensaverShown() && !hidden(),
    beforeOff: () => {
      if (tree.current() === SOUND) tree.focus(TRAILER);
    },
    onFailed: (e) => {
      if (!alive) return;
      if (isUnauthorized(e)) app.handleError(e, props.retry);
      else toast.show([e instanceof ApiError ? errorText(e.code) : t("errors.network")]);
    },
  });

  props.setBack(() => {
    const cur = tree.current();
    if (cur !== null && cur.startsWith("menu")) tree.focus(PRIMARY); // close the menu: back to the hero
    else if (trailer.sound() && trailer.phase() !== "off") trailer.stop(); // a trailer with sound: back to the backdrop
    else if (step() === "rows") tree.focus(PRIMARY);
    else app.back();
  });

  onMount(() => tree.focus(startId));

  const rowsTopHero = isSeries ? ROWS_TOP_HERO_SERIES : ROWS_TOP_HERO_MOVIE;
  const rowsTransform = () =>
    `translateY(${(step() === "hero" ? rowsTopHero : ROWS_TOP_LIST) - rowPos() * ROW_PITCH}px)`;
  const rowOpacity = (ri: number) => {
    if (step() === "hero") return ri < rowPos() ? "0" : "1";
    return ri === rowPos() ? "1" : "0.4";
  };
  const enterRows = (ri: number) => {
    setRowPos(ri);
    setStep("rows");
  };
  const profile = app.profile();

  return (
    <div class="detail" classList={{ "detail--rows": step() === "rows" }}>
      <Backdrop src={heroBg} class="detail__bg" />
      <Show when={page().trailer}>
        <video
          ref={(v) => trailer.setVideo(v)}
          class="detail__trailer"
          classList={{ "detail__trailer--shown": trailer.phase() === "playing" }}
          playsinline
          aria-hidden="true"
        />
      </Show>
      <div class="detail__shade-left" />
      <div class="detail__shade-bottom" />
      <div class="detail__dim" />
      <FocusNode id="detail-root" kind="row" index={0}>
        <FocusNode id="detail" kind="column" index={1} entry={() => (step() === "rows" ? 1 : 0)}>
          <FocusNode
            id="hero"
            kind="row"
            index={0}
            onFocus={() => setStep("hero")}
          >
            <Hero
              item={page()}
              api={api}
              buttons={buttons()}
              watched={watched()}
              onWatched={() => void mark(item.id, !watched(), displayTitle(item), loadedRows())}
              favorite={favorite()}
              onFavorite={toggleFavorite}
              onMore={() => setOverviewOpen(true)}
              onTrailer={page().trailer ? () => trailer.play() : undefined}
              sound={trailer.phase() === "playing" ? trailer.sound() : null}
              onSound={() => trailer.toggleSound()}
            />
          </FocusNode>
          <div class="detail__rows" style={{ transform: rowsTransform() }}>
            <div class="detail__rowlist">
              <FocusNode id="rows" kind="column" index={1} entry={rowPos}>
                <For each={rows()}>
                  {(m, ri) => (
                    <div class="detail__row" style={{ opacity: rowOpacity(ri()) }}>
                      <RowView
                        model={m}
                        index={ri()}
                        onFocusRow={() => enterRows(ri())}
                        rendered={rowNear(ri(), rowPos())}
                      />
                    </div>
                  )}
                </For>
              </FocusNode>
            </div>
          </div>
        </FocusNode>
        {/* Last in the DOM and lifted: the rail and its dim cover the rows and the hero. */}
        <div class="detail__menu">
          <MenuRail
            active={props.from ?? "home"}
            profileName={profile?.name}
            profileColor={profile ? `var(--profile-${profile.color})` : undefined}
            onProfile={app.locked() ? undefined : () => app.go({ name: "profiles" })}
            onSelect={(section) => app.openSection(section)}
          />
        </div>
      </FocusNode>
      <Toast lines={toast.lines()} />
      <Show when={menu()}>
        {(m) => {
          const ep = m().ep;
          const row = m().row;
          const se = t("detail.episode", { season: ep.season ?? "", episode: ep.episode ?? "" });
          const epWatched = ep.progress?.watched === true;
          const list = row.items() ?? [];
          const seasonWatched = list.length > 0 && list.every((e) => e.progress?.watched === true);
          const seasonId = ep.parentId ?? Number(row.id.replace("season-", ""));
          return (
            <EpisodeMenu
              heading={[displayTitle(item), se]}
              title={episodeTitle(ep)}
              episodeWatched={epWatched}
              season={ep.season}
              seasonWatched={seasonWatched}
              onEpisode={() => {
                setMenu(null);
                void mark(ep.id, !epWatched, se, [row]);
              }}
              onSeason={() => {
                setMenu(null);
                void mark(seasonId, !seasonWatched, row.title, [row]);
              }}
              onClose={() => setMenu(null)}
            />
          );
        }}
      </Show>
      <Show when={overviewOpen() && item.overview}>
        {(text) => <OverviewDialog title={displayTitle(item)} text={text()} onClose={() => setOverviewOpen(false)} />}
      </Show>
    </div>
  );
}

function seasonRow(
  season: Item,
  api: TvApi,
  cache: DetailCache,
  hide: boolean,
  play: (it: Item, at: number) => void,
  onError: (e: unknown) => void,
  alive: () => boolean,
  onHold: (ep: Item, row: RowModel) => void,
): RowModel {
  const [items, setItems] = createSignal<Item[] | null>(null);
  const [entry, setEntry] = createSignal(0);
  const [failed, setFailed] = createSignal(false);
  const seasonKey = `season:${season.id}`;
  let pending: Promise<Item[]> | null = null;
  let lastError: unknown = null;
  const model: RowModel = {
    id: `season-${season.id}`,
    title: season.title || t("detail.seasonN", { n: season.season ?? "" }),
    items,
    block: (ep) => episodeBlock(ep, api, hide),
    entry,
    setEntry,
    onOk: (ep) => play(ep, resumeAt(ep.progress)),
    onLongOk: (ep) => onHold(ep, model),
    reload: async () => {
      const d = await api.item(season.id);
      if (!alive()) return;
      const list = d.episodes ?? [];
      cache.set(seasonKey, list);
      // Nothing new (a cached row checked again): keep the row as it is, its images included.
      if (items() !== null && sameData(list, items())) return;
      pending = Promise.resolve(list);
      setFailed(false);
      if (model.swap) model.swap(list, setItems);
      else setItems(list);
    },
    failed,
    load: (report) => {
      // A failed prefetch is not repeated on every move; only a reported (focused) load retries it.
      if (!pending && failed() && !report) return Promise.reject(lastError);
      if (!pending) {
        const hit = cache.get<Item[]>(seasonKey);
        const fetched = hit ? Promise.resolve(hit) : api.item(season.id).then((d) => d.episodes ?? []);
        pending = fetched.then((list) => {
          if (!hit) cache.set(seasonKey, list);
          if (!alive()) return list;
          const at = model.enterAt === undefined ? -1 : list.findIndex((ep) => String(ep.id) === model.enterAt);
          if (at >= 0) setEntry(at);
          model.onLoaded?.(list);
          if (model.arrive)
            model.arrive(list, (v) => {
              setFailed(false);
              return setItems(v);
            });
          else {
            setFailed(false);
            setItems(list);
          }
          return list;
        });
        // From the cache: shown at once, then checked against the server (progress after playback).
        if (hit)
          pending
            .then(() => (alive() ? model.reload?.() : undefined))
            .catch((e: unknown) => console.warn("detail: refresh of a cached season failed", e));
        pending.catch((e: unknown) => {
          pending = null; // a later focus may try again
          lastError = e;
          if (!alive()) return;
          if (report || model.held?.()) onError(e);
          else setFailed(true);
        });
      }
      return pending;
    },
  };
  return model;
}

function RowView(props: {
  model: RowModel;
  index: number;
  onFocusRow: () => void;
  /** Draw the blocks (the row is in or next to view); see Row. */
  rendered: boolean;
}): JSX.Element {
  const tree = useFocusTree();
  const m = props.model;
  const waitId = `${m.id}-wait`;
  const emptyId = `${m.id}-empty`;
  const failedId = `${m.id}-failed`;
  const held = () => {
    const cur = tree.current();
    return cur === `${waitId}/0` || cur === `${failedId}/0`;
  };
  m.held = held;
  m.arrive = (list, set) => {
    const had = held();
    set(list);
    if (had) tree.focus(list.length > 0 ? m.id : emptyId);
  };
  // New item objects rebuild the row's leaves; put focus back on the same item (its leaf id is the same).
  m.swap = (list, set) => {
    const cur = tree.current();
    set(list);
    if (cur !== null && tree.current() !== cur) tree.focus(cur);
  };
  onCleanup(() => {
    m.arrive = undefined;
    m.held = undefined;
    m.swap = undefined;
  });
  return (
    <Switch>
      <Match when={m.items() === null && m.failed?.()}>
        <PlaceholderRow id={failedId} index={props.index} title={m.title} onFocus={props.onFocusRow}>
          <p class="detail__empty">{t("detail.seasonFailed")}</p>
        </PlaceholderRow>
      </Match>
      <Match when={m.items() === null}>
        <PlaceholderRow id={waitId} index={props.index} title={m.title} onFocus={props.onFocusRow}>
          <div class="detail__wait">
            <Loading />
          </div>
        </PlaceholderRow>
      </Match>
      <Match when={m.items()?.length === 0}>
        <PlaceholderRow id={emptyId} index={props.index} title={m.title} onFocus={props.onFocusRow}>
          <p class="detail__empty">{t("detail.noEpisodes")}</p>
        </PlaceholderRow>
      </Match>
      <Match when={m.items()}>
        {(list) => {
          // Built once per load: Row reads its items on every focus move.
          const blocks = createMemo(() => list().map(m.block));
          return (
            <Row
              id={m.id}
              title={m.title}
              items={blocks()}
              index={props.index}
              rendered={props.rendered}
              entry={m.entry}
              onOk={(i) => {
                const it = list()[i];
                if (it) m.onOk(it);
              }}
              onLongOk={
                m.onLongOk
                  ? (i) => {
                      const it = list()[i];
                      if (it) m.onLongOk?.(it);
                    }
                  : undefined
              }
              onFocusItem={(i) => {
                m.setEntry(i);
                props.onFocusRow();
              }}
            />
          );
        }}
      </Match>
    </Switch>
  );
}

/** A row without items (loading, or an empty season): one focusable leaf so up/down can pass through it. */
function PlaceholderRow(props: {
  id: string;
  index: number;
  title: string;
  onFocus: () => void;
  children: JSX.Element;
}): JSX.Element {
  const leaf = `${props.id}/0`;
  const focused = useFocused(leaf);
  return (
    <FocusNode id={props.id} kind="row" index={props.index}>
      <FocusNode id={leaf} kind="leaf" index={0} onFocus={props.onFocus}>
        <section class="row">
          <h2 class="row__title">{props.title}</h2>
          <div class="detail__placeholder" classList={{ "detail__placeholder--focused": focused() }}>
            {props.children}
          </div>
        </section>
      </FocusNode>
    </FocusNode>
  );
}

function Hero(props: {
  item: DetailData;
  api: TvApi;
  buttons: HeroButton[];
  /** The movie, or every episode of the series, is watched. */
  watched: boolean;
  onWatched: () => void;
  favorite: boolean;
  onFavorite: () => void;
  /** Opens the full synopsis; the More button shows only while the synopsis is cut off. */
  onMore: () => void;
  /** The Trailer button (the title has one): plays it with sound. */
  onTrailer?: () => void;
  /** While a trailer plays: whether it has sound (the sound button), else null. */
  sound: boolean | null;
  onSound: () => void;
}): JSX.Element {
  const item = props.item;
  // The synopsis is clamped to a few lines: offer More when that cuts it off (measured after layout and fonts).
  let overview: HTMLParagraphElement | undefined;
  const [clamped, setClamped] = createSignal(false);
  const measure = () => {
    if (overview) setClamped(overview.scrollHeight > overview.clientHeight + 1);
  };
  onMount(() => {
    measure();
    void document.fonts?.ready.then(measure);
  });
  const isSeries = item.kind === "series";
  const logo = imageUrl(props.api, item.images.logo, 640);
  const title = displayTitle(item);
  const meta: string[] = [isSeries ? t("home.series") : t("home.movie")];
  if (item.year) meta.push(String(item.year));
  if (isSeries) {
    const count = item.seasonCount ?? item.seasons?.length ?? 0;
    if (count > 0) meta.push(t("detail.seasons", { count }));
  } else if (item.durationS) {
    meta.push(durationText(item.durationS));
  }
  // The progress of what the primary button resumes: the movie, or the series' next episode.
  const resume = () => {
    const p = isSeries ? props.item.nextEpisode?.progress : props.item.progress;
    return hasResume(p) ? p : undefined;
  };
  return (
    <div class="detail__hero" classList={{ "detail__hero--series": isSeries }}>
      {logo ? (
        <img class="detail__logo" src={logo} alt={title} decoding="async" />
      ) : (
        <h1 class="detail__title">{title}</h1>
      )}
      <Meta class="detail__meta" parts={meta} />
      <Show when={item.overview}>
        {(o) => (
          <p ref={overview} class="detail__overview">
            {o()}
          </p>
        )}
      </Show>
      <Show when={resume()}>{(p) => <ResumeProgress progress={p()} />}</Show>
      <div class="detail__buttons">
        <For each={props.buttons}>
          {(b, i) => (
            <Button
              id={i() === 0 ? PRIMARY : "hero/secondary"}
              index={i()}
              onOk={b.onOk}
            >
              <Show when={b.primary}>
                <svg class="detail__play" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
                </svg>
              </Show>
              {b.label}
            </Button>
          )}
        </For>
        <Show when={props.onTrailer}>
          {(onTrailer) => (
            <Button id={TRAILER} index={TRAILER_INDEX} onOk={() => onTrailer()()}>
              {t("detail.trailer")}
            </Button>
          )}
        </Show>
        <Show when={props.sound !== null}>
          <Button
            id={SOUND}
            index={SOUND_INDEX}
            icon
            label={t(props.sound ? "detail.soundOff" : "detail.soundOn")}
            onOk={props.onSound}
          >
            <svg
              class="detail__sound"
              width="32"
              height="32"
              viewBox="0 0 24 24"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
              <Show
                when={props.sound}
                fallback={<path d="M16 9.5l5 5M21 9.5l-5 5" />}
              >
                <path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
              </Show>
            </svg>
          </Button>
        </Show>
        <Button
          id={WATCHED}
          index={WATCHED_INDEX}
          icon
          label={t(props.watched ? "detail.markUnwatched" : "detail.markWatched")}
          onOk={props.onWatched}
        >
          <svg
            class="detail__check"
            classList={{ "detail__check--on": props.watched }}
            width="32"
            height="32"
            viewBox="0 0 24 24"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M8 12.5l2.8 2.8L16.5 9.5" />
          </svg>
        </Button>
        <Button
          id={FAVORITE}
          index={FAVORITE_INDEX}
          icon
          label={t(props.favorite ? "detail.favoriteRemove" : "detail.favoriteAdd")}
          onOk={props.onFavorite}
        >
          <svg
            class="detail__heart"
            classList={{ "detail__heart--on": props.favorite }}
            width="32"
            height="32"
            viewBox="0 0 24 24"
            stroke-width="2"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
          </svg>
        </Button>
        <Show when={clamped()}>
          <Button id={MORE} index={MORE_INDEX} onOk={props.onMore}>
            {t("detail.more")}
          </Button>
        </Show>
      </div>
    </div>
  );
}
