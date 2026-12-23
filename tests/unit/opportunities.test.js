// Tests for the real listings (public/js/opportunities-data.js) and the matching that uses them
// (public/js/matching.js). No emulator needed. Run from the ForgeHacks folder:  npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OPPORTUNITIES } from '../../public/js/opportunities-data.js';
import { findMatches, openIn } from '../../public/js/matching.js';
import { US_STATES, INTERESTS, OPPORTUNITY_TYPES, gradYearForGrade } from '../../public/js/profile-schema.js';

const NOW = new Date('2026-12-22T12:00:00');
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const student = (over = {}) => ({
  displayName: 'Sam Lee', birthYear: 2010, gradYear: gradYearForGrade(12, NOW), state: 'TX',
  opportunityTypes: ['scholarship'], interests: ['science'], ...over,
});

test('every listing has the fields the app needs, in the right shape', () => {
  const ids = new Set();
  for (const o of OPPORTUNITIES) {
    const where = o.id;
    assert.match(o.id, /^[a-z0-9-]{3,60}$/, where);
    assert.ok(!ids.has(o.id), `${where}: id used twice`);
    ids.add(o.id);
    assert.ok(OPPORTUNITY_TYPES.includes(o.type), `${where}: type`);
    // Volunteering has no difficulty tier; everything else is beginner, intermediate or competitive.
    if (o.type === 'community') assert.equal(o.difficulty, undefined, `${where}: volunteering has no difficulty`);
    else assert.ok(['beginner', 'intermediate', 'competitive'].includes(o.difficulty), `${where}: difficulty`);
    for (const k of ['title', 'org', 'value', 'summary', 'deadlineText']) assert.ok(typeof o[k] === 'string' && o[k].trim(), `${where}: ${k}`);
    assert.ok(o.states.length && o.states.every((s) => s === 'ALL' || US_STATES.includes(s)), `${where}: states`);
    assert.ok(!(o.states.includes('ALL') && o.states.length > 1), `${where}: ALL must be alone`);
    const [lo, hi] = o.grades;
    assert.ok(Number.isInteger(lo) && Number.isInteger(hi) && lo >= 6 && hi <= 12 && lo <= hi, `${where}: grades`);
    assert.ok(o.url.startsWith('https://'), `${where}: official link is https`);
    assert.ok(o.deadline === null || DATE.test(o.deadline), `${where}: deadline format`);
    assert.ok(!(o.rolling && o.deadline), `${where}: rolling listings have no deadline`);
    assert.match(o.checked, DATE, `${where}: checked date`);
    assert.ok(['high', 'medium', 'low'].includes(o.confidence), `${where}: confidence`);
    assert.ok(o.tags.every((t) => INTERESTS.includes(t)), `${where}: tags are interests students can pick`);
    assert.ok(o.steps.length && o.steps.every((s) => s.id && s.text), `${where}: steps`);
    assert.ok(Array.isArray(o.requirements), `${where}: requirements`);
    assert.ok(o.minGpa === null || (o.minGpa > 0 && o.minGpa <= 4), `${where}: minGpa`);
  }
});

test('every listing says if it is online, in person, both or by mail, and why', () => {
  for (const o of OPPORTUNITIES) {
    assert.ok(['online', 'in-person', 'both', 'mail'].includes(o.format), `${o.id}: format`);
    assert.ok(typeof o.formatNote === 'string' && o.formatNote.trim(), `${o.id}: formatNote`);
  }
});

test('every listing has checked contact info, or null when the official site gave none we could check', () => {
  const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
  let withContact = 0;
  for (const o of OPPORTUNITIES) {
    assert.ok('contact' in o, `${o.id}: contact (null if none)`);
    const c = o.contact;
    if (c === null) continue;
    withContact++;
    assert.ok(c.email || c.phone || c.page, `${o.id}: contact has an email, phone or page`);
    assert.ok(c.email === null || EMAIL.test(c.email), `${o.id}: email looks like one`);
    assert.ok(c.phone === null || /\d{3}.*\d{4}/.test(c.phone), `${o.id}: phone has digits`);
    assert.ok(c.page === null || c.page.startsWith('https://'), `${o.id}: contact page is https`);
    assert.equal(typeof c.note, 'string', `${o.id}: note`);
    assert.match(c.checked, DATE, `${o.id}: contact checked date`);
  }
  assert.ok(withContact >= 100, `listings with contact info: ${withContact}`);
});

test('an opening day, when given, is a real date before the deadline', () => {
  for (const o of OPPORTUNITIES.filter((x) => 'opens' in x)) {
    assert.match(o.opens, DATE, `${o.id}: opens format`);
    assert.ok(o.deadline && o.opens < o.deadline, `${o.id}: opens before the deadline`);
  }
});

test('no listing in the data has a deadline that has already passed', () => {
  const late = OPPORTUNITIES.filter((o) => o.deadline && o.deadline < '2026-12-22').map((o) => o.id);
  assert.deepEqual(late, []);
});

