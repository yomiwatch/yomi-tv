import { createSignal, For, onCleanup, Show, type JSX } from "solid-js";

export const TOAST_MS = 6000;

/** A short message at the top centre of its positioned parent, below a 64 px top bar. */
export function Toast(props: { lines: string[] }): JSX.Element {
  return (
    <Show when={props.lines.length > 0}>
      <div
        class="toast"
        role="status"
        style={{
          position: "absolute",
          top: "168px",
          left: "50%",
          transform: "translateX(-50%)",
          "max-width": "1100px",
          padding: "20px 32px",
          "border-radius": "14px",
          background: "rgba(21,24,30,0.95)",
          color: "var(--text)",
          "font-size": "24px",
          "line-height": "1.35",
          display: "flex",
          "flex-direction": "column",
          gap: "6px",
          "text-align": "center",
        }}
      >
        <For each={props.lines}>{(line) => <span>{line}</span>}</For>
      </div>
    </Show>
  );
}

/** Lines shown for `ms` after each `show`; a new `show` replaces the old lines and restarts the time. */
export function createToast(ms = TOAST_MS): { lines: () => string[]; show(lines: string[]): void } {
  const [lines, setLines] = createSignal<string[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => clearTimeout(timer));
  return {
    lines,
    show(next) {
      clearTimeout(timer);
      setLines(next);
      if (next.length > 0) timer = setTimeout(() => setLines([]), ms);
    },
  };
}
