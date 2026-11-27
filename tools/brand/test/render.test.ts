import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { renderPng } from '../src/render.ts';
import { iconSvg, storeSvg, logoSvg } from '../src/compose.ts';
import { markSvg } from '../src/mark.ts';

const px = (p: PNG, x: number, y: number) => {
  const i = (p.width * y + x) * 4;
  return { r: p.data[i], g: p.data[i + 1], b: p.data[i + 2], a: p.data[i + 3] };
};
const isAmber = (c: { r: number; g: number; b: number }) => c.r > 200 && c.g > 140 && c.b < 120;
const colorType = (buf: Buffer) => buf[25];

const main = renderPng(iconSvg(1024, { flat: false, rounded: false }), { width: 1024, opaque: true });

test('main icon is 1024x1024 RGB on the dark background', () => {
  const p = PNG.sync.read(main);
  assert.equal(p.width, 1024);
  assert.equal(p.height, 1024);
  assert.equal(colorType(main), 2);
  assert.deepEqual(px(p, 5, 5), { r: 0x0b, g: 0x0d, b: 0x10, a: 255 });
});

test('main icon mark is centered within 15px', () => {
  const p = PNG.sync.read(main);
  let x1 = 1e9, y1 = 1e9, x2 = -1, y2 = -1;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const c = px(p, x, y);
    if (c.r > 200 && c.g > 140) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); }
  }
  assert.ok(Math.abs((x1 + x2) / 2 - 512) <= 15, `x center ${(x1 + x2) / 2}`);
  assert.ok(Math.abs((y1 + y2) / 2 - 512) <= 15, `y center ${(y1 + y2) / 2}`);
});

test('store icon is 960x540 RGB', () => {
  const buf = renderPng(storeSvg(), { width: 960, opaque: true });
  const p = PNG.sync.read(buf);
  assert.equal(p.width, 960);
  assert.equal(p.height, 540);
  assert.equal(colorType(buf), 2);
});

test('logo is 512 high with a transparent background', () => {
  const svg = logoSvg();
  const width = Number(svg.match(/width="(\d+)"/)![1]);
  const p = PNG.sync.read(renderPng(svg, { width, opaque: false }));
  assert.equal(p.height, 512);
  assert.equal(px(p, 0, 0).a, 0);
});

test('16px favicon stays a legible amber mark on a dark rounded tile', () => {
  const p = PNG.sync.read(renderPng(iconSvg(16, { flat: true, rounded: true }), { width: 16, opaque: false }));
  let amber = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (isAmber(px(p, x, y))) amber++;
  assert.ok(amber / 256 >= 0.15, `amber share ${amber / 256}`);
  const top = px(p, 8, 1);
  assert.ok(top.a === 255 && top.r < 40, JSON.stringify(top));
  assert.ok(px(p, 0, 0).a < 128);
});

test('store lockup keeps at least 100px side margins', () => {
  const p = PNG.sync.read(renderPng(storeSvg(), { width: 960, opaque: true }));
  let x1 = 1e9, x2 = -1;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const c = px(p, x, y);
    if (c.r > 120) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); }
  }
  assert.ok(x1 >= 100 && 959 - x2 >= 100, `margins ${x1} / ${959 - x2}`);
});

test('logo PNG keeps a clear transparent border (no clipped ink)', () => {
  const svg = logoSvg();
  const width = Number(svg.match(/width="(\d+)"/)![1]);
  const p = PNG.sync.read(renderPng(svg, { width, opaque: false }));
  for (let x = 0; x < p.width; x++) { assert.equal(px(p, x, 0).a, 0); assert.equal(px(p, x, p.height - 1).a, 0); }
  for (let y = 0; y < p.height; y++) { assert.equal(px(p, 0, y).a, 0); assert.equal(px(p, p.width - 1, y).a, 0); }
});

test('no notch at the bend: the outside of the rounded bend stays filled', () => {
  const p = PNG.sync.read(renderPng(markSvg({ flat: false }), { width: 690, opaque: false }));
  for (const [x, y] of [[60, 52], [60.3, 55]]) {
    const c = px(p, Math.round((x - 15.5) * 10), Math.round((y - 7.5) * 10));
    assert.ok(isAmber(c), `(${x}, ${y}) ${JSON.stringify(c)}`);
  }
});

test('store wordmark is centred and 40% wide', () => {
  const p = PNG.sync.read(renderPng(storeSvg(), { width: 960, opaque: true }));
  let x1 = 1e9, y1 = 1e9, x2 = -1, y2 = -1;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    const c = px(p, x, y);
    if (c.r > 120 && c.g > 80 && c.b < 80) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); }
  }
  assert.ok(Math.abs((x1 + x2) / 2 - 480) <= 6, `x centre ${(x1 + x2) / 2}`);
  assert.ok(Math.abs((y1 + y2) / 2 - 270) <= 6, `y centre ${(y1 + y2) / 2}`);
  assert.ok(Math.abs(x2 - x1 + 1 - 384) <= 6, `width ${x2 - x1 + 1}`);
});
