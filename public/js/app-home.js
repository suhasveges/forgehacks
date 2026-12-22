// The signed-in app (main.app in index.html): matches, tracker and calendar.
// Matches: what Waypoint found for the student; they can save one, and press "I got in"
// on a saved one to move it to the Tracker. Tracker: the opportunities the student is
// already in (accepted to, or doing now), with dates, hours and to-dos. No button inside
// a tab switches to another tab; only the Matches / Tracker / Calendar tabs at the top do.
// DRAFT: the opportunities below are made-up samples, and saves and tracker entries live only
// in this page (they are gone after a reload). Later, the list will come from the hand-checked
// Texas data and saves will go through tracker.js (Firestore), which already uses the same ids.
//
// account-ui.js sends a 'waypoint:account' event with { user, profile } after sign-in,
// after each profile save, and after sign-out. Student text is written with textContent only.
import { gradeForGradYear } from './profile-schema.js';

// ---------- Sample opportunities (made up) ----------
// dueIn: days from today, so the samples never go out of date.
const OPPORTUNITIES = [
  {
    id: 'bayou-city-stem-scholars-2027', type: 'scholarship', title: 'Bayou City STEM Scholars Award',
    org: 'Gulf Coast Engineering Foundation', value: '$2,500 scholarship', grades: [9, 12], dueIn: 19,
    tags: ['robotics', 'engineering', 'coding', 'ai', 'math', 'science'],
    steps: ['Write the 300-word essay', 'Upload your transcript', 'Submit the online form'],
  },
  {
    id: 'houston-young-writers-2027', type: 'competition', title: 'Houston Young Writers Prize',
    org: 'Friends of the Bayou Library', value: '$500 first prize', grades: [6, 12], dueIn: 24,
    tags: ['writing', 'journalism', 'history', 'languages', 'theater', 'film'],
    steps: ['Pick a story or poem', 'Revise with a teacher', 'Submit online'],
  },
  {
    id: 'lone-star-climate-challenge-2027', type: 'competition', title: 'Lone Star Climate Solutions Challenge',
    org: 'Texas Youth Climate Network', value: 'Team competition, statewide', grades: [9, 12], dueIn: 27,
    tags: ['environment', 'science', 'engineering', 'agriculture', 'leadership'],
    steps: ['Find 1 to 3 teammates', 'Pick a local climate problem', 'Send a 2-page proposal'],
  },
  {
    id: 'code-the-plains-hackathon-2027', type: 'competition', title: 'Code the Plains Youth Hackathon',
    org: 'Panhandle Tech Collective', value: 'Free weekend event, prizes', grades: [8, 12], dueIn: 33,
    tags: ['coding', 'ai', 'design', 'entrepreneurship', 'math'],
    steps: ['Register your team', 'Get a parent permission form signed'],
  },
  {
    id: 'gulf-coast-lab-assistant-2027', type: 'internship', title: 'Summer Lab Assistant',
    org: 'Gulf Coast Research Institute', value: 'Paid summer internship', grades: [10, 12], dueIn: 42,
    tags: ['science', 'medicine', 'engineering', 'environment'],
    steps: ['Ask a teacher for a recommendation', 'Write a short cover letter', 'Fill in the application'],
  },
  {
    id: 'city-hall-youth-intern-2027', type: 'internship', title: 'City Hall Youth Internship',
    org: 'City of San Antonio', value: 'Paid, 6 weeks in summer', grades: [10, 12], dueIn: 50,
    tags: ['law', 'business', 'leadership', 'debate', 'history', 'community-service'],
    steps: ['Write a 250-word statement', 'Choose two departments', 'Submit the form'],
  },
  // Volunteering: every one is a DRAFT (draft: true shows a "Draft" tag on its card) until
  // real, hand-checked listings replace them. Their type stays 'community', the value saved in
  // profiles and allowed by firestore.rules; only the labels say Volunteering.
  {
    id: 'neighborhood-tree-census-2027', type: 'community', draft: true, title: 'Neighborhood Tree Census',
    org: 'Houston Parks Volunteers', value: 'Saturdays, counts as service hours', grades: [6, 12], dueIn: 72,
    tags: ['environment', 'community-service', 'science', 'agriculture'],
    steps: ['Pick an orientation date'],
  },
  {
    id: 'weekend-pantry-crew-2027', type: 'community', draft: true, title: 'Weekend Pantry Crew',
    org: 'Riverbend Community Pantry', value: 'Sort and pack food, 3-hour shifts', grades: [7, 12], dueIn: 45,
    tags: ['community-service', 'leadership', 'business'],
    steps: ['Fill in the volunteer form', 'Get a parent permission form signed', 'Pick your first shift'],
  },
  {
    id: 'summer-reading-buddies-2027', type: 'community', draft: true, title: 'Summer Reading Buddies',
    org: 'Friends of the Bayou Library', value: 'Read with young kids, 2 hours a week', grades: [8, 12], dueIn: 64,
    tags: ['writing', 'languages', 'community-service', 'theater'],
    steps: ['Answer 3 short questions', 'Come to a one-hour training'],
  },
  {
    id: 'shelter-pet-helpers-2027', type: 'community', draft: true, title: 'Shelter Pet Helpers',
    org: 'Pecan Creek Animal Shelter', value: 'Walk dogs and clean kennels, weekends', grades: [9, 12], dueIn: 38,
    tags: ['medicine', 'science', 'community-service', 'environment'],
    steps: ['Fill in the volunteer form', 'Watch the safety video', 'Book your first visit'],
  },
  {
    id: 'first-gen-futures-2027', type: 'scholarship', title: 'First-Gen Futures Scholarship',
    org: 'Texas College Access Fund', value: '$1,000 scholarship', grades: [11, 12], dueIn: 85, firstGen: true,
    tags: ['business', 'finance', 'medicine', 'law', 'community-service'],
    steps: ['Write about your goals', 'Upload your transcript'],
  },
];

