// How far into a title the viewer is, above the Continue watching button (Home hero, detail page): an amber bar
// and "12 min left". The button itself only says Continue watching.
import type { JSX } from "solid-js";
import type { Progress } from "@yomiwatch/sdk/api/types";
import { minutesLeft, progressFraction } from "@yomiwatch/sdk/api/items";
import { t } from "../i18n";
import "./ui.css";

export function ResumeProgress(props: { progress: Progress; class?: string }): JSX.Element {
  return (
    <div class={`resume${props.class ? ` ${props.class}` : ""}`}>
      <div class="resume__bar" aria-hidden="true">
        <div style={{ width: `${Math.round(progressFraction(props.progress) * 100)}%` }} />
      </div>
      {t("detail.minLeft", { min: minutesLeft(props.progress) })}
    </div>
  );
}
