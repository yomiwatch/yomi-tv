import { Show, type JSX } from "solid-js";
import "./ui.css";

export interface BlockData {
  key: string;
  title: string;
  line1: string;
  line2: string;
  /** 960 px backdrop URL (smaller when it is shown blurred). */
  backdrop: string | null;
  /** A spoiler ("hide spoilers"): the backdrop shows blurred. */
  spoiler?: boolean;
  /** 300 px logo URL. */
  logo: string | null;
  /** 0-1 */
  progress?: number;
  watched?: boolean;
  episodeNumber?: number;
}

export interface BlockProps {
  data: BlockData;
  focused: boolean;
  /** Before the focused block: shown dimmed. */
  past?: boolean;
  /** Left offset in px, applied as a transform (the row positions blocks without layout changes). */
  x?: number;
}

/**
 * Presentation only; the focus node lives in Row. The focused block is wide (960), the others narrow (360):
 * every block is 960 px and the narrow ones show only the left 360 px of their clip (see ui.css).
 */
export function Block(props: BlockProps): JSX.Element {
  return (
    <div
      class="block"
      classList={{
        "block--wide": props.focused,
        "block--past": !!props.past && !props.focused,
        "block--spoiler": !!props.data.spoiler,
      }}
      data-key={props.data.key}
      style={props.x === undefined ? undefined : { transform: `translateX(${props.x}px)` }}
    >
      <div class="block__image" classList={{ "block__image--empty": !props.data.backdrop }}>
        <div class="block__clip">
          <Show when={props.data.backdrop}>{(src) => <img class="block__backdrop" src={src()} alt="" decoding="async" />}</Show>
          <div class="block__shade" />
          <Show
            when={props.data.episodeNumber === undefined}
            fallback={<div class="block__episode">{props.data.episodeNumber}</div>}
          >
            <Show when={props.data.logo} fallback={<div class="block__title">{props.data.title}</div>}>
              {(src) => <img class="block__logo" src={src()} alt={props.data.title} decoding="async" />}
            </Show>
          </Show>
          <Show when={props.data.progress}>
            {(p) => (
              <div class="block__progress">
                <div style={{ width: `${Math.round(Math.min(1, Math.max(0, p())) * 100)}%` }} />
              </div>
            )}
          </Show>
          <Show when={props.data.watched}>
            <div class="block__watched" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#0B0D10" stroke-width="3">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            </div>
          </Show>
        </div>
      </div>
      <div class="block__text">
        <div class="block__line1" classList={{ "block__line1--focused": props.focused }}>
          {props.data.line1}
        </div>
        <div class="block__line2">{props.data.line2}</div>
      </div>
    </div>
  );
}
