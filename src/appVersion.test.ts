import { appVersion } from "./appVersion";

describe("appVersion", () => {
  const noGit = () => {
    throw new Error("not a git checkout");
  };

  it("takes YOMI_TV_VERSION (set by the release workflow and the package script), without a v", () => {
    expect(appVersion({ YOMI_TV_VERSION: "v1.2.3" }, () => "v0.9.0")).toBe("1.2.3");
    expect(appVersion({ YOMI_TV_VERSION: "1.3.0-rc.1" }, noGit)).toBe("1.3.0-rc.1");
  });

  it("falls back to the latest git tag", () => {
    expect(appVersion({}, () => "v1.4.0\n")).toBe("1.4.0");
    expect(appVersion({ YOMI_TV_VERSION: " " }, () => "v1.4.0-rc.2")).toBe("1.4.0-rc.2");
  });

  it("is 0.0.0 without either", () => {
    expect(appVersion({}, noGit)).toBe("0.0.0");
    expect(appVersion({}, () => "")).toBe("0.0.0");
  });
});
