import { createEffect, createSignal, Match, onCleanup, onMount, Show, Switch, type JSX } from "solid-js";
import { createTvApi } from "../core/api/tv";
import { errorText, t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { createLocalFlow, validateAddress, type LocalState } from "../core/pairing/localFlow";
import { onKey, platform } from "../platform";
import { useApp } from "../state/app";
import { Button } from "../ui/Button";
import { CodeBoxes } from "../ui/CodeBoxes";
import { Keyboard } from "../ui/Keyboard";
import "./Pairing.css";

export interface ManualAddressProps {
  /** Test seam; defaults to the real server API. */
  makeTvApi?: (serverUrl: string) => Pick<ReturnType<typeof createTvApi>, "requestCode" | "exchange">;
}

const DELETE = "⌫";
const LAYOUT: string[][] = [
  "abcdefghij".split(""),
  "klmnopqrst".split(""),
  "uvwxyz0123".split(""),
  "456789./:-".split(""),
  ["https://", ".nl", ".com", DELETE],
];
const SPANS = { "https://": 2, [DELETE]: 2 };
const FONT_SIZES = { "https://": 22, ".nl": 22, ".com": 22 };

const ERROR = "#F08A8A";

const Spinner = () => (
  <svg
    class="pairing__spinner"
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#F2B544"
    stroke-width="2.5"
    stroke-linecap="round"
    aria-hidden="true"
    style={{ "flex-shrink": 0 }}
  >
    <path d="M12 3a9 9 0 1 1-9 9" />
  </svg>
);

/** Fallback pairing: type the server's https address, get a local code, wait for the admin to approve it. */
export function ManualAddress(props: ManualAddressProps): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const [address, setAddress] = createSignal("");
  const [state, setState] = createSignal<LocalState>({ kind: "idle" });
  /** The address that was sent to the flow (the field may be edited afterwards). */
  const [target, setTarget] = createSignal("");
  const [invalid, setInvalid] = createSignal(false);
  /** True once the field is edited after a failed attempt: the old error no longer applies. */
  const [stale, setStale] = createSignal(false);

  const flow = createLocalFlow({
    makeTvApi: props.makeTvApi ?? ((url) => createTvApi(url, { device: () => null, session: () => null })),
    deviceName: platform.deviceName(),
    setTimer: (fn, ms) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    },
    onState: setState,
  });

  onMount(() => tree.focus("manual/kbd/0/0"));
  onCleanup(() => flow.stop());
  onCleanup(
    onKey((k) => {
      if (k === "back") app.back();
    }),
  );

  createEffect(() => {
    const s = state();
    if (s.kind === "paired") {
      app.savePairing(s.serverUrl, s.deviceToken);
      void app.start();
    }
  });

  const onChar = (k: string) => {
    if (state().kind === "connecting") return;
    setInvalid(false);
    setStale(true);
    setAddress((a) => (k === DELETE ? a.slice(0, -1) : a + k));
  };
  const connect = () => {
    if (state().kind === "waiting") return;
    const url = validateAddress(address(), import.meta.env.DEV);
    if (!url) {
      flow.stop();
      setState({ kind: "idle" });
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setStale(false);
    setTarget(url);
    flow.connect(url);
  };

  // the keyboard unmounts when the code appears: move focus to a button that stays
  createEffect(() => {
    if (state().kind === "waiting") tree.focus("manual/back");
  });

  const code = () => {
    const s = state();
    return s.kind === "waiting" ? s.code : "";
  };
  const waiting = () => state().kind === "waiting";
  const flowError = () => {
    const s = state();
    return s.kind === "error" && !stale() ? s.code : null;
  };
  const busy = () => !stale() && state().kind === "connecting";

  return (
    <div
      data-testid="screen-manualAddress"
      style={{ position: "absolute", inset: "0", background: "var(--bg)", color: "var(--text)" }}
    >
      <div style={{ position: "absolute", top: "72px", left: "162px", display: "flex", "align-items": "center", gap: "20px" }}>
        <span
          style={{
            width: "56px",
            height: "56px",
            "border-radius": "14px",
            background: "#F2B544",
            display: "flex",
            "align-items": "center",
            "justify-content": "center",
          }}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5v14l11-7z" fill="#0B0D10" />
          </svg>
        </span>
        <span style={{ "font-size": "28px", "font-weight": 700, "letter-spacing": "0.02em" }}>Yomi</span>
      </div>

      <div
        style={{
          position: "absolute",
          top: "200px",
          left: "162px",
          right: "96px",
          display: "flex",
          "flex-direction": "column",
          gap: "14px",
        }}
      >
        <h1 style={{ margin: "0", "font-size": "56px", "font-weight": 700, "line-height": 1.1 }}>{t("manual.title")}</h1>
        <p style={{ margin: "0", "font-size": "26px", "line-height": 1.45, color: "#C9CDD5" }}>{t("manual.explain")}</p>
      </div>

      <div style={{ position: "absolute", top: "360px", left: "162px", right: "96px", height: "144px" }}>
        <Show
          when={waiting()}
          fallback={
            <div
              data-testid="manual-field"
              style={{
                height: "96px",
                "border-radius": "14px",
                background: "#171A20",
                border: `2px solid ${invalid() || flowError() ? ERROR : "#2A2F3A"}`,
                display: "flex",
                "align-items": "center",
                padding: "0 32px",
                "box-sizing": "border-box",
                gap: "4px",
              }}
            >
              <span
                data-testid="manual-address"
                style={{
                  "font-size": "36px",
                  "font-weight": 600,
                  color: "#FFFFFF",
                  "font-family": "ui-monospace, Menlo, monospace",
                  "white-space": "nowrap",
                  overflow: "hidden",
                }}
              >
                {address()}
              </span>
              <span style={{ width: "3px", height: "44px", background: "#F2B544", flex: "0 0 auto" }} />
            </div>
          }
        >
          <CodeBoxes code={code()} />
        </Show>
      </div>

      <div
        data-testid="manual-status"
        style={{
          position: "absolute",
          top: waiting() ? "540px" : "480px",
          left: "162px",
          right: "96px",
          display: "flex",
          "align-items": "center",
          gap: "14px",
          "font-size": "22px",
          color: invalid() || flowError() ? ERROR : busy() || waiting() ? "#C9CDD5" : "#A3A8B3",
        }}
      >
        <Switch>
          <Match when={invalid()}>
            <ErrorIcon />
            <span>{t("manual.invalid")}</span>
          </Match>
          <Match when={flowError()}>
            {(c) => (
              <>
                <ErrorIcon />
                <span>{c() === "network" ? t("manual.unreachable", { address: target() }) : errorText(c())}</span>
              </>
            )}
          </Match>
          <Match when={waiting()}>
            <Spinner />
            <span>{t("manual.enterCode")}</span>
          </Match>
          <Match when={busy()}>
            <Spinner />
            <span>{t("manual.connecting", { address: target() })}</span>
          </Match>
          <Match when={true}>
            <span>{t("manual.hint")}</span>
          </Match>
        </Switch>
      </div>

      <FocusNode id="manual" kind="row" index={0}>
        <Show when={!waiting()}>
          <div style={{ position: "absolute", top: "550px", left: "162px" }}>
            <Keyboard
              id="manual/kbd"
              index={0}
              layout={LAYOUT}
              spans={SPANS}
              fontSizes={FONT_SIZES}
              names={{ [DELETE]: t("manual.deleteLast") }}
              labels={{ [DELETE]: <DeleteIcon /> }}
              onKey={onChar}
            />
          </div>
        </Show>

        <Show when={!waiting()}>
          <div
            style={{
              position: "absolute",
              top: "550px",
              left: "1060px",
              right: "96px",
              background: "#15181E",
              "border-radius": "16px",
              padding: "32px",
              display: "flex",
              "flex-direction": "column",
              gap: "16px",
              "font-size": "22px",
              "line-height": 1.5,
              color: "#C9CDD5",
            }}
          >
            <div style={{ "font-size": "20px", "font-weight": 700, "letter-spacing": "0.08em", color: "#A3A8B3", "text-transform": "uppercase" }}>
              {t("manual.notesTitle")}
            </div>
            <div>{t("manual.note1")}</div>
            <div>{t("manual.note2")}</div>
            <div>{t("manual.note3")}</div>
          </div>
        </Show>

        <div style={{ position: "absolute", left: "1060px", bottom: "120px" }}>
          <FocusNode id="manual/actions" kind="row" index={1}>
            <div style={{ display: "flex", gap: "20px", "white-space": "nowrap" }}>
              <Show when={!waiting()}>
                <Button id="manual/connect" index={0} onOk={connect}>
                  {t("manual.connect")}
                </Button>
              </Show>
              <Button id="manual/back" index={1} variant="secondary" onOk={() => app.back()}>
                {t("common.back")}
              </Button>
            </div>
          </FocusNode>
        </div>
      </FocusNode>
    </div>
  );
}

function ErrorIcon(): JSX.Element {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={ERROR} stroke-width="2.2" aria-hidden="true" style={{ "flex-shrink": 0 }}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5v.5" />
    </svg>
  );
}

function DeleteIcon(): JSX.Element {
  return (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#E5E7EB" stroke-width="2" aria-hidden="true">
      <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
      <path d="M17 9l-6 6M11 9l6 6" />
    </svg>
  );
}
