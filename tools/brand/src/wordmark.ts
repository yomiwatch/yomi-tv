// The Yomi wordmark: the mark's Y followed by "omi" drawn as ribbons.
// Geometry in mark units; see docs/superpowers/specs/2026-11-27-wordmark-design.md.
import { COLORS, markGroup } from './mark.ts';

/** Tight ink box of the wordmark (the i's dot is the top, the baseline the bottom). */
export const WORDMARK_BOX = { x: 15.5, y: 2.5, w: 231.5, h: 79 } as const;

/** The wordmark as SVG elements in mark units, without an `<svg>` wrapper. */
export function wordmarkGroup(opts: { idPrefix: string }): string {
  return (
    markGroup({ flat: false, idPrefix: opts.idPrefix }) +
    `<g fill="none" stroke="${COLORS.amber}" stroke-width="18" stroke-linecap="round">` +
    `<circle cx="103" cy="53.5" r="19"/>` +
    `<path d="M148 72.5 V50.5 A16 16 0 0 1 180 50.5 V72.5 M180 50.5 A16 16 0 0 1 212 50.5 V72.5"/>` +
    `<path d="M238 72.5 V34.5"/>` +
    `</g>` +
    `<circle cx="238" cy="11.5" r="9" fill="${COLORS.amber}"/>`
  );
}