const TYPES = {
  scholarship: { label: 'Scholarship', plural: 'Scholarships', noun: 'scholarships' },
  competition: { label: 'Competition', plural: 'Competitions', noun: 'competitions' },
  internship: { label: 'Internship', plural: 'Internships', noun: 'internships' },
  community: { label: 'Volunteering', plural: 'Volunteering', noun: 'volunteering opportunities' }, // id kept: see the samples above
};
const TAG_LABELS = { ai: 'AI', 'community-service': 'community service' };
const tagLabel = (t) => TAG_LABELS[t] || t.replace(/-/g, ' ');
// The 3 numbers above the matches are also buttons: each shows only the matches it counts,
// still split into the kind tabs (Scholarships, Competitions, ...). They show on Matches only.
const VIEWS = {
  all: { label: 'matches for you', pick: () => true, empty: (n) => `No ${n} match you yet. Try another tab.` },
  soon: { label: 'due in the next 30 days', pick: (m) => m.dueIn < 30, empty: (n) => `No ${n} are due in the next 30 days.` },
  saved: { label: 'saved', pick: (m) => saved.has(m.id), empty: (n) => `You have not saved any ${n} yet.` },
};
const VIEW_NOTES = {
  soon: 'Only the ones due in the next 30 days.',
  saved: 'Only the ones you saved. Got into one? Press "I got in" and it moves to your Tracker.',
};

// Tracker groups, worked out from each entry's dates (or "Mark finished").
const GROUPS = [
  { status: 'now', title: 'Happening now' },
  { status: 'upcoming', title: 'Coming up' },
  { status: 'finished', title: 'Finished' },
];
// Kinds that usually count hours, so their cards show an hours counter.
const HOURS_KINDS = ['internship', 'community'];

// ---------- State ----------
const app = document.getElementById('app');
let profile = null;
let signedIn = false;
let tab = 'matches';
let filter = null; // which kind of match is shown; null = pick the kind of the best match
let view = 'all'; // which of the 4 numbers is picked (a key of VIEWS)
let month = startOfMonth(new Date());
// opportunityId -> { status, done: Set of step indexes }. Same shape tracker.js stores.
let saved = new Map();
// The Tracker: opportunities the student is in. Each entry:
// { id, matchId (or null if added by hand), title, type, org, start, end (Date or null),
//   goal (hours or null), hours, todos: [{ text, done }], finished }
let mine = [];
let mineSeq = 0;
let editing = null; // null = form closed, 'new' = adding, or the id of the entry being edited
let confirmRemove = null; // id of the entry whose Remove is waiting for "Yes, remove"
let matchStatus = ''; // short note on Matches, e.g. after "I got in"

// ---------- Small helpers ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('data-') || k.startsWith('aria-') || k === 'role') el.setAttribute(k, v === true ? '' : v);
    else el[k] = v;
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

function sym(type) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `sym sym-${type}`);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#sym-${type}`);
  svg.append(use);
  return svg;
}

