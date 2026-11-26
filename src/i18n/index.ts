// The TV's translations: en.json is the source catalog, nl.json the Dutch one.
// The logic lives in core/i18n/translate.ts, shared with the web app.
import { createI18n } from "../core/i18n/translate";
import en from "./en.json";
import nl from "./nl.json";

export type { Lang } from "../core/i18n/translate";

const i18n = createI18n({ en, nl });

if (typeof document !== "undefined") document.documentElement.lang = i18n.lang();

export const { lang, t, hasKey, errorText } = i18n;
