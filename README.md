# yomi-app

The Yomi TV app (TypeScript web app, Titan OS first).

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

Checks: `npm test`, `npm run typecheck`, `npm run build`.

## Hosting

- Test URL: GitHub Pages of `yomiwatch/yomi-app`, deployed by `.github/workflows/pages.yml` on every push to `main` (or by hand via "Run workflow"). The workflow runs tests, typecheck and build first.
- Before the first deploy, set the repository's Pages source to "GitHub Actions" (Settings → Pages → Build and deployment → Source); otherwise the deploy job fails.
- The production URL is decided before the store release.
- Pairing is stored in `localStorage`, which is per origin: moving to another URL means pairing once more.
- The pairing service URL defaults to `https://connect.yomi.watch`; override it at build time with `VITE_CONNECT_URL`.
- `src/i18n/codes.generated.ts` is committed, so the build does not need the server repository.

## TV check

See [docs/tv-check.md](docs/tv-check.md).
