// Compositions of the mark: square icons, the store tile and the wordmark logo.
import { COLORS, MARK_BOX, markGroup } from './mark.ts';
import { WORDMARK_BOX, wordmarkGroup } from './wordmark.ts';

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

/** The wordmark scaled to `width`, with its ink box's top-left at (x, y). */
function placedWordmark(x: number, y: number, width: number, idPrefix: string): string {
  const s = width / WORDMARK_BOX.w;
  return `<g transform="translate(${f2(x - WORDMARK_BOX.x * s)} ${f2(y - WORDMARK_BOX.y * s)}) scale(${Number(s.toFixed(5))})">` +
    wordmarkGroup({ idPrefix }) + `</g>`;
}

/** Titan OS app store icon: 960×540, dark, the wordmark centred at 40% of the width. */
export function storeSvg(): string {
  const W = 960, H = 540;
  const w = W * 0.4, h = w * (WORDMARK_BOX.h / WORDMARK_BOX.w);
  return `<svg ${SVG_NS} width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="${COLORS.bg}"/>` +
    placedWordmark((W - w) / 2, (H - h) / 2, w, 'store') +
    `</svg>\n`;
}

/** The wordmark on a transparent background, 512 high, with 3% clear space around it. */
export function logoSvg(): string {
  const { x, y, w, h } = WORDMARK_BOX;
  const pad = h * 0.03; // clear space so anti-aliased edges are not clipped
  const vw = w + 2 * pad, vh = h + 2 * pad;
  const width = Math.round(512 * vw / vh);
  return `<svg ${SVG_NS} width="${width}" height="512" viewBox="${f2(x - pad)} ${f2(y - pad)} ${f2(vw)} ${f2(vh)}">` +
    wordmarkGroup({ idPrefix: 'logo' }) + `</svg>\n`;
}
