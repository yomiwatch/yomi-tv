// The Yomi "Ribbon Y" mark. Geometry in mark units; the decisions are in
// assets/brand/README.md.

export const COLORS = { bg: '#0B0D10', amber: '#F2B544' } as const;

/** Tight bounding box of the mark (strokes include their round caps). */
export const MARK_BOX = { x: 15.5, y: 7.5, w: 69, h: 74 } as const;

// Along the right arm, from its end (0) to the junction (1). The arm goes
// under the top ribbon between 0.65 and 0.8 (the edge crosses it at a slant),
// so the shading is darkest at 0.8: the arm reads as tucking under, and the
// end stays full amber.
const FOLD_STOPS: ReadonlyArray<[number, string]> = [
  [0, '#F2B544'],
  [0.2, '#F2B544'],
  [0.5, '#D49530'],
  [0.8, '#7A5016'],
];

/** The mark as `<defs>` + `<g>` in mark coordinates, without an `<svg>` wrapper. */
export function markGroup(opts: { flat: boolean; idPrefix: string }): string {
  const gradId = `${opts.idPrefix}-fold`;
  const defs = opts.flat
    ? ''
    : `<defs><linearGradient id="${gradId}" gradientUnits="userSpaceOnUse" x1="74" y1="18" x2="50" y2="50">` +
      FOLD_STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('') +
      `</linearGradient></defs>`;
  const rightArm = opts.flat ? COLORS.amber : `url(#${gradId})`;
  return (
    defs +
    `<g fill="none" stroke-width="21" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M74 18 L50 50" stroke="${rightArm}"/>` +
    // Left arm + stem: the bend is a fillet of radius 10 on the centre line
    // (the bend turns 36.87°, so the tangent length is 10/3).
    `<path d="M26 18 L48 47.33 A10 10 0 0 1 50 53.33 V71" stroke="${COLORS.amber}"/>` +
    `</g>`
  );
}

/** Standalone mark SVG with a transparent background. */
export function markSvg(opts: { flat: boolean }): string {
  const { x, y, w, h } = MARK_BOX;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w * 10}" height="${h * 10}">` +
    markGroup({ flat: opts.flat, idPrefix: opts.flat ? 'yomi-flat' : 'yomi' }) +
    `</svg>\n`
  );
}
