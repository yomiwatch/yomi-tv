import { createSignal, onCleanup, onMount, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { captureKeys } from "../platform";
import "./Button.css";
import "./ExitDialog.css";
import "./OverviewDialog.css";

/** Pixels per Up/Down press. */
export const SCROLL_STEP = 120;

export interface OverviewDialogProps {
  title: string;
  text: string;
  onClose: () => void;
}

/**
 * The full synopsis over the detail page (opened with "More"). It takes all keys while open, like the exit
 * question: Up/Down scroll the text, OK and Back close it. A drawn scroll bar shows where you are, since TV
 * browsers often hide the native one.
 */
export function OverviewDialog(props: OverviewDialogProps): JSX.Element {
  let box!: HTMLDivElement;
  const [bar, setBar] = createSignal<{ top: number; size: number } | null>(null);

  function measure(): void {
    const total = box.scrollHeight;
    const view = box.clientHeight;
    if (total <= view + 1) {
      setBar(null);
      return;
    }
    setBar({ top: box.scrollTop / total, size: view / total });
  }

  function scroll(dy: number): void {
    const max = Math.max(0, box.scrollHeight - box.clientHeight);
    box.scrollTop = Math.min(max, Math.max(0, box.scrollTop + dy));
    measure();
  }

  onCleanup(
    captureKeys((k) => {
      if (k === "down") scroll(SCROLL_STEP);
      else if (k === "up") scroll(-SCROLL_STEP);
      else if (k === "ok" || k === "back") props.onClose();
    }),
  );
  onMount(measure);

  return (
    <div class="exit" role="dialog" aria-modal="true" aria-labelledby="overview-title">
      <div class="exit__panel overview__panel">
        <h2 id="overview-title" class="overview__title">
          {props.title}
        </h2>
        <div class="overview__body">
          <div ref={box} class="overview__text" data-testid="overview-text">
            {props.text}
          </div>
          <Show when={bar()}>
            {(b) => (
              <div class="overview__track" data-testid="overview-bar">
                <div class="overview__thumb" style={{ top: `${b().top * 100}%`, height: `${b().size * 100}%` }} />
              </div>
            )}
          </Show>
        </div>
        <button type="button" tabIndex={-1} class="btn btn--primary btn--ring btn--focused" onClick={() => props.onClose()}>
          {t("common.close")}
        </button>
      </div>
    </div>
  );
}
