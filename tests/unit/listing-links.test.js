// Tests for public/js/listing-links.js: the calendar file and the email links on each match.
// Run from the ForgeHacks folder:  npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadlineIcs, reportLink, suggestLink, sourceDomain, telHref, TEAM_EMAILS } from '../../public/js/listing-links.js';

const o = {
  id: 'us-test-2027', title: 'Test Prize, Science; Art', url: 'https://www.example.org/apply',
  deadline: '2027-01-31', deadlineText: 'Due January 31, 2027, at 5 PM.',
};

test('the calendar file is one all-day event on the deadline, with a reminder a week before', () => {
  const ics = deadlineIcs(o, new Date('2026-12-22T12:00:00Z'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(ics, /\r\nDTSTART;VALUE=DATE:20270131\r\n/);
  assert.match(ics, /\r\nDTEND;VALUE=DATE:20270201\r\n/, 'ends the next day (crosses the month)');
  assert.match(ics, /\r\nDTSTAMP:20261222T120000Z\r\n/);
  assert.match(ics, /\r\nTRIGGER:-P7D\r\n/);
  assert.match(ics, /SUMMARY:Deadline: Test Prize\\, Science\\; Art/, 'commas and semicolons escaped');
  assert.equal(ics.split('BEGIN:VEVENT').length, 2);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line}`);
  assert.match(deadlineIcs({ ...o, deadline: '2027-12-31' }), /DTEND;VALUE=DATE:20280101/, 'crosses the year');
  assert.throws(() => deadlineIcs({ ...o, deadline: null }));
});

test('report and suggest links email both team addresses, with the listing named', () => {
  assert.deepEqual(TEAM_EMAILS, ['suhasveges@gmail.com', 'shlokckansara@gmail.com']);
  const r = reportLink(o);
  assert.ok(r.startsWith('mailto:suhasveges@gmail.com,shlokckansara@gmail.com?subject='));
  assert.ok(decodeURIComponent(r).includes('us-test-2027') && decodeURIComponent(r).includes(o.url));
  assert.ok(suggestLink().startsWith('mailto:suhasveges@gmail.com,shlokckansara@gmail.com?subject='));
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
