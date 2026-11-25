# Request for yomi-server: genres, "new" markers, next episode and a total for search

From: the TV app (yomi-tv), plan 2 (browse screens and motion) — see
[yomi-tv/docs/superpowers/specs/2026-11-24-tv-app-browse-and-motion-design.md](../specs/2026-11-24-tv-app-browse-and-motion-design.md),
sections "Non-goals" and "Server request". Only the TV API is affected.

**Not urgent.** The app leaves these parts out until the server has the data (owner's decision
2026-11-24). Nothing in plan 2 depends on this request; it is for a later round.

## 1. Stored genres, a working `genre` filter and a genre list per kind

**Why:** the Movies and Series screens would get a genre filter. Today genres are not stored, and
`Genre` in `ListQuery` (`internal/catalog/catalog.go`) has no effect, so `GET /api/v1/items?genre=`
returns the same list as without it.

**Asked behaviour:**
- Store the genres from TMDB when a title is enriched (and backfill existing titles).
- Make `genre` on `GET /api/v1/items` filter on them.
- A way to list the genres in use per kind, e.g. `GET /api/v1/genres?kind=movie|series` →
  `{genres: [...]}`, so the app can show only filters that have results. Please document how the
  names are localized (or that they are not).

## 2. A "new" flag per movie and a "new episodes" count per series

**Why:** the grids would show an amber "New" label on a movie and "2 new" on a series. The list
items only carry `seasonCount`, `episodeCount` and `watchedCount`, which cannot tell what was added
since the profile last looked.

**Asked behaviour:** on list items (`/items`, `/favorites`, `/search`, `/home`), relative to the
profile:
- movies: a boolean (e.g. `isNew`): added recently and not watched yet;
- series: a count (e.g. `newEpisodeCount`): episodes added since the profile last watched something
  in that series (or since it was added, if never watched).

Please say in the README how "recently" and "since" are defined.

## 3. The next episode on series list items

**Why:** the grid would show the episode to continue with (S·E, e.g. "S2·E5") under a series. The
app cannot work it out from the counts, and fetching every series' detail for it is too much.

**Asked:** series list items carry the next episode for the profile, e.g.
`nextEpisode: {season, episode}` (the first unwatched one after the last watched one; absent when
there is none).

## 4. A `total` for `/search`

**Why:** `GET /api/v1/search?q=` returns at most 50 items (`searchLimit = 50`) with no total, so the
app cannot tell "exactly 50 matches" from "more than 50, cut off", and cannot show a count or load
more.

**Asked:** `{items, total}` as `/items` does, and preferably `offset` / `limit` paging with the same
limits. Behaviour without the new parameters stays as it is.
