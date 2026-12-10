import { imageUrl } from "@yomiwatch/sdk/api/images";
import { backdropPath, displayTitle } from "@yomiwatch/sdk/api/items";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Item } from "@yomiwatch/sdk/api/types";
import { createSignal, onCleanup, Show, type JSX } from "solid-js";
import { kindYear } from "./labels";
import "./Screensaver.css";

/** How long one title stays. */
export const SLIDE_MS = 15_000;

export interface ScreensaverProps {
  items: Item[]; // non-empty
  api: Pick<TvApi, "absolute">;
  /** Called after the last title; resolves to the next list, or null to start the same list again. */
  more: () => Promise<Item[] | null>;
  onClose: () => void;
}

/**
 * The screensaver: full-screen backdrops of titles, one every 15 s, cross-fading between two image layers
 * that slowly zoom and drift, with the logo (or the title) and "Movie · 2026" alternately bottom-left and
 * bottom-right. Every key closes it and does nothing else: a raw capture listener on window takes each
 * keydown (also keys the platform does not map) and the keyup that belongs to it.
 */
export function Screensaver(props: ScreensaverProps): JSX.Element {
  let list = props.items;
  let index = 0;
  /** Titles shown so far, minus one: picks the image layer and the side of the info block. */
  const [step, setStep] = createSignal(0);
  const [current, setCurrent] = createSignal<Item>(list[0]);
  const backdrop = (item: Item) => imageUrl(props.api, backdropPath(item), 1920);
  const [layers, setLayers] = createSignal<(string | null)[]>([backdrop(list[0]), null]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  function preload(item: Item | undefined): void {
    const src = item && backdrop(item);
    if (src) new Image().src = src;
  }

  function show(item: Item): void {
    const k = step() + 1;
    setLayers((l) => (k % 2 === 0 ? [backdrop(item), l[1]] : [l[0], backdrop(item)]));
    setStep(k);
    setCurrent(item);
    schedule();
  }

  function schedule(): void {
    preload(list[index + 1] ?? list[0]);
    timer = setTimeout(next, SLIDE_MS);
  }

  function next(): void {
    if (index + 1 < list.length) {
      index++;
      show(list[index]);
      return;
    }
    props
      .more()
      .catch(() => null)
      .then((l) => {
        if (disposed) return;
        if (l && l.length > 0) list = l;
        index = 0;
        show(list[0]);
      });
  }

  /** Keys whose keyup is still to be swallowed (it may come after this overlay is gone). */
  const pendingUp = new Set<string>();
  function swallowKeyUp(key: string): void {
    if (pendingUp.has(key)) return;
    pendingUp.add(key);
    const up = (e: KeyboardEvent) => {
      if (e.key !== key) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      pendingUp.delete(key);
      window.removeEventListener("keyup", up, true);
    };
    window.addEventListener("keyup", up, true);
  }

  const onKeyDown = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    swallowKeyUp(e.key);
    props.onClose();
  };
  window.addEventListener("keydown", onKeyDown, true);
  schedule();

  onCleanup(() => {
    disposed = true;
    clearTimeout(timer);
    window.removeEventListener("keydown", onKeyDown, true);
  });

  const right = () => step() % 2 === 1;
  return (
    <div class="ss" aria-hidden="true">
      {[0, 1].map((i) => (
        <img
          class={`ss__layer ss__layer--${i === 0 ? "a" : "b"}`}
          classList={{ "ss__layer--shown": step() % 2 === i }}
          src={layers()[i] ?? undefined}
          alt=""
          decoding="async"
        />
      ))}
      <div class="ss__shade" />
      <Show when={current()} keyed>
        {(item) => {
          const logo = imageUrl(props.api, item.images.logo, 640);
          return (
            <div class="ss__info" classList={{ "ss__info--right": right() }}>
              {logo ? (
                <img class="ss__logo" src={logo} alt={displayTitle(item)} />
              ) : (
                <div class="ss__title">{displayTitle(item)}</div>
              )}
              <div class="ss__line">{kindYear(item)}</div>
            </div>
          );
        }}
      </Show>
    </div>
  );
}
