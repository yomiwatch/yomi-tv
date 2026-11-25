# Design: Yomi TV app — core (plan 1)

Date: 2026-11-23. Builds on the product design
[yomi-server/docs/superpowers/specs/2026-11-21-yomi-design.md](https://github.com/yomiwatch/yomi-server/blob/main/docs/superpowers/specs/2026-11-21-yomi-design.md)
(section "2. TV app", the TV trial results and the language decision) and the screen designs
(canvas https://claude.ai/artifact/JYdAfNcap5QPYPNZjdmyoV). Where this document is silent, the
product design applies.

## Intent

The owner wants to watch their own media library on the Philips Titan OS TV through their own
server, with an app that feels fast and calm on a slow TV. This first plan builds the **core
that lets you actually watch something on the TV**: pair → choose profile → home → detail →
player. The parts with the most risk (playback via hls.js, focus navigation on a slow ARM
CPU, the safety net) come first; the remaining screens and the visual polish follow in plan 2.

## Goals (plan 1)

1. **Pairing** with a code via Yomi Connect, and "Enter address manually" with a local code
   from the server.
2. **Profile selection** ("Who's watching?"), including PIN entry for locked profiles.
3. **Home** with the hero (last watched title) and the rows *Continue watching* and
   *Recently added*, in the layout of the design (fixed focus position, wide active block,
   dimmed inactive rows, menu bar on the left).
4. **Detail pages** for a movie and a series (season row with episodes, next episode first).
5. **Player**: hls.js, play/pause, seeking on the timeline with left/right, *Audio & subtitles*
   panel, *Settings* panel with playback info, progress reporting, keepalive while paused,
   next episode at the end, safety net via `/play/{session}/failed`.
6. **Capability detection** at every start, sent with `PUT /capabilities`.
7. **Platform layer** with a Titan layer and a desktop layer (development in desktop Chromium).
8. Proper **loading and error screens** everywhere; errors are translated from the server's
   `code`.

## Non-goals (plan 1, they come in plan 2 or later)

- Movies/Series overview (grid), Favorites, Search. The menu bar shows only the profile switch
  and Home in plan 1; the other items are added when their screen exists.
- The favorite heart on the detail page (depends on Favorites).
- The fine-tuned animations and transitions of the design (the layout and positions are in
  plan 1; the sliding/fading polish can be rough).
- Deeplinks and other store requirements beyond remote control + error/loading screens.
- Sharing code with the admin UI (tokens, i18n, API types are copied for now, merged once both
  apps exist).
- The DevView round (waits for portal access; see Constraints).

## Anti-goals

- **Slow navigation.** A key press that visibly lags on the TV is a failure even if it works.
- Playback that fails silently or hangs on a black screen without explanation.
- Losing the pairing (having to pair again) after a restart of the app or the TV.
- Showing a raw English server message to the user.

## Constraints

- **Target:** Chromium 112 on `armv7l` (Titan OS 3.0, Philips OLED760), 1920×1080, pixel ratio
  1. Build target ES2020; no APIs newer than Chromium 112.
- **Keys:** Back = keyCode 8, colour keys 403–406 (measured). Arrows, OK and media keys did not
  reach the page in the TV *browser*; whether they do in the app environment (DevView) is
  **still open and not tested in plan 1** — the owner runs that round once portal access is
  granted. All key handling therefore goes through the platform layer, so only that layer
  changes if DevView behaves differently.
- **Language:** all code and UI text in English, with a Dutch translation (Dutch is the default
  language on a Dutch TV). Server errors are shown by translating `code`.
- **Server API:** the TV API as documented in the yomi-server README ("TV API", "Error codes").
  It is the contract; the app does not depend on undocumented behaviour.
- **Https only** on the TV (mixed content to the LAN is blocked); the server address comes from
  Yomi Connect (`<id>.s.yomi.watch`) or is typed in manually.

## Approaches considered

The main open "how" was focus navigation (the product design says "own spatial navigation"):

1. **Structured navigation (chosen by the owner).** Every screen describes its own layout as a
   small tree of focus containers: a horizontal row, a vertical list of rows, a grid with N
   columns, the menu bar, a keyboard. An arrow key goes to the neighbour in the current
   container, or bubbles up to the parent container when there is none (e.g. left from the
   first block of a row → menu bar). No layout measurements on a key press; fits the design,
   in which the focused block always sits at the same spot and the rest moves around it;
   predictable and testable without a browser.
2. **Geometric search** (measure all focusable elements, pick the nearest in the arrow's
   direction). Less code per screen, but forces layout reads on every key press — too slow on
   the TV — and behaves oddly with sliding rows and blocks under the translucent menu.
3. **An existing library** (LRUD, js-spatial-navigation, Norigin). Geometric or React-oriented;
   does not fit Solid and the product design asked for its own. Dropped.

## Decided

- **Stack:** Solid + TypeScript + Vite, hls.js for playback via MSE. Vitest for tests.
  Screen navigation is a small in-memory stack instead of a router library (the app has no
  URLs to keep; the back key pops the stack). *(Builder's choices, confirmed by the owner,
  except the navigation stack, which is the builder's.)*
- **Same toolchain as the admin UI** (`yomi-server/web/admin`, built 2026-11-23): the same
  pinned versions of `solid-js`, `vite`, `vite-plugin-solid`, `vitest`,
  `typescript` and `@fontsource/inter` (self-hosted Inter, no Google Fonts call from the TV);
  the admin UI's `theme.css`, `colors.ts` and `i18n` setup are the reference to copy from, and
  its `scripts/gen-codes.mjs` approach (generate the error-code list from
  `internal/apierr/codes.go`) is reused so the app's translations cannot miss a code.
- **Navigation:** structured, as in approach 1. Each container remembers its last focused
  child, so coming back to a row returns to the same block.
- **Development:** in desktop Chromium against a local yomi-server in "own address" mode (TV
  API on plain http, CORS already open). The desktop platform layer maps arrows, Enter,
  Backspace/Escape (back) and Space (play/pause).
- **Hosting:** static, with a test and a production URL (Titan asks for both). *Builder's
  choice:* GitHub Pages of the `yomiwatch` organisation for test; production host decided
  before store submission.

## How it works

### Structure (builder's call, as a starting point)

- `platform/` — the platform layer: key mapping (to logical keys `up down left right ok back
  playPause play pause info red green yellow blue`), exit app, device name, user agent checks.
  `titan.ts` and `desktop.ts`; chosen at startup from the user agent (`TitanOS`).
- `nav/` — the focus engine: containers (`row`, `column`, `grid`), focus state, bubbling, the
  "remember last child" rule. Pure TypeScript with a thin Solid binding; unit-tested without a
  DOM.
- `api/` — a typed client for the TV API and the two Connect endpoints; one error type
  `{status, code}`; tokens attached centrally.
- `caps/` — capability detection.
- `player/` — hls.js wrapper, session lifecycle (play, keepalive, progress, failed, stop).
- `screens/` — pairing, manual address, profiles, PIN, home, detail, player, error.
- `i18n/` — English strings + Dutch catalog, including all server error codes the app can meet.
- `theme/` — design tokens (`#0B0D10`, surfaces `#15181E`/`#101317`, amber `#F2B544`, Inter,
  the 8 profile colours, sizes from the design).

### Startup

1. Pick the platform layer; detect capabilities.
2. Stored state (`localStorage`): server URL and device token. None → pairing screen.
3. With a token: `GET /server` → profiles. `401` → the device was unpaired: clear the state and
   go to pairing with an explanation. Unreachable → error screen with "Try again" (and the
   server name/address shown), never automatic re-pairing.
4. `PUT /capabilities` (fire and forget; failure is logged, not shown).
5. Profile selection. *Builder's call:* if the household has exactly one profile without a PIN,
   select it automatically.

### Pairing (Yomi Connect)

- **Pairing secret** (both flows): for every code it asks for, the app makes a new secret, 32
  random bytes as base64url without padding (43 characters), and sends only its `secretHash`
  (base64url without padding of SHA-256 over the UTF-8 bytes of the secret) with the code
  request; the exchange sends the `secret` itself. So someone who saw the code on screen cannot
  exchange it before the TV. The secret lives only in the flow's memory (never in storage, logs
  or the screen state); `crypto.subtle` is used where it exists, with a plain TS SHA-256 for
  non-secure contexts (plain http). Older servers ignore the extra fields.
- `POST {connect}/v1/pair {secretHash}` → `{code, pollToken, expiresAt}`. Show the code in two groups of
  three amber boxes, the validity time counting down, "Waiting for your server…".
- Poll `GET {connect}/v1/pair/{pollToken}` every 2 s until `serverURL` is set; then
  `POST {serverURL}/api/v1/devices/exchange {code, deviceName, secret}` → `deviceToken`; store both and
  continue with profile selection.
- Expired (`410`) or "New code" → request a new code. `429`/`503` → honour `Retry-After`.
- Connect address: `https://connect.yomi.watch`, overridable at build time for development.
- **Router warning** (DNS rebinding protection, e.g. FRITZ!Box): if the exchange call to the
  `s.yomi.watch` address fails at the network level, show an explanation that the router may
  be blocking the address, with what to allow, plus "Try again" (the same code and secret again)
  and "Enter address manually".

### Enter address manually

- Screen as designed (input field, 10-column on-screen keyboard, shortcut keys, explanation
  block, "Connect" / "Back"). Only `https://` addresses are accepted (validated before
  connecting; red status line otherwise).
- "Connect": `POST {address}/api/v1/devices/request {deviceName, secretHash}` → `{code, expiresAt}`. Show
  that code the same way as on the pairing screen, with the text to enter it in the admin
  screen.
- The server has no poll endpoint for local codes, so the app polls
  `POST /devices/exchange {code, deviceName, secret}` until it succeeds. The server allows 10 exchange attempts per IP per
  minute, so the app polls **every 7 s** (`invalid_pairing_code` = not approved yet, keep
  polling; `429` = wait a minute). *Builder's call;* a dedicated status endpoint on the server
  would be nicer and can be asked for later.

### Stored pairing

- Server URL and device token live in `localStorage`, behind the platform layer (`storage`), so
  a Titan-specific store can replace it if DevView shows that `localStorage` does not survive a
  TV restart (added to the DevView checklist).
- `localStorage` is per origin: moving from the test URL to the production URL means pairing
  once more. Accepted for the owner's test TV; the production origin is fixed before the store
  release so real users never hit it. *Builder's call.*

### Profiles and PIN

- "Who's watching?" as designed; at the bottom the server name. The "Add" tile from the
  design is left out: the TV API cannot create profiles (profiles are made in the admin
  screen).
- A profile with `hasPin` opens a PIN screen. *Builder's call (not in the designs):* four dots
  and a 3×4 number pad in the app style, also usable with the digit keys of the remote.
  `wrong_pin` → shake + message; `too_many_pin_attempts` → message, pad disabled for a minute.
- The session token is kept in memory only; after a restart the profile is chosen again.
  *Builder's call* — matches "Who's watching?" on every start.
- The profile icon at the top of the menu bar goes back to profile selection.

### Home

- Data: `GET /home` → `{continueWatching, recentlyAdded}`.
- Step 1: hero with the first item of *Continue watching* (background, logo, description, white
  "Continue watching" button with focus, no focus ring), a dimmed sliver of the row below.
  Empty *Continue watching* → hero shows the first *Recently added* title with "Play".
  Empty library → an explanation that the server has no titles yet.
- Step 2 (one press down): the rows as designed: focused row 48 px from the top, focused block
  960×540 at 162 px from the left, other blocks 360×540 in poster format, inactive rows at
  40 %, blocks left of focus under the menu at 35 %, 96 px between rows, logo at the bottom of
  each block (fallback title text), two lines of text below.
- OK on a *Continue watching* block → player at the saved position; OK on another block →
  detail page.
- **Performance rule:** moving focus only changes transforms and opacity (no layout-affecting
  properties); images are requested at the size they are shown (see "Server changes"); only
  rows near the viewport render their blocks.

### Detail pages

- `GET /items/{id}`. Movie: hero with logo, info (year, runtime from `durationS`), buttons "Play"/"Continue watching" and "Play from start". Below: the row
  "Recently added" (the "More from your library" row needs a server source and waits for
  plan 2).
- Series: hero with the next episode's info and "Play S·E"; one press down → a "Season N" row
  with episodes (large episode number, checkmark when watched, progress bar), starting at the
  next episode; up/down within the row area switches seasons. The series detail lists seasons
  and `nextEpisode` only; each season's episodes come from `GET /items/{seasonId}` (fetched
  when the season comes into view). A fully watched series has no `nextEpisode`: the button
  becomes "Play from the start" (S1 · E1).
- No track choice on the detail page in plan 1 (the designs show one): it lives in the player
  only. *Builder's call,* moves to plan 2.
- `item_not_found` (also: hidden by the age limit) → "This title is not available" and back.

### Player

- `POST /play {itemId, startSeconds, audioIndex, subtitleIndex}` → `playlistUrl`, `decision`,
  subtitles. hls.js loads the playlist; WebVTT subtitles as a text track.
- Controls as designed: no menu bar, logo bottom left above the timeline, name top right, round
  back icon top left, only a white play/pause button, "Audio & subtitles" and "Settings" on the
  right. Controls hide after a few seconds without keys.
- **Seeking:** left/right on the timeline moves a preview position in steps (growing when the
  key is held); OK or a pause in key presses commits. A target inside the part the session has
  already made → `currentTime`; outside it → stop the session and `POST /play` with the new
  `startSeconds`.
- **Progress:** `PUT /progress/{itemId} {positionS, durationS, sessionId}` every 10 s while
  playing and on pause/stop/exit; while paused `POST /play/{session}/keepalive` every 30 s.
  Exit → `DELETE /play/{session}`.
- **Audio & subtitles** panel: the full track lists (audio with codec/channels, subtitles with
  the `image` flag) come from `GET /items/{id}` of the movie or episode — the play response
  only lists the text subtitles it serves. A change starts a new session at the current
  position with the new indexes. Image subtitles (PGS) carry the warning "video will be
  transcoded".
- **Remembered choice** (*builder's call*): the chosen audio and subtitle **language** (not the
  index — indexes are per file) is remembered per profile in `localStorage` and matched by
  language on the next episode or title; no match → the server default.
- **Settings** panel: Subtitle size, Playback speed, Autoplay (switch) and the PLAYBACK INFO
  block with what `decision` gives: method, output video and audio codec, audio channels,
  subtitle mode. Source details (resolution, HDR, container, bitrate) wait for plan 2. *Quality* is shown but has
  only "Original" in plan 1 (the server has no bitrate choice yet).
- **Safety net:** a fatal hls.js media error (decode/append) → `POST /play/{session}/failed`
  with `stage` `video` or `audio` when it can be told apart (otherwise without stage), then a
  new `POST /play` at the same position. The server only switches to a heavier step after
  **two** reports from different sessions (`failureThreshold = 2`), and the `204` does not say
  whether anything changed. So the app keeps going — report, new session — until playback
  works, `409 no_heavier_step` comes back, or a cap of **4 attempts** per title is reached;
  then the error screen "This title can't be played on this TV" with the technical details
  under Settings. While retrying the player shows "Trying another way to play this…".
  *Builder's call.* A `409` for a `stage` whose side is already transcoded → retry once without
  `stage`. Repeated stalls: *builder's call* — three stalls within a minute count as a failure.
- `503 transcoder_busy`, `502 stream_not_ready`, `502 ffmpeg_failed`, `507 transcode_dir_full`
  → translated messages; `stream_not_ready` retried once automatically.
- **Next episode:** near the end of an episode, a "Next episode" card; with Autoplay on it
  starts after a countdown.
- `warnings` (e.g. `dolby_vision_without_hdr10`) → a short toast at the start.

### Capability detection

- At every start: `MediaSource.isTypeSupported` for H.264, HEVC Main/Main10 (`hvc1`/`hev1`),
  VP9, AV1, AAC, AC-3, E-AC-3, Opus, FLAC, DTS, TrueHD; `MediaCapabilities.decodingInfo` for
  4K and HDR10/HLG/Dolby Vision. Mapped to the server's names (`h264`, `hevc`, `hevc-main10`,
  `aac`, `ac3`, `eac3`, …) and `maxWidth`. The TV trial's measurement code in `yomi-test`
  (`probe/page`) is the reference for the exact MIME strings.

