// What js/personalize.js learns from thumbs up, thumbs down, the "why"s and saves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readReason, learn, rank, isHidden, features } from '../../public/js/personalize.js';
import { findMatches } from '../../public/js/matching.js';
import { OPPORTUNITIES } from '../../public/js/opportunities-data.js';

const NOW = new Date(2026, 11, 23);
const student = { state: 'TX', gradYear: 2028, birthYear: 2010, interests: ['coding', 'ai', 'robotics'], opportunityTypes: ['scholarship', 'competition'] };
const matches = findMatches(student, OPPORTUNITIES, NOW);
const down = (opportunityId, reason) => ({ opportunityId, vote: 'down', ...(reason ? { reason } : {}) });
const up = (opportunityId) => ({ opportunityId, vote: 'up' });

test('a "why" is read into what the student wants and does not want', () => {
  assert.deepEqual(readReason('No more internships, I want coding instead'), { 'type:internship': -3, 'topic:coding': 3 });
  assert.deepEqual(readReason('Too far away. I want online ones'), { 'format:in-person': -3, 'format:online': 3 });
  assert.deepEqual(readReason('essays take too long'), { 'topic:essay': -3 });
  assert.deepEqual(readReason('I want more coding too'), { 'topic:coding': 3 }, '"too" at the end is not a complaint');
  assert.deepEqual(readReason('I would rather do robotics than art'), { 'topic:robotics': 3, 'topic:art': -3 });
  assert.deepEqual(readReason('more coding than writing'), { 'topic:coding': 3, 'topic:writing': -3 });
  assert.deepEqual(readReason('robotics instead of art'), { 'topic:robotics': 3, 'topic:art': -3 });
  // A kind named with a topic is about the topic: it must not hide every scholarship.
  assert.deepEqual(readReason("I don't want art scholarships"), { 'topic:art': -3, 'type:scholarship': -1 });
  assert.deepEqual(readReason('not interested in food drives'), {}, '"drive" is not about travel');
  assert.deepEqual(readReason(''), {});
  assert.deepEqual(readReason(undefined), {});
});

test('no feedback changes nothing', () => {
  assert.deepEqual(rank(matches, null), matches);
  assert.deepEqual(rank(matches, learn()).map((m) => m.id), matches.map((m) => m.id));
});

test('a thumbs down hides that match, and only listings of the same kind with it', () => {
  for (const d of matches) {
    const shown = rank(matches, learn({ feedback: [down(d.id)] }));
    assert.ok(!shown.some((m) => m.id === d.id), `${d.id} is hidden`);
    const alsoHidden = matches.filter((m) => m.id !== d.id && !shown.includes(m));
    assert.ok(alsoHidden.every((m) => m.type === d.type), `turning down ${d.id} hides only its own kind`);
    assert.ok(alsoHidden.length <= 6, `turning down ${d.id} hides at most a few more (${alsoHidden.length})`);
  }
});

test('one thumbs down on volunteering does not hide all volunteering', () => {
  const vol = matches.filter((m) => m.type === 'community');
  assert.ok(vol.length > 5);
  for (const d of vol) {
    const left = rank(matches, learn({ feedback: [down(d.id)] })).filter((m) => m.type === 'community');
    assert.ok(left.length >= vol.length / 2, `turning down ${d.id} leaves most volunteering (${left.length} of ${vol.length})`);
  }
});

test('saying no to a kind in a "why" hides that kind, but never a saved or liked one', () => {
  const internships = matches.filter((m) => m.type === 'internship');
  assert.ok(internships.length >= 3);
  const [keep, like] = internships;
  const model = learn({ feedback: [down('us-federal-pell-grant-fafsa-2027', 'No more internships please'), up(like.id)], savedIds: [keep.id] });
  const shown = rank(matches, model).filter((m) => m.type === 'internship').map((m) => m.id).sort();
  assert.deepEqual(shown, [keep.id, like.id].sort());
  assert.equal(isHidden(keep, model), false);
});

test('a thumbs down hides a listing even if it was saved before', () => {
  const id = matches[0].id;
  assert.equal(isHidden(matches[0], learn({ feedback: [down(id)] })), true);
  assert.equal(isHidden(matches[0], learn({ feedback: [down(id)], savedIds: [id] })), true);
});

test('liking a topic moves listings with it up; wanting it in a "why" does too', () => {
  const coding = matches.filter((m) => features(m).topics.has('topic:coding'));
  const pos = (list, id) => list.findIndex((m) => m.id === id);
  const target = coding.at(-1);
  const before = pos(matches, target.id);
  const liked = rank(matches, learn({ feedback: [up(coding[0].id)] }));
  assert.ok(pos(liked, target.id) <= before, 'a thumbs up on a coding listing lifts other coding listings');
  const said = rank(matches, learn({ feedback: [down(matches.find((m) => m.type === 'community').id, 'I want coding')] }));
  assert.ok(pos(said, target.id) <= before, '"I want coding" lifts coding listings');
});

test('every listing has a kind and a format feature', () => {
  for (const o of OPPORTUNITIES) {
    const f = features(o);
    assert.equal(f.type, `type:${o.type}`);
    assert.equal(f.format, `format:${o.format}`);
  }
});
