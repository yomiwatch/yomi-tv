# Operations

How the TV app is hosted, released and packaged. Maintainers only; for development see the [README](../README.md).

## Hosting

- The app is a static site (`npm run build` → `dist/`); the TV loads it from an https URL.
- The repository is private, so GitHub Pages is not used. The built `dist/` is served over https by Caddy on the website's VPS (yomi.watch; `TV_APP_HOST` in the website repository's `deploy/vps.env`): see "The TV app" in its `deploy/README.md` for the VPS side (the `deploy-tv` user, `yomi-tv-activate`, the keys) and for the move from the Yomi Connect VPS, which served the app until December 2026.
- `index.html` is served with `Cache-Control: no-cache` and `assets/` (hashed names) as immutable for a year, so keep Vite's hashed asset names. There is no fallback to `index.html`: the app must stay at `/` (query strings are fine). `dist/` may only hold regular files and directories (no symlinks); the VPS refuses anything else.
- **Production URL: `https://tv-app.yomi.watch`** (decided 2026-11-25). This is the URL registered with Titan; because it is an own domain, it survives a change of host. Keep it stable: pairing is stored per origin.
- Titan also asks for a test URL; it is not chosen yet (a separate subdomain keeps test pairings apart from production).
- Pairing is stored in `localStorage`, which is per origin: moving to another URL means pairing once more.
- The pairing service URL defaults to `https://connect.yomi.watch`; override it at build time with `VITE_CONNECT_URL`.
- The error codes come with the SDK (`@yomiwatch/sdk/i18n/codes.generated`), so the build does not need the server repository.

## Releasing

Publish a GitHub release with a tag like `v0.1.0` (the format `v?MAJOR.MINOR.PATCH[-suffix]` is enforced, by the workflow and by the VPS). `.github/workflows/release.yml` then:

1. runs `npm ci`, `npm test` and the typecheck on the tagged commit;
2. builds (`npm run build` with `YOMI_TV_VERSION` set to the tag: the version the app reports to the server as `tv/<version>`; a build without it takes the latest git tag, else `0.0.0`) and attaches `yomi-tv-<tag>.tar.gz` (a deterministic tarball of `dist/`), its `.sha256` and a build provenance attestation (`gh attestation verify yomi-tv-<tag>.tar.gz --repo yomiwatch/yomi-tv`);
3. signs the tarball in the `release-signing` environment (`ssh-keygen -Y sign`, namespace `yomi-tv-release`) and attaches `<asset>.sig`;
4. deploys in the `production` environment: streams `"<version> <sha256> <signature>"` and the tarball over SSH to `deploy-tv@<VPS>`, whose only command is `yomi-tv-activate`. The VPS checks the checksum and the signature (only keys in `TV_RELEASE_SIGNING_PUBKEYS`), unpacks only plain files and directories, switches `current` and checks that Caddy serves the new `index.html`; if not it switches back and the job fails.

