import { For, Show, type JSX } from "solid-js";
import type { AudioTrack, SubtitleTrack } from "@yomiwatch/sdk/api/types";
import { t } from "../../i18n";
import { FocusNode, useFocused } from "../../nav/solid";
import { audioDetail, languageName, subtitleDetail } from "./format";
import { Badge } from "../../ui/Badge";
import { Meta } from "../../ui/Meta";
import "./player.css";

export const AUDIO_PANEL = "player/audioPanel";
export const audioOptionId = (index: number) => `${AUDIO_PANEL}/a${index}`;
export const AUDIO_PANEL_RESET = `${AUDIO_PANEL}/reset`;
export const subtitleOptionId = (index: number | null) => (index === null ? `${AUDIO_PANEL}/off` : `${AUDIO_PANEL}/s${index}`);

/** Focus index offset of the subtitle options, after every audio option. */
const SUBS = 10_000;
/** Focus index of the reset option, after everything else. */
const RESET = 2 * SUBS;

export interface AudioPanelProps {
  audio: AudioTrack[];
  subtitles: SubtitleTrack[];
  /** The chosen tracks; null subtitle = off; null audio = none known yet. */
  audioIndex: number | null;
  subtitleIndex: number | null;
  onAudio: (index: number) => void;
  onSubtitle: (index: number | null) => void;
  /** Present when the title has its own choice: go back to the profile's tracks. */
  onReset?: () => void;
}

/** Right panel: AUDIO and SUBTITLES lists, one focus column. Choosing keeps the panel open. */
export function AudioPanel(props: AudioPanelProps): JSX.Element {
  return (
    <aside class="player__panel" data-testid="player-audio-panel">
      <h2 class="player__panelTitle">{t("player.audioSubtitles")}</h2>
      <FocusNode id={AUDIO_PANEL} kind="column" index={0}>
        <div class="player__options">
          <section class="player__section">
            <div class="player__sectionTitle">{t("player.audio")}</div>
            <For each={props.audio}>
              {(a, i) => (
                <Option
                  id={audioOptionId(a.index)}
                  index={i()}
                  label={languageName(a.language)}
                  detail={<Meta lead="none" parts={audioDetail(a)} />}
                  chosen={props.audioIndex === a.index}
                  onOk={() => props.onAudio(a.index)}
                />
              )}
            </For>
          </section>
          <section class="player__section">
            <div class="player__sectionTitle">{t("player.subtitles")}</div>
            <Option
              id={subtitleOptionId(null)}
              index={SUBS}
              label={t("player.subtitlesOff")}
              chosen={props.subtitleIndex === null}
              onOk={() => props.onSubtitle(null)}
            />
            <For each={props.subtitles}>
              {(s, i) => (
                <Option
                  id={subtitleOptionId(s.index)}
                  index={SUBS + 1 + i()}
                  label={languageName(s.language)}
                  detail={subtitleLine(s)}
                  chosen={props.subtitleIndex === s.index}
                  onOk={() => props.onSubtitle(s.index)}
                />
              )}
            </For>
          </section>
          <Show when={props.onReset}>
            {(reset) => (
              <section class="player__section">
                <Option id={AUDIO_PANEL_RESET} index={RESET} label={t("player.tracksProfileDefault")} chosen={false} onOk={() => reset()()} />
              </section>
            )}
          </Show>
        </div>
      </FocusNode>
    </aside>
  );
}

/** A subtitle track's second line: a "Forced" flag as a Badge, else the note or title; undefined for none. */
function subtitleLine(s: SubtitleTrack): JSX.Element | undefined {
  const d = subtitleDetail(s);
  if (d.forced) return <Badge>{d.text}</Badge>;
  return d.text || undefined;
}

function Option(props: { id: string; index: number; label: string; detail?: JSX.Element; chosen: boolean; onOk: () => void }): JSX.Element {
  let el: HTMLDivElement | undefined;
  return (
    <FocusNode
      id={props.id}
      kind="leaf"
      index={props.index}
      onOk={() => props.onOk()}
      // a long subtitle list scrolls inside the panel (not animated)
      onFocus={() => el?.scrollIntoView?.({ block: "nearest" })}
    >
      <OptionView {...props} ref={(e) => (el = e)} />
    </FocusNode>
  );
}

function OptionView(props: { id: string; label: string; detail?: JSX.Element; chosen: boolean; onOk: () => void; ref: (e: HTMLDivElement) => void }): JSX.Element {
  const focused = useFocused(props.id);
  return (
    <div ref={props.ref} class="player__option" classList={{ "player__option--focused": focused() }} onClick={() => props.onOk()}>
      <div class="player__check">
        <Show when={props.chosen}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true" data-testid="chosen">
            <path d="M5 12l5 5 9-10" />
          </svg>
        </Show>
      </div>
      <div class="player__optionText">
        <span class="player__optionLabel">{props.label}</span>
        <Show when={props.detail}>
          <span class="player__optionDetail">{props.detail}</span>
        </Show>
      </div>
    </div>
  );
}
