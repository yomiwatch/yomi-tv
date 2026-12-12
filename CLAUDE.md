# yomi-tv

## SDK first

This app talks to the server through `@yomiwatch/sdk` (repo `../yomi-sdk-typescript`), which the web
app in yomi-server (`web/app`) uses too. Before you build a new feature, check whether part of it
belongs in the SDK, and do that part there first:

- **In the SDK:** every server route and its JSON types, and logic another client needs as well
  (pairing, playback, track choice, items). Add it there with its changelog entry, tag a new version,
  then move this app to that version.
- **Never a local copy** of a route, a type or a cast for a field that the SDK has or should have.
  Found one? Move it into the SDK.
- **Here:** only what is this app's own: TV screens, focus and remote keys, platform code.

## Changelog

`CHANGELOG.md` is the source of the release notes (`docs/operations.md`, "Release notes"). Keep it
current while working:

- **Every change a viewer can notice** gets an entry under `## [Unreleased]`, **in the same
  commit** as the change. Not for tests, refactoring, CI, tooling, packaging or internal docs.
- **Sections**, in this order, only when they have entries: `### New Features`,
  `### Changes & Improvements`, `### Bug Fixes`, `### Security`. With more than a few entries in a
  section, group them under `#### <topic>` (Playback, Home, Pairing, Settings, Search, …).
- **One entry** = `- **One-line summary.** One or two sentences for viewers: what changes and where
  to find it (Settings → Subtitles).` Bug fixes start with "Fixed". Write for the people using the
  app on their TV, not for developers: no package names, no component or SDK versions.
- **Upgrading:** in bold inside the entry when a viewer must act after updating (pair again, …).
- **One line per entry**, not hard-wrapped: a GitHub release description shows line breaks.
- **Update, don't stack:** a later change to something still under `[Unreleased]` edits that
  entry; a fix of something new in this release is not a separate bug fix.
- Never edit the section of a released version; the release workflow rolls `[Unreleased]`.

## User documentation

The user documentation lives in its own repo, `../docs` (shown on yomi.watch/docs). When a change
makes it wrong or incomplete, update it as part of the same work: a renamed button, menu item or
page, a setting that is added, moved or removed, a changed message in the log or the admin
screen, new or changed behavior a user can notice.

- **Names:** use the exact English labels the UI shows, and follow `../docs/readme.md`
  (structure, anchors, style).
- **Already released** (also text that is wrong today): commit on the oldest docs branch it
  applies to (now `0.x`), then merge that branch upwards into `main`.
- **Not released yet** (still under `[Unreleased]`): commit on `main` of the docs only; it goes
  live with the release.
- Not needed for internal changes (tests, refactoring, CI, tooling, developer docs).

## Separators in UI text

The middle dot "·" no longer glues texts together; the same rules hold in yomi-server (web app,
admin), yomi-ios and yomi-connect.

- **Season and episode code:** the only place for the dot: `S4 · E7`. What comes with it (time
  left, a title, "New") follows the rules below, never `S4 · E7 · …`.
- **Facts side by side** (kind and year, runtime, language and codec): separate parts with space,
  no glyph. The lead part in the normal text colour, the rest dimmed; a hidden ", " between parts
  for screen readers. Use `Meta` (`src/ui/Meta.tsx`).
- **Flags** (New, Forced, Default, 4K, HDR10, With PIN): a label, `Badge` (`src/ui/Badge.tsx`). New is
  filled in the accent colour, the others are outlined.
- **Notes are sentences** with normal punctuation: "Link created. It works once, until …".
- **No separators in translation strings:** each part is its own string; the layout joins them.
