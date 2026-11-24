# Request for yomi-server: resized WebP images and the real start time of a stream

From: the TV app (yomi-tv, formerly yomi-app), plan 1 — see
[yomi-tv/docs/superpowers/specs/2026-11-23-tv-app-core-design.md](../specs/2026-11-23-tv-app-core-design.md),
section "Server changes this plan needs". Only the TV API is affected.

## 1. Resized images, stored as WebP

**Why:** the TV (Chromium 112, armv7) decodes every image to raw pixels. Backdrops are now
stored at TMDB `original` (often 3840×2160, ~33 MB decoded each); a home row shows about six at
once. That makes scrolling slow and eats the TV's memory. Smaller images fix memory; WebP
additionally shrinks transfer size (logos are large PNGs with transparency).

**Owner's decision:** the server resizes itself and stores the results as WebP.

**Asked behaviour:**
- When an image is downloaded from TMDB (`tmdb/enrich.go`, `images.Store`), also produce a
  fixed set of resized WebP versions, **once, at download time** (not on request). Keep the
  original as it is.
- Suggested tool: the ffmpeg already in the container (the build uses `CGO_ENABLED=0`, so no
  libwebp binding). Please check that jellyfin-ffmpeg7 has the `libwebp` encoder. Quality
  around 80 for photos; logos keep their alpha channel.
- A one-off backfill for images that already exist, without blocking startup.
- `GET /api/v1/images/{key}?w=<width>` serves the WebP of that width
  (`Content-Type: image/webp`); a width that is not in the set → the nearest larger one, or the
  original if none is larger; no `w` → the original (unchanged behaviour). Keep the existing
  caching and security headers.
- Never upscale: if the source is smaller than a width, that width is the source size.

| Kind | Widths | Used for in the app |
|---|---|---|
| backdrop | 1920, 960 | full-screen hero; row blocks (960×540, and 360×540 cropped from it) |
| poster | 248 | grid and search results |
| logo | 640, 300 | hero; row blocks and player |
| still | 960 | episode blocks — please download stills at `original` instead of `w780`, which is narrower than 960 |

Please document the parameter and the widths in the README's TV-API table.

## 2. Real start time in the `POST /play` response

**Why:** with `startSeconds` > 0 a remuxed stream starts at the keyframe *before*
`startSeconds` (see the comment in `tv_play.go`), but the response echoes the requested value.
The app maps stream time 0 to the title's start time for the timeline, the progress it
reports, subtitle cue offsets and the "is this seek inside the part already made" check; a
wrong value puts all of these off by up to one keyframe interval.

**Asked:** the response carries the real start of the stream in title time (e.g.
`actualStartSeconds`), and the README documents it.

## 3. README fix

The TV-API table says each profile in `GET /server` "has `maxAge`", but `profileJSON` in
`tv.go` returns only `id, name, color, hasPin`. Either add `maxAge` or correct the README; the
app does not depend on it.
