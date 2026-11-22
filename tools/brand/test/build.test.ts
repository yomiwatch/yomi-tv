import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../build.ts';

const EXPECTED = [
  'favicon-16.png', 'favicon-32.png', 'favicon.svg', 'titan-icon-1024.png', 'titan-store-960x540.png',
  'yomi-logo-512.png', 'yomi-logo.svg', 'yomi-mark-flat.svg', 'yomi-mark.svg',
];

test('build writes the nine assets, byte-identical across runs', async () => {
  const a = mkdtempSync(join(tmpdir(), 'brand-a-'));
  const b = mkdtempSync(join(tmpdir(), 'brand-b-'));
  assert.deepEqual([...(await build(a))].sort(), EXPECTED);
  await build(b);
  for (const f of EXPECTED) assert.ok(readFileSync(join(a, f)).equals(readFileSync(join(b, f))), f);
});
