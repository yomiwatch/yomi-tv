// Shared layout of the poster-grid overviews (Movies, Series, Favorites): heading and count, filter pills,
// the clipped grid and the menu rail. Heading, pills and grid move up together in one transform.
import { Index, onCleanup, Show, type JSX } from "solid-js";
import { FocusNode, useFocused, useFocusTree } from "../nav/solid";
import { onKey } from "../platform";
import { useApp, type Section } from "../state/app";
import { gridOffset } from "../ui/gridLayout";
import { MenuRail } from "../ui/MenuRail";
import "./GridScreen.css";

export interface Pill {
  id: string;
  label: string;
  active: boolean;
  onOk: () => void;
}

export interface GridScreenProps {
  section: Section;
  heading: string;
  count: string;
  pills: Pill[];
  /** A PosterGrid with `index={1}` (it sits under `main`, after the pills). */
  grid: JSX.Element;
  /** Row of the focused poster: the content moves up so it sits at y 56. */
  focusRow: () => number;
  /** Shown in place of the grid when set (an empty list). */
  empty?: JSX.Element;
}

/** Grid top and focused-row top on screen (canvas: Overzicht). */
const GRID_TOP = 250;
const FOCUS_TOP = 56;

function PillView(props: { pill: Pill }): JSX.Element {
  const leafId = `pills/${props.pill.id}`;
  const focused = useFocused(leafId);
  return (
    <button
      type="button"
      tabIndex={-1}
      class="grid-screen__pill"
      data-pill={props.pill.id}
      classList={{ "grid-screen__pill--active": props.pill.active, "grid-screen__pill--focused": focused() }}
      onClick={() => props.pill.onOk()}
    >
      {props.pill.label}
    </button>
  );
}

/** Focus tree: row [`menu`, `main` column [`pills` row, `grid`]]. Back closes the menu, else goes back. */
export function GridScreen(props: GridScreenProps): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const profile = app.profile();

  onCleanup(
    onKey((k) => {
      if (k !== "back") return;
      if (tree.current()?.startsWith("menu")) tree.focus("main");
      else app.back();
    }),
  );

  return (
    <div class="grid-screen">
      {/* entry 1: with nothing focused yet, auto-focus lands in the content, not on (and opening) the menu */}
      <FocusNode id="screen" kind="row" index={0} entry={() => 1}>
        <FocusNode id="main" kind="column" index={1}>
          <div class="grid-screen__clip">
            <div class="grid-screen__track" style={{ transform: `translateY(${gridOffset(props.focusRow(), GRID_TOP, FOCUS_TOP)}px)` }}>
              <div class="grid-screen__head">
                <h1 class="grid-screen__heading">{props.heading}</h1>
                <span class="grid-screen__count">{props.count}</span>
              </div>
              <FocusNode id="pills" kind="row" index={0}>
                <div class="grid-screen__pills">
                  {/* Index, not For: the pill objects are rebuilt when a label changes; the leaves must stay mounted */}
                  <Index each={props.pills}>
                    {(pill, i) => (
                      <FocusNode id={`pills/${pill().id}`} kind="leaf" index={i} onOk={() => pill().onOk()}>
                        <PillView pill={pill()} />
                      </FocusNode>
                    )}
                  </Index>
                </div>
              </FocusNode>
              <div class="grid-screen__grid">{props.grid}</div>
              <Show when={props.empty}>{(text) => <p class="grid-screen__empty">{text()}</p>}</Show>
            </div>
          </div>
        </FocusNode>
        {/* Last in the DOM and lifted: the rail and its dim cover the content. */}
        <div class="grid-screen__menu">
          <MenuRail
            active={props.section}
            profileName={profile?.name}
            profileColor={profile ? `var(--profile-${profile.color})` : undefined}
            onProfile={app.locked() ? undefined : () => app.go({ name: "profiles" })}
            onSelect={(s) => {
              if (s === props.section) tree.focus("main");
              else app.openSection(s);
            }}
          />
        </div>
      </FocusNode>
    </div>
  );
}
