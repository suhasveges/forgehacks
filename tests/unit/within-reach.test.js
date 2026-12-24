// "Within reach" (js/within-reach.js): listings a student misses by exactly one thing that will change
// (grade, age) or that they can change (a GPA a little higher), never by where they live or anything
// else they can't change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findWithinReach, groupWithinReach, reachLine, GPA_GAP } from '../../public/js/within-reach.js';
import { findMatches } from '../../public/js/matching.js';
import { gradYearForGrade } from '../../public/js/profile-schema.js';
import { OPPORTUNITIES } from '../../public/js/opportunities-data.js';

const NOW = new Date(2026, 11, 24);
const listing = (over) => ({
  id: 'x', type: 'scholarship', title: 'X', states: ['ALL'], grades: [9, 12], minAge: null, minGpa: null,
  firstGen: false, deadline: '2027-03-01', tags: [], value: '$1', ...over,
});
const student = (over) => ({ state: 'TX', gradYear: gradYearForGrade(10, NOW), birthYear: 2011, ...over });
const reach = (p, list) => findWithinReach(p, list, NOW).map((m) => m.reach);

test('a listing for an older grade is within reach, even if this year\'s deadline has passed', () => {
  assert.deepEqual(reach(student(), [listing({ grades: [12, 12] })]), [{ kind: 'grade', grade: 12, years: 2 }]);
  assert.deepEqual(reach(student(), [listing({ grades: [11, 12], deadline: '2026-01-01' })]), [{ kind: 'grade', grade: 11, years: 1 }]);
});

test('never: another state, too old, first-gen only, or an unknown grade', () => {
  assert.deepEqual(reach(student(), [listing({ states: ['CA'], grades: [12, 12] })]), [], 'where you live is not something to change');
  assert.deepEqual(reach(student({ gradYear: gradYearForGrade(12, NOW) }), [listing({ grades: [7, 8] })]), [], 'too old for it');
  assert.deepEqual(reach(student({ firstGen: false }), [listing({ grades: [12, 12], firstGen: true })]), [], 'first-gen only');
  assert.deepEqual(reach(student({ gradYear: undefined }), [listing({ grades: [12, 12] })]), [], 'no grade, no guess');
});

test('a GPA up to GPA_GAP below the minimum, with the deadline ahead', () => {
  const p = student({ gpa: 2.8 });
  assert.deepEqual(reach(p, [listing({ minGpa: 3.0 })]), [{ kind: 'gpa', need: 3.0, have: 2.8 }]);
  assert.equal(GPA_GAP, 0.3);
  assert.deepEqual(reach(student({ gpa: 2.7 }), [listing({ minGpa: 3.0 })]).length, 1, 'exactly 0.3 counts');
  assert.deepEqual(reach(student({ gpa: 2.6 }), [listing({ minGpa: 3.0 })]), [], 'more than 0.3 does not');
  assert.deepEqual(reach(p, [listing({ minGpa: 3.0, deadline: '2026-12-01' })]), [], 'deadline already passed');
  assert.deepEqual(reach(student({ gpa: undefined }), [listing({ minGpa: 3.0 })]), [], 'no GPA given: it is a match, not "within reach"');
});

test('too young by age opens the year they turn old enough; more than one miss is not one step', () => {
  assert.deepEqual(reach(student({ birthYear: 2012 }), [listing({ minAge: 16 })]), [{ kind: 'age', age: 16, year: 2028 }]);
  assert.deepEqual(reach(student({ birthYear: 2012, gpa: 2.8 }), [listing({ minAge: 16, minGpa: 3.0 })]), [], 'age and GPA: two steps');
  assert.deepEqual(reach(student({ gpa: 2.8 }), [listing({ grades: [12, 12], minGpa: 3.0 })]), [], 'grade and GPA: two steps');
});

test('on the real listings: nothing within reach is already a match, and each misses by exactly one thing', () => {
  for (const grade of [7, 8, 9, 10, 11, 12]) {
    for (const state of ['TX', 'CA', 'NY', 'GA', 'WA']) {
      const p = { state, gradYear: gradYearForGrade(grade, NOW), birthYear: NOW.getFullYear() - grade - 5, gpa: 2.9, firstGen: true };
      const matches = new Set(findMatches(p, OPPORTUNITIES, NOW).map((m) => m.id));
      for (const m of findWithinReach(p, OPPORTUNITIES, NOW, matches)) {
        assert.ok(!matches.has(m.id), `${m.id} is already a match`);
        assert.ok(m.states.includes('ALL') || m.states.includes(state), `${m.id} isn't open in ${state}`);
        assert.ok(grade <= m.grades[1], `${m.id}: grade ${grade} is past its grades`);
        // The one thing fixed, it would be a match (checked by matching.js itself).
        const fixed = m.reach.kind === 'grade' ? { ...p, gradYear: gradYearForGrade(m.reach.grade, NOW) }
          : m.reach.kind === 'gpa' ? { ...p, gpa: m.reach.need } : { ...p, birthYear: m.reach.year - 1 };
        const later = m.reach.kind === 'grade' ? { ...m, deadline: null } : m; // it runs again by then
        assert.equal(findMatches(fixed, [later], NOW).length, 1, `${m.id} (${m.reach.kind}) would match once that one thing is fixed`);
      }
    }
  }
});

test('groups come in order (GPA first, then grades, then ages) with plain lines', () => {
  const items = [
    { reach: { kind: 'grade', grade: 12, years: 2 } }, { reach: { kind: 'age', age: 16, year: 2028 } },
    { reach: { kind: 'grade', grade: 11, years: 1 } }, { reach: { kind: 'gpa', need: 3, have: 2.8 } },
  ];
  assert.deepEqual(groupWithinReach(items).map((g) => g.title),
    ['A little higher GPA', 'Next school year, in 11th grade', 'In 12th grade', 'When you turn 16 (in 2028)']);
  assert.equal(reachLine({ kind: 'gpa', need: 3, have: 2.8 }), 'Needs a 3.0 GPA; your profile says 2.8');
  assert.equal(reachLine({ kind: 'grade', grade: 12, years: 2 }), 'Opens to you in 12th grade');
});
