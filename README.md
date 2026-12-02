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

Run a local yomi-server in custom-URL mode and point the app at it on `http://localhost:8443`. The error codes the app translates come from the SDK (`@yomiwatch/sdk/i18n/codes.generated`, see [yomi-sdk-typescript](https://github.com/yomiwatch/yomi-sdk-typescript)); after a new code, update the SDK version and add the translations in `src/i18n/en.json` and `nl.json`.

Motion: add `?motion=<factor>` to the URL (0–3; 0 turns motion off, 1 is the default). The value is remembered in `localStorage`.

Checks: `npm test`, `npm run typecheck`, `npm run build`.

## Shared core

The shared core (API client, pairing, playback, i18n logic) is the SDK `@yomiwatch/sdk` ([yomi-sdk-typescript](https://github.com/yomiwatch/yomi-sdk-typescript), MPL-2.0), also used by the web version in yomi-server. It imports only `solid-js` and `hls.js`; the SDK's own `src/boundary.test.ts` checks this. A change to the core is made in the SDK, released as a new version, and then taken up here and in yomi-server.

## Hosting, releases and store packages

See [docs/operations.md](docs/operations.md): the hosting on the Yomi Connect VPS (`https://tv-app.yomi.watch`), the release workflow and the Samsung Tizen package.

## TV check

See [docs/tv-check.md](docs/tv-check.md).

## License

The Yomi TV app is licensed under the [Mozilla Public License 2.0](LICENSE) (MPL-2.0), like the
shared core in [yomi-sdk-typescript](https://github.com/yomiwatch/yomi-sdk-typescript). The
license covers the code; the Yomi name and logo (`assets/brand`) are not licensed for use in
other apps.
