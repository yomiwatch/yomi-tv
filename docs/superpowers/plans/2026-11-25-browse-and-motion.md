# Browse screens and motion (plan 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the full menu bar, the Movies/Series/Favorites poster grids, Search, the favorite heart, and the motion polish (all durations behind one `?motion=` factor).

**Architecture:** One windowed `PosterGrid` (only rows around focus are mounted, each poster placed by `transform`) is fed by a paged list (Movies/Series) or an in-memory list (Favorites, Search). Grid screens keep their state (filter, sort, loaded pages, focused index) in an app-level store so Back from a detail page restores them; playback and heart toggles mark that store stale. Sections are siblings on the stack (`[home, section]`). Motion is CSS transitions on `transform`/`opacity` only, all durations derived from `--motion-scale`.

**Tech Stack:** Solid, TypeScript, Vite, Vitest + @solidjs/testing-library (existing). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-24-tv-app-browse-and-motion-design.md` (read it; layout numbers come from there and from the canvas artboards `Overzicht.dc.html` / `Zoeken.dc.html`, saved locally under the scratchpad if needed via the Artifact tool).

## Global Constraints

- Chromium 112, ES2020, 1920×1080; no API newer than Chromium 112.
- Moving focus changes only `transform` and `opacity`; never animate `width`, `height`, `top`, `left`, `margin`.
- Focus rings, the active pill and key highlights change instantly (no transition on `outline`, `background` of focus states).
- All UI text in `src/i18n/en.json` and `src/i18n/nl.json` (Dutch is the default on a Dutch TV); counts use `.one` / `.other` keys.
- The TV API is the contract: `GET /api/v1/items?kind&filter&sort&offset&limit` → `{total, items}` (page 60, max 200); `GET /api/v1/search?q` → `{items}` (max 50, no total); `GET /api/v1/favorites` → `{items}` (newest favorite first); `PUT`/`DELETE /api/v1/favorites/{id}`.
- Posters are requested at `?w=248`.
- Poster 248×372, radius 12; column gap 35, row gap 44; one row step = 481 px. Overview grid starts at x 162, y 250; focused row at y 56. Search results at x 724, y 200; keyboard at x 162, y 200.
- Inactive grid rows 40 % opacity; watched poster image 55 %; focus ring white 5 px, offset 5 px, no enlargement.
- Genre filter, "New"/"2 new" labels and the series next-episode line are out of scope.
- Work on branch `plan-2-browse`; `npm test`, `npm run typecheck`, `npm run build` pass after every task.

## Review Focus

1. **Holding down an arrow key in a 1000-title grid** — the window moves with focus, no poster outside `focusRow−1…focusRow+2` is mounted, and focus never lands on a node that is not mounted (test in Task 5).
2. **A page request that fails mid-scroll** — the error goes through `app.handleError` with a retry that re-fetches that page; already shown posters stay; empty frames do not become permanent (test in Task 4).
3. **Filter or sort changed while a page is loading** — the old request is aborted and its late answer never lands in the new list (test in Task 4).
4. **Back from a detail page after the title was finished under "Unwatched"** — the grid comes back at the same index with the title gone and focus on its successor, or on the last poster if it was the last (test in Task 6).
5. **Typing fast in Search** — only the last term's answer is shown; an answer for an older term arriving late is dropped (test in Task 9).

---

### Task 1: Motion tokens and the `?motion=` factor

**Files:**
- Create: `src/theme/motion.ts`, `src/theme/motion.test.ts`
- Modify: `src/theme/tokens.css`, `src/main.tsx`, every CSS file with a hard-coded transition duration (`src/ui/ui.css`, `src/screens/Home.css`, `src/screens/Detail.css`, `src/player/ui/player.css`)

**Interfaces:**
- Produces: `parseMotion(search: string, stored: string | null): { scale: number; persist: string | null }`; `applyMotion(store: KeyValueStore, search: string, root: HTMLElement): number`. CSS variables `--motion-scale`, `--dur-short`, `--dur`, `--dur-long`, `--ease`.

- [ ] **Step 1: Create branch** `git switch -c plan-2-browse`.
- [ ] **Step 2: Write failing tests** in `motion.test.ts`:
  - `parseMotion("?motion=0.5", null)` → `{scale: 0.5, persist: "0.5"}`; `parseMotion("", "1.5")` → `{scale: 1.5, persist: null}`; `parseMotion("", null)` → `{scale: 1, persist: null}`.
  - `parseMotion("?motion=0", null).scale === 0`; invalid values (`"abc"`, `"-1"`, `"5"`) → ignored (fall back to stored, then 1); accepted range 0–3.
  - `applyMotion(store, "?motion=1.5", el)` sets `el.style.getPropertyValue("--motion-scale") === "1.5"` and stores `motion` = `"1.5"`.
- [ ] **Step 3: Run** `npx vitest run src/theme/motion.test.ts` → FAIL (module missing).
- [ ] **Step 4: Implement** `motion.ts`; in `tokens.css` add `--motion-scale: 1; --dur-short: calc(120ms * var(--motion-scale)); --dur: calc(180ms * var(--motion-scale)); --dur-long: calc(300ms * var(--motion-scale)); --ease: ease-out;`; call `applyMotion(platform.storage, location.search, document.documentElement)` in `main.tsx` before `render`. Replace every `180ms`/`250ms`/`150ms`/`120ms` transition in the CSS files with the matching variable (spinners and the PIN shake keep fixed durations: they are feedback, not navigation motion).
- [ ] **Step 5: Run** `npm test && npm run typecheck` → PASS; `grep -rn "[0-9]ms" src --include=*.css` shows only the spinner and shake animations.
- [ ] **Step 6: Commit** `Motion: duration tokens behind one ?motion= factor`.

### Task 2: API calls for lists, search and favorites

**Files:**
- Modify: `src/api/tv.ts`, `src/api/types.ts`
- Test: `src/api/api.test.ts`

**Interfaces:**
- Produces (on `TvApi`):
  - `items(q: ListQuery, signal?: AbortSignal): Promise<ListResult>`
  - `search(q: string, signal?: AbortSignal): Promise<{ items: Item[] }>`
  - `favorites(): Promise<{ items: Item[] }>`
  - `addFavorite(id: number): Promise<void>`, `removeFavorite(id: number): Promise<void>`
- Types in `types.ts`: `interface ListQuery { kind: "movie" | "series"; filter: "all" | "unwatched"; sort: "recent" | "title"; offset: number; limit: number }`, `interface ListResult { total: number; items: Item[] }`.

- [ ] **Step 1: Failing tests** with the existing fake fetch: `items({kind:"movie",filter:"unwatched",sort:"title",offset:60,limit:60})` requests `/api/v1/items?kind=movie&filter=unwatched&sort=title&offset=60&limit=60` with the session token; `search("the odyssey")` requests `/api/v1/search?q=the%20odyssey`; `addFavorite(7)` sends `PUT /api/v1/favorites/7`, `removeFavorite(7)` `DELETE`; a passed `signal` that aborts rejects with `NetworkError.aborted === true`.
- [ ] **Step 2: Run** `npx vitest run src/api/api.test.ts` → FAIL.
- [ ] **Step 3: Implement** in `tv.ts` with `request`, query built with `URLSearchParams`.
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `API: list, search and favorites calls`.

### Task 3: Sections on the stack, browse memory, and the full menu bar

**Files:**
- Modify: `src/state/app.ts`, `src/state/app.test.ts`, `src/ui/MenuRail.tsx`, `src/ui/ui.css`, `src/ui/ui.test.tsx`, `src/screens/Home.tsx`, `src/screens/Player.tsx`, `src/App.tsx`, `src/i18n/en.json`, `src/i18n/nl.json`

**Interfaces:**
- Produces:
  - `type Section = "search" | "home" | "movies" | "series" | "favorites"`.
  - `Screen` gains `{ name: "movies" } | { name: "series" } | { name: "favorites" } | { name: "search" }`; `detail` gains optional `from?: Section`.
  - `AppState.openSection(s: Section): void` — stack becomes `[home]` for `"home"`, else `[home, {name: s}]`; if the top screen is a `detail` whose `from === s` and the entry below it is that section, it pops back to it (saved focus kept).
  - `AppState.memory<T>(key: string): { get(): T | undefined; set(v: T): void }` — survives screen changes; cleared by `setSession` and `clearPairing`.
  - `AppState.markStale(): void` — sets a stale flag on every memory entry; `AppState.isStale(key: string): boolean`, `AppState.clearStale(key: string): void`.
  - `MenuRailProps { active: Section; onSelect: (s: Section) => void; onProfile: () => void; profileName?: string; profileColor?: string }`. Leaf ids `menu/profile`, `menu/search`, `menu/home`, `menu/movies`, `menu/series`, `menu/favorites`; the app icon is not a focus node.
  - `ScreenView` renders a placeholder for the four new screens until their tasks land (a `Loading`), so the app type-checks.

- [ ] **Step 1: Failing state tests:** from `[home]`, `openSection("movies")` → stack `[home, movies]`; then `openSection("series")` → `[home, series]`; `openSection("home")` → `[home]`; `[home, movies, detail(from movies)]` + `openSection("movies")` → `[home, movies]` with movies' saved focus returned by `restoreFocus()`; `[home, movies, detail(from movies)]` + `openSection("favorites")` → `[home, favorites]`; `memory("x").set(1)` survives `go`/`back`, is gone after `setSession`; `markStale()` → `isStale("x")` true until `clearStale("x")`.
- [ ] **Step 2: Failing menu test:** MenuRail renders five middle items in the order search, home, movies, series, favorites; the `active` item has `menu__item--active`; down from `menu/profile` reaches `menu/search`; OK on `menu/series` calls `onSelect("series")`; labels show only while the menu has focus.
- [ ] **Step 3: Run** `npx vitest run src/state src/ui` → FAIL.
- [ ] **Step 4: Implement.** Icons: copy the five SVG paths from the canvas `Overzicht.dc.html` nav (search: circle r7 + `M20 20l-4-4`; home: existing; movies: film strip rect; series: TV rect + `M8 2l4 4 4-4`; favorites: heart). App icon at the bottom: 56×56 amber square, radius 14, dark play triangle. Text keys `menu.search`, `menu.movies`, `menu.series`, `menu.favorites` (nl: Zoeken, Films, Series, Favorieten). Home passes `active="home"` and `onSelect={(s) => s === "home" ? <existing onHome> : app.openSection(s)}`. In `Player.tsx` `stopOnce` also calls `app.markStale()` at both points where it calls `invalidate("home")`.
- [ ] **Step 5: Run** `npm test && npm run typecheck` → PASS. **Step 6: Commit** `Menu: all sections; sections are siblings on the stack; browse memory`.

### Task 4: Grid maths and the paged list

**Files:**
- Create: `src/ui/gridLayout.ts`, `src/ui/gridLayout.test.ts`, `src/state/pagedList.ts`, `src/state/pagedList.test.ts`

**Interfaces:**
- Produces:
  - `const ROW_STEP = 481; const COL_STEP = 283;` (248 + 35)
  - `gridWindow(total: number, focusIndex: number, columns: number): [start: number, end: number]` — rows `focusRow − 1 … focusRow + 2`, clamped, start a multiple of `columns`.
  - `gridOffset(row: number, firstTop: number, focusTop: number): number` — `0` for row 0, else `focusTop − (firstTop + row·ROW_STEP)`.
  - `posterXY(i: number, columns: number): { x: number; y: number }`.
  - `createPagedList(opts: { fetch: (offset: number, limit: number, signal: AbortSignal) => Promise<ListResult>; pageSize?: number; columns: number; onError: (e: unknown, retry: () => void) => void; initial?: PagedSnapshot }): PagedList`
  - `interface PagedList { total(): number | null; item(i: number): Item | undefined; ensure(focusIndex: number): void; reset(): void; snapshot(): PagedSnapshot; dispose(): void }` — Solid signals inside, so `item(i)` and `total()` are reactive.
  - `interface PagedSnapshot { total: number | null; pages: Record<number, Item[]> }`.

- [ ] **Step 1: Failing tests (gridLayout):** `gridWindow(1000, 0, 6)` → `[0, 18]`; `gridWindow(1000, 40, 6)` (row 6) → `[30, 54]`; `gridWindow(10, 9, 6)` → `[0, 10]`; `gridOffset(0, 250, 56) === 0`; `gridOffset(2, 250, 56) === 56 - (250 + 962)`; `gridOffset(1, 256, 256) === -481`; `posterXY(7, 6)` → `{x: 283, y: 481}`.
- [ ] **Step 2: Failing tests (pagedList)** with a fake fetch and fake timers:
  - first `ensure(0)` fetches offset 0, limit 60; `total()` set from the answer.
  - `ensure(i)` fetches the next page once `i` is within 2 rows of the end of what is loaded (`i + 3·columns − 1 ≥ loadedEnd`), never past `total`; never two requests in flight.
  - `reset()` aborts the in-flight request; its late answer does not appear in `item()` (Review Focus 3).
  - a failed fetch calls `onError` with a `retry` that fetches the same offset; items already loaded stay (Review Focus 2); a later `ensure` after a failure without retry does not loop-fetch more than once per call.
  - `initial` snapshot restores `total()` and `item()` with no fetch.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement.** **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `Grid: window maths and a paged list`.

### Task 5: `PosterGrid` and `Poster`

**Files:**
- Create: `src/ui/PosterGrid.tsx`, `src/ui/Poster.tsx`, `src/ui/PosterGrid.css`, `src/ui/posterGrid.test.tsx`, `src/screens/posterData.ts` (+ tests in `src/screens/blockData.test.ts`)

**Interfaces:**
- Consumes: `gridWindow`, `gridOffset`, `posterXY`, `ROW_STEP` (Task 4).
- Produces:
  - `interface PosterData { key: string; title: string; sub: string; poster: string | null; watched: boolean; progress?: number }`
  - `posterData(item: Item, api: Pick<TvApi, "absolute">, withKind: boolean): PosterData` — movie sub = year (`"Movie · 2026"` when `withKind`); series sub = `"1 season"`/`"N seasons"` from `seasonCount` (`"Series · 2 seasons"` when `withKind`); watched = `progress.watched` (movie) or `watchedCount === episodeCount > 0` (series); progress only for a movie with progress and not watched (`positionS / durationS`).
  - `PosterGrid(props: { id: string; index: number; columns: number; total: number; data: (i: number) => PosterData | undefined; startIndex: number; onFocusIndex: (i: number) => void; onOk: (i: number) => void; onTop?: () => void })` — a `grid` FocusNode; leaves `${id}/${i}` with focus `index = i`; renders only `gridWindow(...)`; poster `i` at `translate(x, y)` from `posterXY`; an undefined `data(i)` renders an empty frame (still focusable). The grid's own vertical offset is the screen's job (it reads `focusRow` via `onFocusIndex`).
  - `Poster(props: { data: PosterData | undefined; focused: boolean; rowActive: boolean })`.

- [ ] **Step 1: Failing posterData tests** for the four sub-line forms (en), watched for movie and series, progress only for unwatched movies, `poster` URL ends `?w=248`.
- [ ] **Step 2: Failing grid tests:** with `total = 1000`, `columns = 6`: at start 18 posters are mounted; pressing ArrowDown 10 times keeps the mounted count ≤ 24 and the focused leaf is `grid/60` (Review Focus 1); ArrowRight on column 5 does nothing inside the grid (bubbles); ArrowUp on row 0 bubbles (parent receives focus elsewhere); `onFocusIndex` reports each index; posters not on the focused row carry the dimmed class; the focused poster has the ring class; with `total = 10` ArrowDown from index 5 lands on 9.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement.** CSS: `.poster` absolutely positioned, `transition: opacity var(--dur)`; the ring is an `outline` that changes without transition; the focused poster's title is white, others `#C9CDD5`; image `opacity: .55` when watched; checkmark and progress bar as in the canvas.
- [ ] **Step 5: Run** → PASS. **Step 6: Commit** `Grid: windowed poster grid`.

