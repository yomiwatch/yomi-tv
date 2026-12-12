import { Show, type JSX } from "solid-js";
import { Meta } from "./Meta";
import "./PosterGrid.css";

export interface PosterData {
  key: string;
  title: string;
  /** Facts under the title ("Movie", "2026"), joined by Meta. */
  sub: string[];
  /** 248 px poster URL. */
  poster: string | null;
  watched: boolean;
  /** 0-1, only for a movie in progress. */
  progress?: number;
}

/** Presentation only; the focus node and the position live in PosterGrid. Undefined data = an empty frame. */
export function Poster(props: { data: PosterData | undefined; focused: boolean; rowActive: boolean }): JSX.Element {
  return (
    <div
      class="poster"
      classList={{ "poster--focused": props.focused, "poster--dim": !props.rowActive, "poster--empty": !props.data }}
    >
      <div class="poster__frame">
        <Show when={props.data?.poster}>
          {(src) => (
            <img
              class="poster__image"
              src={src()}
              alt=""
              decoding="async"
            />
          )}
        </Show>
        <Show when={props.data?.watched}>
          <div class="poster__watched" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#F2B544" stroke-width="3">
              <path d="M5 12l5 5 9-10" />
            </svg>
          </div>
        </Show>
        <Show when={props.data?.progress}>
          {(p) => (
            <div class="poster__progress">
              <div style={{ width: `${Math.round(Math.min(1, Math.max(0, p())) * 100)}%` }} />
            </div>
          )}
        </Show>
      </div>
      <div class="poster__text">
        <div class="poster__title">{props.data?.title ?? ""}</div>
        <div class="poster__sub">
          <Meta parts={props.data?.sub ?? []} />
        </div>
      </div>
    </div>
  );
}
