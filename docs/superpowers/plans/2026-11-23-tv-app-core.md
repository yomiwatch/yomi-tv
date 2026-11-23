# Yomi TV App — Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Solid TV app that pairs with a Yomi server, lets a profile choose, shows home and detail pages and plays titles via hls.js, built so that it runs well on the Philips Titan OS TV (Chromium 112, armv7).

**Architecture:** One static single-page app (Vite build, relative base). Pure TypeScript cores (focus engine, API client, capability mapping, pairing state machines, player session logic) are unit-tested without a browser; thin Solid components render the screens from the design. Everything platform-specific (keys, storage, exit) sits behind `src/platform/`.

**Tech Stack:** Solid 1.9, TypeScript 5.8, Vite 6, Vitest 3 (jsdom), hls.js 1.7.4, `@fontsource/inter`.

**Spec:** `docs/superpowers/specs/2026-11-23-tv-app-core-design.md` (read it first). Product design: `yomi-server/docs/superpowers/specs/2026-11-21-yomi-design.md` § "2. TV app". API contract: `yomi-server/README.md` § "TV API" and "Error codes"; response types in `yomi-server/internal/catalog/catalog.go` (`Item`, `Detail`, `Home`, `AudioTrack`, `SubtitleTrack`, `Progress`, `Images`) and `internal/httpapi/tv_play.go` (`startPlay`). Screen designs: `docs/design-reference/` (exact pixel values, colours, Dutch copy).

## Global Constraints

- Build target **ES2020**, `tsconfig` `target`/`lib` ES2020 + DOM; no API newer than **Chromium 112**.
- Screen is **1920×1080, pixel ratio 1**; all sizes in px as in the designs.
- Colours: background/menu `#0B0D10`, surfaces `#15181E` / `#101317` / `#171A20`, amber `#F2B544`, text `#F3F4F6`, secondary `#C9CDD5`, muted `#A3A8B3`, error `#F08A8A`; profile colours amber `#F2B544`, green `#7CC8B8`, blue `#8FB3F0`, purple `#C3A8F0`, pink `#F0A8C0`, coral `#F29B7E`, lime `#B9D77E`, sand `#D8C8A4` (keys as the server sends them: `amber`, `green`, `blue`, `purple`, `pink`, `coral`, `lime`, `sand`).
- Font **Inter** self-hosted via `@fontsource/inter` (weights 400/500/600/700); no requests to Google Fonts.
- Focus ring: white, **5 px, 5 px offset**, outside the element; text on buttons never wraps (`white-space: nowrap`).
- All code, identifiers and English strings in **English**; Dutch in `src/i18n/nl.json`. Language: `nl` when `navigator.language` starts with `nl`, else `en`.
- Server errors are shown only via `t("errors.<code>")`, never the server's `error` text.
- Focus moves change only `transform` and `opacity` (no width/left/top animation on key press); exception: the focused block's width switch 360↔960 px, which is a single class change.
- Dependencies pinned exactly: `solid-js 1.9.20`, `@solidjs/router` **not used** (see Task 5), `vite 6.4.6`, `vite-plugin-solid 2.11.17`, `vitest 3.2.7`, `typescript 5.8.3`, `jsdom 26.1.0`, `@solidjs/testing-library 0.8.10`, `@fontsource/inter 5.3.0`, `hls.js 1.7.4`, `@types/node 24.19.2`. Node ≥ 24.
- Connect base URL `import.meta.env.VITE_CONNECT_URL ?? "https://connect.yomi.watch"`.
- Polling: Connect pairing every **2 s**; local-code exchange every **7 s**; progress every **10 s** while playing; keepalive every **30 s** while paused.
- Safety net: at most **4** play attempts per title start; **3 stalls within 60 s** = failure.
- Image widths requested: backdrop **1920** (hero/background) and **960** (blocks), logo **640** (hero) and **300** (blocks, player), still **960**, poster **248**; via `?w=` (the server ignores it until it supports it).

## Review Focus

