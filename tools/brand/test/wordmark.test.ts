import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordmarkGroup, WORDMARK_BOX } from '../src/wordmark.ts';
import { markGroup } from '../src/mark.ts';

test('wordmark letters match the spec geometry', () => {
  const g = wordmarkGroup({ idPrefix: 'w' });
  assert.ok(g.includes('<circle cx="103" cy="53.5" r="19"/>'));
  assert.ok(g.includes('<path d="M148 72.5 V50.5 A16 16 0 0 1 180 50.5 V72.5 M180 50.5 A16 16 0 0 1 212 50.5 V72.5"/>'));
  assert.ok(g.includes('<path d="M238 72.5 V34.5"/>'));
  assert.ok(g.includes('<circle cx="238" cy="11.5" r="9" fill="#F2B544"/>'));
  assert.match(g, /stroke-width="18"/);
});

test('wordmark starts with the mark, drawn first', () => {
  const g = wordmarkGroup({ idPrefix: 'w' });
  assert.ok(g.startsWith(markGroup({ flat: false, idPrefix: 'w' })));
});

test('the o keeps 6 units of ink clear of the right arm', () => {
  const [px, py] = [103, 53.5];
  const [ax, ay, bx, by] = [74, 18, 50, 50];
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  const d = Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay));
  // o radius 19 + half its stroke 9 + half the arm 10.5 + 6 units of air
  assert.ok(d >= 44.5 - 1e-9, `distance ${d}`);
});

test('WORDMARK_BOX is the ink box', () => {
  assert.deepEqual(WORDMARK_BOX, { x: 15.5, y: 2.5, w: 231.5, h: 79 });
});
