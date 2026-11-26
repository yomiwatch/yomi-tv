import { describe, expect, it } from "vitest";
import { detectCapabilities } from "./detect";

const TRIAL = ["avc1.640028", "hvc1.1.6.L120.90", "hvc1.2.4.L153.B0", "vp09.02.51.10",
  "mp4a.40.2", "ac-3", "ec-3", "opus", "flac", "dtsc"];

const trialEnv = {
  isTypeSupported: (m: string) => TRIAL.some((c) => m.includes(`"${c}"`)),
  decodingInfo: async (cfg: MediaDecodingConfiguration) => ({
    supported: (cfg.video as VideoConfiguration).transferFunction !== "hlg",
  }),
};

describe("detectCapabilities", () => {
  it("maps the TV-trial set", async () => {
    expect(await detectCapabilities(trialEnv)).toEqual({
      video: ["h264", "hevc", "hevc-main10", "vp9"],
      audio: ["aac", "ac3", "eac3", "opus", "flac", "dts"],
      hdr10: true, hlg: false, dolbyVision: false, maxWidth: 3840,
    });
  });

  it("omits a codec whose check throws", async () => {
    const caps = await detectCapabilities({
      ...trialEnv,
      isTypeSupported: (m) => {
        if (m.includes("flac")) throw new Error("boom");
        return trialEnv.isTypeSupported(m);
      },
    });
    expect(caps.audio).not.toContain("flac");
    expect(caps.audio).toContain("opus");
  });

  it("defaults without decodingInfo", async () => {
    const caps = await detectCapabilities({ isTypeSupported: trialEnv.isTypeSupported });
    expect(caps.maxWidth).toBe(1920);
    expect(caps.hdr10).toBe(false);
    expect(caps.hlg).toBe(false);
  });
});
