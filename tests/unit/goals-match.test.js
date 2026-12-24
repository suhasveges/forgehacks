// "Closest to my goals" (js/goals-match.js): the listings' numbers are up to date, the browser and the
// build script use the same model, and the scoring, keyword search and combining work.
// How well it ranks real goals is measured separately: npm --prefix ai run eval.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { OPPORTUNITIES } from '../../public/js/opportunities-data.js';
import {
  MODEL, DTYPE, TOPIC_MIN, embeddedText, encodeVector, decodeVector, similarity, readVectors,
  scoreListings, keywords, keywordIndex, keywordScores, combineScores, goalTopics,
} from '../../public/js/goals-match.js';
import { SORTS, sortChoices, applyChoices } from '../../public/js/sort-matches.js';

const file = JSON.parse(readFileSync(new URL('../../public/js/listing-vectors.json', import.meta.url)));
const hash = (o) => createHash('sha256').update(embeddedText(o)).digest('hex').slice(0, 16);

test('listing-vectors.json is up to date with the listings (else run: npm --prefix ai run embed)', () => {
  assert.equal(file.model, MODEL);
  assert.equal(file.dtype, DTYPE);
  const stale = OPPORTUNITIES.filter((o) => file.listings[o.id]?.hash !== hash(o)).map((o) => o.id);
  assert.deepEqual(stale, [], 'these listings changed (or are new) since the numbers were made');
  const gone = Object.keys(file.listings).filter((id) => !OPPORTUNITIES.some((o) => o.id === id));
  assert.deepEqual(gone, [], 'numbers for listings that no longer exist');
  assert.deepEqual(Object.keys(file.tags).sort(), [...new Set(OPPORTUNITIES.flatMap((o) => o.tags))].sort(), 'one entry per topic tag');
  const { docs, tags } = readVectors(file);
  assert.ok([...docs.values(), ...tags.values()].every((v) => v.length === 384), '384 numbers each');
});

test('the browser worker loads the same model and number format as the build script', () => {
  const worker = readFileSync(new URL('../../public/js/goals-worker.js', import.meta.url), 'utf8');
  assert.match(worker, new RegExp(`const MODEL = '${MODEL}'`));
  assert.match(worker, new RegExp(`const DTYPE = '${DTYPE}'`));
  const pkg = JSON.parse(readFileSync(new URL('../../ai/package.json', import.meta.url)));
  const version = pkg.devDependencies['@huggingface/transformers'];
  assert.ok(worker.includes(`@huggingface/transformers@${version}'`), `the worker uses Transformers.js ${version}, like ai/package.json`);
});

test('readVectors refuses numbers made with another model', () => {
  assert.throws(() => readVectors({ ...file, model: 'some/other-model' }), /another model/);
});

test('numbers survive being stored as one byte each (within 1/127)', () => {
  const v = Array.from({ length: 384 }, (_, i) => Math.sin(i) / 4);
  const back = decodeVector(encodeVector(v));
  assert.ok(v.every((x, i) => Math.abs(x - back[i]) <= 1 / 127 + 1e-9));
  assert.ok(similarity(v, back) > 0.999);
  assert.equal(decodeVector(encodeVector([2, -2]))[0], 1, 'out-of-range numbers are clamped');
});

test('a goal identical to a listing puts that listing first, and names only its close topics', () => {
  const table = readVectors(file);
  const target = OPPORTUNITIES.find((o) => o.id === 'us-stockholm-junior-water-prize-2027');
  const scores = scoreListings(table.docs.get(target.id), table, OPPORTUNITIES);
  const best = [...scores].sort((a, b) => b[1].score - a[1].score)[0][0];
  assert.equal(best, target.id);
  // Topics: a goal that IS the "Environment" topic names Environment, and never a tag the listing lacks.
  const env = scoreListings(table.tags.get('environment'), table, OPPORTUNITIES);
  assert.ok(env.get(target.id).topics.includes('environment'));
  for (const o of OPPORTUNITIES) assert.ok(env.get(o.id).topics.every((t) => o.tags.includes(t)));
  assert.equal(goalTopics(target, env)[0], 'environment');
  assert.ok(TOPIC_MIN > 0 && TOPIC_MIN < 1);
});

test('keyword search: simple endings are cut and common words skipped', () => {
  assert.deepEqual(keywords("I want to build robots and I'm coding"), ['build', 'robot', 'cod']);
  const index = keywordIndex(OPPORTUNITIES);
  const scores = keywordScores('water research', index);
  const best = [...scores].sort((a, b) => b[1].score - a[1].score)[0][0];
  assert.equal(best, 'us-stockholm-junior-water-prize-2027');
  assert.equal(keywordScores('zzzz', index).get(best).score, 0);
});

test('combining: first in both orders comes first; no shared word adds nothing; only the given ids', () => {
  const ai = new Map([['a', { score: 0.9, topics: ['x'] }], ['b', { score: 0.5, topics: [] }], ['c', { score: 0.1, topics: [] }], ['d', { score: 0.95, topics: [] }]]);
  const words = new Map([['a', { score: 3 }], ['b', { score: 0 }], ['c', { score: 1 }], ['d', { score: 0 }]]);
  const out = combineScores(ai, words, ['a', 'b', 'c']);
  assert.deepEqual([...out.keys()], ['a', 'b', 'c'], 'd is not among the ids, so it is left out');
  assert.ok(out.get('a').score > out.get('b').score, 'a is first by AI (among a, b, c) and by keywords');
  assert.equal(out.get('b').score, 1 / (60 + 2), 'b shares no word, so it only gets its AI place');
  assert.ok(out.get('c').score > out.get('b').score, 'c is 2nd by keywords, which beats b being 2nd by AI alone');
  assert.deepEqual(out.get('a').topics, ['x'], "keeps the AI's topics");
});

test('Sort by: "Closest to my goals" is offered for every kind and orders by score once ready', () => {
  assert.equal(SORTS.goals, 'Closest to my goals');
  for (const t of ['scholarship', 'competition', 'internship', 'community']) assert.ok(sortChoices(t).includes('goals'), t);
  const list = [{ id: 'a', tags: [] }, { id: 'b', tags: [] }, { id: 'c', tags: [] }];
  const scores = new Map([['a', { score: 0.1 }], ['b', { score: 0.9 }], ['c', { score: 0.5 }]]);
  assert.deepEqual(applyChoices(list, { sort: 'goals', skill: null }, scores).map((m) => m.id), ['b', 'c', 'a']);
  assert.deepEqual(applyChoices(list, { sort: 'goals', skill: null }).map((m) => m.id), ['a', 'b', 'c'], 'still loading: order unchanged');
  assert.deepEqual(applyChoices(list, { sort: 'goals', skill: null }, new Map([['c', { score: 1 }]])).map((m) => m.id), ['c', 'a', 'b'], 'no score: kept in order after the scored ones');
});
