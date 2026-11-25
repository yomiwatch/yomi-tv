import { createEffect, createSignal, on, type JSX } from "solid-js";
import "./ui.css";

export interface BackdropProps {
  src: string | null;
  /** Sizing/position class, put on both layers. */
  class?: string;
}

/**
 * A background that cross-fades: two stacked `<img>` layers. A new `src` loads into the hidden layer and
 * fades in once it is decoded (`decode()`, or `onload` where that is missing); the old layer fades out at the
 * same time. A newer `src` before the pending one is ready replaces it in the same hidden layer, so only the
 * last one is shown. `null` fades both out. Callers debounce changes themselves (focus rested).
 */
export function Backdrop(props: BackdropProps): JSX.Element {
  const imgs: HTMLImageElement[] = [];
  /** The visible layer, or -1 for none. */
  const [front, setFront] = createSignal(-1);
  let token = 0;

  function ready(img: HTMLImageElement, done: () => void): void {
    if (typeof img.decode === "function") {
      img.decode().then(done, () => undefined); // rejected: broken, or replaced by a newer src
      return;
    }
    const onLoad = () => {
      off();
      done();
    };
    const off = () => {
      img.removeEventListener("load", onLoad);
      img.removeEventListener("error", off);
    };
    img.addEventListener("load", onLoad);
    img.addEventListener("error", off);
  }

  createEffect(
    on(
      () => props.src,
      (src) => {
        const mine = ++token;
        const f = front();
        if (src === null) {
          setFront(-1);
          return;
        }
        if (f >= 0 && imgs[f].getAttribute("src") === src) {
          setFront(f); // back to the visible one: drop the pending change
          return;
        }
        const back = f === 0 ? 1 : 0;
        const img = imgs[back];
        if (img.getAttribute("src") !== src) img.setAttribute("src", src);
        if (img.complete && img.naturalWidth > 0) {
          setFront(back);
          return;
        }
        ready(img, () => {
          if (mine === token) setFront(back);
        });
      },
    ),
  );

  const layerClass = (i: number) =>
    `backdrop__layer${props.class ? ` ${props.class}` : ""}${front() === i ? " backdrop__layer--shown" : ""}`;

  return (
    <>
      <img
        ref={(el) => (imgs[0] = el)}
        class={layerClass(0)}
        alt=""
        decoding="async"
      />
      <img
        ref={(el) => (imgs[1] = el)}
        class={layerClass(1)}
        alt=""
        decoding="async"
      />
    </>
  );
}
