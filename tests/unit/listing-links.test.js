// Tests for public/js/listing-links.js: the email links on each match, site names and phone links.
// Run from the ForgeHacks folder:  npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reportLink, sourceDomain, telHref, TEAM_EMAILS } from '../../public/js/listing-links.js';

const o = {
  id: 'us-test-2027', title: 'Test Prize, Science; Art', url: 'https://www.example.org/apply',
  deadline: '2027-01-31', deadlineText: 'Due January 31, 2027, at 5 PM.',
};

test('report links email both team addresses, with the listing named', () => {
  assert.deepEqual(TEAM_EMAILS, ['suhasveges@gmail.com', 'shlokckansara@gmail.com']);
  const r = reportLink(o);
  assert.ok(r.startsWith('mailto:suhasveges@gmail.com,shlokckansara@gmail.com?subject='));
  assert.ok(decodeURIComponent(r).includes('us-test-2027') && decodeURIComponent(r).includes(o.url));
  assert.ok(!/[ \n]/.test(r), 'link is fully encoded');
});

test('the source is shown as the site name', () => {
  assert.equal(sourceDomain('https://www.example.org/apply'), 'example.org');
  assert.equal(sourceDomain('https://legislature.maine.gov/x'), 'legislature.maine.gov');
  assert.equal(sourceDomain('not a url'), '');
});

test('the team emails match the ones on the Terms page', () => {
  const html = readFileSync(new URL('../../public/terms.html', import.meta.url), 'utf8');
  for (const e of TEAM_EMAILS) assert.ok(html.includes(`mailto:${e}`));
});

test('a phone number as a listing shows it becomes a tap-to-call link', () => {
  assert.equal(telHref('1-800-537-7508, press 2'), 'tel:+18005377508');
  assert.equal(telHref('(541) 687-7400, press 3'), 'tel:+15416877400');
  assert.equal(telHref('202.296.2992'), 'tel:+12022962992');
  assert.equal(telHref('+1 (304) 205-9724'), 'tel:+13042059724');
  assert.equal(telHref('877-272-4456 (option 3)'), 'tel:+18772724456');
  assert.equal(telHref('ext. 12'), null, 'no number, no link');
  assert.equal(telHref('+44 20 7946 0958'), null, 'only US numbers get a link');
});
