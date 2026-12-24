// Turns every listing into numbers for "Closest to my goals" and writes public/js/listing-vectors.json.
// Run it whenever a listing's title, summary, tags or requirements change (the unit test
// tests/unit/goals-match.test.js fails until you do):
//
//   npm --prefix ai install      (once)
//   npm --prefix ai run embed
//
// It uses the same model and number format as the browser (MODEL and DTYPE in
// public/js/goals-match.js). The model downloads from Hugging Face the first time (about 23 MB).
import { writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pipeline, env } from '@huggingface/transformers';
import { OPPORTUNITIES } from '../public/js/opportunities-data.js';
import { tagLabel } from '../public/js/matching.js';
import { MODEL, DTYPE, listingDoc, embeddedText, encodeVector } from '../public/js/goals-match.js';

env.allowLocalModels = false;
const OUT = new URL('../public/js/listing-vectors.json', import.meta.url);

const embed = await pipeline('feature-extraction', MODEL, { dtype: DTYPE });
async function vectors(texts) {
  const out = await embed(texts, { pooling: 'mean', normalize: true });
  return out.tolist();
}

// One entry per listing (its text, see listingDoc), and one per topic tag (its label, e.g. "Robotics").
const listings = {};
for (const o of OPPORTUNITIES) {
  const [doc] = await vectors([listingDoc(o)]);
  listings[o.id] = { hash: createHash('sha256').update(embeddedText(o)).digest('hex').slice(0, 16), doc: encodeVector(doc) };
}
const tagNames = [...new Set(OPPORTUNITIES.flatMap((o) => o.tags))].sort();
const tagVectors = await vectors(tagNames.map(tagLabel));
const tags = Object.fromEntries(tagNames.map((t, i) => [t, encodeVector(tagVectors[i])]));

writeFileSync(OUT, `${JSON.stringify({ model: MODEL, dtype: DTYPE, dims: 384, listings, tags })}\n`);
console.log(`Wrote ${Object.keys(listings).length} listings and ${tagNames.length} topics to public/js/listing-vectors.json`);
