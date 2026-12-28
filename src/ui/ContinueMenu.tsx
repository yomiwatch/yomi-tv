import { onCleanup, type JSX } from "solid-js";
import { t } from "../i18n";
import { captureKeys, onKeyUp } from "../platform";
import { Meta } from "./Meta";
import "./Button.css";
import "./ExitDialog.css";
import "./EpisodeMenu.css";

export interface ContinueMenuProps {
  /** The title ("Dune"), or for an episode the series title and its code ("MobLand", "S1 · E5"), joined by Meta. */
  heading: string[];
  onRemove: () => void;
  onClose: () => void;
}

/**
 * The menu over Home that holding OK on a Continue watching block opens, with its one action: take the title
 * off the row. Built like EpisodeMenu: it takes all keys while open, OK runs the action, Back closes; OK counts
 * only after the OK that opened it is released, so a held key repeating does not remove the title.
 */
export function ContinueMenu(props: ContinueMenuProps): JSX.Element {
  let armed = false;
  onCleanup(
    onKeyUp((k) => {
      if (k === "ok") armed = true;
    }),
  );
  onCleanup(
    captureKeys((k, e) => {
      if (k === "back") props.onClose();
      else if (k === "ok" && armed && !e.repeat) props.onRemove();
    }),
  );
  return (
    <div class="exit" role="dialog" aria-modal="true" aria-labelledby="contmenu-title">
      <div class="exit__panel epmenu__panel">
        <h2 id="contmenu-title" class="epmenu__title">
          <Meta parts={props.heading} />
        </h2>
        <div class="epmenu__buttons">
          <button type="button" tabIndex={-1} class="btn btn--focused" onClick={() => props.onRemove()}>
            <svg class="epmenu__icon" width="30" height="30" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M8 12h8" />
            </svg>
            {t("home.removeFromContinue")}
          </button>
        </div>
      </div>
    </div>
  );
}
