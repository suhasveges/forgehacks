// Runs Waypoint's on-device AI model in the background (a Web Worker), so the page never freezes.
// js/goals-ai.js sends it the student's goals sentence; it sends back that sentence as 384 numbers.
// The sentence stays in the browser: the library comes from jsDelivr and the model from Hugging
// Face (downloaded once, about 23 MB, then kept in the browser's cache); nothing is sent to them.
// The model and number format must match js/goals-match.js (MODEL, DTYPE).
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';

const MODEL = 'Xenova/all-MiniLM-L6-v2';
const DTYPE = 'q8';
env.allowLocalModels = false; // always the Hugging Face copy, never a file on this site

let embed = null;
self.addEventListener('message', async ({ data }) => {
  try {
    embed ||= pipeline('feature-extraction', MODEL, {
      dtype: DTYPE,
      // Download progress, so the page can show it the first time.
      progress_callback: (p) => { if (p.status === 'progress' && p.total) self.postMessage({ progress: p.loaded / p.total }); },
    });
    const out = await (await embed)(data.text, { pooling: 'mean', normalize: true });
    self.postMessage({ id: data.id, vector: Array.from(out.data) });
  } catch (err) {
    embed = null; // try again from the start next time
    self.postMessage({ id: data.id, error: String(err?.message || err) });
  }
});