// A short line of facts ("Scholarship | $2,500 | Gulf Coast ..."). A thin rule sits between the parts on screen;
// screen readers hear commas instead.
function subLine(parts) {
  return h('p', { class: 'match-sub' }, parts.filter(Boolean).flatMap((t, i) => [
    i > 0 && h('span', { class: 'visually-hidden', text: ', ' }),
    h('span', { class: 'part', text: t }),
  ]));
}

function today() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
const dueDate = (o) => { const d = today(); d.setDate(d.getDate() + o.dueIn); return d; };
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const fmt = (d, opts) => d.toLocaleDateString('en-US', opts);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listWords = (words) => words.length < 3 ? words.join(' and ') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

// ---------- Matching (runs in the browser on the student's own profile) ----------
// Returns the opportunities this student qualifies for, best fit first, each with its reasons.
function findMatches(p) {
  const grade = gradeForGradYear(Number(p.gradYear));
  const interests = p.interests || [];
  const wanted = p.opportunityTypes || [];
  const out = [];
  for (const o of OPPORTUNITIES) {
    if (grade !== null && (grade < o.grades[0] || grade > o.grades[1])) continue;
    if (o.firstGen && p.firstGen === false) continue;
    const shared = o.tags.filter((t) => interests.includes(t));
    const checks = [
      { met: grade !== null, rule: `In grades ${o.grades[0]} to ${o.grades[1]}`, why: grade !== null ? `You're in ${grade}th grade.` : 'Add your grade to check this one.' },
      { met: p.state === 'TX', rule: 'Lives in Texas', why: p.state === 'TX' ? `Your profile says Texas${p.county ? `, ${p.county} County` : ''}.` : 'Your profile lists another state.' },
    ];
    if (shared.length) checks.push({ met: true, rule: 'Fits your interests', why: `You listed ${listWords(shared.map(tagLabel))}.` });
    if (o.firstGen) {
      checks.push({ met: p.firstGen === true ? true : null, rule: 'First in your family to go to college', why: p.firstGen === true ? 'You said you are.' : 'Add this in your profile to check it.' });
    }
    const score = shared.length * 2 + (wanted.includes(o.type) ? 3 : 0) + (o.dueIn < 30 ? 1 : 0);
    const reason = shared.length
      ? `You're in ${grade ?? 'school'}${grade ? 'th grade' : ''} and listed ${listWords(shared.slice(0, 2).map(tagLabel))}.`
      : `Open to students in grades ${o.grades[0]} to ${o.grades[1]}.`;
    out.push({ ...o, due: dueDate(o), checks, score, reason, wanted: wanted.includes(o.type) });
  }
  return out.sort((a, b) => b.score - a.score || a.dueIn - b.dueIn);
}

let allMatches = []; // everything this student qualifies for
let matches = []; // ...minus the ones already moved to the Tracker
function refreshMatches() {
  const inTracker = new Set(mine.map((e) => e.matchId).filter(Boolean));
  matches = allMatches.filter((m) => !inTracker.has(m.id));
}

// ---------- Drawing ----------
function render() {
  if (!signedIn) return;
  const loading = profile === undefined;
  app.dataset.state = loading ? 'loading' : profile ? 'ready' : 'no-profile';
  drawTop();
  drawStats();
  drawTabs();
  drawMatches();
  drawTracker();
  drawCalendar();
}

function greeting() {
  const hr = new Date().getHours();
  return hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
}

function drawTop() {
  const first = profile?.displayName?.split(' ')[0];
  app.querySelector('#app-greeting').textContent = first ? `${greeting()}, ${first}` : greeting();
  // One plain sentence: "10th grade in Harris County, Texas. Into AI, coding and robotics."
  let line = '';
  if (profile) {
    const grade = gradeForGradYear(Number(profile.gradYear));
    const place = [profile.county && `${profile.county} County`, profile.state === 'TX' ? 'Texas' : profile.state].filter(Boolean).join(', ');
    line = grade ? `${grade}th grade in ${place}.` : `${place}.`;
    if (profile.interests?.length) line += ` Into ${listWords(profile.interests.slice(0, 3).map(tagLabel))}.`;
  }
  app.querySelector('[data-summary]').textContent = profile === undefined
    ? 'Loading your profile…'
    : profile ? line : 'Finish your profile and Waypoint will find your matches.';
}

