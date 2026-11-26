import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../build.ts';
import { PNG } from 'pngjs';

const EXPECTED = [
  'apple-touch-icon-180.png', 'favicon-16.png', 'favicon-32.png', 'favicon.svg', 'titan-icon-1024.png', 'titan-store-960x540.png',
  'web-icon-192.png', 'web-icon-512.png', 'yomi-logo-512.png', 'yomi-logo.svg', 'yomi-mark-flat.svg', 'yomi-mark.svg',
];

test('build writes the twelve assets, byte-identical across runs', async () => {
  const a = mkdtempSync(join(tmpdir(), 'brand-a-'));
  const b = mkdtempSync(join(tmpdir(), 'brand-b-'));
  assert.deepEqual([...(await build(a))].sort(), EXPECTED);
  await build(b);
  for (const f of EXPECTED) assert.ok(readFileSync(join(a, f)).equals(readFileSync(join(b, f))), f);
});

test('web icons are opaque squares at 192, 512 and 180 px', async () => {
  const out = mkdtempSync(join(tmpdir(), 'brand-w-'));
  await build(out);
  for (const [f, n] of [['web-icon-192.png', 192], ['web-icon-512.png', 512], ['apple-touch-icon-180.png', 180]] as const) {
    const png = PNG.sync.read(readFileSync(join(out, f)));
    assert.equal(png.width, n, f);
    assert.equal(png.height, n, f);
    assert.equal(png.data[3], 255, `${f} corner is opaque`);
  }
});
