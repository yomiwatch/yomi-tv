// The "yomi" wordmark as outlines (Inter ExtraBold), so output never depends
// on an installed font.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opentype from 'opentype.js';

const require = createRequire(import.meta.url);
const FONT_FILE = require.resolve('@fontsource/inter/files/inter-latin-800-normal.woff');

let font: opentype.Font | undefined;
function loadFont(): opentype.Font {
  if (!font) {
    const buf = readFileSync(FONT_FILE);
    font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  }
  return font;
}

/**
 * Kerning in font units (Inter ExtraBold, unitsPerEm 2048), measured with
 * HarfBuzz. opentype.js 2.0 reads no kerning from this font (it returns 0 for
 * every pair), so the pairs the wordmark needs are listed here.
 */
const KERN: Record<string, number> = { yo: -35 };

/**
 * Outline of `text` at `fontSize`, starting at x=0 with the baseline at y=0.
 * Glyphs are laid out one by one with the KERN table; opentype.js's own
 * shaping chokes on Inter's ccmp lookups.
 */
export function wordmarkPath(text: string, fontSize: number) {
  const f = loadFont();
  const scale = fontSize / f.unitsPerEm;
  const parts: string[] = [];
  const box = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  let x = 0;
  let prev = '';
  for (const ch of text) {
    const g = f.charToGlyph(ch);
    x += (KERN[prev + ch] ?? 0) * scale;
    const path = g.getPath(x, 0, fontSize);
    const b = path.getBoundingBox();
    box.x1 = Math.min(box.x1, b.x1); box.y1 = Math.min(box.y1, b.y1);
    box.x2 = Math.max(box.x2, b.x2); box.y2 = Math.max(box.y2, b.y2);
    parts.push(path.toPathData(2));
    x += (g.advanceWidth ?? 0) * scale;
    prev = ch;
  }
  return {
    d: parts.join(''),
    width: x,
    ascent: f.ascender * scale,
    xHeight: f.tables.os2.sxHeight * scale,
    /** Ink bounds (y grows downward; baseline at 0). */
    box,
  };
}