function drawStats() {
  app.querySelector('[data-stats]').replaceChildren(...Object.entries(VIEWS).map(([v, { label, pick }]) =>
    h('li', { class: 'stat' }, h('button', {
      type: 'button', class: 'stat-button', 'data-view': v, 'aria-pressed': String(view === v),
      disabled: !profile,
    }, h('strong', { text: String(matches.filter(pick).length) }), h('span', { text: label })))));
  const badge = document.querySelector('[data-tracker-count]');
  badge.textContent = String(mine.length);
  badge.hidden = !mine.length;
}

function drawTabs() {
  document.querySelectorAll('[data-tab]').forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  app.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
  // The numbers filter the matches, so they belong to the Matches tab only.
  app.querySelector('[data-stats]').hidden = tab !== 'matches';
  // A tab's title at the very top of the page (only Calendar has one)
  app.querySelectorAll('[data-tab-title]').forEach((t) => { t.hidden = t.dataset.tabTitle !== tab; });
  // The greeting is for Matches and Tracker; Calendar starts with its own title.
  app.querySelector('.app-top').hidden = tab === 'calendar';
}

function saveButton(m) {
  const isSaved = saved.has(m.id);
  return h('button', {
    type: 'button', class: `button button-small ${isSaved ? 'button-saved' : 'button-quiet'}`,
    'data-save': m.id, 'aria-pressed': String(isSaved),
    text: isSaved ? 'Saved' : 'Save',
  });
}

function daysLeft(m) {
  return h('span', { class: `due${m.dueIn < 30 ? ' is-soon' : ''}` },
    h('time', { dateTime: m.due.toISOString().slice(0, 10), text: fmt(m.due, { month: 'short', day: 'numeric' }) }),
    h('small', { text: `${m.dueIn} days` }));
}

function drawMatches() {
  const filters = app.querySelector('[data-filters]');
  const inView = matches.filter(VIEWS[view].pick);
  const counts = Object.fromEntries(Object.keys(TYPES).map((t) => [t, inView.filter((m) => m.type === t).length]));
  // No "All" tab: one kind is always picked. It starts on the kind of the student's best match.
  if (!(filter in TYPES)) filter = matches[0]?.type || Object.keys(TYPES)[0];
  filters.replaceChildren(
    ...Object.entries(TYPES).map(([t, { plural: name }]) => h('button', {
      type: 'button', class: 'filter', 'data-filter': t, 'aria-pressed': String(filter === t),
    }, sym(t), `${name} ${counts[t]}`)),
  );

  const list = app.querySelector('[data-match-list]');
  const note = app.querySelector('[data-match-note]');
  app.querySelector('[data-match-status]').textContent = matchStatus;
  if (!profile) {
    note.textContent = '';
    list.replaceChildren(profile === undefined ? h('li', { class: 'empty', text: 'Finding your matches…' }) : h('li', { class: 'empty' },
      h('p', { text: 'Waypoint needs your grade and interests to find matches.' }),
      h('button', { type: 'button', class: 'button button-primary', 'data-open': 'edit', text: 'Finish my profile' })));
    return;
  }
  const shown = inView.filter((m) => m.type === filter);
  note.textContent = [
    VIEW_NOTES[view],
    profile.state !== 'TX'
      ? "Waypoint only has Texas opportunities so far, so these may not be open to you yet."
      : 'Sorted by how well each one fits you. A yellow ring means the deadline is less than 30 days away.',
  ].filter(Boolean).join(' ');
  if (!shown.length) {
    list.replaceChildren(h('li', { class: 'empty', text: VIEWS[view].empty(TYPES[filter].noun) }));
    return;
  }
  list.replaceChildren(...shown.map((m) => h('li', { class: `match${m.dueIn < 30 ? ' is-soon' : ''}` },
    h('div', { class: 'match-mark' }, sym(m.type)),
    h('div', { class: 'match-main' },
      h('h3', { class: 'match-title' }, m.title, m.draft && h('span', { class: 'draft-tag', text: 'Draft' })),
      subLine([TYPES[m.type].label, m.value, m.org]),
      h('p', { class: 'match-why', text: m.reason }),
      h('details', { class: 'match-details' },
        h('summary', { text: 'Why you match and what to do' }),
        h('ul', { class: 'checks' }, m.checks.map((c) => h('li', { class: `check ${c.met ? 'is-met' : 'is-unknown'}` },
          h('span', { class: 'check-icon', 'aria-hidden': 'true' }),
          h('div', {}, h('strong', { text: c.rule }), h('span', { text: c.why }))))),
        h('p', { class: 'list-title', text: 'Steps to apply' }),
        h('ol', { class: 'step-list' }, m.steps.map((s) => h('li', { text: s }))))),
    h('div', { class: 'match-side' }, daysLeft(m), saveButton(m),
      saved.has(m.id) && h('button', {
        type: 'button', class: 'link link-small', 'data-accept': m.id,
        'aria-label': `I got in: move ${m.title} to my Tracker`, text: 'I got in',
      })))));
}

