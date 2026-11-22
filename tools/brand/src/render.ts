// SVG → PNG. Titan OS icons must have no transparency, so `opaque` output is
// re-encoded as plain RGB (PNG color type 2).
import { Resvg } from '@resvg/resvg-js';
import { PNG } from 'pngjs';

export function renderPng(svg: string, opts: { width: number; opaque: boolean }): Buffer {
  const rgba = new Resvg(svg, { fitTo: { mode: 'width', value: opts.width }, font: { loadSystemFonts: false } })
    .render()
    .asPng();
  if (!opts.opaque) return rgba;
  const img = PNG.sync.read(rgba);
  return PNG.sync.write(img, { colorType: 2, inputHasAlpha: true });
}
