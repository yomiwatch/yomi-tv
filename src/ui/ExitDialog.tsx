import { createSignal, onCleanup, type JSX } from "solid-js";
import { t } from "../i18n";
import { captureKeys } from "../platform";
import "./Button.css";
import "./ExitDialog.css";

export interface ExitDialogProps {
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * "Exit Yomi?" over the current screen (Titan requires it before the app closes). It takes all keys while
 * open, so the screen below keeps its state and focus. Cancel is focused first; Back cancels.
 */
export function ExitDialog(props: ExitDialogProps): JSX.Element {
  const [onExit, setOnExit] = createSignal(false);
  onCleanup(
    captureKeys((k) => {
      if (k === "left") setOnExit(false);
      else if (k === "right") setOnExit(true);
      else if (k === "back") props.onCancel();
      else if (k === "ok") (onExit() ? props.onConfirm : props.onCancel)();
    }),
  );
  return (
    <div class="exit" role="alertdialog" aria-modal="true" aria-labelledby="exit-question">
      <div class="exit__panel">
        <p id="exit-question" class="exit__question">
          {t("exit.question")}
        </p>
        <div class="exit__buttons">
          <button
            type="button"
            tabIndex={-1}
            class="btn btn--secondary btn--ring"
            classList={{ "btn--focused": !onExit() }}
            onClick={() => props.onCancel()}
          >
            {t("exit.cancel")}
          </button>
          <button
            type="button"
            tabIndex={-1}
            class="btn btn--primary btn--ring"
            classList={{ "btn--focused": onExit() }}
            onClick={() => props.onConfirm()}
          >
            {t("exit.confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
