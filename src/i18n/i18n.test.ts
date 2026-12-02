import { describe, expect, it, vi } from "vitest";
import en from "./en.json";
import nl from "./nl.json";
import { codes } from "@yomiwatch/sdk/i18n/codes.generated";
import { errorText, hasKey, t } from "./index";

const enCat = en as Record<string, string>;
const nlCat = nl as Record<string, string>;

describe("catalogs", () => {
  it("have identical key sets", () => {
    expect(Object.keys(nlCat).sort()).toEqual(Object.keys(enCat).sort());
  });

  it("translate every error code in both languages", () => {
    const missing = codes.flatMap((c) => [
      ...(`errors.${c}` in enCat ? [] : [`en errors.${c}`]),
      ...(`errors.${c}` in nlCat ? [] : [`nl errors.${c}`]),
    ]);
    expect(codes.length).toBeGreaterThan(30);
    expect(missing).toEqual([]);
  });
});

describe("t", () => {
  it("returns the key for a missing key", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(t("missing.key")).toBe("missing.key");
    vi.restoreAllMocks();
  });

  it("fills placeholders", () => {
    expect(t("errors.unknown", { code: "x1" })).toBe("Something went wrong (x1)");
  });
});

describe("hasKey", () => {
  it("tells known keys from unknown ones without warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(hasKey("errors.wrong_pin")).toBe(true);
    expect(hasKey("warnings.nope")).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

describe("errorText", () => {
  it("translates a known code", () => {
    expect(errorText("wrong_pin")).toBe(enCat["errors.wrong_pin"]);
  });

  it("fills the code for the code unknown itself", () => {
    expect(errorText("unknown")).toBe("Something went wrong (unknown)");
  });

  it("shows the code for an unknown code", () => {
    expect(errorText("nope")).toContain("nope");
  });
});
