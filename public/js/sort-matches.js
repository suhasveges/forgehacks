// The "Sort by" and "Skill" choices on the match list. Pure functions (no page, no network),
// so tests/unit/sort-matches.test.js can check them; js/app-home.js uses them.
//
// With no sort chosen the matches stay in the order they are given (a random order made by
// randomOrder). Choosing a sort either puts the matches in deadline order, puts them in order of how
// close they are to the student's goals (scores from Waypoint's on-device AI, js/goals-ai.js), or keeps
// only some of them.

// Sort key -> the words shown in the menu, in menu order.
export const SORTS = {
  goals: 'Closest to my goals',
  deadline: 'Deadline, soonest first',
  soon: 'Yellow ring only',
  beginner: 'Beginner friendly only',
  intermediate: 'Intermediate only',
  competitive: 'Competitive only',
};

// A listing is "soon" (yellow ring) when its deadline is less than this many days away.
const SOON_DAYS = 30;

// The sort keys that make sense for a kind of listing. Volunteering has no difficulty.
export function sortChoices(type) {
  const keys = Object.keys(SORTS);
  return type === 'community' ? keys.filter((k) => k === 'goals' || k === 'deadline' || k === 'soon') : keys;
}

// The student's interests (in profile order) that at least one listing is tagged with.
export function skillChoices(listings, interests) {
  return interests.filter((interest) => listings.some((m) => m.tags.includes(interest)));
}

// FNV-1a: turns a string into a whole number (32 bits). Same string, same number.
function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

// A new array in a "random" order that stays the same for the same seed. Each listing's place
// depends only on the seed and its id, so removing one listing doesn't shuffle the others.
export function randomOrder(list, seed) {
  const keyed = list.map((m) => ({ m, hash: fnv1a(`${seed}:${m.id}`) }));
  keyed.sort((a, b) => a.hash - b.hash || (a.m.id < b.m.id ? -1 : a.m.id > b.m.id ? 1 : 0));
  return keyed.map((k) => k.m);
}

// Applies the student's choices: the skill (a tag) and the sort. Both filters apply together.
// scores (id -> { score }) is only for the 'goals' sort: until it is ready, the order stays as given.
export function applyChoices(list, { sort, skill }, scores = null) {
  let result = list.filter((m) => !skill || m.tags.includes(skill));
  if (sort === 'soon') {
    result = result.filter((m) => m.dueIn !== null && m.dueIn < SOON_DAYS);
  } else if (sort === 'beginner' || sort === 'intermediate' || sort === 'competitive') {
    result = result.filter((m) => m.difficulty === sort);
  } else if (sort === 'goals' && scores) {
    // Closest first. sort() keeps equal items (and any without a score) in their order.
    const score = (m) => scores.get(m.id)?.score ?? -Infinity;
    result = [...result].sort((a, b) => score(b) - score(a));
  } else if (sort === 'deadline') {
    // sort() keeps equal items in their order, so the listings without a date stay in input order.
    result = [...result].sort((a, b) => (a.dueIn === null ? 1 : 0) - (b.dueIn === null ? 1 : 0) || (a.dueIn ?? 0) - (b.dueIn ?? 0));
  }
  return result;
}
