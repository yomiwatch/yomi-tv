# TV check

Checklist for the TV browser now and for DevView later. Items marked (DevView) need the full remote and developer tools.

## Basics

- [ ] The app loads from the test URL.
- [ ] The whole screen is visible, nothing cut off, at any viewport. Note per TV what the browser reports (`innerWidth` × `innerHeight`, `devicePixelRatio`): the app is laid out at 1920×1080 and scaled to fit (`src/theme/stage.ts`), with black bars when the aspect ratio is not 16:9.
- [ ] Capabilities are sent: `GET /admin/api/v1/devices` shows them for this device.
- [ ] Pairing via code works.
- [ ] Profile selection and PIN entry with the digit keys work.
- [ ] Movies, Series, Favorites and Search open from the menu; Back returns to where you were.
- [ ] The heart on a detail page toggles a favorite; Favorites shows the change, and it survives reopening the app.
- [ ] Hold OK on an episode: after about half a second the episode menu opens, and letting go does not pick an action. A short OK still plays the episode at once on release. Check on Tizen and on Titan that the remote sends a keyup for OK (without it every OK on an episode would open the menu). Note whether 500 ms feels right: ____.
- [ ] The check button next to the heart marks a movie or series (not) watched; Home and Movies/Series show the change.
- [ ] Screensaver, on Tizen and on Titan: after 2 minutes without the remote it appears on Home, and over a paused film; the TV's own screensaver does not appear at 5 minutes; any key closes it without acting on the screen below (also over the "Exit Yomi?" question).
- [ ] Screensaver in the background, on Tizen and on Titan: switch to another app, source or the TV's home for more than 2 minutes, then back to Yomi: the screen you left shows, not the screensaver, and the first key acts on it; the screensaver comes 2 minutes later. Note whether the TV keeps or suspends Yomi's timers in the background: Tizen ____, Titan ____.

## Performance

- [ ] Home scrolls smoothly: no visible lag on held arrow keys.
- [ ] WebP images decode quickly.
- [ ] Motion runs smoothly with `?motion=1`: menu slide-out, the focused row block growing to wide, the background cross-fade, hero to rows, screen fade-in. The block growth slides a clipping window and its content in opposite directions (transforms only); if that stutters on the TV (or the watched badge, the progress bar or the image drift from the window's edge during the growth, or the picture shifts sideways), `?motion=0` turns all motion off (then check nothing is left half-way: menu fully open or closed, block fully wide).
- [ ] When a block grows to wide, its focus ring appears at once around the narrow block and grows with it (`--dur-row`, 280 ms, a quick start that settles softly). Check that the ring's right end stays on the picture's edge the whole way, with no gap or overlap: ____.
- [ ] Hold ArrowDown in a grid of a few hundred titles (Movies or Series): no lag, the focus ring keeps up, posters appear without a long blank.
- [ ] The menu opens and closes without delay, also when the key is pressed repeatedly.
- [ ] On Home, moving through the rows cross-fades the backdrop smoothly and does not queue up on held keys.
- [ ] Try `?motion=0.5`, `1` and `1.5` (accepted: 0–3, remembered in `localStorage`, so reopen with the new value to change it) and note which feels right: ____. That becomes the default.

## Playback

- [ ] H.264 plays.
- [ ] HEVC 4K plays.
- [ ] HEVC HDR10 plays, and is actually shown in HDR (not washed out).
- [ ] Audio switch works.
- [ ] Which audio codecs are audible (AAC, AC-3, E-AC-3, others)? Note the result per codec.
- [ ] Subtitles work.
- [ ] Progress shows up after reopening the app.

## Open checks from the reviews

- [ ] hls.js `startPosition: 0` works on the server's EVENT playlists (playback starts at the beginning, not at the live edge).
- [ ] Resume a remuxed MKV/MP4 halfway: the timeline, the remaining time and subtitle timing match the picture. The server's `actualStartSeconds` is the title time of fMP4 pts 0; the app assumes hls.js `currentTime` 0 is that same point. If they are off by a few seconds, hls.js rebases to the first sample and the offset must come from the first fragment's start.
- [ ] Right after a title is added, images come as originals (the WebP variants are made by a background worker); they switch to WebP later without errors.
- [ ] CORS works on `/api/v1/subtitles/...` (subtitle files load from the app's origin).
- [x] The server treats `subtitleIndex: null` as "none" when subtitles are remembered as off. Resolved: the server maps a null (or missing) `subtitleIndex` to -1, which means no subtitle, so a remembered "off" is respected (yomi-server `internal/httpapi/tv_play.go`). The app also ignores any subtitle in the answer while subtitles are remembered as off.

## DevView

- [ ] Key codes for arrows, OK, media keys and Info reach the app.
- [ ] Back on Home (and on the pairing and profile screens) asks "Exit Yomi?" with Cancel focused; Exit closes the app (`window.close()`), Cancel and Back keep the screen as it was. Titan requires this question.
- [ ] On a JVC TV, Back (keyCode 461) works like on Philips (8).
- [ ] `localStorage` survives a TV restart (pairing is still there). If not, replace the store behind `platform/storage`.
