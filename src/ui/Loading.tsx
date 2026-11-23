import { createSignal, onCleanup, Show, type JSX } from "solid-js";
import "./Loading.css";

const DELAY_MS = 300;

/** Fills its positioned parent. Shows nothing for 300 ms (fast loads never flash), then a centred amber spinner. */
export function Loading(): JSX.Element {
  const [visible, setVisible] = createSignal(false);
  const timer = setTimeout(() => setVisible(true), DELAY_MS);
  onCleanup(() => clearTimeout(timer));
  return (
    <div class="loading">
      <Show when={visible()}>
        <div class="loading__spinner" />
      </Show>
    </div>
  );
}
