// Compositions of the mark: square icons, the store tile and the logo lockup.
import { COLORS, MARK_BOX, markGroup } from './mark.ts';
import { wordmarkPath } from './wordmark.ts';

const SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
const f2 = (n: number) => Number(n.toFixed(2));

/** The mark scaled to `height`, with its bounding box's top-left at (x, y). */
function placedMark(x: number, y: number, height: number, flat: boolean, idPrefix: string): string {
  const s = height / MARK_BOX.h;
  return `<g transform="translate(${f2(x - MARK_BOX.x * s)} ${f2(y - MARK_BOX.y * s)}) scale(${Number(s.toFixed(5))})">` +
    markGroup({ flat, idPrefix }) + `</g>`;
}

/**
 * Square icon: dark tile with the mark centered on its bounding box, at 60% of
 * the tile height (76% below 48 px, where every pixel of stroke counts).
 */
export function iconSvg(size: number, opts: { flat: boolean; rounded: boolean }): string {
  const r = opts.rounded ? f2(size * 0.22) : 0;
  const h = size * (size < 48 ? 0.76 : 0.6);
  const w = h * (MARK_BOX.w / MARK_BOX.h);
  return `<svg ${SVG_NS} width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${r}" fill="${COLORS.bg}"/>` +
    placedMark((size - w) / 2, (size - h) / 2, h, opts.flat, 'icon') +
    `</svg>\n`;
}

/**
 * Mark + "yomi" side by side. Gap = 0.18 × mark height; the wordmark's
 * x-height is centered on the mark's vertical middle. Returns the inner SVG
 * with the group's ink box starting at (0, 0).
 */
function lockup(markHeight: number) {
  const markW = markHeight * (MARK_BOX.w / MARK_BOX.h);
  const gap = markHeight * 0.18;
  const word = wordmarkPath('yomi', markHeight * 0.5 / 0.546);
  const baseline = markHeight / 2 + word.xHeight / 2;
  const top = Math.min(0, baseline + word.box.y1);
  const bottom = Math.max(markHeight, baseline + word.box.y2);
  const wordX = markW + gap - word.box.x1;
  const inner =
    placedMark(0, -top, markHeight, false, 'lockup') +
    `<path transform="translate(${f2(wordX)} ${f2(baseline - top)})" fill="${COLORS.amber}" d="${word.d}"/>`;
  return { inner, width: markW + gap + (word.box.x2 - word.box.x1), height: bottom - top };
}

/** Titan OS app store icon: 960×540, dark, lockup centered. */
export function storeSvg(): string {
  const W = 960, H = 540;
  const l = lockup(220);
  return `<svg ${SVG_NS} width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="${COLORS.bg}"/>` +
    `<g transform="translate(${f2((W - l.width) / 2)} ${f2((H - l.height) / 2)})">${l.inner}</g>` +
    `</svg>\n`;
}

/** Logo lockup on a transparent background, 512 high. */
export function logoSvg(): string {
  const l = lockup(220);
  const width = Math.round(512 * l.width / l.height);
  return `<svg ${SVG_NS} width="${width}" height="512" viewBox="0 0 ${f2(l.width)} ${f2(l.height)}">` +
    l.inner + `</svg>\n`;
}