1. **Server unreachable mid-use** (Wi-Fi drop, server restart): every screen shows its error state with "Try again", the player stops cleanly; never a blank screen or endless spinner. → tests in Task 3 (network error type) and Task 5 (startup), Task 12 (player network fatal).
2. **Token revoked**: a `401` on a session route means the session is gone → re-check `GET /server` with the device token; `401` there too → clear pairing, go to pairing with the "unpaired" message; otherwise → profile selection. → test in Task 5.
3. **Held arrow key / key repeat on long rows**: focus moves one step per keydown event, never skips past the end, and stays responsive (no per-key layout reads). → test in Task 2 (repeat at row end) and Task 9 (no `getBoundingClientRect` in the row's key path).
4. **Missing metadata**: no logo → title as text; no backdrop → plain `#15181E` block; no overview/year → line omitted; episode without title → `Episode N`. → tests in Task 9 (Block) and Task 11.
5. **Empty data**: empty *Continue watching*, empty library, a season with no episodes, a series with no `nextEpisode`. → tests in Task 10 and Task 11.

---

## File Structure

```
index.html                      app shell (1920×1080 root, no inline script)
vite.config.ts  tsconfig.json  package.json
scripts/gen-codes.mjs           error codes → src/i18n/codes.generated.ts
.github/workflows/pages.yml     test deployment
src/
  main.tsx  App.tsx             bootstrap, screen switch
  theme/tokens.css  theme/global.css
  i18n/index.ts en.json nl.json codes.generated.ts (generated, committed)
  platform/keys.ts titan.ts desktop.ts storage.ts index.ts
  nav/engine.ts  nav/solid.tsx
  api/types.ts errors.ts http.ts tv.ts connect.ts images.ts
  caps/detect.ts
  state/app.ts                  pairing/profile/session state, navigation stack
  pairing/connectFlow.ts localFlow.ts
  screens/Pairing.tsx ManualAddress.tsx Profiles.tsx Pin.tsx Home.tsx Detail.tsx Player.tsx ErrorScreen.tsx
  ui/MenuRail.tsx Row.tsx Block.tsx Button.tsx CodeBoxes.tsx Keyboard.tsx Loading.tsx Toast.tsx
  player/session.ts recovery.ts timeline.ts tracks.ts hlsAdapter.ts
  player/ui/Controls.tsx AudioPanel.tsx SettingsPanel.tsx NextEpisode.tsx
```

Tests sit next to their files as `*.test.ts(x)`.

---

### Task 0: Project scaffold, theme and translations

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/test-setup.ts`, `src/theme/tokens.css`, `src/theme/global.css`, `scripts/gen-codes.mjs`, `src/i18n/index.ts`, `src/i18n/en.json`, `src/i18n/nl.json`, `src/i18n/i18n.test.ts`, `src/i18n/codes.generated.ts`
- Modify: `.gitignore` (add `node_modules/`, `dist/`; keep the existing `.superpowers/` line), `README.md` (development section)

**Interfaces:**
- Produces: `t(key: string, params?: Record<string, string | number>): string`, `lang(): "en" | "nl"`, `errorText(code: string): string` (= `t("errors."+code)` with fallback `t("errors.unknown", {code})`), CSS custom properties `--bg --surface --surface-2 --surface-3 --amber --text --text-2 --text-3 --error` and `--profile-<key>`.

- [ ] **Step 1:** Create `package.json` (name `yomi-app`, `"type": "module"`, `engines.node >=24`, scripts: `dev` = `vite`, `build` = `vite build`, `test` = `vitest run`, `typecheck` = `tsc --noEmit`, `gen-codes` = `node scripts/gen-codes.mjs`) with the pinned versions from Global Constraints; `npm install`.
- [ ] **Step 2:** `vite.config.ts`: `base: "./"`, `build.target: "es2020"`, `build.assetsInlineLimit: 0`, `modulePreload: { polyfill: false }`, `test: { environment: "jsdom", globals: true, setupFiles: ["./src/test-setup.ts"] }`. `tsconfig.json` as the admin UI's (`yomi-server/web/admin/tsconfig.json`) but `target`/`lib` `ES2020`.
- [ ] **Step 3:** `scripts/gen-codes.mjs`: read `../yomi-server/internal/apierr/codes.go` (path overridable with env `YOMI_SERVER_DIR`); take the codes from the start of the file up to the line `// --- admin API` (shared + TV sections only); append the Connect codes the TV can meet that the server does not already have: `pairing_unknown`, `pairing_code_expired`, `too_many_pending_codes` (deduplicated). Write `export const codes = [...] as const;` to `src/i18n/codes.generated.ts`. The generated file is committed, so CI does not need the server repo; the script fails if it finds no codes.
- [ ] **Step 4: Write the failing test** `src/i18n/i18n.test.ts`:
  - `en.json` and `nl.json` have identical key sets.
  - for every `c` of `codes`: `en["errors."+c]` and `nl["errors."+c]` exist.
  - `t("missing.key")` returns `"missing.key"`.
  - `errorText("nope")` contains `"nope"` (the unknown-code fallback shows the code).
- [ ] **Step 5:** Run `npx vitest run src/i18n` — expect FAIL.
- [ ] **Step 6:** Implement `src/i18n/index.ts` modelled on `yomi-server/web/admin/src/i18n/index.ts` (same `t`, `{name}` placeholders, `.one/.other` plurals), but language from `navigator.language` only (no language switch, no storage). Fill both catalogs with every `errors.*` key plus `errors.unknown` ("Something went wrong ({code})" / "Er ging iets mis ({code})") and `errors.network` ("Can't reach your server" / "Je server is niet bereikbaar").
- [ ] **Step 7:** `tokens.css` with the custom properties above; `global.css`: `html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:var(--bg);color:var(--text);font-family:Inter,sans-serif}`, `*{box-sizing:border-box}`, `:focus{outline:none}`, `button{font:inherit}`; import `@fontsource/inter/{400,500,600,700}.css` in `main.tsx`. `App.tsx` renders a placeholder `<h1>Yomi</h1>`.
- [ ] **Step 8:** Run `npm test && npm run typecheck && npm run build` — all pass; `dist/index.html` references `./assets/...` (relative).
- [ ] **Step 9:** README: "Development" section (Node 24, `npm install`, `npm run dev`, local yomi-server in custom-URL mode on `http://localhost:8443`, `npm run gen-codes` after server code changes). Commit `Scaffold the TV app: Vite, Solid, theme and translations`.

---

### Task 1: Platform layer

**Files:**
- Create: `src/platform/keys.ts`, `src/platform/titan.ts`, `src/platform/desktop.ts`, `src/platform/storage.ts`, `src/platform/index.ts`, `src/platform/platform.test.ts`

**Interfaces:**
- Produces:
  - `type Key = "up"|"down"|"left"|"right"|"ok"|"back"|"playPause"|"play"|"pause"|"info"|"red"|"green"|"yellow"|"blue"|"digit0"…"digit9"`
  - `interface Platform { name: "titan" | "desktop"; mapKey(e: KeyboardEvent): Key | null; exit(): void; deviceName(): string; storage: KeyValueStore }`
  - `interface KeyValueStore { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }`
  - `detectPlatform(userAgent: string): Platform`, `platform: Platform` (singleton from `navigator.userAgent`)
  - `onKey(handler: (k: Key, e: KeyboardEvent) => void): () => void` — one global `keydown` listener; calls `preventDefault()` for every mapped key.

- [ ] **Step 1: Write the failing tests** `platform.test.ts`:
  - `detectPlatform("Mozilla/5.0 … TitanOS/3.0 … Philips, OLED760").name === "titan"`; a desktop Chrome UA → `"desktop"`.
  - Titan `mapKey`: `keyCode 8` → `"back"`, `403/404/405/406` → `red/green/yellow/blue`, `37/38/39/40` → `left/up/right/down`, `13` → `ok`, `key "MediaPlayPause"` or `keyCode 179` → `playPause`, `keyCode 415` → `play`, `keyCode 19` → `pause`, `keyCode 457` → `info`, `48..57` → `digit0..9`.
  - Desktop `mapKey`: `ArrowUp…` → arrows, `Enter` → `ok`, `Backspace` and `Escape` → `back`, `" "` → `playPause`, `"i"` → `info`, digits → `digitN`; any other key → `null`.
  - `storage`: get/set/remove round-trip; when `localStorage` throws, `get` returns `null` and `set` does not throw.
  - Titan `deviceName()` → `"Philips TV"` when the UA contains `Philips`, else `"TV"`; desktop → `"Browser"`.
- [ ] **Step 2:** Run `npx vitest run src/platform` — FAIL.
- [ ] **Step 3:** Implement. Titan `exit()` calls `window.close()`; desktop `exit()` does nothing. Add a comment in `titan.ts` that arrows/OK/media keys are unconfirmed until the DevView round. Storage keys are prefixed `yomi.`.
- [ ] **Step 4:** Run — PASS. Commit `Platform layer: keys, storage, exit`.

---

### Task 2: Focus engine

**Files:**
- Create: `src/nav/engine.ts`, `src/nav/engine.test.ts`, `src/nav/solid.tsx`, `src/nav/solid.test.tsx`

**Interfaces:**
- Produces (engine, pure TS):
  - `type Dir = "up" | "down" | "left" | "right"`
  - `type NodeKind = "row" | "column" | "grid" | "leaf"`
  - `interface NodeOptions { kind: NodeKind; columns?: number; remember?: boolean /* default true */; entry?: () => number /* child index to enter at; overrides memory */; onFocus?: () => void; onOk?: () => void }`
  - `createFocusTree(): FocusTree` with
    - `add(id: string, parentId: string | null, index: number, opts: NodeOptions): void` (parent `null` = root; one root)
    - `remove(id: string): void` (if it held focus, focus moves to the nearest sibling, else the parent's entry)
    - `focus(id: string): void` (a container id focuses its entry leaf; an id that is not registered yet is kept as *pending* and focused as soon as it is added — used to restore focus after async data loads; a later `move`/`focus` cancels it)
    - `move(dir: Dir): boolean` (false = nothing in that direction; focus unchanged)
    - `ok(): void` (calls the focused leaf's `onOk`)
    - `current: () => string | null` (Solid signal accessor)
    - `childIndexOf(containerId: string): number` (index of the child on the focus path, or remembered child)
- Produces (Solid binding): `<FocusRoot>` (creates the tree, wires `onKey` arrows/ok), `<FocusNode id kind columns? remember? entry? index>` (registers with the nearest parent from context), `useFocused(id): () => boolean`, `useFocusTree(): FocusTree`.

Move algorithm (the one thing the tests do not fully pin):
```
from the focused leaf, walk up: for each ancestor container C with the child X on the path:
  row:    left/right → X.index ∓/± 1
  column: up/down    → X.index ∓/± 1
  grid:   left/right → ±1 but not across a row boundary; up/down → ±columns,
          down into a shorter last row → last child
  if the target index exists → descend into it (entry(), else remembered child if remember, else 0)
                                until a leaf; focus it; return true
  else continue to C's parent
reached the root → return false
```

- [ ] **Step 1: Write the failing tests** `engine.test.ts` (tree: root column [menu column(3 leaves), content column [row A(5), row B(3)]] wrapped in a root row [menu, content]):
  - `move("right")` from A[0] → A[1]; at A[4] `move("right")` returns `false` and focus stays (held key at the row end).
  - `move("left")` from A[0] → the menu (its remembered or first leaf).
  - `move("down")` from A[3] → B[0] on first visit; back `move("up")` → A[3] (remembered); with `remember: false` on A → A[0].
  - `entry: () => 2` on B → entering B lands on B[2] even after B[1] was focused before.
  - grid with `columns: 6` and 8 children: from child 1 `down` → 7; from child 5 `down` → 7 (shorter last row); from 6 `left` → `false` within the grid (bubbles).
  - `remove` of the focused leaf → focus on the next sibling (or previous if it was last).
  - `ok()` calls only the focused leaf's `onOk`.
  - `focus("B/2")` before `B` exists → focus unchanged; after adding `B` with 3 leaves → focus on `B/2`; a `move` in between cancels the pending focus.
  - 1000 consecutive `move("right")` on a 1000-leaf row complete in < 50 ms (no quadratic work).
- [ ] **Step 2:** Run `npx vitest run src/nav/engine.test.ts` — FAIL.
- [ ] **Step 3:** Implement `engine.ts` (maps of nodes; children arrays ordered by `index`; no DOM).
- [ ] **Step 4:** Run — PASS.
- [ ] **Step 5: Write the failing test** `solid.test.tsx`: render `<FocusRoot><FocusNode id="r" kind="row" index={0}>` with three leaves; dispatch `keydown ArrowRight` on `window`; the second leaf's `useFocused` becomes true; a leaf in a `<Show>` that unmounts is removed from the tree.
- [ ] **Step 6:** Implement `solid.tsx` (context carries the parent id; `onCleanup` → `remove`). Run — PASS. Commit `Focus engine with structured navigation`.

---

### Task 3: API client

**Files:**
- Create: `src/api/types.ts`, `src/api/errors.ts`, `src/api/http.ts`, `src/api/tv.ts`, `src/api/connect.ts`, `src/api/images.ts`, `src/api/api.test.ts`

**Interfaces:**
- Produces:
  - `types.ts`: TS mirrors of the server JSON: `Item`, `Detail`, `Home`, `Progress`, `Images`, `AudioTrack`, `SubtitleTrack`, `Profile {id, name, color, hasPin}`, `ServerInfo {name, version, profiles}`, `Capabilities {video, audio, hdr10, hlg, dolbyVision, maxWidth}`, `PlayRequest {itemId, startSeconds, audioIndex: number | null, subtitleIndex: number | null}`, `PlayResponse {sessionId, playlistUrl, startSeconds, actualStartSeconds?, durationS, decision: Decision, subtitles: PlaySubtitle[]}`, `Decision {method: "remux"|"audio"|"video", videoCodec, audioCodec, audioIndex, audioChannels, subtitle: ""|"vtt"|"burnIn", subtitleIndex, warnings: {code, message}[]}`, `PlaySubtitle {index, language, title?, url}`, `PairStart {code, pollToken, expiresAt}`. Field names exactly as in `catalog.go` / `tv_play.go` (camelCase).
  - `errors.ts`: `class ApiError extends Error { status: number; code: string; retryAfterS?: number }`; `class NetworkError extends Error {}`; `isUnauthorized(e): boolean`.
  - `http.ts`: `request<T>(base: string, path: string, opts: {method?, body?, token?, signal?, timeoutMs? = 15000}): Promise<T>` — JSON in/out, `Authorization: Bearer`, `204` → `undefined`, non-2xx → `ApiError` from `{code}` (missing → `"internal_error"`), `Retry-After` parsed; fetch rejection or timeout → `NetworkError`.
  - `tv.ts`: `createTvApi(baseUrl: string, tokens: {device: () => string | null; session: () => string | null})` returning `requestCode(deviceName)`, `exchange(code, deviceName)`, `server()`, `selectProfile(id, pin?)`, `putCapabilities(caps)`, `home()`, `item(id)`, `putProgress(itemId, positionS, durationS, sessionId?)`, `play(req)`, `playFailed(sessionId, stage?)`, `keepalive(sessionId)`, `stopPlay(sessionId)`, `absolute(path: string): string` (prefixes `baseUrl` to server-relative URLs such as `playlistUrl`).
  - `connect.ts`: `createConnectApi(baseUrl)` → `startPairing(): Promise<PairStart>`, `pollPairing(pollToken): Promise<{serverURL: string}>` (empty `serverURL` = not yet).
  - `images.ts`: `imageUrl(api, path: string | "", width: 1920|960|640|300|248): string | null` → `absolute(path) + "?w=" + width`; `""` → `null`.

- [ ] **Step 1: Write the failing tests** with a fake `fetch`:
  - `request` on `{"error":"x","code":"wrong_pin"}` 403 → `ApiError` with `code "wrong_pin"`, `status 403`; 429 with `Retry-After: 30` → `retryAfterS 30`; fetch rejecting → `NetworkError`; no response within `timeoutMs` → `NetworkError`.
  - `selectProfile(3, "1234")` sends `POST {base}/api/v1/profiles/3/select` with body `{"pin":"1234"}` and the **device** token; `home()` sends the **session** token.
  - `play` sends `audioIndex: null` when not chosen (server treats null as automatic).
  - `absolute("/api/v1/stream/t/s/index.m3u8")` with base `https://abc.s.yomi.watch:8443` → full URL; a trailing slash on the base is not doubled.
  - `imageUrl(api, "/api/v1/images/k1", 960)` → `…/api/v1/images/k1?w=960`; `imageUrl(api, "", 960)` → `null`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS. Commit `Typed client for the TV API and Yomi Connect`.

---

### Task 4: Capability detection

**Files:**
- Create: `src/caps/detect.ts`, `src/caps/detect.test.ts`

**Interfaces:**
- Consumes: `Capabilities` (Task 3).
- Produces: `detectCapabilities(env: {isTypeSupported(mime: string): boolean; decodingInfo?(cfg: MediaDecodingConfiguration): Promise<{supported: boolean}>}): Promise<Capabilities>`; `browserCapsEnv(): typeof env` (real `MediaSource` / `navigator.mediaCapabilities`; both absent → `isTypeSupported` returns false).

MIME strings exactly as in `yomi-test/probe/page/codecs.js`: `avc1.640028`→`h264`, `hvc1.1.6.L120.90` or `hev1.1.6.L120.90`→`hevc`, `hvc1.2.4.L153.B0` or `hev1.2.4.L153.B0`→`hevc-main10`, `video/webm; codecs="vp09.02.51.10"`→`vp9`, `av01.0.12M.10`→`av1`; audio `mp4a.40.2`→`aac`, `ac-3`→`ac3`, `ec-3`→`eac3`, `opus`, `flac`, `dtsc`→`dts`, `mlpa`→`truehd`. `maxWidth`: 3840 if `decodingInfo` says H.264 or HEVC 3840×2160 is supported, else 1920. `hdr10`: `decodingInfo` HEVC Main10 4K with `hdrMetadataType: "smpteSt2086"`, `colorGamut: "rec2020"`, `transferFunction: "pq"`; `hlg`: same with `transferFunction: "hlg"`; `dolbyVision`: `isTypeSupported('video/mp4; codecs="dvh1.05.06"')`.

- [ ] **Step 1: Write the failing tests:** a fake env supporting exactly the TV-trial set (H.264, HEVC Main/Main10, VP9, AAC, AC-3, E-AC-3, Opus, FLAC, DTS; not AV1, TrueHD; 4K and HDR10 supported) → `{video: ["h264","hevc","hevc-main10","vp9"], audio: ["aac","ac3","eac3","opus","flac","dts"], hdr10: true, hlg: false, dolbyVision: false, maxWidth: 3840}`; an env where `isTypeSupported` throws for one MIME → that codec absent, no throw; no `decodingInfo` → `maxWidth 1920`, `hdr10 false`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS. Commit `Capability detection`.

---

### Task 5: App state, startup and error screen

**Files:**
- Create: `src/state/app.ts`, `src/state/app.test.ts`, `src/screens/ErrorScreen.tsx`, `src/ui/Loading.tsx`, `src/ui/Button.tsx`
- Modify: `src/App.tsx`, `src/main.tsx`

**Interfaces:**
- Consumes: `platform` (Task 1), `createTvApi`, `ApiError`, `NetworkError`, `isUnauthorized` (Task 3), `detectCapabilities` (Task 4).
- Produces:
  - `type Screen = {name: "pairing"} | {name: "manualAddress"} | {name: "profiles"} | {name: "pin"; profile: Profile} | {name: "home"} | {name: "detail"; itemId: number} | {name: "player"; itemId: number; startSeconds: number} | {name: "error"; code: string; retry: () => void}`
  - `createAppState(deps: {platform: Platform; makeApi: typeof createTvApi; detectCaps: () => Promise<Capabilities>})` → `{screen(): Screen; go(s: Screen): void; back(): void; replace(s: Screen): void; api(): TvApi | null; server(): ServerInfo | null; profile(): Profile | null; start(): Promise<void>; savePairing(baseUrl, deviceToken): void; clearPairing(reason?: "unpaired"): void; setSession(profile, token): void; handleError(e: unknown, retry: () => void): void; notice(): string | null}`
  - Storage keys: `yomi.serverUrl`, `yomi.deviceToken`. Session token in memory only.
  - Navigation is an in-memory stack (no router library): `go` pushes, `back` pops (on the bottom screen `back` → `platform.exit()`), `replace` swaps the top. **Only the top screen is mounted**; the stack holds plain `Screen` objects, never components.
  - Each stack entry also carries `focusId: string | null`: before `go`/`replace` the current `tree.current()` is saved into the top entry; after `back` the revealed screen calls `restoreFocus(): string | null` once on mount and passes it to `tree.focus()` (pending until that node exists, see Task 2).
  - `go(s)` with a screen that is already on the stack (same `name` and, for `detail`/`player`, same `itemId`) pops back to that entry instead of pushing. The stack is capped at **10** entries: pushing an 11th drops the bottom-most entry above `home` (home itself never drops).
  - `cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T>` — in-memory cache, cleared by `setSession` and `clearPairing`; Home uses it for `home()` with a **60 s** TTL.
- Startup (`start`): no stored pairing → `pairing`; else `server()`; `401` → `clearPairing("unpaired")` + `pairing` with notice `t("pairing.unpaired")`; `NetworkError` → `error` screen (`errors.network`, retry = `start`); OK → `putCapabilities` (not awaited; failure only `console.warn`) → if exactly one profile and `!hasPin` → `selectProfile` → `home`, else `profiles`.
- `handleError`: `ApiError` 401 on a session call → call `server()`; 401 again → like startup 401; otherwise → `replace({name: "profiles"})`. `NetworkError` → `error` screen with `retry`. Other `ApiError` → `error` screen with its `code`.

- [ ] **Step 1: Write the failing tests** `app.test.ts` (fake api and platform, in-memory storage):
  - no stored pairing → screen `pairing`.
  - stored pairing + server returns 2 profiles → `profiles`; `putCapabilities` called once.
  - stored pairing + 1 profile without PIN → `selectProfile` called → `home`.
  - `server()` 401 → storage cleared, screen `pairing`, `notice()` = `t("pairing.unpaired")`.
  - `server()` NetworkError → screen `error` with code `network`; calling its `retry` re-runs `start`.
  - `handleError(ApiError 401)` while on `home` with the device still valid → `profiles`; with the device revoked → `pairing`.
  - `back()` on the bottom screen calls `platform.exit()`.
  - focus restore: on `home` with focus `"row-recent/3"`, `go(detail 7)` then `back()` → `restoreFocus()` returns `"row-recent/3"`, a second call returns `null`.
  - `go(home)` from `home → detail 7 → detail 9` → stack is `[home]`; `go(detail 7)` from `[home, detail 7, detail 9]` → `[home, detail 7]`.
  - 12 pushes of distinct details from `home` → stack length 10, bottom entry still `home`.
  - `cached` returns the cached value within 60 s without calling `load`, calls `load` again after 60 s and after `setSession`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement `app.ts`; `App.tsx` switches on `screen().name` (screens not built yet render a placeholder with their name); `ErrorScreen` shows `errorText(code)` + buttons "Try again" (focused) and "Back" using the focus engine; `Loading` shows nothing for 300 ms, then a centred amber spinner; `Button` variants `primary` (white, dark text) and `secondary` (`rgba(255,255,255,0.14)`), 26 px/600, padding `18px 36px`, radius 10, focus ring per Global Constraints except `primary` in heroes (`ring={false}`).
- [ ] **Step 4:** Run — PASS; `npm run dev` shows the pairing placeholder. Commit `App state, startup and error screen`.

---

### Task 6: Pairing with Yomi Connect

**Files:**
- Create: `src/pairing/connectFlow.ts`, `src/pairing/connectFlow.test.ts`, `src/ui/CodeBoxes.tsx`, `src/screens/Pairing.tsx`

**Interfaces:**
- Consumes: `createConnectApi`, `createTvApi` (Task 3), `savePairing`, `go`, `notice` (Task 5).
- Produces:
  - `createConnectFlow(deps: {connect, makeTvApi, deviceName: string, now: () => number, setTimer: (fn, ms) => cancel})` → `{state(): ConnectState; start(): void; newCode(): void; stop(): void}`
  - `type ConnectState = {kind: "loading"} | {kind: "waiting"; code: string; expiresAt: number} | {kind: "exchanging"; serverUrl: string} | {kind: "paired"; serverUrl: string; deviceToken: string} | {kind: "routerBlocked"; serverUrl: string} | {kind: "error"; code: string}`
  - `<CodeBoxes code={string}>` — 6 boxes 112×144, radius 16, `#171A20`, amber 80 px/700, 16 px gap, extra 40 px after the third (from `Koppelen.dc.html`).

Behaviour: `start` → `startPairing`; poll `pollPairing` every 2 s; on `serverURL` → `exchange(code, deviceName)` against that URL → `paired` (the screen calls `savePairing` and `start()` of the app). `410 pairing_code_expired` or `now() > expiresAt` → new code automatically. `429`/`503` → wait `retryAfterS` (default 30) then continue. Exchange `NetworkError` → `routerBlocked`. Poll `NetworkError` → keep polling (Connect may blip), after 5 consecutive failures → `error` `network`.

- [ ] **Step 1: Write the failing tests** (fake timers/clock): code shown after start; poll every 2000 ms; `serverURL` → exchange called with the code → `paired`; expired → a second `startPairing`; `503` with `retryAfterS 10` → next request after 10 s; exchange NetworkError → `routerBlocked`; `stop()` cancels timers (no calls after).
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement the flow and `Pairing.tsx` from `Koppelen.dc.html`: app icon + "Yomi" top-left at (162, 72); heading "Pair your server" 64 px; explanation 28 px; code boxes; status line with spinner and minutes left (`t("pairing.validFor", {count})`); buttons "New code" (primary) and "Enter address manually" (secondary) bottom-left at 96 px from the bottom; install hint bottom-right 560 px wide. `routerBlocked` replaces the status line with `t("pairing.routerBlocked")` (explains DNS-rebinding protection and allowing `s.yomi.watch` in the router) and shows "Try again" + "Enter address manually". The app's `notice()` (e.g. unpaired) shows above the heading in amber.
- [ ] **Step 4:** Run — PASS; manual: with a local Connect (`yomi-connect`, `VITE_CONNECT_URL=http://localhost:8080`) and server, claiming the code in the admin UI moves the app on. Commit `Pairing screen with Yomi Connect`.

---

### Task 7: Enter address manually

**Files:**
- Create: `src/pairing/localFlow.ts`, `src/pairing/localFlow.test.ts`, `src/ui/Keyboard.tsx`, `src/screens/ManualAddress.tsx`

**Interfaces:**
- Consumes: Task 3 `createTvApi`, Task 5 state, Task 6 `CodeBoxes`.
- Produces:
  - `validateAddress(input: string, allowHttp: boolean): string | null` → normalised base URL (lower-case host, no trailing slash) or `null`. Accepts `https://host[:port]` with at least one dot in the host or an IP; rejects paths/queries; `http://` only when `allowHttp` (`import.meta.env.DEV`).
  - `createLocalFlow(deps: {makeTvApi, deviceName, setTimer})` → `{state(): LocalState; connect(baseUrl): void; stop(): void}`, `LocalState = {kind: "idle"} | {kind: "connecting"} | {kind: "waiting"; code: string; expiresAt: number} | {kind: "paired"; serverUrl; deviceToken} | {kind: "error"; code: string}`
  - `<Keyboard layout={string[][]} onKey={(k: string) => void}>` — grid of keys 72×72, gap 10, focus white key with dark text; a key can span columns.

Behaviour: `connect` → `requestCode(deviceName)` → `waiting`; every **7 s** `exchange(code)`: `400 invalid_pairing_code` → keep waiting; `429` → wait 60 s; success → `paired`; past `expiresAt` → `requestCode` again. `requestCode` `NetworkError` → `error` `network` with the status line text `t("manual.unreachable", {address})`.

- [ ] **Step 1: Write the failing tests:** `validateAddress("https://Media.Example.nl/")` → `"https://media.example.nl"`; `"https://media.example.nl:8443"` kept; `"http://x.nl"` → `null` unless `allowHttp`; `"https://x"` → `null`; `"https://x.nl/path"` → `null`. Flow: exchange attempts at 7 s intervals; never more than 9 attempts in 60 s; success → `paired`; 429 → no attempt for 60 s.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement and build the screen from `AdresInvoeren.dc.html`: field 96 px high with amber caret, status line (neutral / connecting / red error), 10-column keyboard `a–z 0–9 . / : -` + `https://` (span 2), `.nl`, `.com`, delete-last (span 2); explanation block on the right; "Connect" (primary) and "Back" (secondary). While `waiting`, the field area is replaced by the code boxes and `t("manual.enterCode")` ("Enter this code in the admin screen under Pair devices"). `Back` returns to pairing.
- [ ] **Step 4:** Run — PASS. Commit `Enter the server address manually`.

---

### Task 8: Profiles and PIN

**Files:**
- Create: `src/screens/Profiles.tsx`, `src/screens/Pin.tsx`, `src/screens/profiles.test.tsx`

**Interfaces:**
- Consumes: Task 5 `server()`, `setSession`, `go`, `handleError`; Task 3 `selectProfile`.
- Produces: `profileColor(key: string): string` (unknown key → amber), `initial(name: string): string` (first letter, upper-case, first grapheme).

Behaviour: `Profiles.tsx` from `Profielen.dc.html` (circles 200 px, 64 px gap, letter 88 px/700 in `#0B0D10`, lock badge 52 px for `hasPin`, focused profile white 5 px ring with 6 px offset and full opacity, others 0.8; no "Add" tile; bottom line "Connected to {server}" and below it the TMDB attribution `t("tmdb.attribution")` = "This product uses the TMDB API but is not endorsed or certified by TMDB."). OK on a profile without PIN → `selectProfile` → `setSession` → `home`; with PIN → `pin` screen. `Pin.tsx`: heading `t("pin.title", {name})`, 4 dots, 3×4 pad `1–9`, delete, `0`, back; digit keys of the remote also type; 4th digit submits; `wrong_pin` → dots shake (CSS `transform` animation 300 ms) and `t("errors.wrong_pin")`, dots cleared; `too_many_pin_attempts` → message and pad disabled 60 s.

- [ ] **Step 1: Write the failing tests:** rendering 3 profiles shows 3 names, no "Add"; OK on a PIN profile goes to `pin`; typing `1 2 3 4` calls `selectProfile(id, "1234")`; `wrong_pin` clears the dots and shows the message; `too_many_pin_attempts` disables input (digits ignored) until 60 s pass (fake timers); `initial("élise")` → `"É"`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS. Commit `Profile selection and PIN entry`.

---

### Task 9: Menu rail, rows and blocks

**Files:**
- Create: `src/ui/MenuRail.tsx`, `src/ui/Row.tsx`, `src/ui/Block.tsx`, `src/ui/rows.test.tsx`

**Interfaces:**
- Consumes: Task 2 focus binding, Task 3 `imageUrl`, `Item`.
- Produces:
  - `<MenuRail active="home" onProfile={() => void} onHome={() => void}>` — focus column; plan 1 shows only the profile circle (top) and Home (centre); collapsed 140 px with the gradient, expanded 420 px `#0B0D10` with labels when it holds focus, the rest of the screen dimmed `rgba(0,0,0,0.7)` (from `Main.dc.html`). Right from the rail → back into the content (the root row does this).
  - `interface BlockData { key: string; title: string; line1: string; line2: string; backdrop: string | null /* 960 URL */; logo: string | null /* 300 URL */; progress?: number /* 0–1 */; watched?: boolean; episodeNumber?: number }`
  - `<Row id title items={BlockData[]} index entry? onOk={(i: number) => void} onFocusItem={(i: number) => void}>` — focus row; the focused item is always at x = 0 of the row (content starts 162 px from the screen edge); items before it slide left (`translateX(-(i * 388) px)`: 360 + 28 gap) and show at 0.35 opacity; the focused block is 960×540, others 360×540; row title 30 px/600; block text line 1 22 px/600 (white when focused, `#C9CDD5` otherwise), line 2 20 px `#A3A8B3`; amber progress bar 6 px at the bottom; watched check badge 44 px top-right; `episodeNumber` 72 px/700 instead of the logo.
  - `<Block data focused>` — image `object-fit: cover` (narrow blocks show the centre of the 960 image), bottom gradient, logo at (28, bottom 36) max 300×110, else the title as 40 px/700 text.
  - `rowsWindow(count: number, focused: number, radius = 3): [start, end]` — only blocks within ±radius (and the slid-left ones still visible under the menu: 2 extra on the left) render.

- [ ] **Step 1: Write the failing tests:**
  - Row with 10 items: after 4× right, item 4 has the focused class and width 960; the row track has `transform: translateX(-1552px)`; holding right 20× ends at item 9 without error.
  - only items within `rowsWindow` are in the DOM (`rowsWindow(50, 10)` → `[5, 14]`).
  - Block with `logo: null` renders the title text; `backdrop: null` renders a `#15181E` box and no `<img>`.
  - the row's key path never calls `getBoundingClientRect` (spy on `Element.prototype.getBoundingClientRect`, press right 10×, expect 0 calls).
  - MenuRail expands (420 px class) when it holds focus and collapses when focus leaves.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement with CSS classes (`.block--wide`), `transition: transform 180ms ease-out, opacity 180ms` on the track and blocks. **Step 4:** Run — PASS. Commit `Menu rail, rows and blocks`.

---

### Task 10: Home screen

**Files:**
- Create: `src/screens/Home.tsx`, `src/screens/home.test.tsx`, `src/screens/blockData.ts`, `src/screens/blockData.test.ts`

**Interfaces:**
- Consumes: Task 9 components, Task 3 `home()`, Task 5 `go`/`handleError`.
- Produces: `toBlock(item: Item, row: "continue" | "recent", api): BlockData` and `minutesLeft(p: Progress): number` (ceil of `(durationS - positionS) / 60`), used by Task 11 too.

Line texts (`toBlock`): continue + episode → line1 episode title (fallback `t("item.episodeN", {n})`), line2 `S{season} · E{episode} · {min} min left`; continue + movie → title, `Movie · {min} min left`; recent movie → title, `Movie · {year}`; recent series → title, `Series · {year}` (no year → just the kind). Block images: `images.backdrop` and `images.logo` (the server already falls back to the series' art for episodes); a backdrop-less episode uses `images.still`.

Behaviour (from `Main.dc.html`): load `home()` through `cached("home", 60000, …)` (Loading while pending; error → `handleError`). Step 1 "hero": backdrop 1920 of the first *Continue watching* item full-screen with the left and bottom gradients; logo 640 wide at (162, 330) (fallback title 72 px/700); meta line 26 px; overview 26 px max 700 px; button "Continue watching · {min} min left" (primary, no ring) and "More info" (secondary); a dimmed (0.45) sliver of the rows at y = 930. Empty *Continue watching* → hero uses the first *Recently added* item with "Play" and "More info". Both empty → centred `t("home.empty")` ("Your server has no titles yet. Add a library in the admin screen."). Down → step 2: hero hidden, rows column at y = 48, focused row opacity 1, others 0.4, 96 px between rows, background = the focused item's backdrop 1920 under `rgba(11,13,16,0.8)`. Up from the first row → step 1. OK on a *Continue watching* block → `player` at `progress.positionS`; on any other block or "More info" → `detail`. Back in step 2 → step 1; back in step 1 → `platform.exit()` (via the stack's bottom).

Focus ids on Home are stable and data-based (`row-continue/<itemId>`, `row-recent/<itemId>`, `hero/continue`), so a restored id still points at the same title. On mount: `tree.focus(restoreFocus() ?? "hero/continue")`; a restored row id starts in step 2.

- [ ] **Step 1: Write the failing tests:** back from a detail page restores focus to the same block (step 2, same row and title); `toBlock` texts for the four cases and the missing-title episode; `minutesLeft({positionS: 60, durationS: 1500})` → 24. Home: with both rows filled the hero shows the first continue item and its button text contains "24"; empty continue → "Play"; both empty → the empty message, no rows; down then OK on block 1 of *Recently added* → `go({name: "detail", itemId})`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS; manual check in desktop Chromium at 1920×1080 against `Main.dc.html`. Commit `Home screen`.

---

### Task 11: Detail pages

**Files:**
- Create: `src/screens/Detail.tsx`, `src/screens/detail.test.tsx`

**Interfaces:**
- Consumes: Task 3 `item()`, `home()`, Task 9 `Row`, Task 10 `toBlock`, `minutesLeft`.
- Produces: nothing new for later tasks; `go({name: "player", itemId, startSeconds})`.

Behaviour (from `FilmDetail.dc.html` / `SerieDetail.dc.html`, without the favourite heart, the track button/line and the 4K/HDR badges):
- **Movie:** hero logo 720 wide at (162, 250) (640 URL, scaled), meta `Movie · {year} · {h} h {m} min` from `durationS`, overview, progress bar 320 px + `{min} min left` when `progress` and not watched; buttons "Continue watching" + "Play from start" when there is progress, else "Play". Down → the row "Recently added" from `home().recentlyAdded` minus this movie.
- **Series:** hero meta `Series · {year} · {seasonCount} seasons`; primary button `S{s} · E{e} continue watching` when `nextEpisode.progress`, `Play S{s} · E{e}` when `nextEpisode` without progress, "Play from the start" (S1·E1: first episode of the first season) when `nextEpisode` is absent; secondary "Play from start" only when `nextEpisode` has progress. Down → one row per season (`Season N`, title from the season item), episodes loaded with `item(seasonId)` when the season row is first focused or adjacent (Loading row while pending); episode blocks: still 960 as backdrop, `episodeNumber`, watched check at 0.6 opacity, progress, line1 episode title, line2 `S1 · E4 · {min} min left` / `· watched` / `· {min} min` from `durationS` when the server gives it, else nothing. The row of the next episode's season enters at that episode (`entry`), later seasons at 0. Empty season → row with `t("detail.noEpisodes")`.
- `item_not_found` → `error` screen with `errors.item_not_found` and "Back".

- [ ] **Step 1: Write the failing tests:** movie with progress shows both buttons and "min left"; without progress only "Play"; series with `nextEpisode` S1E4 → button `S1 · E4`, and after down the season-1 row focuses episode 4 (index 3); series without `nextEpisode` → "Play from the start" and OK starts the first episode of season 1 at 0; a season with `episodes: []` shows the no-episodes text; `item()` rejecting with `item_not_found` → error screen.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS. Commit `Movie and series detail pages`.

---

### Task 12: Player session logic

**Files:**
- Create: `src/player/session.ts`, `src/player/recovery.ts`, `src/player/timeline.ts`, `src/player/tracks.ts`, `src/player/hlsAdapter.ts`, and tests `session.test.ts`, `recovery.test.ts`, `timeline.test.ts`, `tracks.test.ts`

**Interfaces:**
- Consumes: Task 3 `play`, `playFailed`, `keepalive`, `putProgress`, `stopPlay`, `item`, `absolute`; Task 1 `storage`.
- Produces:
  - `interface MediaEngine { load(url: string): void; play(): void; pause(): void; seek(mediaTime: number): void; mediaTime(): number; mediaStart(): number /* first fragment start */; playlistEnd(): number /* media time the playlist currently reaches */; ended(): boolean; paused(): boolean; setRate(r: number): void; setSubtitle(url: string | null, offset: number): void; on(ev: "fatal", fn: (e: {kind: "media" | "network"; stage?: "video" | "audio"}) => void): void; on(ev: "stall" | "playing" | "ended", fn: () => void): void; destroy(): void }`
  - `hlsAdapter.ts`: `createHlsEngine(video: HTMLVideoElement): MediaEngine` — hls.js with `maxBufferLength: 30`, `maxMaxBufferLength: 60`, `backBufferLength: 30`, `enableWorker: true`; `fatal` network errors after hls.js's own retries → `kind: "network"`; fatal `MEDIA_ERROR` (buffer append/codec/frag parsing) → `kind: "media"` with `stage` from `data.sourceBufferName` when it is `"audio"` or `"video"`; `<video>` `error` with `MEDIA_ERR_DECODE` → `kind: "media"`; `waiting` events → `stall`. `setSubtitle` adds one `<track kind="subtitles">` with cues shifted by `-offset`.
  - `timeline.ts`: `titleTime(sessionStart: number, mediaTime: number, mediaStart: number): number` (= `sessionStart + mediaTime - mediaStart`); `seekPlan(target: number, s: {sessionStart; mediaStart; playlistEnd}): {kind: "inSession"; mediaTime: number} | {kind: "restart"; startSeconds: number}` — in session when `sessionStart <= target <= sessionStart + (playlistEnd - mediaStart) - 2`; `seekStep(heldMs: number): number` → 10 s for the first second, 30 s up to 3 s, 60 s after.
  - `recovery.ts`: `createRecovery(maxAttempts = 4)` → `{onFatal(stage?: "video"|"audio"): Promise<"restart" | "giveUp">; onStall(now: number): boolean /* true = treat as failure */; attempts(): number}` with deps `report(stage?) => Promise<void>` (wraps `playFailed`; `409 no_heavier_step` with a stage → retry once without stage; `409` without stage → `giveUp`).
  - `tracks.ts`: `chooseTracks(detail: Detail, remembered: {audioLang?: string; subtitleLang?: string | "off"}): {audioIndex: number | null; subtitleIndex: number | null}` (match by language; prefer non-image, non-forced subtitles; no match → `null` = server default); `rememberTracks(profileId, choice)` / `rememberedTracks(profileId)` in storage key `yomi.tracks.<profileId>`.
  - `session.ts`: `createPlayback(deps: {api, engine: MediaEngine, recovery, now, setTimer, profileId})` → `{state(): PlaybackState; start(itemId: number, startSeconds: number): Promise<void>; seekTo(titleSeconds: number): Promise<void>; togglePause(): void; changeTracks(audioIndex: number | null, subtitleIndex: number | null): Promise<void>; position(): number; duration(): number; decision(): Decision | null; stop(): Promise<void>}` with `PlaybackState = {kind: "loading"} | {kind: "playing"} | {kind: "paused"} | {kind: "retrying"; attempt: number} | {kind: "ended"} | {kind: "failed"; code: string}`.

Session rules: `sessionStart = res.actualStartSeconds ?? res.startSeconds`. While playing: `putProgress(itemId, position, duration, sessionId)` every 10 s; on pause: one `putProgress`, then `keepalive` every 30 s; `stop()`: `putProgress` then `stopPlay` (errors ignored), engine destroyed. Restart (seek outside, track change, recovery): `stopPlay(old)` then `play` with the new `startSeconds` and current track indexes. `transcoder_busy`, `ffmpeg_failed`, `transcode_dir_full`, `age_restricted`, `file_unreadable` → `failed` with that code; `stream_not_ready` → one automatic retry, then `failed`. Fatal `network` → `failed` `network` (no `/failed` report). Fatal `media` / stall failure → `recovery.onFatal` → `retrying` + restart at the current position, or `failed` `cannot_play` (add `errors.cannot_play` = "This title can't be played on this TV" to both catalogs).

- [ ] **Step 1: Write the failing tests** (fake engine, fake clock, fake api):
  - timeline: `titleTime(600, 3.2, 0.2)` → 603; `seekPlan(650, {sessionStart: 600, mediaStart: 0, playlistEnd: 80})` → inSession 50; `seekPlan(700, …)` → restart 700; `seekPlan(590, …)` → restart 590; `seekStep(500)` 10, `(2000)` 30, `(4000)` 60.
  - session: `actualStartSeconds: 596` with requested 600 → `position()` after mediaTime 4 = 600; progress PUT at 10 s and 20 s while playing, none while paused; keepalive at 30 s and 60 s while paused; `stop()` sends progress then DELETE.
  - recovery: first fatal → `report` called, `restart`; same on attempts 2 and 3; 4th → `giveUp` (4 play calls total); `report` rejecting 409 with stage → second report without stage; 409 without stage → `giveUp` immediately; 3 stalls within 60 s → `onStall` true, 3 stalls over 61 s → false.
  - session: `stream_not_ready` once → retried and plays; twice → `failed`; fatal network → `failed` `network`, no `playFailed` call.
  - tracks: detail with audio [eng 5.1 default, nld stereo] and remembered `audioLang "nld"` → audioIndex of the Dutch track; subtitles remembered `"off"` → subtitleIndex `null` and no subtitle URL; remembered `nld` but only an image Dutch subtitle and a text English one → image track chosen only if no text track of that language exists (here: image Dutch chosen, since language wins).
- [ ] **Step 2:** Run `npx vitest run src/player` — FAIL. **Step 3:** Implement `timeline.ts`, `recovery.ts`, `tracks.ts`, `session.ts`, then `hlsAdapter.ts` (not unit-tested; thin). **Step 4:** Run — PASS. Commit `Player session logic: progress, seeking, safety net, tracks`.

---

### Task 13: Player screen

**Files:**
- Create: `src/screens/Player.tsx`, `src/player/ui/Controls.tsx`, `src/player/ui/AudioPanel.tsx`, `src/player/ui/SettingsPanel.tsx`, `src/player/ui/NextEpisode.tsx`, `src/ui/Toast.tsx`, `src/screens/player.test.tsx`

**Interfaces:**
- Consumes: Task 12 `createPlayback`, `createHlsEngine`, `chooseTracks`, `rememberTracks`, `seekStep`; Task 3 `item()`; Task 5 `back`, `go`.
- Produces: nothing for later tasks.

Behaviour (from `Speler.dc.html`, `SpelerAudio.dc.html`, `SpelerInstellingen.dc.html`):
- On mount: `item(itemId)` (for title, logo, tracks, `nextEpisode`, series data) → `chooseTracks` → `playback.start`. `<video>` full screen, black background.
- Controls overlay (top and bottom gradients): back circle 64 px at (96, 64), title top-right 26 px/600 (series: `{series} · S{s} · E{e} · {episode title}`), logo 300 at the bottom-left above the timeline, timeline 8 px with amber played part, lighter buffered part, white 24 px knob, times 22 px tabular; white 96 px play/pause circle; on the right "Audio & subtitles" and "Settings" (secondary). Controls hide after **5 s** without keys while playing; any key shows them (that key press does nothing else, except back and playPause).
- Focus: bottom row [play/pause, timeline, Audio & subtitles, Settings] as a focus column [timeline, button row]; initial focus on play/pause. On the timeline left/right move a preview position by `seekStep(heldMs)`; OK or 800 ms without a key commits `seekTo`. `playPause`/`play`/`pause` keys work anywhere.
- AudioPanel: right panel 640 px `rgba(11,13,16,0.97)`, padding 72/64, AUDIO and SUBTITLES sections; audio line `{language name} · {channels label} · {codec label}`; subtitle "Off" first; image subtitles with detail `t("player.imageSubtitle")` ("Image subtitles · video will be transcoded"); chosen option amber check, focused option white row. Choosing → `changeTracks` + `rememberTracks` (by language), panel stays open. Back closes the panel.
- SettingsPanel: Quality (`Original`, read-only), Subtitle size (Small/Normal/Large → CSS `::cue` font-size 36/48/60 px), Playback speed (0.75/1/1.25/1.5×), Autoplay switch (storage `yomi.autoplay`, default on), PLAYBACK INFO grid: Method (`t("player.method.remux|audio|video")`), Video (`Original` when `videoCodec` is `copy`, else `H.264`/`HEVC` + "transcoded"), Audio (`copy` → "Original", else `E-AC-3`/`AAC` + channels), Subtitles (`Off` / `Text` / `Burned in`).
- `decision.warnings` → `Toast` for 6 s with `t("warnings."+code)` (add `warnings.subtitle_track_missing`, `warnings.dolby_vision_without_hdr10` to both catalogs).
- `retrying` → centred `t("player.retrying")` ("Trying another way to play this…"); `failed` → error state inside the player with `errorText(code)`, "Try again" (restarts at the position) and "Back".
- NextEpisode: for an episode with `nextEpisode` in the item detail, from 30 s before the end a card bottom-right (next episode still 300 wide, title, "Next episode" button focused); Autoplay on → countdown 10 s then `replace` to the next episode at 0; Autoplay off → the card only. At `ended` without next → back.
- Back: panel open → close; else `playback.stop()` then `back()`.

- [ ] **Step 1: Write the failing tests** (fake playback injected via a prop `makePlayback`): controls visible on mount, hidden after 5 s, shown again by a key without toggling pause; `playPause` toggles; right on the timeline twice then 800 ms → `seekTo(position + 20)`; AudioPanel choosing the second audio track calls `changeTracks(index, currentSub)`; `retrying` shows the retry text; `failed` with `transcoder_busy` shows `errorText("transcoder_busy")`; next-episode card appears at duration-30 for an episode with `nextEpisode` and autoplay counts down to `replace`; Back calls `stop` before `back`.
- [ ] **Step 2:** Run — FAIL. **Step 3:** Implement. **Step 4:** Run — PASS; manual in desktop Chromium against a local server with an H.264 file and an HEVC file: play, pause (keepalive in the server log), seek inside and beyond the made part, switch audio and subtitles, next episode. Commit `Player screen`.

---

### Task 14: Test deployment and TV check

**Files:**
- Create: `.github/workflows/pages.yml`, `docs/tv-check.md`
- Modify: `README.md`

**Interfaces:**
- Consumes: the whole app.

- [ ] **Step 1:** `pages.yml`: on push to `main` and manual dispatch: Node 24, `npm ci`, `npm test`, `npm run typecheck`, `npm run build`, upload `dist/` with `actions/upload-pages-artifact`, deploy with `actions/deploy-pages` (permissions `pages: write`, `id-token: write`). Pinned action versions (`actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4`).
- [ ] **Step 2:** `docs/tv-check.md` — the checklist for the TV browser now and DevView later: app loads; capabilities sent (check `GET /admin/api/v1/devices` shows them); pairing via code; profile + PIN with digit keys; home scrolls smoothly (no visible lag on held arrows); WebP images decode quickly; H.264, HEVC 4K, HEVC HDR10 play; audio switch; subtitles; progress shows up after reopening; key codes for arrows/OK/media/Info reach the app (DevView); `localStorage` survives a TV restart (DevView).
- [ ] **Step 3:** README: "Hosting" (test URL = GitHub Pages of `yomiwatch/yomi-app`; production URL decided before the store release; moving origin means pairing once more) and "TV check" link.
- [ ] **Step 4:** Run `npm test && npm run typecheck && npm run build` — PASS. Commit `Test deployment via GitHub Pages and TV checklist`.
