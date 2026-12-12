import { Show, type JSX } from "solid-js";
import type { Item } from "@yomiwatch/sdk/api/types";
import { t } from "../../i18n";
import { FocusNode, useFocused } from "../../nav/solid";
import "./player.css";

export const NEXT_ID = "player/next";

/** Autoplay: the Next episode button fills over this many seconds, then the next episode starts. */
export const AUTOPLAY_COUNTDOWN_S = 10;

/** The autoplay fill: progress 0…1 and whether it moves. A new object restarts the CSS animation there. */
export interface NextFill {
  progress: number;
  running: boolean;
}

export interface NextEpisodeProps {
  item: Item;
  stillUrl: string | null;
  /** A spoiler ("hide spoilers"): the still shows blurred. */
  spoiler?: boolean;
  /** The autoplay fill; null = no countdown (autoplay off, or not yet). */
  fill: NextFill | null;
  index: number;
  onPlay: () => void;
}

/** Bottom-right card: the next episode's still (blurred when a spoiler), its title and the "Next episode" button. */
export function NextEpisode(props: NextEpisodeProps): JSX.Element {
  const e = () => props.item;
  const title = () => e().title || t("player.episode", { n: e().episode ?? "" });
  const se = () => [e().season != null ? `S${e().season}` : "", e().episode != null ? `E${e().episode}` : ""].filter(Boolean).join(" · ");
  return (
    <div class="player__next" data-testid="player-next">
      <div class="player__nextStill" classList={{ "player__nextStill--spoiler": !!props.spoiler }}>
        <Show when={props.stillUrl}>{(url) => <img src={url()} alt="" />}</Show>
      </div>
      <Show when={se()}>
        <div class="player__nextSe">{se()}</div>
      </Show>
      <div class="player__nextTitle">{title()}</div>
      <FocusNode id={NEXT_ID} kind="leaf" index={props.index} onOk={() => props.onPlay()}>
        <NextButton onOk={props.onPlay} fill={props.fill} />
      </FocusNode>
    </div>
  );
}

/**
 * The button; with a fill, a white layer with dark text is revealed from the left by a CSS animation
 * (transforms only: smooth on old TVs, no per-frame JS). Keyed on the fill object: each run/pause
 * starts a fresh animation at -progress × duration, so it shows (or continues from) exactly that point.
 */
function NextButton(props: { onOk: () => void; fill: NextFill | null }): JSX.Element {
  const focused = useFocused(NEXT_ID);
  const label = () => t("player.next.button");
  // While the fill runs it is the focus indication; otherwise focus is the all-white button.
  const fillRuns = () => !!props.fill?.running;
  return (
    <button
      type="button"
      tabIndex={-1}
      class="player__nextButton"
      classList={{ "player__btn--focused": focused() && !fillRuns(), "player__nextButton--focusFill": focused() && fillRuns() }}
      onClick={() => props.onOk()}
    >
      {label()}
      <Show when={props.fill} keyed>
        {(f) => (
          <span
            class="player__nextFill"
            aria-hidden="true"
            style={{
              "animation-duration": `${AUTOPLAY_COUNTDOWN_S}s`,
              "animation-delay": `${-Math.min(1, Math.max(0, f.progress)) * AUTOPLAY_COUNTDOWN_S || 0}s`,
              "animation-play-state": f.running ? "running" : "paused",
            }}
          >
            <span class="player__nextFillText">{label()}</span>
          </span>
        )}
      </Show>
    </button>
  );
}
