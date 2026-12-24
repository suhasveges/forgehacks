// "Within reach": the listings a student misses by exactly one thing that will change or that they
// can change, so they can plan for them. Pure (no page, no network), so tests/unit/within-reach.test.js
// can check it; js/app-home.js shows them below each kind's matches.
//
// The one thing can be:
//   grade  too young for its grades now; it opens in a later grade (programs run every year)
//   age    too young even by the end of next year; it opens the year they turn old enough
//   gpa    a GPA up to GPA_GAP below its minimum, with the deadline still ahead
// Never suggested, because a student can't change them: the state they live in, being first in their
// family to go to college, being too old (past its grades), or a deadline that has passed.
import { openIn, parseDay } from './matching.js';
import { gradeForGradYear } from './profile-schema.js';
import { OPPORTUNITIES } from './opportunities-data.js';

export const GPA_GAP = 0.3;

// id -> { kind, ...details } for each listing within reach of this profile. `skip` holds the ids the
// student already matches (they are not "within reach", they're in).
export function findWithinReach(p, list = OPPORTUNITIES, now = new Date(), skip = new Set()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const grade = gradeForGradYear(Number(p.gradYear), now);
  const year = now.getFullYear();
  const birthYear = Number(p.birthYear) || null;
  const gpa = typeof p.gpa === 'number' ? p.gpa : null;
  const out = [];
  for (const o of list) {
    if (skip.has(o.id) || !openIn(o, p.state)) continue;
    if (o.firstGen && p.firstGen === false) continue;
    if (grade === null || grade > o.grades[1]) continue; // unknown grade, or too old for it
    const misses = [];
    if (grade < o.grades[0]) misses.push({ kind: 'grade', grade: o.grades[0], years: o.grades[0] - grade });
    if (o.minAge && birthYear && year + 1 - birthYear < o.minAge) misses.push({ kind: 'age', age: o.minAge, year: birthYear + o.minAge });
    if (o.minGpa !== null && gpa !== null && gpa < o.minGpa) {
      if (o.minGpa - gpa > GPA_GAP + 1e-9) continue; // more than a little higher isn't one step away
      misses.push({ kind: 'gpa', need: o.minGpa, have: gpa });
    }
    if (misses.length !== 1) continue;
    const miss = misses[0];
    // A listing that opens in a later grade runs again by then, so this year's deadline doesn't matter;
    // one that only needs a higher GPA or age must still be open this year.
    const due = o.deadline ? parseDay(o.deadline) : null;
    if (miss.kind !== 'grade' && due && due < today) continue;
    out.push({ ...o, reach: miss });
  }
  return out;
}

const ordinal = (n) => `${n}th`; // grades 6 to 12 all end in "th"

// The group a listing goes in (one heading per group), and its sort order.
export function reachGroup(r) {
  if (r.kind === 'grade') return { key: `grade-${r.grade}`, order: r.grade, title: r.years === 1 ? `Next school year, in ${ordinal(r.grade)} grade` : `In ${ordinal(r.grade)} grade` };
  if (r.kind === 'age') return { key: `age-${r.age}`, order: 20 + r.age, title: `When you turn ${r.age} (in ${r.year})` };
  return { key: 'gpa', order: 0, title: 'A little higher GPA' };
}

// The short line on each listing: why it's not a match yet.
export function reachLine(r) {
  if (r.kind === 'grade') return `Opens to you in ${ordinal(r.grade)} grade`;
  if (r.kind === 'age') return `Opens to you at age ${r.age}`;
  return `Needs a ${r.need.toFixed(1)} GPA; your profile says ${r.have}`;
}

// Groups for one kind, in order: [{ title, items }].
export function groupWithinReach(items) {
  const groups = new Map();
  for (const m of items) {
    const g = reachGroup(m.reach);
    if (!groups.has(g.key)) groups.set(g.key, { ...g, items: [] });
    groups.get(g.key).items.push(m);
  }
  return [...groups.values()].sort((a, b) => a.order - b.order);
}