// ---------- Tracker: what the student is already in ----------
function mineStatus(e) {
  const now = today();
  if (e.finished || (e.end && e.end < now)) return 'finished';
  if (e.start && e.start > now) return 'upcoming';
  return 'now';
}
const daysBetween = (a, b) => Math.round((b - a) / 86400000);

function dateLine(e, status) {
  const opts = { month: 'short', day: 'numeric', year: 'numeric' };
  let range = '';
  if (e.start && e.end) range = `${fmt(e.start, { month: 'short', day: 'numeric' })} to ${fmt(e.end, opts)}`;
  else if (e.start) range = `From ${fmt(e.start, opts)}`;
  else if (e.end) range = `Until ${fmt(e.end, opts)}`;
  const now = today();
  let when = '';
  if (status === 'upcoming') when = `starts in ${plural(daysBetween(now, e.start), 'day')}`;
  else if (status === 'now' && e.end) when = sameDay(now, e.end) ? 'ends today' : `${plural(daysBetween(now, e.end), 'day')} left`;
  else if (status === 'finished' && !e.end && !e.start) when = 'finished';
  return [range || 'No dates yet', when].filter(Boolean).join(', ');
}

function drawTracker() {
  const panel = app.querySelector('[data-panel="tracker"]');
  const hours = mine.reduce((n, e) => n + e.hours, 0);
  const active = mine.filter((e) => mineStatus(e) !== 'finished').length;
  panel.querySelector('[data-mine-note]').textContent = mine.length
    ? [plural(active, 'opportunity', 'opportunities') + ' active', hours && `${plural(hours, 'hour')} logged`].filter(Boolean).join(', ')
    : 'Opportunities you got accepted to or are already doing. Keep their dates, hours and to-dos in one place.';
  panel.querySelector('[data-mine-add]').hidden = editing !== null;
  drawMineForm(panel);

  const groups = panel.querySelector('[data-mine-groups]');
  if (!mine.length) {
    groups.replaceChildren(h('div', { class: 'empty' },
      h('p', { text: 'Nothing here yet. Add something you got into with "Add an opportunity". On a saved match, you can also press "I got in".' })));
    return;
  }
  groups.replaceChildren(...GROUPS.map((g) => {
    const items = mine.filter((e) => mineStatus(e) === g.status);
    if (!items.length) return null;
    return h('section', { class: 'mine-group', 'aria-label': g.title },
      h('h3', { class: 'mine-group-title' }, g.title, h('span', { class: 'count', text: String(items.length) })),
      h('ul', { class: 'mine-list' }, items.map((e) => mineCard(e, g.status))));
  }).filter(Boolean));
}

