# yomi-tv

The Yomi TV app (TypeScript web app for TVs that run web apps; Titan OS first, Tizen and webOS later).

- Design (central document): [yomi-server/docs/superpowers/specs/2026-11-21-yomi-design.md](https://github.com/yomiwatch/yomi-server/blob/main/docs/superpowers/specs/2026-11-21-yomi-design.md)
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
- The repository is private, so GitHub Pages is not used. The built `dist/` is served over https by Caddy on the Yomi Connect VPS: see "TV app (optional)" under Deployment in the yomi-connect README (`TV_APP_HOST` in `deploy/vps.env`, the DNS record, and `deploy/deploy-tv.sh`).
- Deploy from a yomi-connect checkout next to this one: `npm run build` here, then `deploy/deploy-tv.sh --host <VPS IP> --site tv-app.yomi.watch` there (it uploads `../yomi-tv/dist` by default, or pass `--build`). Roll back with `deploy/deploy-tv.sh --host <VPS IP> --list` and `--switch <version>`.
- `index.html` is served with `Cache-Control: no-cache` and `assets/` (hashed names) as immutable for a year, so keep Vite's hashed asset names. There is no fallback to `index.html`: the app must stay at `/` (query strings are fine).
- **Production URL: `https://tv-app.yomi.watch`** (decided 2026-11-25). This is the URL registered with Titan; because it is an own domain, it survives a change of host. Keep it stable: pairing is stored per origin.
- Titan also asks for a test URL; it is not chosen yet (a separate subdomain keeps test pairings apart from production).
- Pairing is stored in `localStorage`, which is per origin: moving to another URL means pairing once more.
- The pairing service URL defaults to `https://connect.yomi.watch`; override it at build time with `VITE_CONNECT_URL`.
- `src/core/i18n/codes.generated.ts` is committed, so the build does not need the server repository.

## TV check

See [docs/tv-check.md](docs/tv-check.md).
