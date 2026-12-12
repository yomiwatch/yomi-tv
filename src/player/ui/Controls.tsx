import { Show, type JSX } from "solid-js";
import { t } from "../../i18n";
import { FocusNode, useFocused } from "../../nav/solid";
import { formatTime } from "@yomiwatch/sdk/player/format";
import { Meta } from "../../ui/Meta";
import "./player.css";

/** Width of the timeline track: the screen minus the 96 px side margins. */
const TRACK_PX = 1920 - 2 * 96;

export interface ControlsProps {
  visible: boolean;
  /** The title as Meta parts: a movie's title, or the series, the code (`S1 · E3`) and the episode title. */
  title: string[];
  logoUrl: string | null;
  /** Shown position in title seconds (the seek preview while seeking). */
  position: number;
  /** Title seconds buffered up to. */
  buffered: number;
  duration: number;
  playing: boolean;
  onPlayPause: () => void;
  onTimelineOk: () => void;
  onAudio: () => void;
  onSettings: () => void;
}

const frac = (v: number, d: number) => (d > 0 ? Math.min(1, Math.max(0, v / d)) : 0);

/**
 * The overlay: top bar (back circle, title), logo, timeline and the button row.
 * Focus: a column [timeline, row [play/pause, Audio & subtitles, Settings]].
 * Hidden = opacity 0; the focus nodes stay so focus is kept.
 */
export function Controls(props: ControlsProps): JSX.Element {
  return (
    <div class="player__chrome" classList={{ "player__chrome--hidden": !props.visible }} data-testid="player-controls">
      <div class="player__shade player__shade--top" />
      <div class="player__shade player__shade--bottom" />
      <div class="player__top">
        <div class="player__backCircle" aria-label={t("player.back")}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </div>
        <Meta class="player__title" parts={props.title} />
      </div>

      <FocusNode id="player/controls" kind="column" index={0}>
        <div class="player__bottom">
          <Show when={props.logoUrl} fallback={<Meta class="player__logoText" parts={props.title} />}>
            {(url) => <img class="player__logo" src={url()} alt={props.title.join(", ")} />}
          </Show>
          <FocusNode id="player/timeline" kind="leaf" index={0} onOk={() => props.onTimelineOk()}>
            <Timeline position={props.position} buffered={props.buffered} duration={props.duration} />
          </FocusNode>
          <FocusNode id="player/buttons" kind="row" index={1}>
            <div class="player__buttons">
              <FocusNode id="player/playPause" kind="leaf" index={0} onOk={() => props.onPlayPause()}>
                <PlayPause playing={props.playing} onOk={props.onPlayPause} />
              </FocusNode>
              <div class="player__side">
                <FocusNode id="player/audio" kind="leaf" index={1} onOk={() => props.onAudio()}>
                  <ControlButton id="player/audio" label={t("player.audioSubtitles")} onOk={props.onAudio}>
                    <rect x="3" y="5" width="18" height="14" rx="2" />
                    <path d="M7 15h4M13 15h4M7 11h10" />
                  </ControlButton>
                </FocusNode>
                <FocusNode id="player/settings" kind="leaf" index={2} onOk={() => props.onSettings()}>
                  <ControlButton id="player/settings" label={t("player.settings")} onOk={props.onSettings}>
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
                  </ControlButton>
                </FocusNode>
              </div>
            </div>
          </FocusNode>
        </div>
      </FocusNode>
    </div>
  );
}

function Timeline(props: { position: number; buffered: number; duration: number }): JSX.Element {
  const focused = useFocused("player/timeline");
  const played = () => frac(props.position, props.duration);
  const buffered = () => Math.max(played(), frac(props.buffered, props.duration));
  return (
    <div class="player__timeline" classList={{ "player__timeline--focused": focused() }}>
      <div class="player__track">
        <div class="player__bar player__bar--buffered" style={{ transform: `scaleX(${buffered()})` }} />
        <div class="player__bar player__bar--played" style={{ transform: `scaleX(${played()})` }} />
        <div class="player__knobAt" style={{ transform: `translateX(${played() * TRACK_PX}px)` }}>
          <div class="player__knob" />
        </div>
      </div>
      <div class="player__times">
        <span>{formatTime(props.position)}</span>
        <span class="player__remaining">{t("player.remaining", { time: formatTime(props.duration - props.position) })}</span>
      </div>
    </div>
  );
}

function PlayPause(props: { playing: boolean; onOk: () => void }): JSX.Element {
  const focused = useFocused("player/playPause");
  return (
    <button
      type="button"
      tabIndex={-1}
      class="player__playPause"
      classList={{ "player__btn--focused": focused() }}
      aria-label={props.playing ? t("player.pause") : t("player.play")}
      onClick={() => props.onOk()}
    >
      <Show
        when={props.playing}
        fallback={
          <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5v14l11-7z" fill="currentColor" />
          </svg>
        }
      >
        <svg width="36" height="36" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" />
          <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" />
        </svg>
      </Show>
    </button>
  );
}

function ControlButton(props: { id: string; label: string; onOk: () => void; children: JSX.Element }): JSX.Element {
  const focused = useFocused(props.id);
  return (
    <button
      type="button"
      tabIndex={-1}
      class="player__button"
      classList={{ "player__btn--focused": focused() }}
      onClick={() => props.onOk()}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
        {props.children}
      </svg>
      {props.label}
    </button>
  );
}
