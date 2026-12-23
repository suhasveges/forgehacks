// The signed-out page's pictures (public/js/about-samples.js) come from the real listings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findMatches } from '../../public/js/matching.js';
import { SAMPLE, pickRoute, whyLine, pickSample } from '../../public/js/about-samples.js';

const NOW = new Date('2026-12-23T12:00:00');
const all = findMatches(SAMPLE, undefined, NOW);

test('the sample route is real matches for the sample student, dated, in deadline order', () => {
  const route = pickRoute(all, SAMPLE.interests);
  assert.equal(route.length, 4);
  for (const m of route) assert.ok(all.includes(m) && m.due, `${m.id} is a dated match`);
  for (let i = 1; i < route.length; i++) assert.ok(route[i - 1].due <= route[i].due, 'deadline order');
  assert.ok(route.some((m) => m.tags.some((t) => SAMPLE.interests.includes(t))), 'prefers ones that share an interest');
});

test('the why line only says what the listing really allows', () => {
  const national = { grades: [9, 12], states: ['ALL'], tags: ['coding', 'art'] };
  assert.equal(whyLine(national, ['coding']), 'Open to students in grades 9 to 12 anywhere in the US, and you listed coding.');
  assert.equal(whyLine({ grades: [12, 12], states: ['TX'], tags: [] }, ['coding']), 'Open to students in 12th grade in Texas.');
});

test('the sample match shows a rule Waypoint can check and one it cannot', () => {
  const m = pickSample(all);
  assert.ok(m.checks.some((c) => c.met === true) && m.checks.some((c) => c.met === null));
});