### Task 6: Movies and Series screens

**Files:**
- Create: `src/screens/GridScreen.tsx` (shared heading + pills + clipped grid layout), `src/screens/GridScreen.css`, `src/screens/Browse.tsx`, `src/screens/browse.test.tsx`
- Modify: `src/App.tsx`, `src/i18n/en.json`, `src/i18n/nl.json`

**Interfaces:**
- Consumes: `PosterGrid`, `posterData` (Task 5); `createPagedList` (Task 4); `api.items` (Task 2); `memory`, `isStale`, `clearStale`, `openSection`, `MenuRail` (Task 3).
- Produces:
  - `GridScreen(props: { section: Section; heading: string; count: string; pills: Pill[]; grid: JSX.Element; focusRow: () => number; empty?: string })` with `interface Pill { id: string; label: string; active: boolean; onOk: () => void }`. Lays out heading (y 56), pills (y 150), grid clip (from y 46), all moved by `gridOffset(focusRow, 250, 56)` in one `transform` with `transition: transform var(--dur) var(--ease)`; renders `MenuRail` with `active = section`. Focus tree: row [`menu`, `main` column [`pills` row, `grid`]].
  - `Browse(props: { kind: "movie" | "series" })`, memory key `browse:movie` / `browse:series` holding `{ filter, sort, snapshot: PagedSnapshot, index: number }`.
