// The TV's translations: en.json is the source catalog, nl.json the Dutch one.
// The logic lives in @yomiwatch/sdk/i18n/translate (yomi-sdk-typescript), shared with the web app.
import { createI18n } from "@yomiwatch/sdk/i18n/translate";
import { createPlayerFormat } from "@yomiwatch/sdk/player/format";
import en from "./en.json";
import nl from "./nl.json";

export type { Lang } from "@yomiwatch/sdk/i18n/translate";

const i18n = createI18n({ en, nl });

if (typeof document !== "undefined") document.documentElement.lang = i18n.lang();

export const { lang, t, hasKey, errorText } = i18n;

/** The player's labels (track names, playback info, speed) in the UI language. */
export const fmt = createPlayerFormat(i18n);
