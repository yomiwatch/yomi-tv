import { describe, expect, it, vi } from "vitest";
import { createI18n } from "./translate";

const catalogs = { en: { a: "A", "n.one": "{count} item", "n.other": "{count} items" }, nl: { a: "Aa" } };

describe("createI18n", () => {
  it("picks the language from the given language tag", () => {
    expect(createI18n(catalogs, "nl-NL").t("a")).toBe("Aa");
    expect(createI18n(catalogs, "nl-NL").lang()).toBe("nl");
    expect(createI18n(catalogs, "en-US").t("a")).toBe("A");
    expect(createI18n(catalogs, "de").lang()).toBe("en");
  });

  it("returns the key for an unknown key", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(createI18n(catalogs, "en").t("nope")).toBe("nope");
    vi.restoreAllMocks();
  });

  it("falls back to English and picks plural forms", () => {
    const i = createI18n(catalogs, "nl");
    expect(i.hasKey("n.other")).toBe(true);
    expect(i.t("n", { count: 2 })).toBe("2 items");
  });

  it("errorText shows an unknown code", () => {
    expect(createI18n({ en: { "errors.unknown": "Oops ({code})" }, nl: {} }, "en").errorText("nope")).toContain("nope");
  });
});
