# Design: Yomi wordmark ("Y + omi") and a rounded bend in the mark

Date: 2026-11-27

## Why

Across the designs the mark often stands next to the typed text "Yomi". The owner does not like it: the mark *is* a Y, so you read "Y Yomi", and the text is plain Inter Bold in sizes that differ per screen. The current wordmark (lowercase "yomi" in Inter ExtraBold, `tools/brand/src/wordmark.ts`) has the same double Y and does not share the mark's style.

The owner wants a real wordmark drawn in the style of the mark, with the mark's Y as its first letter, so that mark and word read as one piece. It replaces the lockup in the logo and in the Titan OS store image.

While looking at the mark, the owner also asked to round the sharp corner where the left arm turns into the stem (right of the junction, where the fold shading starts).

## Goals

- A wordmark "Yomi" whose Y is the mark and whose "omi" is drawn as ribbons in the same language: round caps, flat amber.
- It reads as one word, not as mark + text.
- The Titan store image (960×540) and the logo (`yomi-logo.svg` / `-512.png`) use it.
- The mark's bend is a smooth curve instead of a mitre corner, everywhere the mark appears.
- Everything stays generated from geometry in `tools/brand`, like the mark.

## Non-goals

- Changing the screens (TV app, server admin, web): the agreed usage (mark alone in persistent chrome, wordmark on entry screens) is a separate step after this.
- Changing colours, the fold gradient or the mark's other proportions.

## Anti-goals

- A second Y next to the mark (the problem we are solving).
- Letters so much lighter than the Y that it reads as mark + text again (sketch C).
- Letters so heavy the o and m close up at small sizes (sketch A).

## Approaches considered

On the design canvas (artboards "Beeldmerk · varianten", "Woordmerk · schetsen", "Beeldmerk · hoek"):

1. **Mark + separate wordmark** (today's lockup, or with a custom-drawn word). Rejected: keeps the double Y.
2. **Mark as the Y, + "omi" in lowercase ribbons (chosen).** Weights tried: 21 (A, as the Y), 18 (B), 15 (C). The owner chose **B**: still one piece, and the o and m stay open at small sizes.
3. **"YOMI" in capitals as tall as the Y** (D, E). Not chosen; the Y sits looser because a tall O cannot tuck under the arm.

For the bend: mitre (today), round join only, fillet radius 10, fillet radius 20. The owner chose **fillet radius 10** ("zachte bocht").

## Decided (by the owner, on the canvas)

All in mark units (the mark's own coordinates; mark ink box x 15.5–84.5, y 7.5–81.5).

- **Y:** the mark, unchanged except the bend. The top ribbon (left arm + stem) becomes `M26 18 L(50−0.6t) (50−0.8t) A10 10 0 0 1 50 (50+t) V71` with t = 10/3 (fillet radius 10 on the centre line; the bend turns 36.87°, so the tangent length is R·tan(18.43°) = R/3). This applies to the master mark, the flat mark and everything generated from them.
- **Letters o, m, i:** stroke width 18, round caps, flat `#F2B544` (no fold).
- **Baseline:** the letters' ink bottom equals the Y's ink bottom (81.5). **x-height:** letters' ink top at 25.5 (ink height 56).
- **o:** a circle, ink diameter 56, centre y 53.5, tucked under the Y's right arm with a 6-unit ink gap to the arm.
- **m:** two round arches; stems 18 wide with 14-unit counters (stem spacing 32, arch radius 16), arch tops on the x-height.
- **i:** the stem reaches the x-height (as high as the m); the dot is a circle of radius 9, 5 units above the stem's ink top. (Fitting the dot inside the x-height was tried and rejected.)
- **Spacing:** 8 units of ink between o, m and i.

## Decided by the builder (my calls, to check)

- The wordmark replaces the lockup: `yomi-logo.svg` / `yomi-logo-512.png` become the wordmark, and the store image is the wordmark centred on `#0B0D10`, about 40% of the width.
- The Inter-based `wordmark.ts` and its font dependencies (`@fontsource/inter`, `opentype.js`) are removed once nothing uses them.
- Below about 24 px high the wordmark is not used; the mark alone is.
- The brand README and the 2026-11-23 brand-mark spec get a line pointing here for the wordmark and the bend.

## Left to the builder

- Exact clear space around the wordmark in the logo and store image.
- Test updates in `tools/brand/test`.