Leave the release description empty: its `notes` job fills it from `CHANGELOG.md` (see [Release notes](#release-notes)). A description you wrote yourself is left alone.

Then, for a release that is not a prerelease, publish its user documentation by hand: no workflow does it. In the docs repo (`yomiwatch/docs`), merge into `0.x` the `main` commit that was current when you released (later commits describe what is still unreleased), commit `Merge main into 0.x: tv X.Y.Z`, push, then merge `0.x` back into `main`. The push to `0.x` deploys yomi.watch. A server release the same day shares one merge (`server X.Y.Z, tv X.Y.Z`); see `docs/releasing.md` in yomi-server.

Prereleases are built and signed but not deployed; promoting a prerelease to a release deploys the assets already attached to it. Release assets are never overwritten, and a version that is already on the VPS is refused: publish a new version. `ci.yml` runs the tests, the typecheck and the build on every push to `main` and on pull requests.

Repository settings (once):

- Environment `production`: secrets `VPS_SSH_KEY` (the private key `~/.ssh/yomi-tv-deploy`; its `.pub` is in `TV_DEPLOY_PUBKEYS`) and `VPS_KNOWN_HOSTS` (the host key lines the website's `deploy/setup-vps.sh` prints, the same as for the website); variables `VPS_HOST` (the VPS IPv4 address) and `VPS_SSH_PORT` (only if not 22).
- Environment `release-signing`: secret `RELEASE_SIGNING_KEY` (the private key `~/.ssh/yomi-tv-release-ci`; its `.pub` is in `TV_RELEASE_SIGNING_PUBKEYS`). A separate environment, so the deploy key and the signing key are never in the same job.
- Protect both environments: Deployment branches and tags, "Selected branches and tags", only tags matching `v*`, plus required reviewers. Add a tag ruleset (Settings, Rules, Rulesets) for `v*` so that only maintainers can create, move or delete release tags: GitHub runs the workflow file from the tagged commit.
- Let Dependabot open pull requests (`.github/dependabot.yml`: the pinned actions and npm packages, weekly).

Manual deploy (emergencies) and rollback, from this checkout, with your own manual deploy key and signing key (no sudo password for a deploy):

```
scripts/deploy-tv.sh --host <VPS IP> --build          # npm test + npm run build, sign, deploy
scripts/deploy-tv.sh --host <VPS IP> --list           # releases, * = live (as the admin, with sudo)
scripts/deploy-tv.sh --host <VPS IP> --switch <version>   # rollback (as the admin, with sudo)
```

The working tree must be clean (or `--force-dirty`); the version defaults to `git describe` plus `manual.<UTC time>`, e.g. `v0.1.0-manual.20261126T190400Z`, so it never collides with a release tag, and `--build` passes it to the build as `YOMI_TV_VERSION`. Defaults: login key `~/.ssh/yomi-tv-manual-deploy`, signing key `~/.ssh/yomi-connect-release`, host keys `~/.ssh/yomi-web-known_hosts` (the `VPS_KNOWN_HOSTS` lines), admin your local user name (see the comment at the top of the script for the options and environment variables). The VPS keeps every installed release, so `--switch` goes back to any of them.

What lives where: this repository builds, signs and sends a release (`release.yml`, `scripts/deploy-tv.sh`, tested by `npm run test:deploy`); the website repository sets up the VPS (`deploy/setup-vps.sh`: the `deploy-tv` user, Caddy, the trusted keys) and receives it (`deploy/tv-activate.sh`, installed as `yomi-tv-activate`, which defines the archive and header format). A change to that format needs both repositories.

### Release notes

`CHANGELOG.md` holds them, written while working: each change a viewer notices gets an entry under `## [Unreleased]` in the same commit (rules in `CLAUDE.md`).

| Step | What happens |
|------|--------------|
| While working | entries under `[Unreleased]`: New Features, Changes & Improvements, Bug Fixes, Security |
| Release or prerelease published, description empty | `scripts/changelog.sh notes vX.Y.Z` becomes the description (headings one level up), plus the *Full Changelog* link |
| `released` (a release, or a promoted prerelease) | `scripts/changelog.sh release vX.Y.Z` moves `[Unreleased]` under `[X.Y.Z] - date` and commits `Changelog: vX.Y.Z` to `main` |
| No entries | `scripts/release-notes.sh` drafts the notes from the commits (grouped by the `Area:` prefix, since the previous release tag) |

A prerelease (`-rc.1`) shows the `[Unreleased]` entries and leaves them there for the release. If the job warns "could not push the changelog", run `scripts/changelog.sh release vX.Y.Z` on `main` and commit `CHANGELOG.md`.

## Samsung Tizen package

Samsung wants a signed `.wgt` with the app inside (like Jellyfin and Emby), not a URL. `npm run package:tizen -- --version 1.0.0 --profile <name>` builds it:

1. `vite build --mode tizen` into `build/tizen/www`: one classic script (no module scripts or `crossorigin`, which are unsafe on `file://`), Samsung's `webapis.js` before it, code and CSS for Chromium 85, and file names of only letters, digits and `_` (Samsung's rule).
2. `tizen/config.xml` (with the version) and the icon go next to it.
3. With the Tizen CLI (Tizen Studio) and a certificate profile (`--profile` or `TIZEN_PROFILE`), it signs and packs `build/tizen/Yomi.wgt`; without them it stops after step 2 and prints the command.

- **Tizen 6.5 and later (Samsung TVs from 2022):** older Tizen runs Chromium 76, which lacks flexbox `gap`.
- **Package ID `Roundhay88`, app ID `Roundhay88.Yomi`:** never change them after the first store release. Keep the author certificate safe too: every update must be signed with it.
- **Version:** `[0-255].[0-255].[0-65535]`, higher with every update; it defaults to the latest git tag.
- **Origin:** the packaged app runs from `file://`, so its pairing requests to yomi-connect come from another origin than `https://tv-app.yomi.watch`; yomi-connect must allow it. yomi-server answers every origin.
- Requirements and status: [samsung-store-requirements.md](samsung-store-requirements.md).
