// The nightly listing check (run by .github/workflows/check-listings.yml, or by hand):
//   node scripts/check-listings.mjs [path/to/previous-hashes.json]
// For every listing in public/js/opportunities-data.js it:
//   - opens the official link and sorts the answer into ok / dead / check by hand,
//   - notes whether the dates on the page changed since the last run (if hashes are given),
//   - flags passed and close deadlines, old checks and scam warning signs.
// It never changes a listing. It writes listing-check/report.md (for a person to read) and
// listing-check/hashes.json (for the next run), and exits 0 either way; the workflow decides
// whether to open an issue. Works on Mac, Windows and Linux (Node 20+, no extra packages).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { OPPORTUNITIES } from '../public/js/opportunities-data.js';
import { scamSigns, REVIEWED, dateProblems, linkVerdict, pageText, pageDates } from './listing-rules.mjs';

const OUT = 'listing-check';
const prevPath = process.argv[2];
const previous = prevPath && existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, 'utf8')) : {};
const todayIso = new Date().toISOString().slice(0, 10);
// A plain browser-like name; the check opens each page once a night, like one visitor.
const HEADERS = { 'user-agent': 'Mozilla/5.0 (compatible; WaypointListingCheck/1.0)', accept: 'text/html,*/*' };

async function check(o) {
  try {
    const res = await fetch(o.url, { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    const verdict = linkVerdict(res.status);
    let hash = null;
    if (verdict === 'ok' && (res.headers.get('content-type') || '').includes('html')) {
      const dates = pageDates(pageText(await res.text()));
      hash = dates && createHash('sha256').update(dates.join('|')).digest('hex').slice(0, 16);
    } else {
      await res.body?.cancel();
    }
    return { status: res.status, verdict, hash, moved: res.redirected ? res.url : null };
  } catch (e) {
    return { status: 0, verdict: 'by-hand', hash: null, error: e.cause?.code || e.name };
  }
}

// A few at a time, so no site gets many requests at once.
async function mapLimit(list, n, fn) {
  const out = new Array(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < list.length) { const i = next++; out[i] = await fn(list[i]); }
  }));
  return out;
}

const results = await mapLimit(OPPORTUNITIES, 6, check);
const rows = { fix: [], look: [], byHand: [], changed: [] };
const hashes = {};
OPPORTUNITIES.forEach((o, i) => {
  const r = results[i];
  const name = `[${o.title}](${o.url}) \`${o.id}\``;
  if (r.verdict === 'dead') rows.fix.push(`${name}: the official link answers ${r.status} (page not found).`);
  if (r.verdict === 'by-hand') rows.byHand.push(`${name}: ${r.status ? `answers ${r.status}` : `no answer (${r.error})`}; the site may block robots. Open it in a browser.`);
  const signs = scamSigns(o);
  if (signs.length && !REVIEWED[o.id]) rows.fix.push(`${name}: scam warning sign (${signs.join(', ')}).`);
  for (const p of dateProblems(o, todayIso)) rows[p.level].push(`${name}: ${p.why}`);
  if (r.hash) {
    hashes[o.id] = r.hash;
    if (previous[o.id] && previous[o.id] !== r.hash) rows.changed.push(`${name}: the dates on the page changed since the last check. Re-read the deadline.`);
  } else if (previous[o.id]) {
    hashes[o.id] = previous[o.id]; // keep the old one until the page can be read again
  }
});

const ok = results.filter((r) => r.verdict === 'ok').length;
const section = (title, list) => list.length ? `\n## ${title} (${list.length})\n\n${list.map((l) => `- ${l}`).join('\n')}\n` : '';
const report = `# Listing check, ${todayIso}

${OPPORTUNITIES.length} listings; ${ok} official links opened fine.${Object.keys(previous).length ? '' : ' This run had no earlier page fingerprints, so "page changed" starts from the next run.'}
The check never edits a listing. To fix one, edit public/js/opportunities-data.js after reading its official page, update "checked", and open a pull request.
${section('Fix now', rows.fix)}${section('Look again', rows.look)}${section('Page changed', rows.changed)}${section('Check by hand (site did not let the robot in)', rows.byHand)}`;

mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/report.md`, report);
writeFileSync(`${OUT}/hashes.json`, JSON.stringify(hashes, null, 2));
// For the workflow: is there anything a person must act on?
writeFileSync(`${OUT}/needs-attention`, String(rows.fix.length + rows.look.length + rows.changed.length > 0));
console.log(report);
