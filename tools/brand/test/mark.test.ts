import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markSvg, markGroup } from '../src/mark.ts';

test('markSvg uses the tight viewBox and round 21-wide strokes', () => {
  const svg = markSvg({ flat: false });
  assert.match(svg, /viewBox="15\.5 7\.5 69 74"/);
  assert.match(svg, /stroke-width="21"/);
  assert.match(svg, /stroke-linecap="round"/);
});

test('markSvg carries the three fold gradient colors', () => {
  const svg = markSvg({ flat: false });
  for (const c of ['#F2B544', '#D8982F', '#8C5F1B']) assert.ok(svg.includes(c), c);
});

test('right arm is drawn before (underneath) the left arm', () => {
  const svg = markSvg({ flat: false });
  assert.ok(svg.indexOf('M74 18') >= 0 && svg.indexOf('M74 18') < svg.indexOf('M26 18'));
});

test('flat variant has no gradient', () => {
  const svg = markSvg({ flat: true });
  assert.ok(!svg.includes('linearGradient'));
  assert.ok(!svg.includes('#8C5F1B'));
});

test('markGroup gradient ids follow the prefix', () => {
  const id = (s: string) => s.match(/linearGradient id="([^"]+)"/)?.[1];
  assert.notEqual(id(markGroup({ flat: false, idPrefix: 'a' })), id(markGroup({ flat: false, idPrefix: 'b' })));
});

test('top ribbon bends with a sharp (miter) outer corner so no notch shows at the junction', () => {
  const g = markGroup({ flat: false, idPrefix: 'x' });
  assert.match(g, /<path d="M26 18 L50 50 V71"[^>]*stroke-linejoin="miter"/);
});
