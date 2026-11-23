import { render } from "solid-js/web";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "./theme/tokens.css";
import "./theme/global.css";
import { App } from "./App";

render(() => <App />, document.getElementById("root")!);
