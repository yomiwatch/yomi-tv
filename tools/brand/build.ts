// Generates every Yomi brand asset into assets/brand/. Run: npm run build
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { markSvg } from './src/mark.ts';
import { iconSvg, storeSvg, logoSvg } from './src/compose.ts';
import { renderPng } from './src/render.ts';

export async function build(outDir: string): Promise<string[]> {
  mkdirSync(outDir, { recursive: true });
  const logo = logoSvg();
  const logoWidth = Number(logo.match(/width="(\d+)"/)![1]);
  const files: Record<string, string | Buffer> = {
    'yomi-mark.svg': markSvg({ flat: false }),
    'yomi-mark-flat.svg': markSvg({ flat: true }),
    'titan-icon-1024.png': renderPng(iconSvg(1024, { flat: false, rounded: false }), { width: 1024, opaque: true }),
    'titan-store-960x540.png': renderPng(storeSvg(), { width: 960, opaque: true }),
    'samsung-icon-1920x1080.png': renderPng(storeSvg(), { width: 1920, opaque: true }),
    'web-icon-192.png': renderPng(iconSvg(192, { flat: false, rounded: false }), { width: 192, opaque: true }),
    'web-icon-512.png': renderPng(iconSvg(512, { flat: false, rounded: false }), { width: 512, opaque: true }),
    'apple-touch-icon-180.png': renderPng(iconSvg(180, { flat: false, rounded: false }), { width: 180, opaque: true }),
    'yomi-logo.svg': logo,
    'yomi-logo-512.png': renderPng(logo, { width: logoWidth, opaque: false }),
    'favicon.svg': iconSvg(32, { flat: true, rounded: true }),
    'favicon-16.png': renderPng(iconSvg(16, { flat: true, rounded: true }), { width: 16, opaque: false }),
    'favicon-32.png': renderPng(iconSvg(32, { flat: true, rounded: true }), { width: 32, opaque: false }),
  };
  for (const [name, data] of Object.entries(files)) writeFileSync(join(outDir, name), data);
  return Object.keys(files);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = fileURLToPath(new URL('../../assets/brand/', import.meta.url));
  for (const f of await build(out)) console.log(`wrote assets/brand/${f}`);
}
