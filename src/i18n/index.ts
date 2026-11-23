// Translations. en.json is the source catalog, nl.json the Dutch one; both
// are flat maps of dotted keys. The language comes from navigator.language
// only: "nl" when it starts with nl, else English. No switch, no storage.
import en from "./en.json";
import nl from "./nl.json";

export type Lang = "en" | "nl";

const catalogs: Record<Lang, Record<string, string>> = { en, nl };

function detectLang(): Lang {
  return typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("nl") ? "nl" : "en";
}

const current = detectLang();
if (typeof document !== "undefined") document.documentElement.lang = current;

/** The UI language, fixed at startup. */
export function lang(): Lang {
  return current;
}

function lookup(key: string): string | undefined {
  return catalogs[current][key] ?? catalogs.en[key];
}

/** True when `key` has a text in the current language or in English. */
export function hasKey(key: string): boolean {
  return lookup(key) !== undefined;
}

/**
 * Translates `key`, filling `{name}` placeholders from `params`. With a
 * numeric `params.count` it uses `key.one` / `key.other` when they exist.
 * Unknown keys come back as the key itself, so a gap is visible.
 */
export function t(key: string, params?: Record<string, string | number>): string {
  let text: string | undefined;
  const count = params?.count;
  if (typeof count === "number") {
    const form = new Intl.PluralRules(current).select(count);
    text = lookup(`${key}.${form}`) ?? lookup(`${key}.other`);
  }
  text ??= lookup(key);
  if (text === undefined) {
    if (import.meta.env.DEV) console.warn(`i18n: missing key "${key}"`);
    return key;
  }
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/** The text for a server error code; an unknown code is shown as is. */
export function errorText(code: string): string {
  const key = `errors.${code}`;
  return lookup(key) !== undefined ? t(key, { code }) : t("errors.unknown", { code });
}
