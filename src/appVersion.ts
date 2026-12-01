/**
 * The app version that the build puts into `__APP_VERSION__` (vite.config.ts), sent to the server as
 * `tv/<version>`: `YOMI_TV_VERSION` (set from the release tag by the release workflow and by
 * scripts/package-tizen.mjs), else the latest git tag (`git describe --tags --abbrev=0`), else "0.0.0".
 * A leading "v" is dropped. Runs in Node at build time; `gitTag` throws or returns "" without a tag.
 */
export function appVersion(env: Record<string, string | undefined>, gitTag: () => string): string {
  const strip = (v: string) => v.trim().replace(/^v/, "");
  const fromEnv = strip(env.YOMI_TV_VERSION ?? "");
  if (fromEnv) return fromEnv;
  try {
    const tag = strip(gitTag());
    if (tag) return tag;
  } catch {
    // no git, or no tag
  }
  return "0.0.0";
}
