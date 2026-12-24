// What js/sort-matches.js does: the "Sort by" and "Skill" choices on the match list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SORTS, sortChoices, skillChoices, randomOrder, applyChoices } from '../../public/js/sort-matches.js';

const ids = (list) => list.map((m) => m.id);
const twenty = Array.from({ length: 20 }, (_, i) => ({ id: `opp-${i}` }));

test('the sort menu has the right choices for each kind', () => {
  assert.deepEqual(sortChoices('community'), ['goals', 'deadline', 'soon']);
  assert.deepEqual(sortChoices('scholarship'), ['goals', 'deadline', 'soon', 'beginner', 'intermediate', 'competitive']);
  const words = Object.values(SORTS).join(' ');
  assert.ok(!words.includes('Best fit'));
  assert.ok(!words.includes('A–Z'));
});

test('skillChoices lists the profile interests that some listing has, in profile order', () => {
  assert.deepEqual(skillChoices([{ tags: ['coding'] }, { tags: ['math', 'art'] }], ['art', 'music', 'coding']), ['art', 'coding']);
});

test('randomOrder is repeatable, depends on the seed, and keeps relative order', () => {
  assert.deepEqual(ids(randomOrder(twenty, 1)), ids(randomOrder(twenty, 1)));
  assert.notDeepEqual(ids(randomOrder(twenty, 1)), ids(randomOrder(twenty, 2)));
  const full = ids(randomOrder(twenty, 7));
  const fewer = ids(randomOrder(twenty.filter((m) => m.id !== 'opp-5'), 7));
  assert.deepEqual(fewer, full.filter((id) => id !== 'opp-5'));
  const before = ids(twenty);
  randomOrder(twenty, 3);
  assert.deepEqual(ids(twenty), before, 'the input is not changed');
});

test('applyChoices filters by skill, by soon and by level', () => {
  const list = [
    { id: 'a', tags: ['coding'], dueIn: 0, difficulty: 'beginner' },
    { id: 'b', tags: ['art'], dueIn: 29, difficulty: 'intermediate' },
    { id: 'c', tags: ['coding', 'art'], dueIn: 30, difficulty: 'intermediate' },
    { id: 'd', tags: ['art'], dueIn: null, difficulty: 'competitive' },
  ];
  assert.deepEqual(ids(applyChoices(list, { sort: null, skill: 'coding' })), ['a', 'c']);
  assert.deepEqual(ids(applyChoices(list, { sort: 'soon', skill: null })), ['a', 'b']);
  assert.deepEqual(ids(applyChoices(list, { sort: 'intermediate', skill: null })), ['b', 'c']);
  assert.deepEqual(ids(applyChoices(list, { sort: 'soon', skill: 'art' })), ['b'], 'skill and sort combine');
  assert.deepEqual(ids(applyChoices(list, { sort: null, skill: null })), ['a', 'b', 'c', 'd']);
});

test('applyChoices by deadline puts the soonest first and the no-date ones last in input order', () => {
  const list = [{ id: 'a', dueIn: 5 }, { id: 'b', dueIn: null }, { id: 'c', dueIn: 1 }, { id: 'd', dueIn: null }];
  assert.deepEqual(ids(applyChoices(list, { sort: 'deadline', skill: null })), ['c', 'a', 'b', 'd']);
});

test('applyChoices by deadline keeps input order for equal deadlines', () => {
  const list = [{ id: 'a', dueIn: 3 }, { id: 'b', dueIn: 3 }, { id: 'c', dueIn: 1 }, { id: 'd', dueIn: 3 }];
  assert.deepEqual(ids(applyChoices(list, { sort: 'deadline', skill: null })), ['c', 'a', 'b', 'd']);
});
