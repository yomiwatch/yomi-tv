import { createSignal, For, onCleanup, type JSX } from "solid-js";
import { t } from "../i18n";
import { captureKeys, onKeyUp } from "../platform";
import { Meta } from "./Meta";
import "./Button.css";
import "./ExitDialog.css";
import "./EpisodeMenu.css";

export interface EpisodeMenuProps {
  /** The series title and the episode code ("MobLand", "S1 · E5"), joined by Meta. */
  heading: string[];
  /** The episode's title. */
  title: string;
  episodeWatched: boolean;
  /** The season number; undefined: no season action. */
  season: number | undefined;
  seasonWatched: boolean;
  onEpisode: () => void;
  onSeason: () => void;
  onClose: () => void;
}

/**
 * The menu over the detail page that holding OK on an episode opens: mark the episode or its whole season
 * (not) watched. It takes all keys while open, like the exit question: Up/Down between the actions, OK runs
 * one, Back closes. OK counts only after the OK that opened it is released, so a held key repeating does
 * not pick the first action.
 */
export function EpisodeMenu(props: EpisodeMenuProps): JSX.Element {
  const [at, setAt] = createSignal(0);
  let armed = false;
  const actions = () => {
    const list = [
      {
        label: t(props.episodeWatched ? "detail.menu.episodeUnwatched" : "detail.menu.episodeWatched"),
        run: () => props.onEpisode(),
        icon: <path d="M8 12.5l2.8 2.8L16.5 9.5" />,
        frame: <circle cx="12" cy="12" r="9" />,
      },
    ];
    if (props.season !== undefined)
      list.push({
        label: t(props.seasonWatched ? "detail.menu.seasonUnwatched" : "detail.menu.seasonWatched", { n: props.season }),
        run: () => props.onSeason(),
        icon: <path d="M8 12.5l2.8 2.8L16.5 9.5" />,
        frame: <rect x="3" y="5" width="18" height="14" rx="2" />,
      });
    return list;
  };
  onCleanup(
    onKeyUp((k) => {
      if (k === "ok") armed = true;
    }),
  );
  onCleanup(
    captureKeys((k, e) => {
      if (k === "up") setAt((i) => Math.max(0, i - 1));
      else if (k === "down") setAt((i) => Math.min(actions().length - 1, i + 1));
      else if (k === "back") props.onClose();
      else if (k === "ok" && armed && !e.repeat) actions()[at()]?.run();
    }),
  );
  return (
    <div class="exit" role="dialog" aria-modal="true" aria-labelledby="epmenu-title">
      <div class="exit__panel epmenu__panel">
        <div class="epmenu__head">
          <Meta class="epmenu__heading" parts={props.heading} />
          <h2 id="epmenu-title" class="epmenu__title">
            {props.title}
          </h2>
        </div>
        <div class="epmenu__buttons">
          <For each={actions()}>
            {(a, i) => (
              <button
                type="button"
                tabIndex={-1}
                class="btn"
                classList={{ "btn--focused": at() === i() }}
                onClick={() => a.run()}
              >
                <svg class="epmenu__icon" width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
                  {a.frame}
                  {a.icon}
                </svg>
                {a.label}
              </button>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
