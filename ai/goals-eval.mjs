// Measures how well "Closest to my goals" puts the right listings first. The app combines the
// on-device AI with keyword search; this also scores each one alone, and the random order the
// matches have today.
//
//   npm --prefix ai run eval              the numbers for the README
//   npm --prefix ai run eval -- --shuffle the same with the listings' numbers shuffled: the AI score
//                                         must drop to about the random one (proves the test can fail)
//
// The goals and the right answers are in ai/goals-eval-set.json (labeled by hand before the first run)
// and ai/goals-eval-holdout.json (labeled before the combined method was tried, then run once).
// Scores:
//   recall@5  of the listings a person marked relevant, the share that are in the top 5
//   hit@3     the share of goals with at least one relevant listing in the top 3
//   MRR       1 / the place of the first relevant listing, averaged (1 = always first)
import { readFileSync } from 'node:fs';
import { pipeline, env } from '@huggingface/transformers';
import { OPPORTUNITIES } from '../public/js/opportunities-data.js';
import { openIn } from '../public/js/matching.js';
import { randomOrder } from '../public/js/sort-matches.js';
import { MODEL, DTYPE, readVectors, scoreListings, keywordIndex, keywordScores, combineScores } from '../public/js/goals-match.js';

env.allowLocalModels = false;
const shuffle = process.argv.includes('--shuffle');
const SETS = [['goals-eval-set.json', 'First set (40 goals)'], ['goals-eval-holdout.json', 'Held-out set (20 goals; the combined method was picked before these were run)']]
  .map(([file, title]) => ({ title, cases: JSON.parse(readFileSync(new URL(`./${file}`, import.meta.url))).cases }));
const vectors = readVectors(JSON.parse(readFileSync(new URL('../public/js/listing-vectors.json', import.meta.url))));

// Every label must name a real listing open in that state, or the test itself is wrong.
for (const c of SETS.flatMap((set) => set.cases)) {
  for (const id of c.relevant) {
    const o = OPPORTUNITIES.find((x) => x.id === id);
    if (!o) throw new Error(`Unknown listing ${id} in "${c.goal}"`);
    if (!openIn(o, c.state)) throw new Error(`${id} isn't open in ${c.state} ("${c.goal}")`);
  }
}

if (shuffle) {
  // Give each listing another listing's numbers (a fixed shuffle, so the run is repeatable).
  const ids = [...vectors.docs.keys()];
  const moved = randomOrder(ids.map((id) => ({ id })), 'shuffle').map((x) => vectors.docs.get(x.id));
  ids.forEach((id, i) => vectors.docs.set(id, moved[i]));
}

// ---- Scoring ----
function measure(order, relevant) {
  const place = order.findIndex((id) => relevant.includes(id));
  return {
    recall5: order.slice(0, 5).filter((id) => relevant.includes(id)).length / relevant.length,
    hit3: place >= 0 && place < 3 ? 1 : 0,
    mrr: place >= 0 ? 1 / (place + 1) : 0,
  };
}
const average = (rows) => Object.fromEntries(['recall5', 'hit3', 'mrr'].map((k) => [k, rows.reduce((s, r) => s + r[k], 0) / rows.length]));
// Highest score first; a tie keeps the random order (as the app does).
const ranked = (pool, scores) => randomOrder(pool, 7).sort((a, b) => scores.get(b.id).score - scores.get(a.id).score).map((o) => o.id);

const embed = await pipeline('feature-extraction', MODEL, { dtype: DTYPE });
const index = keywordIndex(OPPORTUNITIES);
const METHODS = [['combined', 'AI + keywords (shipped)'], ['ai', 'On-device AI alone'], ['keyword', 'Keyword search alone'], ['random', 'Random order (today)']];
const pct = (x) => `${(x * 100).toFixed(0)}%`;

for (const { title, cases } of SETS) {
  const results = Object.fromEntries(METHODS.map(([m]) => [m, []]));
  const perCase = [];
  for (const c of cases) {
    const pool = OPPORTUNITIES.filter((o) => openIn(o, c.state));
    const goal = (await embed(c.goal, { pooling: 'mean', normalize: true })).tolist()[0];
    const ai = scoreListings(goal, vectors, OPPORTUNITIES);
    const words = keywordScores(c.goal, index);
    const row = {
      combined: measure(ranked(pool, combineScores(ai, words, pool.map((o) => o.id))), c.relevant),
      ai: measure(ranked(pool, ai), c.relevant),
      keyword: measure(ranked(pool, words), c.relevant),
      // Random: the average over 200 different random orders.
      random: average(Array.from({ length: 200 }, (_, s) => measure(randomOrder(pool, s).map((o) => o.id), c.relevant))),
    };
    for (const [m] of METHODS) results[m].push(row[m]);
    perCase.push({ goal: c.goal, row, pool: pool.length });
  }
  console.log(`\n${title}${shuffle ? ' (SHUFFLED listing numbers)' : ''}: each goal ranked against the ${Math.min(...perCase.map((p) => p.pool))} to ${Math.max(...perCase.map((p) => p.pool))} listings open in its state`);
  console.log('                           recall@5   hit@3    MRR');
  for (const [m, label] of METHODS) {
    const a = average(results[m]);
    console.log(`${label.padEnd(27)}${pct(a.recall5).padStart(8)}${pct(a.hit3).padStart(8)}${a.mrr.toFixed(2).padStart(8)}`);
  }
  const missed = perCase.filter((p) => p.row.combined.mrr < 1 / 5);
  console.log(`Goals with no right answer in the shipped top 5 (${missed.length}):${missed.map((p) => `\n  - "${p.goal}"`).join('')}`);
}
