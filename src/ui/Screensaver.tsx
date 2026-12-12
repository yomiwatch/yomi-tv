import { imageUrl } from "@yomiwatch/sdk/api/images";
import { backdropPath, displayTitle } from "@yomiwatch/sdk/api/items";
import type { TvApi } from "@yomiwatch/sdk/api/tv";
import type { Item } from "@yomiwatch/sdk/api/types";
import { createSignal, onCleanup, Show, type JSX } from "solid-js";
import { captureAllKeys } from "../platform";
import { kindYear } from "./labels";
import { Meta } from "./Meta";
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
 * that slowly zoom and drift, with the logo (or the title) and the kind and year ("Movie  2026") alternately bottom-left and
 * bottom-right. Every key closes it and does nothing else: it owns every keydown (also keys the platform does
 * not map), before any dialog below it, and swallows the repeats and the keyup of the key that closed it.
 */
export function Screensaver(props: ScreensaverProps): JSX.Element {
  let list = props.items;
  let index = 0;
  /** Titles shown so far, minus one: picks the image layer and the side of the info block. */
  const [step, setStep] = createSignal(0);
  const [current, setCurrent] = createSignal<Item>(list[0]);
  const backdrop = (item: Item) => imageUrl(props.api, backdropPath(item), 1920);
  const logo = (item: Item) => imageUrl(props.api, item.images.logo, 640);
  const [layers, setLayers] = createSignal<(string | null)[]>([backdrop(list[0]), null]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  /** The next title's backdrop and logo, so neither pops in after the fade. */
  function preload(item: Item | undefined): void {
    if (!item) return;
    for (const src of [backdrop(item), logo(item)]) if (src) new Image().src = src;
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

  /**
   * A key's identity: key and keyCode, since the TVs map keys by keyCode and `key` may be "Unidentified" for
   * Back or the color keys.
   */
  const id = (e: KeyboardEvent) => `${e.key}|${e.keyCode}`;
  /** Keys still held since they closed this overlay (their repeats and keyup may come after it is gone). */
  const held = new Set<string>();
  /**
   * Swallows the rest of a held key: its auto-repeat keydowns and its keyup. A new press of that key (not a
   * repeat: its keyup never came) ends this and goes through as usual.
   */
  function swallowRest(key: string): void {
    if (held.has(key)) return;
    held.add(key);
    const done = () => {
      held.delete(key);
      stopRepeats();
      window.removeEventListener("keyup", up, true);
    };
    const stopRepeats = captureAllKeys((e) => {
      if (id(e) !== key) return false;
      if (e.repeat) return true;
      done();
      return false;
    });
    const up = (e: KeyboardEvent) => {
      if (id(e) !== key) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      done();
    };
    window.addEventListener("keyup", up, true);
  }

  const stopKeys = captureAllKeys((e) => {
    swallowRest(id(e));
    props.onClose();
  });
  schedule();

  onCleanup(() => {
    disposed = true;
    clearTimeout(timer);
    stopKeys();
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
          const src = logo(item);
          return (
            <div class="ss__info" classList={{ "ss__info--right": right() }}>
              {src ? (
                <img class="ss__logo" src={src} alt={displayTitle(item)} />
              ) : (
                <div class="ss__title">{displayTitle(item)}</div>
              )}
              <Meta class="ss__line" parts={kindYear(item)} />
            </div>
          );
        }}
      </Show>
    </div>
  );
}
