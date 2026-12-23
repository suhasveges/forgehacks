// The site shows one "Last updated" date, in the homepage footer, instead of a "checked" date on
// every listing. These tests keep that one date honest. Run from the ForgeHacks folder:  npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OPPORTUNITIES } from '../../public/js/opportunities-data.js';

const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
const footer = html.match(/<footer class="site-footer">([\s\S]*?)<\/footer>/)?.[1] ?? '';
const found = footer.match(/<p class="footer-updated">Last updated <time datetime="(\d{4}-\d{2}-\d{2})">([^<]+)<\/time><\/p>/);

test('the homepage footer has one "Last updated" date', () => {
  assert.ok(found, 'index.html footer is missing <p class="footer-updated">Last updated <time datetime="YYYY-MM-DD">…</time></p>');
  assert.equal((html.match(/class="footer-updated"/g) || []).length, 1, 'there should be only one "Last updated" label');
});

test('the shown date matches its datetime', () => {
  const [y, m, d] = found[1].split('-').map(Number);
  const words = new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  assert.equal(found[2], words);
});

test('"Last updated" is not older than the newest listing or contact check', () => {
  const dates = OPPORTUNITIES.flatMap((o) => [o.checked, o.contact?.checked]).filter(Boolean);
  const newest = dates.sort().at(-1);
  assert.ok(found[1] >= newest, `footer says ${found[1]}, but a listing was checked on ${newest}: change the footer date`);
});
