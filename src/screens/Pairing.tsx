import { createEffect, createSignal, Match, onCleanup, onMount, Show, Switch, type JSX } from "solid-js";
import { createConnectApi, type ConnectApi } from "../core/api/connect";
import { createTvApi } from "../core/api/tv";
import { errorText, t } from "../i18n";
import { FocusNode, useFocusTree } from "../nav/solid";
import { createConnectFlow, type ConnectState } from "../core/pairing/connectFlow";
import { onKey, platform } from "../platform";
import { useApp } from "../state/app";
import { Button } from "../ui/Button";
import { pairUrl } from "../core/pairing/code";
import { CodeBoxes } from "../ui/CodeBoxes";
import { QrCode } from "../ui/QrCode";
import "./Pairing.css";

export interface PairingProps {
  /** Test seam; defaults to the real Connect service. */
  connect?: Pick<ConnectApi, "startPairing" | "pollPairing">;
  makeTvApi?: (serverUrl: string) => { exchange: ReturnType<typeof createTvApi>["exchange"] };
}

const CONNECT_URL: string = import.meta.env.VITE_CONNECT_URL ?? "https://connect.yomi.watch";

/** First screen of an unpaired TV: shows the code, waits for a server to claim it, stores the pairing. */
export function Pairing(props: PairingProps): JSX.Element {
  const app = useApp();
  const tree = useFocusTree();
  const [state, setState] = createSignal<ConnectState>({ kind: "loading" });
  const [now, setNow] = createSignal(Date.now());

  const flow = createConnectFlow({
    connect: props.connect ?? createConnectApi(CONNECT_URL),
    makeTvApi: props.makeTvApi ?? ((url) => createTvApi(url, { device: () => null, session: () => null })),
    deviceName: platform.deviceName(),
    now: () => Date.now(),
    setTimer: (fn, ms) => {
      const id = setTimeout(fn, ms);
      return () => clearTimeout(id);
    },
    onState: setState,
  });

  onMount(() => {
    tree.focus("pairing/primary");
    flow.start();
  });
  const tick = setInterval(() => setNow(Date.now()), 5000);
  onCleanup(() => {
    clearInterval(tick);
    flow.stop();
  });
  onCleanup(
    onKey((k) => {
      if (k === "back") app.back();
    }),
  );

  createEffect(() => {
    const s = state();
    if (s.kind === "paired") {
      app.savePairing(s.serverUrl, s.deviceToken, s.lanUrl);
      void app.start();
    }
  });

  const code = () => {
    const s = state();
    return s.kind === "waiting" ? s.code : "";
  };
  const minutes = () => {
    const s = state();
    return s.kind === "waiting" ? Math.max(1, Math.ceil((s.expiresAt - now()) / 60000)) : 0;
  };
  const blocked = () => state().kind === "routerBlocked";
  const failed = () => state().kind === "error";
  const retryLabel = () => (blocked() || failed() ? t("common.tryAgain") : t("pairing.newCode"));

  return (
    <div
      data-testid="screen-pairing"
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
          top: "250px",
          left: "162px",
          width: "1000px",
          display: "flex",
          "flex-direction": "column",
          gap: "56px",
        }}
      >
        <div style={{ display: "flex", "flex-direction": "column", gap: "16px" }}>
          <Show when={app.notice()}>
            {(msg) => (
              <p data-testid="pairing-notice" style={{ margin: "0", "font-size": "28px", "font-weight": 600, color: "#F2B544" }}>
                {msg()}
              </p>
            )}
          </Show>
          <h1 style={{ margin: "0", "font-size": "64px", "font-weight": 700, "line-height": 1.1 }}>{t("pairing.title")}</h1>
          <p style={{ margin: "0", "font-size": "28px", "line-height": 1.45, color: "#C9CDD5", "max-width": "900px" }}>
            {t("pairing.explainBefore")}
            <span style={{ color: "#FFFFFF", "font-weight": 600 }}>{t("pairing.explainPath")}</span>
            {t("pairing.explainAfter")}
          </p>
        </div>

        <CodeBoxes code={code()} />

        <div
          data-testid="pairing-status"
          style={{
            display: "flex",
            "align-items": "center",
            gap: "16px",
            "font-size": "24px",
            color: "#A3A8B3",
            "max-width": "900px",
            "line-height": 1.4,
          }}
        >
          <Switch>
            <Match when={blocked()}>
              <span>{t("pairing.routerBlocked")}</span>
            </Match>
            <Match when={failed()}>
              <span style={{ color: "#F08A8A" }}>{errorText((state() as { code: string }).code)}</span>
            </Match>
            <Match when={true}>
              <svg
                class="pairing__spinner"
                width="28"
                height="28"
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
              <span>
                {state().kind === "waiting"
                  ? `${t("pairing.waiting")} · ${t("pairing.validFor", { count: minutes() })}`
                  : t("pairing.connecting")}
              </span>
            </Match>
          </Switch>
        </div>
      </div>

      <Show when={code()}>
        <div
          style={{
            position: "absolute",
            top: "250px",
            right: "162px",
            width: "420px",
            display: "flex",
            "flex-direction": "column",
            "align-items": "center",
            gap: "24px",
          }}
        >
          <QrCode text={pairUrl(CONNECT_URL, code())} size={380} label={t("pairing.qrLabel")} />
          <div style={{ display: "flex", "flex-direction": "column", "align-items": "center", gap: "6px", "text-align": "center" }}>
            <span style={{ "font-size": "26px", "font-weight": 600, color: "#FFFFFF" }}>{t("pairing.scanTitle")}</span>
            <span style={{ "font-size": "22px", color: "#A3A8B3" }}>{t("pairing.scanSub")}</span>
          </div>
        </div>
      </Show>

      <div style={{ position: "absolute", left: "162px", bottom: "96px" }}>
        <FocusNode id="pairing" kind="row" index={0}>
          <div style={{ display: "flex", gap: "20px" }}>
            <Button id="pairing/primary" index={0} onOk={() => (blocked() ? flow.retryExchange() : flow.newCode())}>
              {retryLabel()}
            </Button>
            <Button id="pairing/manual" index={1} variant="secondary" onOk={() => app.go({ name: "manualAddress" })}>
              {t("pairing.manual")}
            </Button>
          </div>
        </FocusNode>
      </div>

      <div
        style={{
          position: "absolute",
          right: "162px",
          bottom: "104px",
          width: "560px",
          "font-size": "22px",
          "line-height": 1.5,
          color: "#A3A8B3",
          "text-align": "right",
        }}
      >
        {t("pairing.installHint")}
      </div>
    </div>
  );
}
