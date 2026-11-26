// The viewer's download throughput, measured from the stream's own fragments
// (not hls.bandwidthEstimate, which reports a made-up value until it has data),
// and remembered for a while so the next title starts at the right step.
import type { KeyValueStore } from "../storage";

export interface Throughput {
  sample(bytes: number, ms: number): void;
  /** kbit/s, null until 3 samples */
  kbps(): number | null;
}

/** Σbits / Σms over the last `window` samples, once there are `minSamples`. */
export function createThroughput(window = 5, minSamples = 3): Throughput {
  const samples: [bytes: number, ms: number][] = [];
  return {
    sample(bytes, ms) {
      samples.push([bytes, ms]);
      if (samples.length > window) samples.shift();
    },
    kbps() {
      if (samples.length < minSamples) return null;
      let bytes = 0;
      let ms = 0;
      for (const [b, m] of samples) {
        bytes += b;
        ms += m;
      }
      return ms > 0 ? Math.round((bytes * 8) / ms) : null;
    },
  };
}

/** False for what says nothing about the link: the init segment (tiny) and a fragment under 20 ms (from a cache). */
export function countsAsSample(sn: number | "initSegment", ms: number): boolean {
  return sn !== "initSegment" && ms >= 20;
}

export const BANDWIDTH_KEY = "bandwidth";
export const BANDWIDTH_MAX_AGE_MS = 30 * 60_000;

/** The stored estimate when younger than BANDWIDTH_MAX_AGE_MS, else null; a broken value → null. */
export function rememberedBandwidth(store: KeyValueStore, now: number): number | null {
  try {
    const v = JSON.parse(store.get(BANDWIDTH_KEY) ?? "null");
    if (typeof v?.kbps === "number" && v.kbps > 0 && typeof v.at === "number" && now - v.at < BANDWIDTH_MAX_AGE_MS)
      return v.kbps;
  } catch {
    /* broken value */
  }
  return null;
}

export function rememberBandwidth(store: KeyValueStore, kbps: number, now: number): void {
  store.set(BANDWIDTH_KEY, JSON.stringify({ kbps, at: now }));
}
