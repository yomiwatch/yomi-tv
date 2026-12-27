import { Show, type JSX } from "solid-js";
import type { Decision } from "@yomiwatch/sdk/api/types";
import { cycle, SPEEDS, SUBTITLE_BACKGROUNDS, SUBTITLE_SIZES, type SubtitleBackground, type SubtitleSize } from "@yomiwatch/sdk/player/settings";
import { fmt, t } from "../../i18n";
import { FocusNode, useFocused } from "../../nav/solid";
import { Meta } from "../../ui/Meta";
import "./player.css";

export const SETTINGS_PANEL = "player/settingsPanel";

export interface SettingsPanelProps {
  decision: Decision | null;
  subtitleSize: SubtitleSize;
  subtitleBackground: SubtitleBackground;
  speed: number;
  autoplay: boolean;
  /** Play trailers automatically on a title page. */
  trailerAutoplay: boolean;
  onSubtitleSize: (s: SubtitleSize) => void;
  onSubtitleBackground: (b: SubtitleBackground) => void;
  onSpeed: (r: number) => void;
  onAutoplay: (on: boolean) => void;
  onTrailerAutoplay: (on: boolean) => void;
}

/** Right panel: Quality (read-only, not focusable), Subtitle size, Subtitle background, Playback speed, Autoplay, Play trailers automatically; OK steps a value. Then PLAYBACK INFO. */
export function SettingsPanel(props: SettingsPanelProps): JSX.Element {
  const info = () => (props.decision ? fmt.playbackInfo(props.decision) : null);
  return (
    <aside class="player__panel" data-testid="player-settings-panel">
      <h2 class="player__panelTitle">{t("player.settings")}</h2>
      <FocusNode id={SETTINGS_PANEL} kind="column" index={0}>
        <div class="player__section">
          {/* read-only: shown, not focusable; says so when the server matched the stream to the connection */}
          <div class="player__setting">
            <span class="player__settingLabel">{t("player.quality")}</span>
            <span class="player__settingValue">{props.decision?.quality ? t("player.quality.limited", { height: props.decision.quality.height }) : t("player.quality.original")}</span>
          </div>
          <Row
            id="player/settings/subtitleSize"
            index={1}
            label={t("player.subtitleSize")}
            value={t(`player.subtitleSize.${props.subtitleSize}`)}
            onOk={() => props.onSubtitleSize(cycle(SUBTITLE_SIZES, props.subtitleSize))}
          />
          <Row
            id="player/settings/subtitleBackground"
            index={2}
            label={t("player.subtitleBackground")}
            value={t(`player.subtitleBackground.${props.subtitleBackground}`)}
            onOk={() => props.onSubtitleBackground(cycle(SUBTITLE_BACKGROUNDS, props.subtitleBackground))}
          />
          <Row
            id="player/settings/speed"
            index={3}
            label={t("player.speed")}
            value={fmt.speedLabel(props.speed)}
            onOk={() => props.onSpeed(cycle(SPEEDS, props.speed))}
          />
          <Row id="player/settings/autoplay" index={4} label={t("player.autoplay")} switchOn={props.autoplay} onOk={() => props.onAutoplay(!props.autoplay)} />
          <Row
            id="player/settings/trailerAutoplay"
            index={5}
            label={t("player.trailerAutoplay")}
            switchOn={props.trailerAutoplay}
            onOk={() => props.onTrailerAutoplay(!props.trailerAutoplay)}
          />
        </div>
      </FocusNode>
      <Show when={info()}>
        {(i) => (
          <div class="player__info">
            <div class="player__sectionTitle player__sectionTitle--tight">{t("player.info.title")}</div>
            <div class="player__infoGrid">
              <span class="player__infoKey">{t("player.info.method")}</span>
              <span>{i().method}</span>
              <span class="player__infoKey">{t("player.info.video")}</span>
              <Meta parts={i().video} />
              <span class="player__infoKey">{t("player.info.audio")}</span>
              <Meta parts={i().audio} />
              <span class="player__infoKey">{t("player.info.subtitles")}</span>
              <span>{i().subtitles}</span>
            </div>
          </div>
        )}
      </Show>
    </aside>
  );
}

function Row(props: { id: string; index: number; label: string; value?: string; switchOn?: boolean; onOk?: () => void }): JSX.Element {
  return (
    <FocusNode id={props.id} kind="leaf" index={props.index} onOk={() => props.onOk?.()}>
      <RowView {...props} />
    </FocusNode>
  );
}

function RowView(props: { id: string; label: string; value?: string; switchOn?: boolean; onOk?: () => void }): JSX.Element {
  const focused = useFocused(props.id);
  return (
    <div class="player__setting" classList={{ "player__setting--focused": focused() }} onClick={() => props.onOk?.()}>
      <span class="player__settingLabel">{props.label}</span>
      <Show
        when={props.switchOn === undefined}
        fallback={
          <span class="player__switch" classList={{ "player__switch--on": props.switchOn }} role="switch" aria-checked={props.switchOn}>
            <span class="player__switchKnob" />
          </span>
        }
      >
        <span class="player__settingValue">{props.value}</span>
        <svg class="player__chevron" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </Show>
    </div>
  );
}
