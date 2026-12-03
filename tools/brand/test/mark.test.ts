import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markSvg, markGroup } from '../src/mark.ts';

test('markSvg uses the tight viewBox and round 21-wide strokes', () => {
  const svg = markSvg({ flat: false });
  assert.match(svg, /viewBox="15\.5 7\.5 69 74"/);
  assert.match(svg, /stroke-width="21"/);
  assert.match(svg, /stroke-linecap="round"/);
});

test('the fold keeps the end of the arm amber and is darkest where it goes under', () => {
  const svg = markSvg({ flat: false });
  const stops = [...svg.matchAll(/<stop offset="([\d.]+)" stop-color="(#[0-9A-F]{6})"\/>/g)].map((m) => [Number(m[1]), m[2]]);
  assert.deepEqual(stops, [[0, '#F2B544'], [0.2, '#F2B544'], [0.5, '#D49530'], [0.8, '#7A5016']]);
});

test('right arm is drawn before (underneath) the left arm', () => {
  const svg = markSvg({ flat: false });
  assert.ok(svg.indexOf('M74 18') >= 0 && svg.indexOf('M74 18') < svg.indexOf('M26 18'));
});

test('flat variant has no gradient', () => {
  const svg = markSvg({ flat: true });
  assert.ok(!svg.includes('linearGradient'));
  assert.ok(!svg.includes('#7A5016'));
});

test('markGroup gradient ids follow the prefix', () => {
  const id = (s: string) => s.match(/linearGradient id="([^"]+)"/)?.[1];
  assert.notEqual(id(markGroup({ flat: false, idPrefix: 'a' })), id(markGroup({ flat: false, idPrefix: 'b' })));
});

test('top ribbon bends through a radius-10 fillet', () => {
  const g = markGroup({ flat: false, idPrefix: 'x' });
  assert.ok(g.includes('<path d="M26 18 L48 47.33 A10 10 0 0 1 50 53.33 V71"'));
  assert.ok(!g.includes('miter'));
});
