import { createSignal, For, onCleanup, onMount, Show, type JSX } from "solid-js";
import { imageUrl } from "@yomiwatch/sdk/api/images";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Home as HomeData, Item } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { onKey } from "../platform";
import { useApp } from "../state/app";
import { Backdrop } from "../ui/Backdrop";
import { Button } from "../ui/Button";
import { Loading } from "../ui/Loading";
import { MenuRail } from "../ui/MenuRail";
import { Row } from "../ui/Row";
import { backdropPath, displayTitle, minutesLeft } from "@yomiwatch/sdk/api/items";
import { toBlock } from "./blockData";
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
const BG_DEBOUNCE_MS = 200;

type RowKind = "continue" | "recent";

interface RowSpec {
  id: string;
  kind: RowKind;
  title: string;
  items: Item[];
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

  app
    .cached("home", HOME_TTL_MS, () => {
      const tv = app.api();
      return tv ? tv.home() : Promise.reject(new Error("home: no api"));
    })
    .then(
      (d) => {
        if (alive) setData(d);
      },
      (e: unknown) => {
        // Home's own load: Back on the error must not land on a Home that fails again.
        if (alive) app.handleLoadError(e, () => app.replace({ name: "home" }));
      },
    );

  return (
    <div class="home-screen">
      <Show when={data()} fallback={<Loading />}>
        {(d) => <HomeView data={d()} api={app.api()!} setBack={(fn) => (onBack = fn)} />}
      </Show>
    </div>
  );
}

function HomeView(props: { data: HomeData; api: TvApi; setBack: (fn: () => void) => void }): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const api = props.api;
  const rows: RowSpec[] = [
    { id: "row-continue", kind: "continue" as const, title: t("home.continueWatching"), items: props.data.continueWatching },
    { id: "row-recent", kind: "recent" as const, title: t("home.recentlyAdded"), items: props.data.recentlyAdded },
  ].filter((r) => r.items.length > 0);
  const heroItem: Item | undefined = props.data.continueWatching[0] ?? props.data.recentlyAdded[0];
  const heroFromContinue = props.data.continueWatching.length > 0;

  // Focus to start on: a restored id only if it still points at something on this screen.
  const restored = app.restoreFocus();
  let startId = HERO_FOCUS;
  let startRow = -1;
  let startIndex = 0;
  if (restored === "hero/continue" || restored === "hero/info") startId = restored;
  rows.forEach((r, ri) => {
    const i = r.items.findIndex((it) => restored === `${r.id}/${it.id}`);
    if (i >= 0) {
      startId = restored!;
      startRow = ri;
      startIndex = i;
    }
  });

  const [step, setStep] = createSignal<"hero" | "rows">(startRow >= 0 ? "rows" : "hero");
  const [rowPos, setRowPos] = createSignal(Math.max(0, startRow));
  const entries = rows.map((_, ri) => createSignal(ri === startRow ? startIndex : 0));
  const [bgItem, setBgItem] = createSignal<Item | undefined>(startRow >= 0 ? rows[startRow].items[startIndex] : heroItem);

  const play = (item: Item, startSeconds: number) => app.go({ name: "player", itemId: item.id, startSeconds });
  const detail = (item: Item) => app.go({ name: "detail", itemId: item.id });

  function primary(): void {
    if (!heroItem) return;
    if (heroFromContinue) play(heroItem, heroItem.progress?.positionS ?? 0);
    else if (heroItem.kind === "series") detail(heroItem); // no episode to start: the detail page picks one
    else play(heroItem, 0);
  }

  function onRowOk(r: RowSpec, i: number): void {
    const item = r.items[i];
    if (!item) return;
    if (r.kind === "continue") play(item, item.progress?.positionS ?? 0);
    else detail(item);
  }

  // The step-2 background: immediate on entering step 2, debounced while moving inside it.
  let bgTimer: ReturnType<typeof setTimeout> | undefined;
  const cancelBg = () => {
    if (bgTimer !== undefined) clearTimeout(bgTimer);
    bgTimer = undefined;
  };
  onCleanup(cancelBg);
  function showBg(item: Item | undefined): void {
    cancelBg();
    if (step() !== "rows") {
      setBgItem(item);
      return;
    }
    bgTimer = setTimeout(() => {
      bgTimer = undefined;
      setBgItem(item);
    }, BG_DEBOUNCE_MS);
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

  const bgUrl = () => {
    const item = step() === "hero" ? heroItem : bgItem();
    return item ? imageUrl(api, backdropPath(item), 1920) : null;
  };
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
                <FocusNode id="hero" kind="row" index={0} onFocus={() => {
                    cancelBg();
                    setStep("hero");
                  }}
                >
                  <Hero item={hero()} api={api} fromContinue={heroFromContinue} onPrimary={primary} onInfo={() => detail(hero())} />
                </FocusNode>
                <div class="home__rows" style={{ transform: rowsTransform() }}>
                  <div class="home__rowlist">
                    <For each={rows}>
                      {(r, ri) => {
                        const blocks = r.items.map((it) => toBlock(it, r.kind, api));
                        const [entry, setEntry] = entries[ri()];
                        return (
                          <div
                            class="home__row"
                            style={{ opacity: step() === "hero" || rowPos() === ri() ? "1" : "0.4" }}
                          >
                            <Row
                              id={r.id}
                              title={r.title}
                              items={blocks}
                              index={1 + ri()}
                              entry={entry}
                              onOk={(i) => onRowOk(r, i)}
                              onFocusItem={(i) => {
                                setEntry(i);
                                setRowPos(ri());
                                showBg(r.items[i]);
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
  const label = props.fromContinue
    ? t("home.continueButton", { min: item.progress ? minutesLeft(item.progress) : 0 })
    : t("home.play");
  return (
    <div class="home__hero">
      {logo ? <img class="home__logo" src={logo} alt={title} decoding="async" /> : <h1 class="home__title">{title}</h1>}
      <div class="home__meta">
        <For each={meta}>
          {(part, i) => (
            <>
              <Show when={i() > 0}>
                <span>·</span>
              </Show>
              <span>{part}</span>
            </>
          )}
        </For>
      </div>
      <Show when={item.overview}>{(o) => <p class="home__overview">{o()}</p>}</Show>
      <div class="home__buttons">
        <Button id="hero/continue" index={0} variant="primary" ring={false} onOk={props.onPrimary}>
          <svg class="home__play" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 4.5v15l12-7.5z" fill="#0B0D10" />
          </svg>
          {label}
        </Button>
        <Button id="hero/info" index={1} variant="secondary" onOk={props.onInfo}>
          {t("home.moreInfo")}
        </Button>
      </div>
    </div>
  );
}
