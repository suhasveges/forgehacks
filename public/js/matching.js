// Matching: which opportunities a student qualifies for, and why. Pure functions (no page,
// no network), so tests/unit/matching.test.js can check every state. Runs in the browser on the
// student's own profile; nothing about the profile is sent anywhere.
//
// A listing is left out only when the profile shows the student can't apply: wrong state,
// wrong grade, too young, GPA below the minimum, not first-gen when it is required, or the
// deadline has passed. Anything Waypoint can't check from the profile is shown as "can't check"
// (checks with met: null) or listed under the listing's other requirements.
import { gradeForGradYear, STATE_NAMES } from './profile-schema.js';
import { OPPORTUNITIES } from './opportunities-data.js';

const DAY = 86400000;
const TAG_LABELS = { ai: 'AI', 'community-service': 'community service' };
export const tagLabel = (t) => TAG_LABELS[t] || t.replace(/-/g, ' ');
const listWords = (words) => words.length < 3 ? words.join(' and ') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
const ordinal = (n) => `${n}th`; // grades 6 to 12 all end in "th"

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
// "2027-01-26" -> local midnight on that day (not UTC, so it never shows a day early)
export function parseDay(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const openIn = (o, state) => o.states.includes('ALL') || o.states.includes(state);

function statesRule(o) {
  if (o.states.includes('ALL')) return 'Open in every state';
  const names = o.states.map((s) => STATE_NAMES[s] || s);
  return names.length <= 3 ? `Lives in ${listWords(names)}` : `Lives in ${names.slice(0, 3).join(', ')} or ${names.length - 3} more states`;
}

// Returns the opportunities this student qualifies for, best fit first, each with its reasons.
export function findMatches(p, list = OPPORTUNITIES, now = new Date()) {
  const today = startOfDay(now);
  const grade = gradeForGradYear(Number(p.gradYear), now);
  const outOfRange = grade === null && Number.isFinite(Number(p.gradYear));
  const interests = p.interests || [];
  const wanted = p.opportunityTypes || [];
  const year = now.getFullYear();
  const birthYear = Number(p.birthYear) || null;
  const gpa = typeof p.gpa === 'number' ? p.gpa : null;
  const stateName = STATE_NAMES[p.state] || p.state;
  const out = [];

  for (const o of list) {
    if (!openIn(o, p.state)) continue;
    if (grade !== null && (grade < o.grades[0] || grade > o.grades[1])) continue;
    // A graduation year outside grades 6 to 12 (already graduated, or younger): only listings
    // open to every grade are safe to show.
    if (outOfRange && (o.grades[0] > 6 || o.grades[1] < 12)) continue;
    if (o.firstGen && p.firstGen === false) continue;
    if (o.minGpa !== null && gpa !== null && gpa < o.minGpa) continue;
    // Only the birth year is known. Most programs run next year, so leave a listing out only if
    // the student is too young even by the end of next year.
    if (o.minAge && birthYear && year + 1 - birthYear < o.minAge) continue;
    const due = o.deadline ? parseDay(o.deadline) : null;
    if (due && due < today) continue;

    const shared = o.tags.filter((t) => interests.includes(t));
    const checks = [
      { met: grade !== null ? true : null, rule: o.grades[0] === o.grades[1] ? `In ${ordinal(o.grades[0])} grade` : `In grades ${o.grades[0]} to ${o.grades[1]}`,
        why: grade !== null ? `You're in ${ordinal(grade)} grade.` : outOfRange ? 'Your graduation year is outside grades 6 to 12; check the official page.' : 'Add your graduation year to check this one.' },
      { met: true, rule: statesRule(o), why: o.states.includes('ALL') ? 'Open to students anywhere in the US.' : `Your profile says ${stateName}.` },
    ];
    if (o.minAge) {
      const sure = birthYear && year - birthYear - 1 >= o.minAge;
      checks.push({ met: sure ? true : null, rule: `Age ${o.minAge} or older`, why: sure ? `You're at least ${year - birthYear - 1}.` : 'Check your age on the official page; Waypoint only knows your birth year.' });
    }
    if (o.minGpa !== null) {
      checks.push({ met: gpa !== null ? true : null, rule: `GPA of ${o.minGpa} or higher`, why: gpa !== null ? `Your profile says ${gpa}.` : 'Add your GPA in your profile to check this one.' });
    }
    if (o.firstGen) {
      checks.push({ met: p.firstGen === true ? true : null, rule: 'First in your family to go to college', why: p.firstGen === true ? 'You said you are.' : 'Add this in your profile to check it.' });
    }
    if (shared.length) checks.push({ met: true, rule: 'Fits your interests', why: `You listed ${listWords(shared.map(tagLabel))}.` });

    const dueIn = due ? Math.round((due - today) / DAY) : null;
    // A state's own program (not a nearly-national one like Poetry Out Loud, open in 49 states)
    const local = !o.states.includes('ALL') && o.states.length <= 10;
    const score = shared.length * 2 + (wanted.includes(o.type) ? 3 : 0) + (dueIn !== null && dueIn < 30 ? 1 : 0) + (local ? 1 : 0);
    const where = local ? `live in ${stateName}` : null;
    const reason = shared.length
      ? `You${where ? ` ${where},` : ''} listed ${listWords(shared.slice(0, 2).map(tagLabel))}${grade ? ` and you're in ${ordinal(grade)} grade` : ''}.`
      : where ? `For students who ${where}${grade ? `, and you're in ${ordinal(grade)} grade` : ''}.`
        : `Open to students in grades ${o.grades[0]} to ${o.grades[1]} anywhere in the US.`;
    out.push({
      ...o, due, dueIn,
      // Only a date the official page gives in full is shown as exact; others are "to confirm".
      dateSure: Boolean(due) && o.confidence === 'high',
      checks, score, reason, wanted: wanted.includes(o.type),
    });
  }
  // Best fit first; then the nearest deadline; listings with no deadline last.
  return out.sort((a, b) => b.score - a.score || (a.dueIn ?? Infinity) - (b.dueIn ?? Infinity) || a.title.localeCompare(b.title));
}
