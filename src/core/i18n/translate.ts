// Translations: createI18n turns two flat catalogs of dotted keys into the
// lookup functions of one language. The language comes from the language tag
// only: "nl" when it starts with nl, else English. No switch, no storage.

export type Lang = "en" | "nl";

export interface I18n {
  /** The UI language, fixed at creation. */
  lang(): Lang;
  /**
   * Translates `key`, filling `{name}` placeholders from `params`. With a
   * numeric `params.count` it uses `key.one` / `key.other` when they exist.
   * Unknown keys come back as the key itself, so a gap is visible.
   */
  t(key: string, params?: Record<string, string | number>): string;
  /** True when `key` has a text in the current language or in English. */
  hasKey(key: string): boolean;
  /** The text for a server error code; an unknown code is shown as is. */
  errorText(code: string): string;
}

function detectLang(language: string | undefined): Lang {
  return language?.toLowerCase().startsWith("nl") ? "nl" : "en";
}

export function createI18n(
  catalogs: Record<Lang, Record<string, string>>,
  language: string | undefined = typeof navigator !== "undefined" ? navigator.language : undefined,
): I18n {
  const current = detectLang(language);

  function lookup(key: string): string | undefined {
    return catalogs[current][key] ?? catalogs.en[key];
  }

  function t(key: string, params?: Record<string, string | number>): string {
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

  return {
    lang: () => current,
    t,
    hasKey: (key) => lookup(key) !== undefined,
    errorText(code) {
      const key = `errors.${code}`;
      return lookup(key) !== undefined ? t(key, { code }) : t("errors.unknown", { code });
    },
  };
}
