// "Closest to my goals" in the browser: loads the listings' numbers (js/listing-vectors.json) and
// asks the model in js/goals-worker.js to turn the student's goals sentence into numbers, then
// scores every listing (js/goals-match.js). Nothing is loaded until the student picks that sort.
// The goals sentence is never sent anywhere: the model runs on the student's own device.
//
// A test can set window.__WAYPOINT_EMBED__ to an async function (text -> numbers) to stand in for
// the model, so tests don't download it.
import { readVectors, scoreListings } from './goals-match.js';
import { OPPORTUNITIES } from './opportunities-data.js';

const QUIET_LIMIT = 60000; // give up if the model says nothing (no progress) for a minute

let vectors = null; // Promise of id -> numbers, made once
let worker = null;
let nextId = 0;
const waiting = new Map(); // request id -> { resolve, reject, timer }
const done = new Map(); // goals text -> id -> { score, topics }

function loadVectors() {
  vectors ||= fetch(new URL('./listing-vectors.json', import.meta.url))
    .then((r) => { if (!r.ok) throw new Error(`listing-vectors.json: ${r.status}`); return r.json(); })
    .then(readVectors)
    .catch((err) => { vectors = null; throw err; });
  return vectors;
}

function fail(id, err) {
  const w = waiting.get(id);
  if (!w) return;
  clearTimeout(w.timer);
  waiting.delete(id);
  w.reject(err);
}

function startWorker(onProgress) {
  worker = new Worker(new URL('./goals-worker.js', import.meta.url), { type: 'module' });
  worker.addEventListener('message', ({ data }) => {
    if ('progress' in data) {
      onProgress(data.progress);
      for (const [id, w] of waiting) { clearTimeout(w.timer); w.timer = setTimeout(() => fail(id, new Error('timed out')), QUIET_LIMIT); }
      return;
    }
    const w = waiting.get(data.id);
    if (!w) return;
    clearTimeout(w.timer);
    waiting.delete(data.id);
    if (data.error) w.reject(new Error(data.error)); else w.resolve(data.vector);
  });
  // The library or model couldn't load at all (offline, or blocked by a school network).
  worker.addEventListener('error', (e) => {
    e.preventDefault?.();
    for (const id of [...waiting.keys()]) fail(id, new Error(e.message || 'worker failed'));
    worker = null;
  });
}

function embed(text, onProgress) {
  if (typeof window !== 'undefined' && window.__WAYPOINT_EMBED__) return window.__WAYPOINT_EMBED__(text);
  if (!worker) startWorker(onProgress);
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject, timer: setTimeout(() => fail(id, new Error('timed out')), QUIET_LIMIT) });
    worker.postMessage({ id, text });
  });
}

// id -> { score, topics } for every listing, for this goals sentence. onProgress(0..1) is called
// while the model downloads the first time.
export async function goalScores(goals, onProgress = () => {}) {
  const text = goals.trim();
  if (done.has(text)) return done.get(text);
  const [table, goal] = await Promise.all([loadVectors(), embed(text, onProgress)]);
  const scores = scoreListings(goal, table, OPPORTUNITIES);
  done.set(text, scores);
  return scores;
}