### Errors and loading

- Every screen that loads shows a loading state after ~300 ms (no flash for fast answers) and an
  error state with "Try again" and "Back".
- One translation table maps every TV-API and Connect error `code` the app can meet to English
  and Dutch text; an unknown code falls back to a generic message plus the code in small
  print.
- TMDB attribution is shown on the profile selection screen (bottom) — mandatory per the product
  design. *Builder's call on the exact place.*

## Server changes this plan needs

Requested from the server work (owner's decision 2026-11-23); the app builds against them and
falls back gracefully while they are not there yet.

1. **Resized images, stored as WebP** (owner's choice over downloading extra TMDB sizes).
   When the server downloads an image from TMDB it also makes a fixed set of resized WebP
   versions, once, at download time (not on request), e.g. with the ffmpeg that is already in
   the container (the server is built without cgo). Existing images get them in a one-off
   backfill. The app asks `GET /images/{key}?w=<width>`; an unknown width → the nearest larger
   one. Widths, from the screen designs:

   | Kind | Widths | Used for |
   |---|---|---|
   | backdrop | 1920, 960 | full-screen hero and the dimmed background behind rows; all row blocks (960×540 wide, 360×540 cropped from the same image) |
   | poster | 248 | grid and search results (plan 2) |
   | logo | 640, 300 | hero; blocks and player (max 110 px high) — transparency kept |
   | still | 960 | episode blocks; downloaded from TMDB at `original` (the current `w780` is smaller than 960) |

   Why: Chromium decodes every image to raw pixels; a 4K backdrop is ~33 MB in memory, a
   960-wide one ~2 MB. WebP mainly saves transfer size (~25–35 % for photos, much more for the
   PNG logos). WebP decode speed on the TV is measured in the first TV round.
2. **Real start time in the `POST /play` response.** A remuxed stream starts at the keyframe
   before `startSeconds`; the app needs the actual start (e.g. `startSeconds` echoed as the
   real value, or a separate `actualStartSeconds`) to map stream time to title time for the
   timeline, progress, subtitle cues and the seek check.
3. **README fix:** the TV-API table says each profile in `GET /server` has `maxAge`; the code
   does not return it. Either add it or fix the README (the app does not need it).

Waiting for plan 2 (not in the API, the app leaves them out for now): age rating, genres,
series runtime, 4K/HDR badges, source details for PLAYBACK INFO, a "More from your library"
source.

## Testing

- **Unit tests (Vitest):** focus engine (moves, bubbling, remembered children, grids at edges),
  API client (error mapping, token handling), capability mapping, the player's session logic
  (seek inside/outside the made part, keepalive/progress timing, safety-net decisions) with a
  fake hls.js and fake clock, pairing state machines (Connect and manual) with fake fetch.
- **Component tests** for the screens' key handling where it is not covered by the engine.
- **Manual on desktop Chromium** against a local yomi-server with a few real files.
- **On the TV:** the built app via the TV browser as far as the key limits allow (playback,
  capability report, performance); the full remote test waits for DevView.

## Left to the builder

- Folder structure, state management inside Solid, router mode.
- The exact hls.js configuration (buffer sizes for the TV's memory), image sizes per block.
- Seek step sizes, controls-hide delay, countdown length for the next episode.
- The PIN screen's look (in the app style) and the place of the TMDB attribution.
- How the app tells "inside the part already made" (e.g. the playlist's current length).