function mineCard(e, status) {
  const card = h('li', { class: `mine-card is-${status}`, 'data-mine-card': e.id },
    h('div', { class: 'mine-card-head' }, h('div', { class: 'match-mark' }, sym(e.type)),
      h('div', {},
        h('p', { class: 'mine-title', text: e.title }),
        subLine([TYPES[e.type].label, e.org]))),
    h('p', { class: 'mine-dates', text: dateLine(e, status) }));

  if (status === 'now' && e.start && e.end && e.end > e.start) {
    const total = daysBetween(e.start, e.end);
    const gone = Math.min(total, Math.max(0, daysBetween(e.start, today())));
    card.append(h('div', { class: 'progress', role: 'progressbar', 'aria-label': `${e.title}: how far through`, 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(gone) },
      h('span', { style: `width: ${Math.round((gone / total) * 100)}%` })));
  }

  if (HOURS_KINDS.includes(e.type) || e.goal) {
    card.append(h('div', { class: 'mine-hours' },
      h('p', {}, h('strong', { 'data-hours-count': e.id, text: plural(e.hours, 'hour') }), e.goal ? ` of ${e.goal} logged` : ' logged'),
      h('div', { class: 'mine-hours-buttons' },
        h('button', { type: 'button', class: 'icon-button icon-button-small', 'data-hours': `${e.id}:-1`, 'aria-label': `Take an hour off ${e.title}`, disabled: e.hours === 0, text: '−' }),
        h('button', { type: 'button', class: 'icon-button icon-button-small', 'data-hours': `${e.id}:1`, 'aria-label': `Log an hour for ${e.title}`, text: '+' }))));
    if (e.goal) {
      card.append(h('div', { class: 'progress', role: 'progressbar', 'aria-label': `${e.title}: hours toward goal`, 'aria-valuemin': '0', 'aria-valuemax': String(e.goal), 'aria-valuenow': String(Math.min(e.hours, e.goal)) },
        h('span', { style: `width: ${Math.min(100, Math.round((e.hours / e.goal) * 100))}%` })));
    }
  }

  card.append(...[
    h('p', { class: 'list-title', text: 'To-dos' }),
    e.todos.length ? h('ul', { class: 'step-checks mine-todos' }, e.todos.map((t, i) => h('li', {},
      h('label', {}, h('input', { type: 'checkbox', 'data-todo': `${e.id}:${i}`, checked: t.done }), h('span', { text: t.text })),
      h('button', { type: 'button', class: 'todo-delete', 'data-todo-delete': `${e.id}:${i}`, 'aria-label': `Delete to-do: ${t.text}`, text: '×' }))))
      : null,
    h('form', { class: 'todo-add', 'data-todo-form': e.id },
      h('input', { type: 'text', name: 'todo', maxLength: 120, autocomplete: 'off', placeholder: 'Add a to-do', 'aria-label': `Add a to-do for ${e.title}` }),
      h('button', { type: 'submit', class: 'button button-quiet button-small', text: 'Add' })),
  ].filter(Boolean));

  const actions = h('div', { class: 'mine-actions' });
  if (confirmRemove === e.id) {
    actions.append(
      h('p', { class: 'mine-confirm', text: `Remove ${e.title}?` }),
      h('button', { type: 'button', class: 'button button-danger button-small', 'data-remove-yes': e.id, text: 'Yes, remove' }),
      h('button', { type: 'button', class: 'link link-small', 'data-remove-no': e.id, text: 'Keep it' }));
  } else {
    actions.append(
      h('button', { type: 'button', class: 'link link-small', 'data-edit': e.id, text: 'Edit' }),
      h('button', { type: 'button', class: 'link link-small', 'data-finish': e.id, text: status === 'finished' && e.finished ? 'Not finished' : 'Mark finished', hidden: status === 'finished' && !e.finished }),
      h('button', { type: 'button', class: 'link link-small link-danger', 'data-remove': e.id, text: 'Remove' }));
  }
  card.append(actions);
  return card;
}

const toDate = (v) => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
const toValue = (d) => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '';

// The add / edit form sits at the top of the Tracker (no pop-up, no other tab).
function drawMineForm(panel) {
  const form = panel.querySelector('[data-mine-form]');
  form.hidden = editing === null;
  if (form.hidden) { delete form.dataset.for; return; }
  if (form.dataset.for === editing) return; // already filled for this entry: keep what was typed
  form.dataset.for = editing;
  const kind = form.elements.type;
  if (!kind.options.length) kind.append(...Object.entries(TYPES).map(([t, { label }]) => h('option', { value: t, text: label })));
  const e = mine.find((x) => x.id === editing);
  form.querySelector('[data-mine-form-title]').textContent = e ? `Edit ${e.title}` : 'Add an opportunity';
  form.querySelector('[data-mine-submit]').textContent = e ? 'Save changes' : 'Add to Tracker';
  form.elements.title.value = e?.title || '';
  kind.value = e?.type || filter || 'scholarship';
  form.elements.org.value = e?.org || '';
  form.elements.start.value = toValue(e?.start);
  form.elements.end.value = toValue(e?.end);
  form.elements.goal.value = e?.goal || '';
  form.querySelector('[data-mine-error]').hidden = true;
}

