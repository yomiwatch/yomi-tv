import { createSignal, For, onCleanup, onMount, Show, type JSX } from "solid-js";
import { imageUrl } from "@yomiwatch/sdk/api/images";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Home as HomeData, Item } from "@yomiwatch/sdk/api/types";
import { ApiError, isUnauthorized } from "@yomiwatch/sdk/api/errors";
import { serverHas } from "@yomiwatch/sdk/compat";
import { errorText, t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { onKey } from "../platform";
import { useApp } from "../state/app";
import { Backdrop } from "../ui/Backdrop";
import { Button } from "../ui/Button";
import { ContinueMenu } from "../ui/ContinueMenu";
import { Loading } from "../ui/Loading";
import { MenuRail } from "../ui/MenuRail";
import type { BlockData } from "../ui/Block";
import { Meta } from "../ui/Meta";
import { ResumeProgress } from "../ui/ResumeProgress";
import { Row, rowNear } from "../ui/Row";
import { createToast, Toast } from "../ui/Toast";
import { backdropPath, displayTitle, resumeAt } from "@yomiwatch/sdk/api/items";
import { collectionBlock, toBlock } from "./blockData";
import "./Home.css";

const HOME_TTL_MS = 60000;
const HERO_FOCUS = "hero/continue";
/** The only content leaf when the library is empty (keeps the menu closed on load). */
const EMPTY_FOCUS = "home/empty";
/** Rows column top in step 1 (a dimmed sliver under the hero) and step 2. */
const ROWS_TOP_HERO = 930;
const ROWS_TOP_LIST = 48;
/**
 * Vertical distance between row tops. Derived from src/ui/ui.css: `.row__title` height 36 + `.row` gap 20
 * + `.row__blocks` height 610 (Block: 540 image + 14 gap + two text lines), plus `.home__rowlist` gap 96.
 * Change it together with those heights.
 */
const ROW_PITCH = 762;
/** Step-2 background follows focus only after the moves settle: one 1920 image per pause, not per key repeat. */

interface RowSpec {
  id: string;
  title: string;
  blocks: BlockData[];
  onOk: (i: number) => void;
  /** Holding OK on block `i`; only Continue watching has it (remove from the row). */
  onLongOk?: (i: number) => void;
}

/** Home: loads `home()` through the cache, then a hero (step 1) over the rows (step 2). */
export function Home(): JSX.Element {
  const app = useApp();
  const [data, setData] = createSignal<HomeData | null>(null);
  let alive = true;
  onCleanup(() => (alive = false));

  // Back before the data is there: leave (the stack's bottom exits the app).
  let onBack: () => void = () => app.back();
  onCleanup(
    onKey((k) => {
      if (k === "back") onBack();
    }),
  );

  const load = () =>
    app.cached("home", HOME_TTL_MS, () => {
      const tv = app.api();
      return tv ? tv.home() : Promise.reject(new Error("home: no api"));
    });
  load().then(
    (d) => {
      if (alive) setData(d);
    },
    (e: unknown) => {
      // Home's own load: Back on the error must not land on a Home that fails again.
      if (alive) app.handleLoadError(e, () => app.replace({ name: "home" }));
    },
  );

  // After a change to the rows (a title removed from Continue watching): load again and draw Home anew,
  // focused on the first of `focus` that is still there.
  let focusNext: string[] | undefined;
  async function reload(focus: string[]): Promise<void> {
    app.invalidate("home");
    const d = await load();
    if (!alive) return;
    focusNext = focus;
    setData(d);
  }

  return (
    <div class="home-screen">
      <Show when={data()} keyed fallback={<Loading />}>
        {(d) => <HomeView data={d} api={app.api()!} focus={focusNext} reload={reload} setBack={(fn) => (onBack = fn)} />}
      </Show>
    </div>
  );
}

function HomeView(props: {
  data: HomeData;
  api: TvApi;
  /** Leaf ids to start on, the first one present wins (after a reload); else the restored focus. */
  focus?: string[];
  reload: (focus: string[]) => Promise<void>;
  setBack: (fn: () => void) => void;
}): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const api = props.api;
  let alive = true;
  onCleanup(() => (alive = false));
  const toast = createToast();
  // Holding OK on a Continue watching block: the menu to remove it (a server that can).
  const removable = serverHas(app.server(), "continueRemove");
  const [menu, setMenu] = createSignal<{ item: Item; i: number } | null>(null);
  const play = (item: Item, startSeconds: number) => app.go({ name: "player", itemId: item.id, startSeconds });
  const detail = (item: Item) => app.go({ name: "detail", itemId: item.id });
  const itemRow = (id: string, title: string, items: Item[] | undefined, kind: "continue" | "new" | "plain"): RowSpec => ({
    id,
    title,
    blocks: (items ?? []).map((it) => toBlock(it, kind, api)),
    onOk: (i) => {
      const it = items?.[i];
      if (!it) return;
      if (kind === "continue") play(it, it.progress?.positionS ?? 0);
      else detail(it);
    },
    onLongOk:
      kind === "continue" && removable
        ? (i) => {
            const it = items?.[i];
            if (it) setMenu({ item: it, i });
          }
        : undefined,
  });
  const cards = props.data.collections ?? [];
  const rows: RowSpec[] = [
    itemRow("row-continue", t("home.continueWatching"), props.data.continueWatching, "continue"),
    itemRow("row-new", t("home.newEpisodes"), props.data.newEpisodes, "new"),
    {
      id: "row-collections",
      title: t("home.collections"),
      blocks: cards.map((c) => collectionBlock(c, api)),
      onOk: (i: number) => {
        const c = cards[i];
        if (c) app.go({ name: "collection", id: c.id });
      },
    },
    itemRow("row-favorites", t("home.favorites"), props.data.favorites, "plain"),
    itemRow("row-discover", t("home.discover"), props.data.discover, "plain"),
    itemRow("row-recent", t("home.recentlyAdded"), props.data.recentlyAdded, "plain"),
  ].filter((r) => r.blocks.length > 0);
  const heroItem: Item | undefined = props.data.continueWatching[0] ?? props.data.newEpisodes?.[0] ?? props.data.recentlyAdded[0];
  const heroFromContinue = props.data.continueWatching.length > 0;

  // Focus to start on: a restored id (or after a reload the first wanted one) only if it still points at
  // something on this screen.
  const wanted = props.focus ?? [app.restoreFocus()];
  let startId = HERO_FOCUS;
  let startRow = -1;
  let startIndex = 0;
  for (const id of wanted) {
    if (id === "hero/continue" || id === "hero/info") {
      startId = id;
      break;
    }
    const ri = rows.findIndex((r) => r.blocks.some((b) => id === `${r.id}/${b.key}`));
    if (ri >= 0) {
      startId = id!;
      startRow = ri;
      startIndex = rows[ri].blocks.findIndex((b) => id === `${rows[ri].id}/${b.key}`);
      break;
    }
  }

  /**
   * Where focus goes once block `i` of row `ri` is gone: the next block, else the previous one, else the first
   * block of a later row, else of an earlier one (else the hero).
   */
  function around(ri: number, i: number): string[] {
    const at = (r: RowSpec | undefined, j: number) => (r?.blocks[j] ? `${r.id}/${r.blocks[j].key}` : null);
    const ids = [at(rows[ri], i + 1), at(rows[ri], i - 1)];
    for (let k = ri + 1; k < rows.length; k++) ids.push(at(rows[k], 0));
    for (let k = ri - 1; k >= 0; k--) ids.push(at(rows[k], 0));
    return ids.filter((id): id is string => id !== null);
  }

  let removing = false;
  async function remove(item: Item, i: number): Promise<void> {
    setMenu(null);
    if (removing) return;
    removing = true;
    try {
      await api.removeFromContinue(item.id);
      await props.reload(around(rows.findIndex((r) => r.id === "row-continue"), i));
    } catch (e) {
      if (!alive) return;
      if (isUnauthorized(e)) app.handleError(e, () => app.replace({ name: "home" }));
      else toast.show([e instanceof ApiError ? errorText(e.code) : t("errors.network")]);
    } finally {
      removing = false;
    }
  }

  const [step, setStep] = createSignal<"hero" | "rows">(startRow >= 0 ? "rows" : "hero");
  const [rowPos, setRowPos] = createSignal(Math.max(0, startRow));
  const entries = rows.map((_, ri) => createSignal(ri === startRow ? startIndex : 0));

  function primary(): void {
    if (!heroItem) return;
    if (heroFromContinue) play(heroItem, heroItem.progress?.positionS ?? 0);
    else if (heroItem.kind === "series") detail(heroItem); // no episode to start: the detail page picks one
    else play(heroItem, 0);
  }

  props.setBack(() => {
    const cur = tree.current();
    if (cur !== null && cur.startsWith("menu")) {
      tree.focus("main"); // close the menu: back to where the content had focus
    } else if (heroItem && step() === "rows") {
      tree.focus(HERO_FOCUS);
    } else {
      app.back();
    }
  });

  onMount(() => {
    // Always focus the content: with nothing focused, auto-focus would land on (and open) the menu.
    tree.focus(heroItem ? startId : EMPTY_FOCUS);
  });

  // Only the hero has a backdrop; the rows (step 2) sit on plain black.
  const bgUrl = () => (step() === "hero" && heroItem ? imageUrl(api, backdropPath(heroItem), 1920) : null);
  const rowsTransform = () =>
    step() === "hero" ? `translateY(${ROWS_TOP_HERO}px)` : `translateY(${ROWS_TOP_LIST - rowPos() * ROW_PITCH}px)`;

  const profile = app.profile();

  return (
    <div class="home" classList={{ "home--rows": step() === "rows" }}>
      <FocusNode id="home" kind="row" index={0}>
        <Show
          when={heroItem}
          fallback={
            <FocusNode id="main" kind="column" index={1}>
              <FocusNode id={EMPTY_FOCUS} kind="leaf" index={0}>
                <p class="home__empty">{t("home.empty")}</p>
              </FocusNode>
            </FocusNode>
          }
        >
          {(hero) => (
            <>
              <Backdrop src={bgUrl()} class="home__bg" />
              <div class="home__shade-left" />
              <div class="home__shade-bottom" />
              <div class="home__dim" />
              <FocusNode id="main" kind="column" index={1}>
                <FocusNode id="hero" kind="row" index={0} onFocus={() => setStep("hero")}>
                  <Hero item={hero()} api={api} fromContinue={heroFromContinue} onPrimary={primary} onInfo={() => detail(hero())} />
                </FocusNode>
                <div class="home__rows" style={{ transform: rowsTransform() }}>
                  <div class="home__rowlist">
                    <For each={rows}>
                      {(r, ri) => {
                        const [entry, setEntry] = entries[ri()];
                        return (
                          <div
                            class="home__row"
                            style={{ opacity: step() === "hero" || rowPos() === ri() ? "1" : "0.4" }}
                          >
                            <Row
                              id={r.id}
                              title={r.title}
                              items={r.blocks}
                              rendered={rowNear(ri(), rowPos())}
                              index={1 + ri()}
                              entry={entry}
                              onOk={r.onOk}
                              onLongOk={r.onLongOk}
                              onFocusItem={(i) => {
                                setEntry(i);
                                setRowPos(ri());
                                setStep("rows");
                              }}
                            />
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </div>
              </FocusNode>
            </>
          )}
        </Show>
        {/* Last in the DOM and lifted: the rail and its dim cover the rows and the hero. */}
        <div class="home__menu">
          <MenuRail
            active="home"
            profileName={profile?.name}
            profileColor={profile ? `var(--profile-${profile.color})` : undefined}
            onProfile={app.locked() ? undefined : () => app.go({ name: "profiles" })}
            onSelect={(section) => {
              if (section === "home") tree.focus(heroItem ? HERO_FOCUS : EMPTY_FOCUS);
              else app.openSection(section);
            }}
          />
        </div>
      </FocusNode>
      <Toast lines={toast.lines()} />
      <Show when={menu()}>
        {(m) => {
          const it = m().item;
          const heading =
            it.kind === "episode" && it.season !== undefined && it.episode !== undefined
              ? [displayTitle(it), t("home.episodeCode", { season: it.season, episode: it.episode })]
              : [displayTitle(it)];
          return <ContinueMenu heading={heading} onRemove={() => void remove(it, m().i)} onClose={() => setMenu(null)} />;
        }}
      </Show>
    </div>
  );
}

function Hero(props: { item: Item; api: TvApi; fromContinue: boolean; onPrimary: () => void; onInfo: () => void }): JSX.Element {
  const item = props.item;
  const logo = imageUrl(props.api, item.images.logo, 640);
  const title = displayTitle(item);
  const meta: string[] = [item.kind === "movie" ? t("home.movie") : t("home.series")];
  if (item.year) meta.push(String(item.year));
  if (item.kind === "episode" && item.season !== undefined && item.episode !== undefined) {
    meta.push(t("home.seasonEpisode", { season: item.season, episode: item.episode }));
  }
  const resume = props.fromContinue && resumeAt(item.progress) > 0 ? item.progress : undefined;
  const label = resume ? t("home.continueButton") : t("home.play");
  return (
    <div class="home__hero" classList={{ "home__hero--resume": !!resume }}>
      {logo ? <img class="home__logo" src={logo} alt={title} decoding="async" /> : <h1 class="home__title">{title}</h1>}
      <Meta class="home__meta" parts={meta} />
      <Show when={item.overview}>{(o) => <p class="home__overview">{o()}</p>}</Show>
      <Show when={resume}>{(p) => <ResumeProgress progress={p()} />}</Show>
      <div class="home__buttons">
        <Button id="hero/continue" index={0} onOk={props.onPrimary}>
          <svg class="home__play" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
          </svg>
          {label}
        </Button>
        <Button id="hero/info" index={1} onOk={props.onInfo}>
          {t("home.moreInfo")}
        </Button>
      </div>
    </div>
  );
}