- Text keys: `browse.movies`, `browse.series`, `browse.count.movies.one/other` ("{count} movie(s)"), `browse.count.series.one/other`, `browse.allMovies`, `browse.allSeries`, `browse.unwatched`, `browse.sortRecent` ("Sort: recently added"), `browse.sortTitle` ("Sort: title"), `browse.emptyMovies`, `browse.emptySeries`, `browse.emptyUnwatched`, `poster.seasons.one/other`, `poster.movieKind`, `poster.seriesKind` (+ nl).

- [ ] **Step 1: Failing tests** (fake app as in `home.test.tsx`):
  - mounts with heading "Movies" and "312 movies" from `total`; first request `kind=movie&filter=all&sort=recent&offset=0&limit=60`.
  - OK on "Unwatched" requests `filter=unwatched` from offset 0, focus stays on the pill; OK on the sort pill toggles its label and requests `sort=title`.
  - ArrowUp from row 0 → pills; ArrowLeft from column 0 → `menu/...`; OK on a poster → `app.go({name: "detail", itemId, from: "movies"})`.
  - remount with memory set and not stale → no request, focus on `grid/<index>`, same filter label.
  - remount with memory stale (Review Focus 4): requests the page holding the saved index under the saved filter; when that index is now ≥ `total`, focus goes to `total − 1`; then `clearStale` was called.
  - empty `total = 0` shows `browse.emptyMovies`; `filter=unwatched` and `total = 0` shows `browse.emptyUnwatched`.
  - Back with focus in the menu returns focus to `main`; Back otherwise calls `app.back()`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**; wire `movies`/`series` in `ScreenView`. **Step 4: Run** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `Movies and Series overviews`.

