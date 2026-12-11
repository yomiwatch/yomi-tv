import type { JSX } from "solid-js";
import { t } from "../../i18n";
import { FocusNode, useFocused } from "../../nav/solid";
import "./player.css";

export const SKIP_ID = "player/skip";

export interface SkipButtonProps {
  kind: "intro" | "recap";
  index: number;
  onSkip: () => void;
}

/** Bottom-right "Skip intro" / "Skip recap" button, in the corner of the Next-episode card. */
export function SkipButton(props: SkipButtonProps): JSX.Element {
  const focused = useFocused(SKIP_ID);
  return (
    <div class="player__skip" data-testid="player-skip">
      <FocusNode id={SKIP_ID} kind="leaf" index={props.index} onOk={() => props.onSkip()}>
        <button type="button" tabIndex={-1} class="player__nextButton" classList={{ "player__btn--focused": focused() }} onClick={() => props.onSkip()}>
          {t(`player.skip.${props.kind}`)}
        </button>
      </FocusNode>
    </div>
  );
}
