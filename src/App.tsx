import { createSignal, onCleanup, Show, untrack, type Component, type JSX } from "solid-js";
import { Dynamic } from "solid-js/web";
import { NetworkError } from "@yomiwatch/sdk/api/errors";
import { FocusNode, FocusRoot, useFocusTree } from "./nav/solid";
import { onKey } from "./platform";
import { Collection } from "./screens/Collection";
import { ErrorScreen } from "./screens/ErrorScreen";
import { ManualAddress } from "./screens/ManualAddress";
import { Pairing } from "./screens/Pairing";
import { Pin } from "./screens/Pin";
import type { PlayerProps } from "./screens/Player";
import { Profiles } from "./screens/Profiles";
import { Browse } from "./screens/Browse";
import { Favorites } from "./screens/Favorites";
import { Detail } from "./screens/Detail";
import { Home } from "./screens/Home";
import { Search } from "./screens/Search";
import { AppContext, createAppState, useApp, type AppDeps, type Screen } from "./state/app";
import { ExitDialog } from "./ui/ExitDialog";
import { Loading } from "./ui/Loading";
import { ScreensaverHost } from "./ui/ScreensaverHost";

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
              {(s) => (
                // A new screen fades in (short); the old one is already gone. Not the player: it starts black.
                <div class="screen" classList={{ "screen--fade": s.name !== "player" }}>
                  <ScreenView screen={s} />
                </div>
              )}
            </Show>
          </Show>
        </FocusNode>
        <Show when={app.exitPrompt()}>
          <ExitDialog onConfirm={() => app.confirmExit()} onCancel={() => app.cancelExit()} />
        </Show>
        <ScreensaverHost />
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
    case "movies":
      return <Browse kind="movie" />;
    case "series":
      return <Browse kind="series" />;
    case "favorites":
      return <Favorites />;
    case "search":
      return <Search />;
    case "collection":
      return <Collection id={s.id} />;
    case "detail":
      return <Detail itemId={s.itemId} from={s.from} />;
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
      return <PlayerScreen itemId={s.itemId} startSeconds={s.startSeconds} />;
    default: {
      const unknown: never = s;
      return unknown;
    }
  }
}

type PlayerModule = { Player: Component<PlayerProps> };
let playerModule: Promise<PlayerModule> | null = null;

/** The player screen and hls.js are a separate chunk, loaded when a title is first played. A failed load is retried next time. */
export function loadPlayer(): Promise<PlayerModule> {
  if (!playerModule) {
    const p = import("./screens/Player");
    playerModule = p;
    p.catch(() => {
      if (playerModule === p) playerModule = null;
    });
  }
  return playerModule;
}

/**
 * The player route: Loading while the chunk loads (Back goes back meanwhile), then the Player.
 * A failed load (e.g. the connection dropped) is a network error whose retry reopens the player.
 */
export function PlayerScreen(props: { itemId: number; startSeconds: number; load?: () => Promise<PlayerModule> }): JSX.Element {
  const app = useApp();
  const [mod, setMod] = createSignal<PlayerModule | null>(null);
  let live = true;
  onCleanup(() => (live = false));
  const unsubscribe = onKey((k) => {
    if (k === "back") app.back();
  });
  onCleanup(unsubscribe);
  const { itemId, startSeconds } = props;
  (props.load ?? loadPlayer)().then(
    (m) => {
      if (!live) return;
      unsubscribe(); // the Player handles Back itself
      setMod(m);
    },
    () => {
      if (live) app.handleError(new NetworkError("player chunk"), () => app.replace({ name: "player", itemId, startSeconds }));
    },
  );
  return (
    <Show when={mod()} fallback={<Loading />}>
      {(m) => <Dynamic component={m().Player} itemId={itemId} startSeconds={startSeconds} />}
    </Show>
  );
}

