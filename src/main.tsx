import { render } from "solid-js/web";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./theme/tokens.css";
import "./theme/global.css";
import { createTvApi, type TokenSource } from "@yomiwatch/sdk/api/tv";
import { App } from "./App";
import { browserCapsEnv, detectCapabilities } from "@yomiwatch/sdk/caps/detect";
import { platform } from "./platform";
import { applyMotion } from "./theme/motion";
import { removeLegacyTrackChoices } from "./state/legacyTracks";
import { applyStage } from "./theme/stage";

/** The release version (src/appVersion.ts), injected by Vite `define` (vite.config.ts). */
declare const __APP_VERSION__: string;
const CLIENT = `tv/${__APP_VERSION__}`;

const deps = {
  platform,
  makeApi: (base: string, tokens: TokenSource) => createTvApi(base, tokens, CLIENT),
  detectCaps: () => detectCapabilities(browserCapsEnv()),
};

removeLegacyTrackChoices(localStorage);
applyMotion(platform.storage, location.search, document.documentElement);

const root = document.getElementById("root")!;
applyStage(root, window);
render(() => <App deps={deps} />, root);
