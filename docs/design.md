# Yomi TV app: design decisions

Why the TV app is built the way it is. How to develop it is in the [README](../README.md), how to host and release it in [operations.md](operations.md); what the Titan OS store asks for is in [titan-store-requirements.md](titan-store-requirements.md); what still has to be checked on a real TV is in [tv-check.md](tv-check.md). Update this file when one of these decisions changes.

The server and its TV API are [yomi-server](https://github.com/yomiwatch/yomi-server); pairing and server names are [yomi-connect](https://github.com/yomiwatch/yomi-connect) (its `docs/design.md` explains those decisions). The TV API in the yomi-server README is the contract: the app does not rely on undocumented behaviour.

## Scope and targets

The app lets a household watch its own library from its own Yomi server on a TV: pair, choose a profile, browse (Home, Movies, Series, Favorites, Search), open a title and play it. It is a static web app that the TV loads from an https URL, so one codebase serves every TV platform that runs web apps.

- **Titan OS first** (Philips and JVC TVs), Tizen and webOS later. The measured baseline is the Philips OLED760: Chromium 112 on `armv7l`, 1920×1080, pixel ratio 1. The build targets ES2020 and uses nothing newer than Chromium 112.
- **Designed for a slow TV.** A key press that visibly lags is a failure even if it works. Most decisions below follow from that.
- **English in code and UI**, with a Dutch translation (the default on a Dutch TV). Server errors are shown by translating their stable `code`, never the server's English text; an unknown code shows a generic message with the code in small print. The SDK generates the code list from the server and Connect (its CI checks it every day), and `src/i18n/i18n.test.ts` fails when a code has no translation, so no code can be missed.

## Architecture

- **Solid + TypeScript + Vite, hls.js for playback through MSE, Vitest for tests.** Solid updates only what changed, without a virtual DOM, which suits a slow CPU. The toolchain is the same as yomi-server's own web UIs.
- **A minimum server API level.** A server reports its `apiLevel` (missing = 1); below `MIN_SERVER_API_LEVEL` (`@yomiwatch/sdk/compat`) the app shows a full-screen "update your server" message instead of the profiles. The rule: the minimum server API level may only be raised to level L when the newest server release below L is at least 12 months old. Announce the raise first in versions.json (`tv.planned` with `from`) at least 3 months ahead; ship the raised constant only on or after `from`. A change that breaks servers below some level is only allowed together with raising the minimum above that level.
- **A shared core.** The SDK `@yomiwatch/sdk` ([yomi-sdk-typescript](https://github.com/yomiwatch/yomi-sdk-typescript): API client, pairing flows, playback session, capabilities, storage, i18n logic) has no UI and is also used by `yomi-server/web/app`, the web version. It may only import itself, `solid-js` and `hls.js` (its `src/boundary.test.ts`), so the two apps cannot drift apart.
- **A platform layer** (`src/platform`) owns everything that differs per TV: key codes mapped to logical keys, exit, device name, storage. It is chosen from the user agent (`TitanOS`, otherwise desktop for development). A new platform, or a TV that turns out to behave differently, only changes this layer.
- **Screens on an in-memory stack instead of a router.** The app has no URLs to keep; Back pops the stack. Each entry keeps its focus, so Back returns to the same spot. The stack is capped (10) so a long session cannot grow it without bound.
- **One 1920×1080 stage, scaled to fit.** TV browsers report different viewports (1280×720 on some models). The app is laid out once at 1920×1080 and scaled to the viewport with dark bars when the aspect ratio differs; only a resize changes the scale.
- **Self-hosted Inter**, no font or other third-party requests from the TV.

## Pairing and the server address

- **Pairing goes through Yomi Connect** (`https://connect.yomi.watch`, overridable with `VITE_CONNECT_URL`): the TV shows a code and a QR code linking to `/p/<code>`, the owner enters it on their server, and the TV exchanges the code with the server for a device token. Polling Connect every 2 s keeps the wait short.
- **Each code is bound to this TV.** The app makes a fresh 32-byte secret per code and sends only its SHA-256 hash with the code request; the exchange needs the secret itself. Someone who reads the code off the screen cannot exchange it first. The secret lives only in the flow's memory.
- **A manual address as the fallback** (only `https://`): the server shows a local code that the owner approves in its admin screen. The server has no poll endpoint for that, so the app retries the exchange every 7 s, under the server's limit of 10 attempts per minute.
- **The TV only talks HTTPS.** Mixed content to the LAN is blocked on the TV, which is why servers get `<id>.yomi.direct` names with real certificates from Connect.
- **LAN first, public address as the fallback.** The app tries `lan.<id>.yomi.direct` with a 3 s timeout, then the public name, so a TV at home stays on the home network and a TV elsewhere does not hang. A stored public URL is kept when the server only reports its TV-port fallback (internet access off), so a TV outside the home is not stranded.
- **Router warning.** When the exchange fails at the network level, the likely cause is a router's DNS-rebinding protection; the app says so and offers to try again with the same code or enter an address manually.
- **The pairing is kept, the profile session is not.** Server URL and device token live in `localStorage` (behind the platform's storage, in case a TV does not keep it across restarts). The profile's session token is in memory only, so "Who's watching?" comes up on every start. A `401` means the device was unpaired: the app clears its state and says so. An unreachable server gives an error with "Try again", never an automatic re-pairing.
- **Profiles.** One profile without a PIN is chosen automatically. A TV locked to a profile by the server goes straight to it and can never fall back to the household's list. Profiles are created in the admin screen, not on the TV.

## Navigation and focus

- **Structured navigation, not geometric.** Each screen describes its layout as a small tree of focus containers (row, column, grid, menu, keyboard). An arrow moves to the neighbour in the current container or bubbles up to the parent; each container remembers its last focused child. No layout is measured on a key press (too slow on the TV, and unreliable with sliding rows and a translucent menu), and the engine is tested without a DOM. Existing libraries were geometric or tied to React.
- **The focused block stays in place and the rest moves around it**, as in the screen designs.
- **Menu sections are siblings.** Choosing a section makes the stack Home plus that section, so Back from any section goes to Home and Back on Home asks "Exit Yomi?" (Titan requires the question). A detail page keeps the section it came from active, and choosing that section returns to its saved grid.
- **Never lose your place.** Grids keep filter, sort, loaded pages and focus in a small screen cache. After playback or a favorite change the cache is marked stale: the screen restores at once and refreshes around the focused index. Detail pages keep what they loaded for the last few pages (40 responses), so Back to one shows it at once; it then checks the item and its loaded seasons against the server and changes only what differs, so unchanged rows keep their images.

## Browsing

- **One windowed poster grid** for Movies, Series, Favorites and Search. Only the rows around the focused row are in the DOM and each poster is positioned by its index with a transform, so a key press costs the same for 50 or 5000 titles. Movies and Series load pages of 60 by offset as focus nears the end, one request at a time; a new filter or sort aborts it.
- **Favorites are loaded whole** and filtered and sorted in the app; the heart on a detail page toggles at once and rolls back with a toast if the server refuses.
- **Search** types on an on-screen keyboard, searches after a short pause, aborts the previous request and swaps results only when the answer arrives. With no term it shows Recently added. The server returns at most 50 results without a total, so 50 shows as "50+".
- **Images at the size they are shown.** The app asks the server for resized WebP versions (`?w=`), because the TV decodes every image to raw pixels: a 4K backdrop is about 33 MB in memory, a 960-wide one about 2 MB. Images load only for rendered blocks, and only the row in view and its neighbours render blocks (Home, a detail page's rows; the others keep their title and height), and a refresh keeps the block of an item that stays in place (only its data changes, the picture stays), and a background only changes after focus has rested, so a held key does not decode a backdrop per step.
- **Left out until the server has the data:** genre filters, "New" labels and the next episode under a series in the grid.

## Playback

- **The server decides how to play; the app reports what the TV can do.** At every start the app detects codecs and 4K/HDR support with `MediaSource.isTypeSupported` and `MediaCapabilities` and sends them to the server.
- **Seeking inside the part the server has already made moves `currentTime`; outside it the app starts a new session** at the target. Left/right moves a preview and commits after a pause, so a held key does not start sessions.
- **Stream time is mapped to title time with `actualStartSeconds`.** A copied stream starts at the keyframe before the requested time; the player starts that far into the stream so timeline, progress, subtitles and seeks line up.
- **A safety net instead of a silent black screen.** A fatal media error is reported to the server (`/failed`, with the stage when known) and playback restarts at the same position; the server moves to a heavier step after enough reports. The app stops after 4 attempts per title, or when the server has no heavier step, and explains that the title cannot be played on this TV. Stalls are not media failures: they restart the session without reporting, a limited number of times.
- **Quality follows the connection.** The app measures throughput from the stream's own fragments (ignoring init segments and cache hits), remembers it for a while and sends it with play requests; the Settings panel says when the stream is matched to the connection.
- **Audio and subtitle choices are remembered per profile by language**, not by track index, because indexes differ per file. No match leaves the choice to the server.
- **Progress** is reported every 10 s and on pause and exit; a keepalive holds a paused session.
- **Trailers play over a title page's backdrop, kept light.** hls.js loads on first use (the player's chunk), with a short buffer capped to the screen. By itself only muted, after a short delay, while the hero is in view (not behind the rows' veil, a dialog, the screensaver or with the app in the background), and not with reduced motion, Save-Data or the setting off; whatever covers the page or leaves it stops the trailer and ends its play session.

## Motion

- **Only `transform` and `opacity`.** Layout properties force layout on the TV's ARM CPU, and a `clip-path` transition repaints every frame (Chromium 85 does not hand it to the compositor). The focused row block is always 960 px wide; its narrow look is a rounded window 600 px to the left inside a fixed rounded clip, with the content moved back by the same amount. Growing slides both with the same timing, so the edge sweeps over a still picture without a repaint. Measured in Chrome with the CPU slowed 6×: about 64% fewer raster tasks per step than the `clip-path` version. If it still stutters on a TV, motion can be turned off (see [tv-check.md](tv-check.md)).
- **Focus feedback is instant, motion follows.** Focus rings, the active pill and key highlights appear at once; the only motion is a row block's ring growing with its block, the same transforms as the block. Rows move a little longer than the rest (`--dur-row`, 280 ms) on an emphasized decelerate curve: a quick start that settles softly, as TV platforms do. Transitions are CSS, so a held key retargets them instead of queueing.
- **One knob.** All durations are tokens in `src/theme/tokens.css` scaled by `--motion-scale`, set with `?motion=` (0–3, remembered). `0` turns motion off and the app must still look right. This makes tuning on the TV a matter of changing the URL.

## Brand

The mark ("Ribbon Y") and the wordmark (the mark's Y followed by "omi" drawn as ribbons) are generated from geometry by `tools/brand`; [assets/brand/README.md](../assets/brand/README.md) has the files and the decisions behind them. In the app the wordmark is on the pairing screens and in the open menu (where it fades in over the mark: both share one coordinate system, so only "omi" appears); the mark alone is in the closed menu bar and the profile picker. Never next to a typed "Yomi".

## Hosting and releases

- **A static site on an own domain**, `https://tv-app.yomi.watch`, served by Caddy on the website's VPS (yomi.watch; the Yomi Connect VPS until December 2026, so the pairing service runs on a server with nothing else on it). The URL is what Titan registers and pairing is stored per origin, so it must stay stable; an own domain survives a change of host.
- **Signed releases.** A GitHub release builds, signs (in a separate environment from the deploy key) and deploys over SSH to a user that can only run an activate command; the VPS accepts only signed tarballs of plain files and rolls back if Caddy does not serve the new version. The same mechanism as Connect's. Details in [operations.md](operations.md).

## Not done on purpose

- Track choice on the detail page: audio and subtitles are chosen in the player.
- Creating profiles, an A–Z jump in grids, voice search, search by actor or genre.
- An in-app motion setting: `?motion=` is enough until a TV shows otherwise.
- Deep links: Titan uses them only for content metadata feeds, and a private library has no public catalogue.
