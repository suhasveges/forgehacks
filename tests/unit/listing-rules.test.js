// Checks every listing for scam warning signs and the nightly check's rules (scripts/listing-rules.mjs).
// Run from the ForgeHacks folder:  npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPPORTUNITIES } from '../../public/js/opportunities-data.js';
import { scamSigns, REVIEWED, dateProblems, linkVerdict, pageText } from '../../scripts/listing-rules.mjs';

test('no listing shows a scam warning sign, unless a person reviewed it', () => {
  const flagged = OPPORTUNITIES.map((o) => [o.id, scamSigns(o)]).filter(([id, s]) => s.length && !REVIEWED[id]);
  assert.deepEqual(flagged, []);
});

test('every reviewed exception is still a listing and still needs the exception', () => {
  for (const [id, why] of Object.entries(REVIEWED)) {
    const o = OPPORTUNITIES.find((x) => x.id === id);
    assert.ok(o, `${id} is no longer a listing; remove it from REVIEWED`);
    assert.ok(scamSigns(o).length, `${id} no longer matches a sign; remove it from REVIEWED`);
    assert.ok(why.length > 30, `${id} needs a real reason`);
  }
});

test('the scam rules catch the FTC warning signs and allow "no application fee"', () => {
  const o = (text) => ({ title: 'T', value: '', summary: text, deadlineText: '', requirements: [], steps: [] });
  assert.deepEqual(scamSigns(o('Pay a $25 processing fee to apply.')).length > 0, true);
  assert.ok(scamSigns(o('Winners are guaranteed $1,000!')).includes('promises a guaranteed award'));
  assert.ok(scamSigns(o('Send your bank account number to claim.')).includes('asks for bank or card details'));
  assert.ok(scamSigns(o("Congratulations, you've been selected as a finalist.")).length > 0);
  assert.deepEqual(scamSigns(o('There is no application fee. Free to enter.')), []);
  assert.deepEqual(scamSigns(o('Submit an essay of 500 words.')), []);
});

test('date problems: passed, soon, and checks older than 90 days', () => {
  const base = { deadline: '2027-03-01', checked: '2026-12-22' };
  assert.deepEqual(dateProblems(base, '2026-12-22'), []);
  assert.equal(dateProblems(base, '2027-03-02')[0].level, 'fix');
  assert.equal(dateProblems(base, '2027-02-20')[0].level, 'look');
  assert.ok(dateProblems({ deadline: null, checked: '2026-09-01' }, '2026-12-22')[0].why.includes('112 days'));
});

test('link verdicts: robots-blocked sites are "check by hand", not dead', () => {
  assert.equal(linkVerdict(200), 'ok');
  assert.equal(linkVerdict(301), 'ok');
  assert.equal(linkVerdict(404), 'dead');
  assert.equal(linkVerdict(410), 'dead');
  assert.equal(linkVerdict(403), 'by-hand');
  assert.equal(linkVerdict(429), 'by-hand');
  assert.equal(linkVerdict(0), 'by-hand');
});

test('page text ignores scripts, styles and clock times', () => {
  const a = pageText('<p>Due <b>Jan 5</b></p><script>var t=1</script><span>12:01:33</span>');
  const b = pageText('<p>Due <b>Jan 5</b></p><script>var t=2</script><span>18:44:02</span>');
  assert.equal(a, b);
  assert.notEqual(a, pageText('<p>Due <b>Feb 9</b></p>'));
});
