# Design: Yomi TV app — browse screens and motion (plan 2)

Date: 2026-11-24. Builds on [plan 1](2026-11-23-tv-app-core-design.md) (pair → profile → home → detail →
player, all built). The product design is the central document
`yomi-server/docs/superpowers/specs/2026-11-21-yomi-design.md` (lines 88–95 for the screens below); the
screen designs are on the design canvas (<https://claude.ai/artifact/JYdAfNcap5QPYPNZjdmyoV>, artboards
`Overzicht`, `SeriesOverzicht`, `FavorietenOverzicht`, `Zoeken`, `MenuOpen`).

## Intent

With plan 1 you can watch something, but only via Home's two rows. The owner wants the rest of the
browsing: the Movies and Series overviews, Favorites and Search, and the motion polish that plan 1 left
rough (the menu jumps open, blocks jump wide, backgrounds switch hard). The owner puts the app on a VPS
to test it on the TV, and the motion must be easy to tune after that first look.

**Delivery** (owner's decision 2026-11-25): everything in this plan is delivered as one whole and tested
on the TV once it is complete, not in pieces.

## Goals

1. **Menu bar** with all items of the design: profile switch (top); Search, Home, Movies, Series,
   Favorites (vertically centred); app icon (bottom). The active item is amber. Choosing one opens that
   screen.
2. **Movies** and **Series** overviews: heading + count, filters, a 6-column poster grid that scrolls row
   by row, as designed.
3. **Favorites**: the same grid with movies and series mixed, filters All / Movies / Series / Sort.
4. **Favorite heart** on the movie and series detail page: add/remove.
5. **Search**: on-screen keyboard on the left, results as a 4-column poster grid on the right that update
   while typing; "Recently added" without a term; a short explanation when nothing matches.
6. **Motion polish** on Home, Detail, the menu and the new screens, using only `transform` and
   `opacity`, with all durations behind one switch.

## Non-goals

- **Genre filter**, the amber **"New" / "2 new"** labels and the **next episode** line under a series
  in the grid (owner's decision 2026-11-24: leave out for now). The server has no data for them yet
  (genres are not stored; no "new" field; list items carry no next episode). A request for the server is
  written now (see "Server request") but not acted on in this plan.
- Searching by actor or genre, voice search (product design: later).
- An A–Z quick jump in the grid (product design: none).
- Deeplinks, store requirements, the production URL, DevView: unchanged from plan 1.

## Anti-goals

- **A key press that visibly lags on the TV.** The grid must cost the same per key press for 50 or
  5000 titles. Animation may never delay the focus ring: focus feedback is immediate, motion follows.
- Animating layout properties (`width`, `height`, `top`, `left`, `margin`) — those force layout on the
  TV's ARM CPU.
- Transitions that queue up when a key is held (each press must retarget, not wait).
- Losing your place: Back from a detail page opened from a grid returns to the same poster, with the
  same filter and sort.
- Raw server text on screen (as in plan 1: errors go through `code`).

## Constraints

As in plan 1 (Chromium 112 on `armv7l`, 1920×1080, ES2020, keys through the platform layer, English code
and UI text with a Dutch translation, the TV API as the contract). Server facts this plan relies on:

- `GET /api/v1/items?kind=movie|series&filter=all|unwatched&sort=recent|title&offset&limit` →
  `{total, items}`; default page 60, max 200. (`genre` is accepted but has no effect.)
- `GET /api/v1/search?q=` → `{items}`: movies and series whose title matches, sorted by title, max 50.
- `GET /api/v1/favorites` → `{items}`, all of them, newest favorite first; `PUT` / `DELETE
  /api/v1/favorites/{id}`.
- `GET /api/v1/home` → `recentlyAdded` (movies and series) is the source for Search without a term.
- An `Item` carries `year`, `seasonCount`, `episodeCount`, `watchedCount`, `progress`, `favorite`,
  `images.poster`; posters are requested at `?w=248`.

## Approaches considered

The main "how" was the grid, which has to stay fast on the TV with a large library.

1. **Render everything, load more while scrolling.** Simplest, but every poster stays in the DOM; with
   800 movies each step down moves 800 posters on a slow CPU. Dropped: works against the anti-goal.
2. **Windowed grid (chosen by the owner).** Only the rows around the focused row are in the DOM; pages
   are fetched by offset as focus gets near them. Constant cost per key press, fits the design (which
   already cuts off everything above the focused row). Cost: more code, mainly to restore position and
   loaded pages when coming back from a detail page.
3. **Load the whole list at once, then window.** Simpler paging, but a slow first load for a large
   library and the server stops at 200 per request. Dropped.

For the motion: CSS transitions on `transform`/`opacity` with shared duration tokens (*builder's call,
stated to the owner*), rather than JS-driven animation — retargeting on held keys comes for free and the
compositor does the work.

## How it works

### Menu bar and navigation between sections

- `MenuRail` gets the items Search, Home, Movies, Series, Favorites with the icons of the canvas
  (`Overzicht.dc.html` has the SVG paths), in that order, between the profile circle and an app icon at
  the bottom (amber rounded square with a dark play triangle). `active` becomes one of
  `search | home | movies | series | favorites`; the detail page keeps the item it was opened from
  active (*builder's call*; Home when unknown).
- **The detail page gets the menu bar** (product design and the `FilmDetail`/`SerieDetail` artboards;
  plan 1 left it out): left from the hero's first button or a row's first block → menu.
- The app icon is decoration, not focusable (*builder's call*).
- **Stack rule** (*builder's call*): the sections are siblings. Choosing a section from the menu makes
  the stack `[home, section]` (Home itself: `[home]`), so Back from any section goes to Home and Back on
  Home exits as before. Choosing the section that is already open just closes the menu. From a detail
  page, choosing the section it was opened from pops back to that section's saved grid; any other
  section starts it as `[home, section]` (*builder's call*).
- Left from the first column of a grid or keyboard → menu; right from the menu → back into the screen
  at its remembered focus.

### The poster grid (shared by Movies, Series, Favorites and Search)

One component, `PosterGrid`, with `columns` (6 or 4), a total count and a way to get item *i* (which
may not be loaded yet). Layout from the canvas (`Overzicht.dc.html`):

- Poster 248×372, radius 12, 35 px between columns, 44 px between rows; title (22 px, 600, one line with
  ellipsis) and sub line (20 px, `#A3A8B3`) 12 px below the poster. One row step = 481 px.
- Movies/Series/Favorites: the grid starts at x 162 (focus ring outside at 152), y 250. The heading
  (56 px, 700) and count (24 px, `#A3A8B3`) at y 56; the filter pills (22 px, 600, radius 999, padding
  12×26, gap 16; active pill white with dark text, others `rgba(255,255,255,.12)`) at y 150.
- **Focus:** white 5 px outline with 5 px offset, no enlargement. The focused row is at full opacity,
  all other rows 40 %. A watched title's poster image is at 55 %. Title text of the focused poster is
  white, others `#C9CDD5`.
- **Scrolling:** row 0 focused → nothing moves. Row *r* > 0 focused → the grid, heading and filters move
  up together by `250 + r·481 − 56` px, so the focused row sits at y 56; everything above it is clipped
  (clip box from y 46, so the ring is not cut), next row fully visible, ~60 px of the third.
- **Badges:** checkmark (40 px dark circle, amber tick, top right) when watched; amber progress bar
  (6 px, bottom) when a movie has progress and is not watched. Series: watched = `watchedCount ==
  episodeCount > 0`; no progress bar for series (the only data, watched/total episodes, would read as
  episode progress — *builder's call*).
- **Sub line:** movie → year; series → "1 season" / "N seasons" (`seasonCount`); in Favorites and Search
  prefixed with the kind: "Movie · 2026", "Series · 2 seasons".
- **Windowing:** only rows `focusRow − 1 … focusRow + 2` are rendered (the row above stays for the
  upward slide); each poster is absolutely positioned by its index (`transform`), so moving focus never
  changes layout. A row that is in the window but not loaded yet shows empty poster frames, which fill
  in when the page arrives. Images load only for rendered posters.
- **Paging** (Movies/Series): pages of 60 (10 rows) by `offset`; when focus comes within 2 rows of the
  end of what is loaded, the next page is fetched; at most one request in flight per list; a new filter
  or sort aborts it. `total` from the first page gives the count and the grid's end.
- **Keys:** arrows move in the grid (the focus engine's `grid` kind, with the column kept on up/down;
  down on the last row goes to the last poster when the row below is shorter — *builder's call*); up
  from the top row → the filters; left from column 0 → menu; OK → detail page.
- **Back to the same place:** the screen state (filter, sort, loaded pages, focused index) is kept in
  the app's small screen cache keyed by the screen, so returning from a detail page restores it without
  a reload; the focused poster's index is the saved focus. If the restored index is past the new end
  (e.g. a title disappeared) focus goes to the last poster.
- **After playback or a favorite change** (*builder's call*): watching something changes checkmarks,
  progress and the Unwatched list, so playback (like a heart toggle) marks the grid caches stale, as the
  player already does for Home. A stale grid restores filter, sort and focused **index** at once and
  re-fetches the page(s) around that index; under Unwatched the finished title drops out and focus lands
  on the title that took its place.

### Movies and Series

- Heading "Movies" / "Series", count "312 movies" / "48 series" (pluralised in both languages).
- Filters: "All movies" / "All series", "Unwatched", "Sort: recently added" / "Sort: title". The two
  filters are a choice (one active, white); the sort pill toggles between its two values on OK (the
  server has two sorts; a pop-up for two options is more keys for nothing — *builder's call*). Changing
  either reloads from offset 0 and keeps focus on the pill.
- Empty library → "No movies yet" / "No series yet" with one line that titles appear after the server
  scans; Unwatched with no results → "You've watched everything here."

### Favorites

- `GET /favorites` once on entry (all favorites, no paging); filters All / Movies / Series and the sort
  toggle "Sort: recently added" (server order) / "Sort: title" are applied in the app.
- Count "8 titles". Empty → "No favorites yet" and a line saying they are added with the heart on a
  title's page.
- Coming back from a detail page where the heart was turned off: the list is fetched again (the cache
  entry is dropped when a favorite changes), focus stays at the same index or the last poster.

### Favorite heart on the detail page

- A heart button in the hero's button row of the movie and series detail page (after the play
  buttons), outline when off, filled amber when on, from `favorite` in the detail response.
- OK toggles it at once (optimistic) and sends `PUT` or `DELETE`; on failure it flips back and a toast
  shows the translated error.

### Search

Layout from the canvas (`Zoeken.dc.html`):

- Search field across the top (y 56, x 162 to 96 px from the right, height 88, radius 14, `#171A20`),
  magnifier icon, placeholder "Search movies and series", the typed text (34 px, 600, white) and an
  amber caret. It is a display, not focusable.
- Keyboard at x 162, y 200: the existing `Keyboard` component with 6 columns of 72×72 keys (gap 10):
  a–z, 1–9, 0, then space (3 wide), delete last (2 wide), clear all (1). Focus starts on "a".
- Results at x 724, y 200: heading ("Recently added", "1 result", "N results"), then `PosterGrid` with 4
  columns. Without a term: Home's `recentlyAdded`. No results: "Nothing found for "…". Try another word,
  or part of the title."
- Typing searches after a short pause (~300 ms, *builder's call*), aborting the previous request; the
  heading and results switch only when the answer arrives (no flash of empty).
- The server returns at most 50 results and no total: with exactly 50 the heading says "50+ results"
  (*builder's call*; a total is in the server request).
- Keys: right from the keyboard's last column → results (row 0 of the column nearest); left from the
  results' first column → keyboard; left from the keyboard's first column → menu; the results grid
  scrolls like the others, with the search field and keyboard staying in place (*builder's call*).
- Back from a detail page restores the term, results and focus.

### Motion

All durations come from CSS variables in `theme/tokens.css`, scaled by one factor `--motion-scale`
(`calc(180ms * var(--motion-scale))`). The factor is read at startup from `?motion=` in the URL (then
kept in `localStorage`): `0` turns motion off, `0.5` halves it, `1` is the default, `1.5` slows it.
This is the knob for the TV test (the TV browser lets you edit the URL; an in-app setting waits until
DevView shows it is needed). Defaults (*builder's call*, tuned after the TV round): short 120 ms,
normal 180 ms, long 300 ms, `ease-out`.

What moves (each with `transform`/`opacity` only):

1. **Menu slide-out:** opening no longer jumps from 140 to 420 px width. The panel background and the
   labels animate in (e.g. a 420 px panel that slides/scales in behind the icons, labels fading and
   sliding a few px); the dim layer fades as now. The icons stay put.
2. **Wide block on Home/Detail rows:** the focused block grows from poster to wide without animating
   `width` (e.g. a fixed 960 px block whose visible part is a `clip`/mask animated with transform, or a
   scale on an inner layer). Neighbours slide as now.
3. **Backgrounds:** the dimmed background behind the rows cross-fades between two layers when the
   focused title changes, and only after focus has rested ~150 ms, so holding a key does not decode a
   backdrop per step.
4. **Hero → rows** on Home and Detail: the hero fades and moves up while the rows move up into place
   (now: hero fades, rows jump).
5. **Grid scroll:** the row step and the heading/filters sliding out are one transform transition.
6. **Screen change:** a new screen fades in (short); no exit animation (the old screen unmounts at once,
   as the stack does now).
7. **Search results** swap with a short fade.

Focus rings, the active pill and key highlights change instantly. With `--motion-scale: 0` everything
above is instant and the app must still look right (no element stuck halfway).

## Server request

Written to `docs/superpowers/requests/2026-11-24-server-browse-fields.md` (not sent; for a later round):
stored genres and a working `genre` filter (+ a list of genres per kind), a "new since you last watched"
count per series and a "new" flag per movie, the next episode (S·E) on series list items, and a total
(or paging) for search results. The app
leaves out these parts until then.

## Testing

- **Unit (Vitest):** windowing maths (which rows render, scroll offset per row), paging (when the next
  page is fetched, abort on filter change, one in flight), favorites filtering/sorting, search debounce
  and abort, the stack rule for menu sections, the motion factor parsing.
- **Component tests** for the grid screens' keys: up to filters, left to menu, OK to detail, back
  restoring focus and filter; Search keyboard ↔ results; the heart toggle and its rollback.
- **Manual on desktop Chromium** with `?motion=` 0, 1 and 1.5, against a local server with a few hundred
  titles (to see the windowing).
- **On the TV** (owner, once the plan is complete): held arrow keys in a long grid and on Home, the menu
  opening, backdrop changes; tune `?motion=` and the defaults from what is seen there. Add these to
  `docs/tv-check.md` under Performance.

## Left to the builder

- Component and file structure, the cache's shape and size.
- How the menu slide and the wide-block growth are done within `transform`/`opacity`.
- Exact debounce, prefetch distance and window size, as long as the anti-goals hold.
- Exact empty-state wording (English and Dutch).