### Task 7: Favorites screen

**Files:**
- Create: `src/screens/Favorites.tsx`, `src/screens/favorites.test.tsx`
- Modify: `src/App.tsx`, i18n files

**Interfaces:**
- Consumes: `GridScreen`, `PosterGrid`, `posterData(…, true)`, `api.favorites`, `memory("favorites")`, `isStale`.
- Produces: `Favorites()`; pure `filterFavorites(items: Item[], kind: "all" | "movie" | "series", sort: "recent" | "title"): Item[]` (title sort with `localeCompare` in the UI language, ties by id).
- Text keys: `favorites.title`, `favorites.count.one/other` ("{count} title(s)"), `favorites.all`, `favorites.movies`, `favorites.series`, `favorites.empty`, `favorites.emptyHint`.

- [ ] **Step 1: Failing tests:** `filterFavorites` keeps server order for `recent`, filters by kind, sorts by title; the screen fetches once, shows "8 titles", pills All/Movies/Series + sort toggle filter locally without a request; stale memory → fetches again and restores the index clamped to the new length; empty → `favorites.empty` + hint.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**. **Step 4: Run** → PASS. **Step 5: Commit** `Favorites screen`.

### Task 8: Detail page: menu bar and favorite heart

**Files:**
- Modify: `src/screens/Detail.tsx`, `src/screens/Detail.css`, `src/screens/detail.test.tsx`, `src/App.tsx` (pass `from`), i18n files

