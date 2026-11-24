import { render } from "solid-js/web";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./theme/tokens.css";
import "./theme/global.css";
import { createTvApi } from "./api/tv";
import { App } from "./App";
import { browserCapsEnv, detectCapabilities } from "./caps/detect";
import { platform } from "./platform";
import { applyMotion } from "./theme/motion";

const deps = {
  platform,
  makeApi: createTvApi,
  detectCaps: () => detectCapabilities(browserCapsEnv()),
};

applyMotion(platform.storage, location.search, document.documentElement);

render(() => <App deps={deps} />, document.getElementById("root")!);
