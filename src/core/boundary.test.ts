import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const coreDir = resolve(__dirname);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("core boundary", () => {
  it("imports nothing outside core but solid-js and hls.js", () => {
    const offenders: string[] = [];
    for (const file of sources(coreDir)) {
      const text = readFileSync(file, "utf8");
      const specs = [...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]);
      for (const spec of specs) {
        const ok = spec.startsWith(".")
          ? !relative(coreDir, resolve(dirname(file), spec)).startsWith("..")
          : spec === "solid-js" || spec === "hls.js";
        if (!ok) offenders.push(`${relative(coreDir, file)}: ${spec}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