**Interfaces:**
- Consumes: `MenuRail` (Task 3), `api.addFavorite/removeFavorite` (Task 2), `app.markStale`.
- Produces: `Detail(props: { itemId: number; from?: Section })`. Focus tree: root row `detail-root` [`menu` (index 0), `detail` column (index 1)]; the heart is a leaf `hero/favorite` after the play buttons; `MenuRail active = from ?? "home"`, `onSelect = app.openSection`.
- Text keys: `detail.favoriteAdd`, `detail.favoriteRemove` (aria labels).

- [ ] **Step 1: Failing tests:** ArrowLeft from `hero/primary` focuses a `menu/...` leaf; OK on `menu/movies` calls `openSection("movies")`; the heart shows filled when `favorite: true`; OK on it flips it at once and calls `removeFavorite(id)`, then `markStale()`; when the call rejects it flips back and a `Toast` (`src/ui/Toast.tsx`, shown for `TOAST_MS`) shows `errorText(code)` (a `NetworkError` → `errors.network`); a 401 still goes to `app.handleError`; Back with focus in the menu returns focus to the hero.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (heart: outline stroke `#fff` when off, filled amber when on, round 72 px secondary button). **Step 4: Run** → PASS. **Step 5: Commit** `Detail: menu bar and favorite heart`.

