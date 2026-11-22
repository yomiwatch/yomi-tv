import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordmarkPath } from '../src/wordmark.ts';
import { iconSvg, storeSvg, logoSvg } from '../src/compose.ts';

test('wordmarkPath outlines "yomi"', () => {
  const w = wordmarkPath('yomi', 100);
  assert.ok(w.width > 0);
  assert.match(w.d, /^M/);
  assert.ok(w.xHeight > 0 && w.xHeight < w.ascent);
});

test('no output contains live text', () => {
  for (const svg of [iconSvg(1024, { flat: false, rounded: false }), storeSvg(), logoSvg()]) {
    assert.ok(!svg.includes('<text'));
  }
});

test('main icon is 1024 square on the dark background', () => {
  const svg = iconSvg(1024, { flat: false, rounded: false });
  assert.match(svg, /width="1024" height="1024"/);
  assert.ok(svg.includes('#0B0D10'));
});

test('store icon is 960x540', () => {
  assert.match(storeSvg(), /width="960" height="540"/);
});

test('logo is 512 high with a transparent background', () => {
  const svg = logoSvg();
  assert.match(svg, /height="512"/);
  assert.ok(!svg.includes('#0B0D10'));
});

test('wordmark kerns y→o like HarfBuzz does for Inter ExtraBold (-35/2048 em)', () => {
  const sum = wordmarkPath('y', 2048).width + wordmarkPath('o', 2048).width;
  assert.equal(Math.round(wordmarkPath('yo', 2048).width), Math.round(sum - 35));
});
