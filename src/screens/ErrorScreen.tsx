import { onCleanup, onMount, type JSX } from "solid-js";
import { errorText, t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { onKey } from "../platform";
import { Button } from "../ui/Button";

export interface ErrorScreenProps {
  /** Server error code or "network"; shown only via errorText. */
  code: string;
  onRetry: () => void;
  onBack: () => void;
}

/** Full-screen error with "Try again" (focused) and "Back". The back key also goes back. */
export function ErrorScreen(props: ErrorScreenProps): JSX.Element {
  const tree = useFocusTree();
  onMount(() => tree.focus("error/retry"));
  onCleanup(
    onKey((k) => {
      if (k === "back") props.onBack();
    }),
  );
  return (
    <div
      style={{
        position: "absolute",
        inset: "0",
        display: "flex",
        "flex-direction": "column",
        "align-items": "center",
        "justify-content": "center",
        gap: "48px",
      }}
    >
      <p style={{ margin: "0", "font-size": "40px", "font-weight": 600, "max-width": "1200px", "text-align": "center" }}>
        {errorText(props.code)}
      </p>
      <div style={{ display: "flex", gap: "24px" }}>
        <FocusNode id="error" kind="row" index={0}>
          <Button id="error/retry" index={0} onOk={() => props.onRetry()}>
            {t("common.tryAgain")}
          </Button>
          <Button id="error/back" index={1} variant="secondary" onOk={() => props.onBack()}>
            {t("common.back")}
          </Button>
        </FocusNode>
      </div>
    </div>
  );
}