### Task 9: Search screen

**Files:**
- Create: `src/screens/Search.tsx`, `src/screens/Search.css`, `src/screens/search.test.tsx`
- Modify: `src/App.tsx`, i18n files

**Interfaces:**
- Consumes: `Keyboard` (existing, `columns={6}`), `PosterGrid` (`columns = 4`), `posterData(…, true)`, `api.search`, `app.cached("home", 60000, …)` for Recently added, `memory("search")` holding `{ term, items, index }`, `gridOffset(row, 256, 256)` for the results.
- Produces: `Search()`; `SEARCH_DEBOUNCE_MS = 300`. Layout: `LAYOUT = [["a".."f"], ["g".."l"], ["m".."r"], ["s".."x"], ["y","z","1","2","3","4"], ["5","6","7","8","9","0"], [" ", "del", "clear"]]` with spans `{ " ": 3, del: 2, clear: 1 }`. Focus tree: row [`menu`, `kbd` (index 1), `results` grid (index 2)]; entry on `kbd/0/0` ("a").
- Text keys: `search.placeholder` ("Search movies and series"), `search.recent` ("Recently added"), `search.results.one/other` ("{count} result(s)"), `search.resultsMax` ("50+ results"), `search.none` ("Nothing found for “{q}”."), `search.noneHint`, `search.space`, `search.delete`, `search.clear`.

- [ ] **Step 1: Failing tests** (fake timers):
  - without a term the heading is "Recently added" and the grid shows home's `recentlyAdded`.
  - typing "t","h","e" quickly sends one request `q=the` 300 ms after the last key; the heading becomes "2 results".
  - an answer for an older term arriving after a newer one is ignored (Review Focus 5); the previous request was aborted.
  - exactly 50 items → "50+ results"; zero → `search.none` with the term and `search.noneHint`.
  - `del` removes the last character, `clear` empties the term (back to Recently added, no request).
  - ArrowRight from the keyboard's last column → `results/0` area; ArrowLeft from results column 0 → keyboard; ArrowLeft from keyboard column 0 → menu.
  - OK on a result → `go({name:"detail", itemId, from:"search"})`; remount with memory restores term, results and focus without a request.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**; results swap with an opacity fade (`var(--dur-short)`) when a new answer lands. **Step 4: Run** → PASS. **Step 5: Commit** `Search screen`.

### Task 10: Motion polish on the menu, rows, backgrounds, hero and screen changes

