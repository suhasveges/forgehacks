// Proposes "keystone" actions for the Unlock map: one action (file the FAFSA, ask for a teacher
// recommendation, ...) that counts toward many listings. It prints, for each action, every listing
// line (requirement or step) that a word pattern finds, that the AI model finds similar in meaning
// (and the pattern missed), or both, so a person can read each one and decide. Nothing is written:
// the people checking copy what they confirm into public/js/keystones.js, with the line as evidence.
//
//   npm --prefix ai run keystones
import { pipeline, env } from '@huggingface/transformers';
import { OPPORTUNITIES } from '../public/js/opportunities-data.js';
import { MODEL, DTYPE, similarity } from '../public/js/goals-match.js';
import { KEYSTONES } from '../public/js/keystones.js';

env.allowLocalModels = false;
const AI_MIN = 0.5; // how similar a line must be to an action's description to be proposed
const embed = await pipeline('feature-extraction', MODEL, { dtype: DTYPE });
const vector = async (text) => (await embed(text, { pooling: 'mean', normalize: true })).tolist()[0];

const lines = OPPORTUNITIES.flatMap((o) => [...o.requirements, ...o.steps.map((s) => s.text)].map((text) => ({ id: o.id, text })));
const lineVectors = await Promise.all(lines.map((l) => vector(l.text)));

for (const k of KEYSTONES) {
  const about = await vector(k.description);
  const confirmed = new Set(Object.keys(k.listings));
  const found = lines.map((l, i) => ({ ...l, word: k.pattern.test(l.text), ai: similarity(about, lineVectors[i]) }))
    .filter((l) => l.word || l.ai >= AI_MIN);
  const byListing = new Map();
  for (const l of found) if (!byListing.has(l.id) || l.ai > byListing.get(l.id).ai) byListing.set(l.id, l);
  const fresh = [...byListing.values()].filter((l) => !confirmed.has(l.id)).sort((a, b) => b.ai - a.ai);
  console.log(`\n${k.id}: ${confirmed.size} confirmed; ${fresh.length} more to read:`);
  for (const l of fresh) console.log(`  [${l.word ? 'words' : '     '}${l.ai >= AI_MIN ? ` AI ${l.ai.toFixed(2)}` : ''}] ${l.id}: "${l.text}"`);
}
