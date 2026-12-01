import { onCleanup, onMount, Show, type JSX } from "solid-js";
import { errorText, t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { onKey } from "../platform";
import { Button } from "../ui/Button";

export interface ErrorScreenProps {
  /** Server error code or "network"; shown only via errorText. */
  code: string;
  /** Secondary line below the message, e.g. the server address that could not be reached. */
  detail?: string;
  /** Without it (an error a retry cannot fix) only Back is shown. */
  onRetry?: () => void;
  onBack: () => void;
}

/**
 * Full-screen error with "Try again" (focused) and "Back". The back key also goes back. A network error
 * also retries on the window's "online" event.
 */
export function ErrorScreen(props: ErrorScreenProps): JSX.Element {
  const tree = useFocusTree();
  onMount(() => tree.focus(props.onRetry ? "error/retry" : "error/back"));
  onCleanup(
    onKey((k) => {
      if (k === "back") props.onBack();
    }),
  );
  // A network error retries by itself when the TV reports the connection is back.
  const online = () => {
    if (props.code === "network") props.onRetry?.();
  };
  window.addEventListener("online", online);
  onCleanup(() => window.removeEventListener("online", online));
  return (
    <div
      style={{
        position: "absolute",
        top: "0",
        right: "0",
        bottom: "0",
        left: "0",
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
      <Show when={props.detail}>
        {(detail) => (
          <p data-testid="error-detail" style={{ margin: "-24px 0 0", "font-size": "28px", color: "var(--text-3)", "text-align": "center" }}>
            {detail()}
          </p>
        )}
      </Show>
      <div style={{ display: "flex", gap: "24px" }}>
        <FocusNode id="error" kind="row" index={0}>
          <Show when={props.onRetry}>
            {(retry) => (
              <Button id="error/retry" index={0} onOk={() => retry()()}>
                {t("common.tryAgain")}
              </Button>
            )}
          </Show>
          <Button id="error/back" index={1} variant="secondary" onOk={() => props.onBack()}>
            {t("common.back")}
          </Button>
        </FocusNode>
      </div>
    </div>
  );
}
