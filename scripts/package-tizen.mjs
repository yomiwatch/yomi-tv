// Builds the packaged Samsung Tizen app: `vite build --mode tizen` into build/tizen/www, adds config.xml
// (tizen/config.xml with the version filled in) and the icon, then signs and packs build/tizen/Yomi.wgt
// with the Tizen CLI when it is installed.
//
//   npm run package:tizen -- --version 1.0.0 [--profile <Tizen Studio certificate profile>] [--no-build]
//
// The version defaults to the latest git tag (v1.2.3 → 1.2.3). Samsung wants [0-255].[0-255].[0-65535]
// and every update higher than the last. The certificate profile (Tizen Studio, Certificate Manager, a
// Samsung certificate) defaults to $TIZEN_PROFILE; it signs the package, and every update must be signed
// with the same author certificate.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "build/tizen");
const www = join(out, "www");

const { values } = parseArgs({
  options: {
    version: { type: "string" },
    profile: { type: "string" },
    "no-build": { type: "boolean", default: false },
  },
});

function fail(msg) {
  console.error(`package-tizen: ${msg}`);
  process.exit(1);
}

function gitVersion() {
  try {
    const tag = execFileSync("git", ["describe", "--tags", "--abbrev=0"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return tag.replace(/^v/, "").replace(/-.*$/, "");
  } catch {
    return null;
  }
}

/** Samsung's version format: [0-255].[0-255].[0-65535]. */
export function validVersion(v) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,5})$/.exec(v);
  return !!m && Number(m[1]) <= 255 && Number(m[2]) <= 255 && Number(m[3]) <= 65535;
}

const version = values.version ?? gitVersion();
if (!version) fail("no --version given and no git tag found");
if (!validVersion(version)) fail(`version ${version} is not [0-255].[0-255].[0-65535]`);

if (!values["no-build"]) {
  // The app reports the packaged version to the server (vite.config.ts reads YOMI_TV_VERSION).
  execFileSync("npx", ["vite", "build", "--mode", "tizen"], { cwd: root, stdio: "inherit", env: { ...process.env, YOMI_TV_VERSION: version } });
}
if (!existsSync(join(www, "index.html"))) fail("build/tizen/www/index.html is missing: build first");

const config = readFileSync(join(root, "tizen/config.xml"), "utf8").replace("@VERSION@", version);
writeFileSync(join(www, "config.xml"), config);
copyFileSync(join(root, "assets/brand/web-icon-512.png"), join(www, "icon.png"));

// Samsung refuses file names with characters other than letters, digits, spaces, "_" and the extension dot.
const bad = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!/^[A-Za-z0-9_ ]+(\.[A-Za-z0-9]+)*$/.test(e.name)) bad.push(relative(www, join(dir, e.name)));
    if (e.isDirectory()) walk(join(dir, e.name));
  }
})(www);
if (bad.length) fail(`file names Samsung does not accept: ${bad.join(", ")}`);

const cli = ["tizen", join(homedir(), "tizen-studio/tools/ide/bin/tizen")].find((c) => {
  try {
    execFileSync(c, ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
});
const profile = values.profile ?? process.env.TIZEN_PROFILE;

if (!cli || !profile) {
  console.log(`\nbuild/tizen/www is ready (version ${version}), not packed:`);
  if (!cli) console.log("- the Tizen CLI was not found (install Tizen Studio, or put `tizen` on the PATH)");
  if (!profile) console.log("- no certificate profile: pass --profile <name> or set TIZEN_PROFILE");
  console.log(`Then: tizen package -t wgt -s <profile> -o ${relative(root, out)} -- ${relative(root, www)}`);
  process.exit(0);
}

for (const f of readdirSync(out)) if (f.endsWith(".wgt")) rmSync(join(out, f));
execFileSync(cli, ["package", "-t", "wgt", "-s", profile, "-o", out, "--", www], { stdio: "inherit" });
const wgt = readdirSync(out).find((f) => f.endsWith(".wgt"));
if (!wgt) fail("the Tizen CLI made no .wgt");
console.log(`\n${relative(root, resolve(out, wgt))} (version ${version})`);