function saveMineForm(form) {
  const err = form.querySelector('[data-mine-error]');
  const title = form.elements.title.value.trim();
  const start = toDate(form.elements.start.value);
  const end = toDate(form.elements.end.value);
  const goal = Number(form.elements.goal.value) || null;
  const problem = !title ? 'Give it a name.'
    : start && end && end < start ? 'The end date is before the start date.'
    : goal !== null && (!Number.isInteger(goal) || goal < 1 || goal > 2000) ? 'The hours goal should be a whole number from 1 to 2000.'
    : '';
  if (problem) {
    err.textContent = problem;
    err.hidden = false;
    return null;
  }
  const fields = { title, type: form.elements.type.value in TYPES ? form.elements.type.value : 'scholarship', org: form.elements.org.value.trim(), start, end, goal };
  let e = mine.find((x) => x.id === editing);
  if (e) Object.assign(e, fields);
  else {
    e = { id: `mine-${++mineSeq}`, matchId: null, hours: 0, todos: [], finished: false, ...fields };
    mine.push(e);
  }
  editing = null;
  return e;
}

function drawCalendar() {
  app.querySelector('[data-month-name]').textContent = fmt(month, { month: 'long', year: 'numeric' });
  const grid = app.querySelector('[data-month-grid]');
  const now = today();
  const cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => h('span', { class: 'cal-dow', 'aria-hidden': 'true', text: d }));
  for (let i = 0; i < month.getDay(); i++) cells.push(h('span'));
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const inMonth = matches.filter((m) => m.due.getFullYear() === month.getFullYear() && m.due.getMonth() === month.getMonth());
  for (let d = 1; d <= days; d++) {
    const date = new Date(month.getFullYear(), month.getMonth(), d);
    const due = inMonth.filter((m) => sameDay(m.due, date));
    const mine = due.some((m) => saved.has(m.id));
    const label = due.length ? `${fmt(date, { month: 'long', day: 'numeric' })}: ${due.map((m) => m.title).join(', ')} due` : undefined;
    cells.push(h('span', {
      class: ['cal-day', sameDay(date, now) && 'is-today', due.length && (mine ? 'has-saved' : 'has-due')].filter(Boolean).join(' '),
      'aria-label': label, text: String(d),
    }));
  }
  grid.replaceChildren(...cells);

  const list = app.querySelector('[data-due-list]');
  list.replaceChildren(...(inMonth.length ? inMonth.map((m) => h('li', { class: saved.has(m.id) ? 'is-saved' : '' },
    sym(m.type),
    h('div', {}, h('strong', { text: m.title }),
      h('span', { text: `${fmt(m.due, { weekday: 'short', month: 'short', day: 'numeric' })}${saved.has(m.id) ? ', saved' : ''}` }))))
    : [h('li', { class: 'board-empty', text: 'No deadlines from your matches this month.' })]));
}

// ---------- Actions ----------
function toggleSave(id) {
  if (saved.has(id)) saved.delete(id);
  else saved.set(id, { status: 'saved', done: new Set() });
  render();
}

const findMine = (id) => mine.find((x) => x.id === id);
const focusCard = (id, sel) => (app.querySelector(`[data-mine-card="${id}"] ${sel}`) || app.querySelector(`[data-mine-card="${id}"]`))?.focus();

