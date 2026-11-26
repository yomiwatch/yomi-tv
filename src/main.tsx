import { render } from "solid-js/web";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./theme/tokens.css";
import "./theme/global.css";
import { createTvApi } from "./core/api/tv";
import { App } from "./App";
import { browserCapsEnv, detectCapabilities } from "./core/caps/detect";
import { platform } from "./platform";
import { applyMotion } from "./theme/motion";
import { applyStage } from "./theme/stage";

const deps = {
  platform,
  makeApi: createTvApi,
  detectCaps: () => detectCapabilities(browserCapsEnv()),
};

applyMotion(platform.storage, location.search, document.documentElement);

const root = document.getElementById("root")!;
applyStage(root, window);
render(() => <App deps={deps} />, root);
