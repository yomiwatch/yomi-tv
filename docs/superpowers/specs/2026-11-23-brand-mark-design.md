# Design: Yomi brand mark ("Ribbon Y")

Date: 2026-11-23

## Why

Yomi needs a brand mark for the Titan OS store submission and for its own surfaces (TV app menu bar and pairing screen, server admin screen, website). The owner wants a mark that is instantly recognizable as Yomi, in the way Netflix, Jellyfin or Plex are: a very clean Y with nicely rounded ends, in the spirit of how Netflix builds its N from overlapping strokes, but rounded instead of angular.

## Goals

- One mark, recognizable at every size from the 1024 px store icon down to a 16 px favicon.
- Fits the existing visual direction: dark background `#0B0D10`, amber `#F2B544`, Inter.
- All Titan OS assets delivered as required by the [App Assets spec](https://docs.titanos.tv/app-assets-specifications).

## Non-goals

- Integrating the mark into TV app screens or the server admin screen (separate task).
- A full brand guide.

## Anti-goals

- Resembling another brand (Netflix's red angular N, Amazon's smile, Discord, Jellyfin, Plex, Emby, Kodi).
- A mark that turns into an unreadable blob at small sizes.

## The mark (chosen by the owner)

Candidate sketch: `assets/brand/kandidaten/lint-y.svg`.

- A Y made of round-capped strokes of equal width ("ribbon"), with a short stem.
- The left arm and the stem form one continuous ribbon on top; the right arm runs underneath it.
- The right arm has a "fold" shading: a linear gradient along the arm from `#F2B544` (outer end) via `#D8982F` (55%) to `#8C5F1B` (at the junction). The owner chose this strength ("a bit clearer") over softer and stronger options.
- Amber on dark `#0B0D10`.

## Approaches considered

1. **Hand-written SVG master + export script (chosen).** One exact SVG source; a small script renders every PNG size from it. Every format comes from the same source; one change propagates everywhere.
2. Drawing in a design tool (Figma). Rejected: no versioned source in the repo, manual export per size.
3. AI image generation. Rejected: no exact geometry, small differences between sizes.

## Deliverables (in `assets/brand/`)

- `yomi-mark.svg`: the master mark (transparent background).
- `yomi-mark-flat.svg`: single-color variant (no gradient), for places where gradients are impossible or the mark is tiny.
- Titan OS:
  - Main icon 1024×1024 PNG, background `#0B0D10`, no transparency.
  - App Store icon 960×540 PNG, background `#0B0D10`, no transparency: mark + wordmark.
  - Logo PNG, 512 px high, mark + wordmark, works on dark.
- Favicons 16 and 32 px (flat variant), plus an SVG for the TV menu bar and pairing screen.
- The export script and a short README saying how to regenerate.

## Decided by the builder (designer's choices)

- **Wordmark:** "yomi" in lowercase Inter ExtraBold next to the mark, used in the store icon and logo. For reproducible output the wordmark is converted to outlines (paths) in the SVG, so rendering does not depend on an installed font. *Superseded by `2026-11-27-wordmark-design.md`: a geometric wordmark (the mark's Y + "omi"), which also rounds the bend in the mark.*
- **Below 48 px** the fold is barely visible; small sizes use the flat variant.
- **Geometry refinement:** equal arm and stem width, the fold gradient ending exactly at the junction, the mark optically centered in its tile.

## Left to the builder

- Exact proportions and margins within the icon tiles.
- Choice of rendering tool for the export script.