**Files:**
- Modify: `src/ui/ui.css`, `src/ui/MenuRail.tsx`, `src/ui/Block.tsx`, `src/ui/Row.tsx`, `src/screens/Home.tsx`, `src/screens/Home.css`, `src/screens/Detail.tsx`, `src/screens/Detail.css`, `src/App.tsx`, `src/theme/global.css`
- Create: `src/ui/Backdrop.tsx`, `src/ui/backdrop.test.tsx`

**Interfaces:**
- Produces: `Backdrop(props: { src: string | null; class?: string })` — two stacked `<img>` layers; a new `src` loads into the hidden layer and fades in (`opacity var(--dur-long)`) once `decode()` resolves (or `onload` when `decode` is missing); the old layer fades out. Home and Detail use it for their background (their existing debounce stays; it is the "focus rested" rule).

- [ ] **Step 1: Failing tests:** `Backdrop` keeps the old image visible until the new one has loaded, then swaps the visible layer; a second `src` change before the first loaded drops the first (only the last is shown); `null` fades both out. Existing Home/Detail tests still pass with the background now inside `Backdrop`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement the motion, each with `transform`/`opacity` only:**
  - **Menu:** `.menu` keeps a fixed width of 420 px; its background is a separate layer `.menu__panel` that is `transform: translateX(-280px)` when closed and `translateX(0)` when open (`var(--dur)`); the closed rail's translucent gradient is a second layer that fades out as the panel comes in; labels are always rendered and fade/slide in (`opacity`, `translateX(-8px → 0)`), so nothing mounts on open. The icons do not move.
  - **Wide block:** `.block` is always 960 px wide with the image in an inner clip; narrow = the clip's right part hidden by `clip-path: inset(0 600px 0 0 round 12px)` → `inset(0 0 0 0 round 12px)` when wide, transitioned (`var(--dur)`). If `clip-path` transitions stutter on the TV, the `?motion=0` switch is the escape; note this in `docs/tv-check.md`. Text below the block stays 360 px wide.
  - **Hero → rows** (Home and Detail): the hero also gets `transform: translateY(-40px)` with its opacity fade; the rows' existing `translateY` gets `transition: transform var(--dur-long) var(--ease)`.
  - **Screen change:** the screen wrapper in `App.tsx` gets a class with a fade-in `@keyframes` (`opacity 0 → 1`, `var(--dur-short)`); none for the player.
  - With `--motion-scale: 0` every duration is `0ms`: confirm in desktop Chromium with `?motion=0` that nothing is left half-way (menu fully open/closed, block fully wide).
- [ ] **Step 4: Run** `npm test && npm run typecheck && npm run build` → PASS.
- [ ] **Step 5: Manual check** in desktop Chromium (`npm run dev`, local server) with `?motion=1`, `?motion=1.5`, `?motion=0`: menu, rows, blocks, hero, grids, search; DevTools Performance shows no Layout events while holding ArrowRight on Home or ArrowDown in a grid.
- [ ] **Step 6: Commit** `Motion: menu slide, block growth, backdrop cross-fade, hero and screen transitions`.

### Task 11: Docs: server request and TV check

**Files:**
- Create: `docs/superpowers/requests/2026-11-24-server-browse-fields.md`
- Modify: `docs/tv-check.md`, `README.md`

- [ ] **Step 1:** Write the request in the style of `docs/superpowers/requests/2026-11-23-server-images-and-play-start.md`: stored genres + a working `genre` filter + a genre list per kind; a "new" flag per movie and a "new episodes" count per series (relative to the profile); the next episode (S·E) on series list items; a `total` (or paging) for `/search`. State that the app leaves these out until they exist and that the request is not urgent.
- [ ] **Step 2:** `docs/tv-check.md` → under Performance add: held ArrowDown in a grid of a few hundred titles; menu opening; backdrop cross-fade while moving on Home; the block growth (`clip-path`); try `?motion=0.5`, `1`, `1.5` and note which feels right. Under Basics: Movies, Series, Favorites and Search open from the menu; heart toggles.
- [ ] **Step 3:** README "Development": one line on `?motion=` (0–3, remembered).
- [ ] **Step 4: Commit** `Docs: server request for browse fields; TV check for plan 2`.