app.addEventListener('click', (e) => {
  const t = e.target.closest('[data-save], [data-accept], [data-filter], [data-view], [data-month], [data-mine-add], [data-mine-cancel], [data-edit], [data-finish], [data-remove], [data-remove-yes], [data-remove-no], [data-hours], [data-todo-delete]');
  if (!t) return;
  const d = t.dataset;
  if (d.save) {
    toggleSave(d.save);
    // Keep the keyboard where it was after the list is redrawn
    app.querySelector(`[data-save="${d.save}"]`)?.focus();
  } else if (d.accept) {
    // "I got in": the match moves to the Tracker. You stay on Matches.
    const m = matches.find((x) => x.id === d.accept);
    if (!m) return;
    saved.delete(m.id);
    mine.push({ id: `mine-${++mineSeq}`, matchId: m.id, title: m.title, type: m.type, org: m.org, start: null, end: null, goal: null, hours: 0, todos: [], finished: false });
    refreshMatches();
    matchStatus = `Nice! ${m.title} is now in your Tracker.`;
    render();
    app.querySelector(`[data-filter="${filter}"]`)?.focus();
  } else if (d.filter) {
    filter = d.filter;
    matchStatus = '';
    render();
    app.querySelector(`[data-filter="${filter}"]`)?.focus();
  } else if (d.view) {
    // Pressing the picked number again goes back to all matches.
    view = d.view === view ? 'all' : d.view;
    matchStatus = '';
    // Stay on the same kind tab if it has any; otherwise jump to the first kind that does.
    const inView = matches.filter(VIEWS[view].pick);
    if (!inView.some((m) => m.type === filter)) filter = Object.keys(TYPES).find((k) => inView.some((m) => m.type === k)) || filter;
    render();
    app.querySelector(`.stat-button[data-view="${d.view}"]`)?.focus();
  } else if (d.month) {
    month = new Date(month.getFullYear(), month.getMonth() + Number(d.month), 1);
    drawCalendar();
  } else if (t.hasAttribute('data-mine-add') || d.edit) {
    editing = d.edit || 'new';
    confirmRemove = null;
    drawTracker();
    app.querySelector('[data-mine-form]').elements.title.focus();
  } else if (t.hasAttribute('data-mine-cancel')) {
    const back = editing;
    editing = null;
    drawTracker();
    (back !== 'new' && back ? app.querySelector(`[data-edit="${back}"]`) : app.querySelector('[data-mine-add]'))?.focus();
  } else if (d.finish) {
    const m = findMine(d.finish);
    m.finished = !m.finished;
    render();
    focusCard(m.id, '[data-finish]');
  } else if (d.remove) {
    confirmRemove = d.remove;
    drawTracker();
    app.querySelector(`[data-remove-no="${d.remove}"]`)?.focus();
  } else if (d.removeNo) {
    confirmRemove = null;
    drawTracker();
    app.querySelector(`[data-remove="${d.removeNo}"]`)?.focus();
  } else if (d.removeYes) {
    mine = mine.filter((x) => x.id !== d.removeYes);
    if (editing === d.removeYes) editing = null;
    confirmRemove = null;
    refreshMatches(); // a removed match shows up in Matches again
    render();
    app.querySelector('[data-mine-add]')?.focus();
  } else if (d.hours) {
    const [id, step] = d.hours.split(':');
    const m = findMine(id);
    m.hours = Math.max(0, m.hours + Number(step));
    render();
    // Keep focus on the same button; if "−" just got disabled, move to "+"
    const again = app.querySelector(`[data-hours="${d.hours}"]`);
    (again && !again.disabled ? again : app.querySelector(`[data-hours="${id}:1"]`))?.focus();
  } else if (d.todoDelete) {
    const [id, i] = d.todoDelete.split(':');
    findMine(id).todos.splice(Number(i), 1);
    drawTracker();
    focusCard(id, 'input[name="todo"]');
  }
});

app.addEventListener('submit', (e) => {
  const form = e.target;
  if (form.matches('[data-mine-form]')) {
    e.preventDefault();
    const entry = saveMineForm(form);
    if (!entry) { form.elements.title.focus(); return; }
    confirmRemove = null;
    render();
    focusCard(entry.id, '[data-edit]');
  } else if (form.matches('[data-todo-form]')) {
    e.preventDefault();
    const text = form.elements.todo.value.trim();
    if (!text) return;
    const id = form.dataset.todoForm;
    findMine(id).todos.push({ text, done: false });
    drawTracker();
    focusCard(id, 'input[name="todo"]');
  }
});

app.addEventListener('change', (e) => {
  const box = e.target.closest('[data-todo]');
  if (!box) return;
  const [id, i] = box.dataset.todo.split(':');
  findMine(id).todos[Number(i)].done = box.checked;
  drawTracker();
  app.querySelector(`[data-todo="${box.dataset.todo}"]`)?.focus();
});

document.querySelector('.site-nav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  tab = b.dataset.tab;
  render();
  window.scrollTo({ top: 0 });
});

document.addEventListener('waypoint:account', (e) => {
  const { user, profile: p } = e.detail;
  if (!user) {
    // Signed out: forget everything, so the next person on this computer starts clean.
    signedIn = false;
    profile = undefined;
    allMatches = [];
    matches = [];
    saved = new Map();
    mine = [];
    editing = null;
    confirmRemove = null;
    matchStatus = '';
    tab = 'matches';
    filter = null;
    view = 'all';
    month = startOfMonth(new Date());
    app.dataset.state = 'signed-out';
    drawTabs();
    return;
  }
  signedIn = true;
  profile = p;
  allMatches = p ? findMatches(p) : [];
  refreshMatches();
  // Drop saves that no longer match (e.g. after a grade change)
  for (const id of saved.keys()) if (!matches.some((m) => m.id === id)) saved.delete(id);
  render();
});

// Signed in, but the profile has not loaded yet
profile = undefined;
new MutationObserver(() => {
  if (document.body.dataset.auth === 'signed-in' && !signedIn) { signedIn = true; render(); }
}).observe(document.body, { attributes: true, attributeFilter: ['data-auth'] });
