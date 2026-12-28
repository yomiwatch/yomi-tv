// A collection (movies of one TMDB collection) as a poster grid under its name and overview, with the menu
// rail (Home active: a collection is opened from Home). Back closes the menu, else returns to where it was opened from.
import { createSignal, onCleanup, Show, untrack, type JSX } from "solid-js";
import { ApiError } from "@yomiwatch/sdk/api/errors";
import { imageUrl } from "@yomiwatch/sdk/api/images";
import type { Collection as CollectionData } from "@yomiwatch/sdk/api/types";
import { t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { onKey } from "../platform";
import { useApp } from "../state/app";
import { Backdrop } from "../ui/Backdrop";
import { gridOffset } from "../ui/gridLayout";
import { Loading } from "../ui/Loading";
import { MenuRail } from "../ui/MenuRail";
import { PosterGrid } from "../ui/PosterGrid";
import { posterData } from "./posterData";
import "./Collection.css";

const COLUMNS = 6;
/** Grid top and focused-row top on screen. */
const GRID_TOP = 360;
const FOCUS_TOP = 56;
const NOT_FOUND = new Set(["item_not_found", "not_found"]);

export function Collection(props: { id: number }): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const api = app.api()!;
  const profile = app.profile();
  const [data, setData] = createSignal<CollectionData | null>(null);
  const [missing, setMissing] = createSignal(false);
  const [index, setIndex] = createSignal(0);
  const restored = app.restoreFocus();
  const restoredIndex = restored?.startsWith("grid/") ? Number(restored.slice(5)) : NaN;

  onCleanup(
    onKey((k) => {
      if (k !== "back") return;
      const c = data();
      // Back in the menu closes it (back onto the poster), unless there is no poster to go back to.
      if (tree.current()?.startsWith("menu") && c && c.items.length > 0) tree.focus(`grid/${index()}`);
      else app.back();
    }),
  );

  const ctl = new AbortController();
  onCleanup(() => ctl.abort());
  api.collection(props.id, ctl.signal).then(
    (c) => {
      if (ctl.signal.aborted) return;
      const start = Number.isInteger(restoredIndex) ? Math.min(Math.max(0, restoredIndex), c.items.length - 1) : 0;
      setIndex(Math.max(0, start));
      setData(c);
      queueMicrotask(() => {
        if (!ctl.signal.aborted && c.items.length > 0) tree.focus(`grid/${untrack(index)}`);
      });
    },
    (e: unknown) => {
      if (ctl.signal.aborted) return;
      if (e instanceof ApiError && NOT_FOUND.has(e.code)) setMissing(true);
      else app.handleLoadError(e, () => app.replace({ name: "collection", id: props.id }), ctl.signal);
    },
  );

  return (
    <div class="collection">
      {/* entry 1: with nothing focused yet, auto-focus lands in the content, not on (and opening) the menu */}
      <FocusNode id="screen" kind="row" index={0} entry={() => 1}>
        <Show when={missing()}>
          <p class="collection__missing">{t("collection.unavailable")}</p>
        </Show>
        <Show when={!missing() && !data()}>
          <Loading />
        </Show>
        <Show when={data()}>
          {(c) => (
            <>
              <Show when={c().images.backdrop}>
                {(path) => <Backdrop src={imageUrl(api, path(), 1920)} class="collection__bg" />}
              </Show>
              <div class="collection__shade" />
              <div class="collection__clip">
                <div class="collection__track" style={{ transform: `translateY(${gridOffset(Math.floor(index() / COLUMNS), GRID_TOP, FOCUS_TOP)}px)` }}>
                  <div class="collection__head">
                    <h1 class="collection__name">{c().name}</h1>
                    <Show when={c().overview}>
                      <p class="collection__overview">{c().overview}</p>
                    </Show>
                  </div>
                  <div class="collection__grid">
                    <FocusNode id="main" kind="column" index={1}>
                      <PosterGrid
                        id="grid"
                        index={0}
                        columns={COLUMNS}
                        total={c().items.length}
                        data={(i) => {
                          const it = c().items[i];
                          return it ? posterData(it, api, false) : undefined;
                        }}
                        startIndex={untrack(index)}
                        onFocusIndex={setIndex}
                        onOk={(i) => {
                          const it = c().items[i];
                          if (it) app.go({ name: "detail", itemId: it.id });
                        }}
                      />
                    </FocusNode>
                  </div>
                </div>
              </div>
            </>
          )}
        </Show>
        {/* Last in the DOM and lifted: the rail and its dim cover the content. */}
        <div class="collection__menu">
          <MenuRail
            active="home"
            profileName={profile?.name}
            profileColor={profile ? `var(--profile-${profile.color})` : undefined}
            onProfile={app.locked() ? undefined : () => app.go({ name: "profiles" })}
            onSelect={(section) => app.openSection(section)}
          />
        </div>
      </FocusNode>
    </div>
  );
}
