import { Show, type JSX } from "solid-js";
import type { Item } from "@yomiwatch/sdk/api/types";
import { t } from "../../i18n";
import { FocusNode, useFocused } from "../../nav/solid";
import "./player.css";

export const NEXT_ID = "player/next";

export interface NextEpisodeProps {
  item: Item;
  stillUrl: string | null;
  /** A spoiler ("hide spoilers"): the still shows blurred. */
  spoiler?: boolean;
  /** Seconds left before autoplay; null = no countdown (autoplay off). */
  countdown: number | null;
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
        <NextButton onOk={props.onPlay} />
      </FocusNode>
      <Show when={props.countdown !== null}>
        <div class="player__nextCountdown">{t("player.next.countdown", { n: props.countdown ?? 0 })}</div>
      </Show>
    </div>
  );
}

function NextButton(props: { onOk: () => void }): JSX.Element {
  const focused = useFocused(NEXT_ID);
  return (
    <button type="button" tabIndex={-1} class="player__nextButton" classList={{ "player__btn--focused": focused() }} onClick={() => props.onOk()}>
      {t("player.next.button")}
    </button>
  );
}
