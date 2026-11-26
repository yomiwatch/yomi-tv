import type { Capabilities } from "../api/types";

export interface CapsEnv {
  isTypeSupported(mime: string): boolean;
  decodingInfo?(cfg: MediaDecodingConfiguration): Promise<{ supported: boolean }>;
}

// Each server name maps to alternative MIME strings; any one supported suffices.
const VIDEO: [string, string[]][] = [
  ["h264", ['video/mp4; codecs="avc1.640028"']],
  ["hevc", ['video/mp4; codecs="hvc1.1.6.L120.90"', 'video/mp4; codecs="hev1.1.6.L120.90"']],
  ["hevc-main10", ['video/mp4; codecs="hvc1.2.4.L153.B0"', 'video/mp4; codecs="hev1.2.4.L153.B0"']],
  ["vp9", ['video/webm; codecs="vp09.02.51.10"']],
  ["av1", ['video/mp4; codecs="av01.0.12M.10"']],
];

const AUDIO: [string, string[]][] = [
  ["aac", ['audio/mp4; codecs="mp4a.40.2"']],
  ["ac3", ['audio/mp4; codecs="ac-3"']],
  ["eac3", ['audio/mp4; codecs="ec-3"']],
  ["opus", ['audio/mp4; codecs="opus"']],
  ["flac", ['audio/mp4; codecs="flac"']],
  ["dts", ['audio/mp4; codecs="dtsc"']],
  ["truehd", ['audio/mp4; codecs="mlpa"']],
];

const HEVC_MAIN10 = 'video/mp4; codecs="hvc1.2.4.L153.B0"';
const DOLBY_VISION = 'video/mp4; codecs="dvh1.05.06"';

export async function detectCapabilities(env: CapsEnv): Promise<Capabilities> {
  const safeType = (mime: string): boolean => {
    try {
      return Boolean(env.isTypeSupported(mime));
    } catch {
      return false;
    }
  };
  const pick = (table: [string, string[]][]) =>
    table.filter(([, mimes]) => mimes.some(safeType)).map(([name]) => name);

  const decodes = async (video: VideoConfiguration): Promise<boolean> => {
    if (!env.decodingInfo) return false;
    try {
      return Boolean((await env.decodingInfo({ type: "media-source", video })).supported);
    } catch {
      return false;
    }
  };
  const uhd = { width: 3840, height: 2160, bitrate: 25_000_000, framerate: 24 };
  const hdr = (transferFunction: TransferFunction): VideoConfiguration => ({
    contentType: HEVC_MAIN10, ...uhd,
    hdrMetadataType: "smpteSt2086", colorGamut: "rec2020", transferFunction,
  });

  const [h2644k, hevc4k, hdr10, hlg] = await Promise.all([
    decodes({ contentType: 'video/mp4; codecs="avc1.640033"', ...uhd }),
    decodes({ contentType: HEVC_MAIN10, ...uhd }),
    decodes(hdr("pq")),
    decodes(hdr("hlg")),
  ]);

  return {
    video: pick(VIDEO),
    audio: pick(AUDIO),
    hdr10,
    hlg,
    dolbyVision: safeType(DOLBY_VISION),
    maxWidth: h2644k || hevc4k ? 3840 : 1920,
  };
}

export function browserCapsEnv(): CapsEnv {
  return {
    isTypeSupported: (mime) =>
      typeof MediaSource !== "undefined" && MediaSource.isTypeSupported(mime),
    decodingInfo:
      typeof navigator !== "undefined" && navigator.mediaCapabilities
        ? (cfg) => navigator.mediaCapabilities.decodingInfo(cfg)
        : undefined,
  };
}