test('every state and DC has its own listings, plus the national ones', () => {
  const national = OPPORTUNITIES.filter((o) => o.states.includes('ALL'));
  assert.ok(national.length >= 20, `national listings: ${national.length}`);
  for (const s of US_STATES) {
    const own = OPPORTUNITIES.filter((o) => o.states.includes(s));
    assert.ok(own.length >= 1, `${s} has no listings of its own`);
    assert.ok(OPPORTUNITIES.filter((o) => openIn(o, s)).length > national.length, `${s}`);
  }
});

test('students in every grade, 6 to 12, see only listings open to their grade', () => {
  for (const grade of [6, 7, 8, 9, 10, 11, 12]) {
    for (const state of US_STATES) {
      const m = findMatches(student({ gradYear: gradYearForGrade(grade, NOW), birthYear: 2026 - grade - 6, state }), OPPORTUNITIES, NOW);
      const wrong = m.filter((x) => grade < x.grades[0] || grade > x.grades[1]);
      assert.deepEqual(wrong.map((x) => x.id), [], `grade ${grade} in ${state}: listings for other grades`);
      assert.ok(m.every((x) => x.checks[0].met === true), `grade ${grade} in ${state}: the grade check is not confirmed`);
    }
  }
});

test('a 12th grader in every state and DC gets matches, and only ones open where they live', () => {
  for (const state of US_STATES) {
    const m = findMatches(student({ state }), OPPORTUNITIES, NOW);
    assert.ok(m.length >= 10, `${state}: only ${m.length} matches`);
    assert.ok(m.every((x) => x.states.includes('ALL') || x.states.includes(state)), `${state}: a match from another state`);
    assert.ok(m.some((x) => x.states.includes(state)), `${state}: none of its own programs matched`);
  }
});

test('matching leaves out what the student cannot apply for', () => {
  const t = [
    { id: 'a', type: 'scholarship', title: 'A', org: 'O', states: ['CA'], grades: [9, 12], minAge: null, deadline: '2027-03-01', rolling: false, deadlineText: 'x', url: 'https://x', requirements: [], minGpa: null, firstGen: false, tags: [], steps: [{ id: 's', text: 's' }], confidence: 'high', checked: '2026-12-22' },
  ];
  const base = t[0];
  const run = (o, p = {}) => findMatches(student(p), [{ ...base, ...o }], NOW).length;
  assert.equal(run({}, { state: 'CA' }), 1, 'the base listing matches a CA student');
  assert.equal(run({}, { state: 'TX' }), 0, 'another state');
  assert.equal(run({ grades: [6, 8] }, { state: 'CA' }), 0, 'wrong grade');
  assert.equal(run({ deadline: '2026-12-01' }, { state: 'CA' }), 0, 'deadline passed');
  assert.equal(run({ minGpa: 3.5 }, { state: 'CA', gpa: 3.0 }), 0, 'GPA too low');
  assert.equal(run({ minGpa: 3.5 }, { state: 'CA' }), 1, 'no GPA in the profile: kept, marked as unchecked');
  assert.equal(run({ firstGen: true }, { state: 'CA', firstGen: false }), 0, 'not first-gen');
  assert.equal(run({ minAge: 18 }, { state: 'CA', birthYear: 2012 }), 0, 'too young even next year');
  assert.equal(run({ minAge: 16 }, { state: 'CA', birthYear: 2011 }), 1, 'turns 16 next year: kept');
});

test('a match says what it checked, and what it could not', () => {
  const [m] = findMatches(student({ state: 'CA' }), [{ ...OPPORTUNITIES[0], states: ['CA'], minGpa: 3, minAge: null, firstGen: false, deadline: '2027-03-01', rolling: false, confidence: 'medium' }], NOW);
  assert.equal(m.checks.find((c) => c.rule.startsWith('Lives in')).why, 'Your profile says California.', 'full state name, not a code');
  assert.equal(m.checks.find((c) => c.rule.startsWith('GPA')).met, null, 'GPA unknown -> cannot check');
  assert.equal(m.dateSure, false, 'a medium-confidence date is shown as one to confirm');
  assert.equal(m.dueIn, 69);
});

test('rolling listings have no date and sort after dated ones', () => {
  const m = findMatches(student(), OPPORTUNITIES, NOW);
  const firstNull = m.findIndex((x) => x.due === null);
  assert.ok(m.filter((x) => x.due === null).every((x) => x.dueIn === null && !x.dateSure));
  assert.ok(firstNull === -1 || m.slice(firstNull).every((x, i, a) => i === 0 || a[i - 1].score >= x.score || a[i - 1].due === null));
});

test('a graduation year outside grades 6 to 12 only sees listings open to every grade', () => {
  const m = findMatches(student({ gradYear: 2020 }), OPPORTUNITIES, NOW);
  assert.ok(m.length > 0);
  assert.ok(m.every((x) => x.grades[0] <= 6 && x.grades[1] >= 12), 'a grade-specific listing slipped through');
  assert.ok(m[0].checks[0].why.includes('outside grades 6 to 12'));
});
