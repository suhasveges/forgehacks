// "Closest to my goals": the pure part of Waypoint's on-device AI (no page, no network), so
// ai/embed-listings.mjs, ai/goals-eval.mjs, tests/unit/goals-match.test.js and the browser
// (js/goals-ai.js) all build the same text and score it the same way.
//
// How it works: a small sentence-embedding model (MODEL below) turns a piece of text into 384
// numbers, so that texts with similar meanings get similar numbers. Each listing's text was turned
// into numbers ahead of time (js/listing-vectors.json, made by ai/embed-listings.mjs). In the
// browser, the same model turns only the student's goals sentence into numbers, and the listings
// whose numbers are closest come first. The rules in js/matching.js still decide who can apply;
// this only orders the matches, and names the listing's own topics (its tags) that are close to
// the goal, so the student can see why it came first.
import { tagLabel } from './matching.js';

// The model and its number format. ai/embed-listings.mjs and js/goals-worker.js must use the same
// pair, or the numbers would not be comparable (tests/unit/goals-match.test.js checks the file).
export const MODEL = 'Xenova/all-MiniLM-L6-v2';
export const DTYPE = 'q8';

// The text that stands for a whole listing: what it is called, what it is, and its topics.
export function listingDoc(o) {
  const topics = o.tags.map(tagLabel).join(', ');
  return `${o.title}. ${o.summary}${topics ? ` Topics: ${topics}.` : ''}`;
}

// Everything that was turned into numbers for one listing. If this changes, the numbers in
// js/listing-vectors.json are out of date (the unit test compares a hash of it).
export const embeddedText = (o) => listingDoc(o);

// A topic counts as "close to your goal" when its similarity is at least this. Picked by hand from
// a few example goals (not the test goals): related topics scored 0.31 and up, unrelated 0.26 and down.
export const TOPIC_MIN = 0.3;

// The numbers are stored as whole numbers from -127 to 127 (one byte each), in base64 text,
// so the file is about a quarter of the size. The model's numbers are already scaled so that
// each list has length 1, so every number is between -1 and 1.
export function encodeVector(values) {
  let bytes = '';
  for (const v of values) bytes += String.fromCharCode(Math.max(-127, Math.min(127, Math.round(v * 127))) & 0xff);
  return btoa(bytes);
}

export function decodeVector(text) {
  const bytes = atob(text);
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes.charCodeAt(i);
    out[i] = (b > 127 ? b - 256 : b) / 127;
  }
  return out;
}

// How alike two lists of numbers are: about 1 = same meaning, about 0 = unrelated.
export function similarity(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// Reads js/listing-vectors.json into { docs: id -> numbers, tags: tag -> numbers }.
export function readVectors(file) {
  if (file?.model !== MODEL || file?.dtype !== DTYPE) throw new Error('listing-vectors.json was made with another model');
  const decodeAll = (obj, pick) => new Map(Object.entries(obj).map(([k, v]) => [k, decodeVector(pick(v))]));
  return { docs: decodeAll(file.listings, (v) => v.doc), tags: decodeAll(file.tags, (v) => v) };
}

// How close each listing is to the goal: id -> { score, topics }. score orders the matches; topics
// are the listing's own tags close to the goal, closest first (at most 2).
export function scoreListings(goal, table, list) {
  const tagScore = new Map([...table.tags].map(([t, v]) => [t, similarity(goal, v)]));
  const out = new Map();
  for (const o of list) {
    const doc = table.docs.get(o.id);
    if (!doc) continue;
    const topics = o.tags.filter((t) => tagScore.get(t) >= TOPIC_MIN)
      .sort((a, b) => tagScore.get(b) - tagScore.get(a)).slice(0, 2);
    out.set(o.id, { score: similarity(goal, doc), topics });
  }
  return out;
}

// ---- Keyword search (no AI): the usual search-engine score (TF-IDF) on the same text ----
// Short common words are skipped, and simple endings are cut ("robots" -> "robot").
const STOP = new Set("a an and are as at be but by for from has have i i'm i'd i've in is it its me my of on or our so that the their them they this to want who will with you your like love really one day get make help".split(' '));
export const keywords = (text) => text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/)
  .map((w) => w.replace(/'s$/, '').replace(/(ing|ers|er|es|s)$/, '')).filter((w) => w.length > 1 && !STOP.has(w));

// Counts, once, how many listings use each word (rare words count for more).
export function keywordIndex(list) {
  const docs = new Map(list.map((o) => [o.id, keywords(listingDoc(o))]));
  const df = new Map();
  for (const ws of docs.values()) for (const w of new Set(ws)) df.set(w, (df.get(w) || 0) + 1);
  return { docs, idf: (w) => Math.log((list.length + 1) / ((df.get(w) || 0) + 1)) + 1 };
}

// id -> { score } for one goal: 0 when the listing shares no word with it.
export function keywordScores(goal, index) {
  const q = new Set(keywords(goal));
  return new Map([...index.docs].map(([id, ws]) => {
    const tf = new Map();
    for (const w of ws) tf.set(w, (tf.get(w) || 0) + 1);
    let score = 0;
    for (const w of q) if (tf.has(w)) score += (tf.get(w) / ws.length) * index.idf(w) ** 2;
    return [id, { score }];
  }));
}

// ---- The two together: reciprocal rank fusion (RRF), a standard way to merge two rankings ----
// Each listing gets 1 / (60 + its place) from the AI's order, plus the same from the keyword order
// when it shares a word with the goal. 60 is the usual constant; nothing here was tuned.
// ids: the listings being ordered (the student's matches). Keeps the AI's topics.
export function combineScores(ai, words, ids, k = 60) {
  const places = (scores, skipZero) => {
    const order = ids.filter((id) => !skipZero || scores.get(id)?.score > 0)
      .sort((a, b) => scores.get(b).score - scores.get(a).score);
    return new Map(order.map((id, i) => [id, i + 1]));
  };
  const aiPlace = places(ai, false);
  const wordPlace = places(words, true);
  return new Map(ids.map((id) => [id, {
    score: 1 / (k + aiPlace.get(id)) + (wordPlace.has(id) ? 1 / (k + wordPlace.get(id)) : 0),
    topics: ai.get(id).topics,
  }]));
}

// The words the student sees: the listing's topics that are close to their goal ("Robotics, Engineering").
export const goalTopics = (o, scores) => (scores?.get(o.id)?.topics || []).map(tagLabel);
