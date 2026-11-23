import { onCleanup, Show, untrack, type JSX } from "solid-js";
import { FocusNode, FocusRoot, useFocusTree } from "./nav/solid";
import { onKey } from "./platform";
import { ErrorScreen } from "./screens/ErrorScreen";
import { ManualAddress } from "./screens/ManualAddress";
import { Pairing } from "./screens/Pairing";
import { Pin } from "./screens/Pin";
import { Player } from "./screens/Player";
import { Profiles } from "./screens/Profiles";
import { Detail } from "./screens/Detail";
import { Home } from "./screens/Home";
import { AppContext, createAppState, useApp, type AppDeps, type Screen } from "./state/app";
import { Loading } from "./ui/Loading";

export interface AppProps {
  /** Everything but the focus getter, which App wires from the focus tree itself. */
  deps: Omit<AppDeps, "currentFocus">;
}

/**
 * The focus tree lives in FocusRoot; the app state is created below it so `go`/`replace` can
 * snapshot `tree.current()` into the stack. Screens get the state through `useApp()`.
 */
export function App(props: AppProps): JSX.Element {
  return (
    <FocusRoot>
      <Shell deps={props.deps} />
    </FocusRoot>
  );
}

function Shell(props: AppProps): JSX.Element {
  const tree = useFocusTree();
  const app = createAppState({ ...props.deps, currentFocus: () => untrack(tree.current) });
  void app.start();
  return (
    <AppContext.Provider value={app}>
      <div style={{ position: "relative", width: "1920px", height: "1080px", overflow: "hidden" }}>
        <FocusNode id="app" kind="column" index={0}>
          <Show when={!app.starting()} fallback={<Loading />}>
            {/* keyed: every stack change mounts the new top screen fresh; only the top is mounted */}
            <Show when={app.screen()} keyed>
              {(s) => <ScreenView screen={s} />}
            </Show>
          </Show>
        </FocusNode>
      </div>
    </AppContext.Provider>
  );
}

function ScreenView(props: { screen: Screen }): JSX.Element {
  const app = useApp();
  const s = props.screen; // constant: the keyed Show remounts on every screen change
  switch (s.name) {
    case "home":
      return <Home />;
    case "detail":
      return <Detail itemId={s.itemId} />;
    case "error":
      return <ErrorScreen code={s.code} detail={s.detail} onRetry={s.retry} onBack={() => app.back()} />;
    case "manualAddress":
      return <ManualAddress />;
    case "pairing":
      return <Pairing />;
    case "profiles":
      return <Profiles />;
    case "pin":
      return <Pin profile={s.profile} />;
    case "player":
      return <Player itemId={s.itemId} startSeconds={s.startSeconds} />;
    default:
      return <Placeholder name={s.name} />;
  }
}

/** Stand-in for screens that are not built yet. The back key pops the stack. */
function Placeholder(props: { name: string }): JSX.Element {
  const app = useApp();
  onCleanup(
    onKey((k) => {
      if (k === "back") app.back();
    }),
  );
  return (
    <div
      data-testid={`screen-${props.name}`}
      style={{ position: "absolute", inset: "0", display: "flex", "align-items": "center", "justify-content": "center", "font-size": "48px" }}
    >
      {props.name}
    </div>
  );
}
