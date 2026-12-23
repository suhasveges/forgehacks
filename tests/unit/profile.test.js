// Tests for public/js/profile-schema.js (no emulator needed).
// Run from the ForgeHacks folder:  npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateProfile, checkCredentials, INTERESTS, OPPORTUNITY_TYPES, PROFILE_FIELDS,
  gradYearForGrade, gradeForGradYear, GRADES, TERMS_VERSION,
} from '../../public/js/profile-schema.js';

const NOW = new Date('2026-12-21T12:00:00');
const good = () => ({
  displayName: '  Alice   Doe ',
  birthYear: '2010',
  gradYear: 2028,
  state: 'tx',
  opportunityTypes: ['scholarship'],
  interests: ['robotics', 'ai', 'robotics'],
  county: '',
  gpa: '3.5',
});

test('a good profile is accepted and cleaned up', () => {
  const r = validateProfile(good(), NOW);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.value, {
    displayName: 'Alice Doe', birthYear: 2010, gradYear: 2028, state: 'TX',
    opportunityTypes: ['scholarship'], interests: ['robotics', 'ai'], gpa: 3.5,
  });
});

test('an empty profile reports every required field', () => {
  const r = validateProfile({}, NOW);
  assert.equal(r.ok, false);
  for (const f of PROFILE_FIELDS.filter((f) => f.required)) assert.ok(r.errors[f.key], f.key);
});

test('under-13s are refused; turning 13 this year is allowed', () => {
  assert.match(validateProfile({ ...good(), birthYear: 2014 }, NOW).errors.birthYear, /at least 13/);
  assert.equal(validateProfile({ ...good(), birthYear: 2013 }, NOW).ok, true);
});

test('bad values are refused with a message', () => {
  const cases = {
    displayName: 'x'.repeat(61), gradYear: 2040, state: 'ZZ', opportunityTypes: ['jobs'],
    interests: [], gpa: 4.5, firstGen: 'yes', goals: 'x'.repeat(301),
  };
  for (const [key, val] of Object.entries(cases)) {
    const r = validateProfile({ ...good(), [key]: val }, NOW);
    assert.ok(r.errors[key], `${key}=${JSON.stringify(val)} should fail`);
  }
});

test('unknown fields are refused', () => {
  assert.ok(validateProfile({ ...good(), isAdmin: true }, NOW).errors.isAdmin);
});

test('credentials check', () => {
  assert.deepEqual(checkCredentials('a@b.co', 'longenough'), []);
  assert.equal(checkCredentials('nope', 'short').length, 2);
});

test('firestore.rules uses the same lists as profile-schema.js', () => {
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const listAfter = (marker) => {
    const start = rules.indexOf(marker);
    const body = rules.slice(rules.indexOf('[', start) + 1, rules.indexOf(']', start));
    return [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  };
  assert.deepEqual(listAfter('data.interests.toSet().hasOnly('), INTERESTS);
  assert.deepEqual(listAfter('data.opportunityTypes.toSet().hasOnly('), OPPORTUNITY_TYPES);
  assert.deepEqual(listAfter('data.termsVersion in ['), [TERMS_VERSION], 'firestore.rules accepts exactly the current Terms version');
});

test('the Terms and Privacy pages show the same date as TERMS_VERSION', () => {
  for (const page of ['terms.html', 'privacy.html']) {
    const html = readFileSync(new URL(`../../public/${page}`, import.meta.url), 'utf8');
    const updated = html.match(/class="footer-updated">Last updated <time datetime="([\d-]+)">/);
    assert.ok(updated, `${page} has a "Last updated" date`);
    assert.equal(updated[1], TERMS_VERSION, `${page}'s date is TERMS_VERSION`);
  }
});

test('grade and graduation year convert both ways, and roll over in August', () => {
  // December 2026: this school year's seniors graduate in 2027.
  assert.equal(gradYearForGrade(12, NOW), 2027);
  assert.equal(gradYearForGrade(6, NOW), 2033);
  assert.equal(gradeForGradYear(2029, NOW), 10);
  for (const g of GRADES) assert.equal(gradeForGradYear(gradYearForGrade(g, NOW), NOW), g);
  // June 2027 is still the 2026-27 school year; August 2027 starts the next one.
  assert.equal(gradYearForGrade(12, new Date('2027-06-15T12:00:00')), 2027);
  assert.equal(gradYearForGrade(12, new Date('2027-08-15T12:00:00')), 2028);
  // Already graduated, or not in grades 6 to 12 yet
  assert.equal(gradeForGradYear(2026, NOW), null);
  assert.equal(gradeForGradYear(2034, NOW), null);
  // Every grade's year passes the profile check (and the matching rule in firestore.rules)
  for (const g of GRADES) assert.equal(validateProfile({ ...good(), gradYear: gradYearForGrade(g, NOW) }, NOW).ok, true);
});

test('a leftover document from the first test page is not a whole profile', async () => {
  const { isCompleteProfile, gradYearForGrade } = await import('../../public/js/profile-schema.js');
  const now = new Date('2026-12-22T12:00:00');
  const whole = { displayName: 'Ana Ruiz', birthYear: 2010, gradYear: gradYearForGrade(10, now), state: 'TX', opportunityTypes: ['scholarship'], interests: ['math'] };
  assert.equal(isCompleteProfile(whole, now), true, 'a whole profile');
  assert.equal(isCompleteProfile({ ...whole, schemaVersion: 1, termsVersion: '2026-12-22', createdAt: {}, updatedAt: {} }, now), true, '...with the fields Firestore adds');
  assert.equal(isCompleteProfile({ name: 'Jo Early', updatedAt: {} }, now), false, 'the leftover { name, updatedAt }');
  assert.equal(isCompleteProfile({ ...whole, interests: [] }, now), false, 'a missing answer');
  assert.equal(isCompleteProfile(null, now), false, 'nothing');
});
