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

Run a local yomi-server in custom-URL mode and point the app at it on `http://localhost:8443`. After changing error codes in the server, run `npm run gen-codes` (set `YOMI_SERVER_DIR` if the server is not at `../yomi-server`) and commit the regenerated `src/i18n/codes.generated.ts`.

Motion: add `?motion=<factor>` to the URL (0–3; 0 turns motion off, 1 is the default). The value is remembered in `localStorage`.

Checks: `npm test`, `npm run typecheck`, `npm run build`.

## Hosting

- The app is a static site (`npm run build` → `dist/`); the TV loads it from an https URL.
- The repository is private, so GitHub Pages is not used. Planned: a host that builds from a private repo (e.g. Cloudflare Pages: build command `npm run build`, output `dist`) on an own domain such as `app.yomi.watch`, so the URL registered with Titan survives a change of host.
- The production URL is decided before the store release.
- Pairing is stored in `localStorage`, which is per origin: moving to another URL means pairing once more.
- The pairing service URL defaults to `https://connect.yomi.watch`; override it at build time with `VITE_CONNECT_URL`.
- `src/i18n/codes.generated.ts` is committed, so the build does not need the server repository.

## TV check

See [docs/tv-check.md](docs/tv-check.md).
