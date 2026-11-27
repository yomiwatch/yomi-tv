import { test } from 'node:test';
import assert from 'node:assert/strict';
import { iconSvg, storeSvg, logoSvg } from '../src/compose.ts';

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

test('ids are unique in store and logo SVGs', () => {
  for (const svg of [storeSvg(), logoSvg()]) {
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, ids.join(','));
  }
});
