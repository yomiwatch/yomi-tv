# yomi-tv

The Yomi TV app (TypeScript web app for TVs that run web apps; Titan OS first, Tizen and webOS later).

- Design decisions: [docs/design.md](docs/design.md)
- Server: [yomi-server](https://github.com/yomiwatch/yomi-server)
- Pairing service: [yomi-connect](https://github.com/yomiwatch/yomi-connect)
- TV test: [yomi-test](https://github.com/yomiwatch/yomi-test)

## Development

Requires Node 24.

```
npm install
npm run dev
```

Run a local yomi-server in custom-URL mode and point the app at it on `http://localhost:8443`. After changing error codes in the server, run `npm run gen-codes` (set `YOMI_SERVER_DIR` if the server is not at `../yomi-server`) and commit the regenerated `src/core/i18n/codes.generated.ts`.

Motion: add `?motion=<factor>` to the URL (0–3; 0 turns motion off, 1 is the default). The value is remembered in `localStorage`.

Checks: `npm test`, `npm run typecheck`, `npm run build`.

## Shared core

`src/core` holds the non-UI code: the API client, playback session, capabilities, pairing flows, storage and the i18n logic with the error codes.
`yomi-server/web/app` builds it too, so a change here must also pass `cd ../yomi-server/web/app && npm test && npm run build`.
Boundary rule: `src/core` imports only from itself, `solid-js` and `hls.js` (`src/core/boundary.test.ts` checks this).

## Hosting

- The app is a static site (`npm run build` → `dist/`); the TV loads it from an https URL.
- The repository is private, so GitHub Pages is not used. The built `dist/` is served over https by Caddy on the Yomi Connect VPS (`TV_APP_HOST` in yomi-connect's `deploy/vps.env`): see "TV app" in yomi-connect's `docs/operations.md` for the VPS side (the `deploy-tv` user, `yomi-tv-activate`, the keys).
- `index.html` is served with `Cache-Control: no-cache` and `assets/` (hashed names) as immutable for a year, so keep Vite's hashed asset names. There is no fallback to `index.html`: the app must stay at `/` (query strings are fine). `dist/` may only hold regular files and directories (no symlinks); the VPS refuses anything else.
- **Production URL: `https://tv-app.yomi.watch`** (decided 2026-11-25). This is the URL registered with Titan; because it is an own domain, it survives a change of host. Keep it stable: pairing is stored per origin.
- Titan also asks for a test URL; it is not chosen yet (a separate subdomain keeps test pairings apart from production).
- Pairing is stored in `localStorage`, which is per origin: moving to another URL means pairing once more.
- The pairing service URL defaults to `https://connect.yomi.watch`; override it at build time with `VITE_CONNECT_URL`.
- `src/core/i18n/codes.generated.ts` is committed, so the build does not need the server repository.

## Releasing

Publish a GitHub release with a tag like `v0.1.0` (the format `v?MAJOR.MINOR.PATCH[-suffix]` is enforced, by the workflow and by the VPS). `.github/workflows/release.yml` then:

1. runs `npm ci`, `npm test` and the typecheck on the tagged commit;
2. builds (`npm run build`) and attaches `yomi-tv-<tag>.tar.gz` (a deterministic tarball of `dist/`), its `.sha256` and a build provenance attestation (`gh attestation verify yomi-tv-<tag>.tar.gz --repo yomiwatch/yomi-tv`);
3. signs the tarball in the `release-signing` environment (`ssh-keygen -Y sign`, namespace `yomi-tv-release`) and attaches `<asset>.sig`;
4. deploys in the `production` environment: streams `"<version> <sha256> <signature>"` and the tarball over SSH to `deploy-tv@<VPS>`, whose only command is `yomi-tv-activate`. The VPS checks the checksum and the signature (only keys in `TV_RELEASE_SIGNING_PUBKEYS`), unpacks only plain files and directories, switches `current` and checks that Caddy serves the new `index.html`; if not it switches back and the job fails.

Prereleases are built and signed but not deployed; promoting a prerelease to a release deploys the assets already attached to it. Release assets are never overwritten, and a version that is already on the VPS is refused: publish a new version. `ci.yml` runs the tests, the typecheck and the build on every push to `main` and on pull requests.

Repository settings (once):

- Environment `production`: secrets `VPS_SSH_KEY` (the private key `~/.ssh/yomi-tv-deploy`; its `.pub` is in `TV_DEPLOY_PUBKEYS`) and `VPS_KNOWN_HOSTS` (the host key lines `setup-vps.sh` prints, the same as for yomi-connect); variables `VPS_HOST` (the VPS IPv4 address) and `VPS_SSH_PORT` (only if not 22).
- Environment `release-signing`: secret `RELEASE_SIGNING_KEY` (the private key `~/.ssh/yomi-tv-release-ci`; its `.pub` is in `TV_RELEASE_SIGNING_PUBKEYS`). A separate environment, so the deploy key and the signing key are never in the same job.
- Protect both environments: Deployment branches and tags, "Selected branches and tags", only tags matching `v*`, plus required reviewers. Add a tag ruleset (Settings, Rules, Rulesets) for `v*` so that only maintainers can create, move or delete release tags: GitHub runs the workflow file from the tagged commit.
- Let Dependabot open pull requests (`.github/dependabot.yml`: the pinned actions and npm packages, weekly).

Manual deploy (emergencies), from a yomi-connect checkout next to this one, with your own manual deploy key and signing key (no sudo password):

```
deploy/deploy-tv.sh --host <VPS IP> --build          # npm test + npm run build here, sign, deploy
deploy/deploy-tv.sh --host <VPS IP> --list           # releases, * = live (as the admin, with sudo)
deploy/deploy-tv.sh --host <VPS IP> --switch <version>   # rollback
```

The working tree must be clean (or `--force-dirty`); the version defaults to `git describe` plus `manual.<UTC time>`, e.g. `v0.1.0-manual.20261126T190400Z`.

## Samsung Tizen package

Samsung wants a signed `.wgt` with the app inside (like Jellyfin and Emby), not a URL. `npm run package:tizen -- --version 1.0.0 --profile <name>` builds it:

1. `vite build --mode tizen` into `build/tizen/www`: one classic script (no module scripts or `crossorigin`, which are unsafe on `file://`), Samsung's `webapis.js` before it, code and CSS for Chromium 85, and file names of only letters, digits and `_` (Samsung's rule).
2. `tizen/config.xml` (with the version) and the icon go next to it.
3. With the Tizen CLI (Tizen Studio) and a certificate profile (`--profile` or `TIZEN_PROFILE`), it signs and packs `build/tizen/Yomi.wgt`; without them it stops after step 2 and prints the command.

- **Tizen 6.5 and later (Samsung TVs from 2022):** older Tizen runs Chromium 76, which lacks flexbox `gap`.
- **Package ID `ZaCtB37GiK`, app ID `ZaCtB37GiK.Yomi`:** never change them after the first store release. Keep the author certificate safe too: every update must be signed with it.
- **Version:** `[0-255].[0-255].[0-65535]`, higher with every update; it defaults to the latest git tag.
- **Origin:** the packaged app runs from `file://`, so its pairing requests to yomi-connect come from another origin than `https://tv-app.yomi.watch`; yomi-connect must allow it. yomi-server answers every origin.
- Requirements and status: [docs/samsung-store-requirements.md](docs/samsung-store-requirements.md).

## TV check

See [docs/tv-check.md](docs/tv-check.md).
