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
