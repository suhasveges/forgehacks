// The signed-in app (main.app in index.html): matches, tracker and calendar.
// DRAFT: the opportunities below are made-up samples, and saves live only in this page
// (they are gone after a reload). Later, the list will come from the hand-checked Texas data
// and saves will go through tracker.js (Firestore), which already uses the same ids.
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
  scholarship: { label: 'Scholarship', plural: 'Scholarships' },
  competition: { label: 'Competition', plural: 'Competitions' },
  internship: { label: 'Internship', plural: 'Internships' },
  community: { label: 'Volunteering', plural: 'Volunteering' }, // id kept: see the samples above
};
const TAG_LABELS = { ai: 'AI', 'community-service': 'community service' };
const tagLabel = (t) => TAG_LABELS[t] || t.replace(/-/g, ' ');
// The 4 numbers above the matches are also buttons: each shows only the matches it counts,
// still split into the kind tabs (Scholarships, Competitions, ...).
const VIEWS = {
  all: { label: 'matches for you', pick: () => true, empty: 'No matches of this kind yet. Try another tab.' },
  soon: { label: 'due in the next 30 days', pick: (m) => m.dueIn < 30, empty: 'Nothing of this kind is due in the next 30 days.' },
  saved: { label: 'saved', pick: (m) => saved.has(m.id), empty: 'You have not saved any of this kind yet.' },
  applying: { label: 'applying now', pick: (m) => saved.get(m.id)?.status === 'in-progress', empty: 'You are not applying to any of this kind yet. Start one from the Tracker.' },
};
const VIEW_NOTES = {
  soon: 'Only the ones due in the next 30 days.',
  saved: 'Only the ones you saved.',
  applying: 'Only the ones you are applying to now.',
};

const COLUMNS = [
  { status: 'saved', title: 'Saved', empty: 'Save a match and it shows up here.' },
  { status: 'in-progress', title: 'Applying', empty: 'Start an application to track its steps.' },
  { status: 'submitted', title: 'Submitted', empty: 'Nothing sent yet.' },
];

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

let matches = [];

// ---------- Drawing ----------
function render() {
  if (!signedIn) return;
  const loading = profile === undefined;
  app.dataset.state = loading ? 'loading' : profile ? 'ready' : 'no-profile';
  drawTop();
  drawStats();
  drawTabs();
  drawMatches();
  drawBoard();
  drawCalendar();
}

function greeting() {
  const hr = new Date().getHours();
  return hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
}

function drawTop() {
  const first = profile?.displayName?.split(' ')[0];
  app.querySelector('#app-greeting').textContent = first ? `${greeting()}, ${first}` : greeting();
  const bits = [];
  if (profile) {
    const grade = gradeForGradYear(Number(profile.gradYear));
    if (grade) bits.push(`${grade}th grade`);
    if (profile.county) bits.push(`${profile.county} County`);
    bits.push(profile.state === 'TX' ? 'Texas' : profile.state);
    if (profile.interests?.length) bits.push(`into ${listWords(profile.interests.slice(0, 3).map(tagLabel))}`);
  }
  app.querySelector('[data-summary]').textContent = profile === undefined
    ? 'Loading your profile…'
    : profile ? bits.join(' · ') : 'Finish your profile and Waypoint will find your matches.';
}

function drawStats() {
  app.querySelector('[data-stats]').replaceChildren(...Object.entries(VIEWS).map(([v, { label, pick }]) =>
    h('li', { class: 'stat' }, h('button', {
      type: 'button', class: 'stat-button', 'data-view': v, 'aria-pressed': String(view === v),
      disabled: !profile,
    }, h('strong', { text: String(matches.filter(pick).length) }), h('span', { text: label })))));
  const badge = document.querySelector('[data-saved-count]');
  badge.textContent = String(saved.size);
  badge.hidden = !saved.size;
}

function drawTabs() {
  document.querySelectorAll('[data-tab]').forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  app.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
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
    list.replaceChildren(h('li', { class: 'empty' },
      h('p', { text: VIEWS[view].empty }),
      view !== 'all' && h('button', { type: 'button', class: 'button button-quiet button-small', 'data-view': 'all', text: 'Show all matches' })));
    return;
  }
  list.replaceChildren(...shown.map((m) => h('li', { class: `match${m.dueIn < 30 ? ' is-soon' : ''}` },
    h('div', { class: 'match-mark' }, sym(m.type)),
    h('div', { class: 'match-main' },
      h('h3', { class: 'match-title' }, m.title, m.draft && h('span', { class: 'draft-tag', text: 'Draft' })),
      h('p', { class: 'match-sub', text: `${TYPES[m.type].label} · ${m.value} · ${m.org}` }),
      h('p', { class: 'match-why', text: m.reason }),
      h('details', { class: 'match-details' },
        h('summary', { text: 'Why you match and what to do' }),
        h('ul', { class: 'checks' }, m.checks.map((c) => h('li', { class: `check ${c.met ? 'is-met' : 'is-unknown'}` },
          h('span', { class: 'check-icon', 'aria-hidden': 'true' }),
          h('div', {}, h('strong', { text: c.rule }), h('span', { text: c.why }))))),
        h('p', { class: 'list-title', text: 'Steps to apply' }),
        h('ol', { class: 'step-list' }, m.steps.map((s) => h('li', { text: s }))))),
    h('div', { class: 'match-side' }, daysLeft(m), saveButton(m)))));
}

function drawBoard() {
  const board = app.querySelector('[data-board]');
  board.replaceChildren(...COLUMNS.map((col) => {
    const items = matches.filter((m) => saved.get(m.id)?.status === col.status);
    return h('section', { class: 'board-col', 'aria-label': col.title },
      h('h3', { class: 'board-title' }, col.title, h('span', { class: 'count', text: String(items.length) })),
      items.length
        ? h('ul', { class: 'board-list' }, items.map((m) => boardCard(m, saved.get(m.id))))
        : h('p', { class: 'board-empty', text: col.empty }));
  }));
}

function boardCard(m, s) {
  const done = s.done.size;
  const card = h('li', { class: 'board-card' },
    h('div', { class: 'board-card-head' }, sym(m.type),
      h('div', {}, h('p', { class: 'board-card-title', text: m.title }), daysLeft(m))));
  if (s.status === 'in-progress') {
    card.append(
      h('div', { class: 'progress', role: 'progressbar', 'aria-label': `${m.title} steps done`, 'aria-valuemin': '0', 'aria-valuemax': String(m.steps.length), 'aria-valuenow': String(done) },
        h('span', { style: `width: ${Math.round((done / m.steps.length) * 100)}%` })),
      h('ul', { class: 'step-checks' }, m.steps.map((step, i) => h('li', {},
        h('label', {}, h('input', { type: 'checkbox', 'data-step': `${m.id}:${i}`, checked: s.done.has(i) }), step)))),
    );
  }
  const actions = h('div', { class: 'board-actions' });
  if (s.status === 'saved') actions.append(h('button', { type: 'button', class: 'button button-primary button-small', 'data-move': `${m.id}:in-progress`, text: 'Start applying' }));
  if (s.status === 'in-progress') actions.append(h('button', { type: 'button', class: 'button button-primary button-small', 'data-move': `${m.id}:submitted`, text: done === m.steps.length ? 'Mark as sent' : `Mark as sent (${done}/${m.steps.length} steps)` }));
  if (s.status === 'submitted') actions.append(h('p', { class: 'sent', text: 'Sent. Good luck!' }), h('button', { type: 'button', class: 'link link-small', 'data-move': `${m.id}:in-progress`, text: 'Undo' }));
  if (s.status !== 'submitted') actions.append(h('button', { type: 'button', class: 'link link-small', 'data-save': m.id, text: 'Remove' }));
  card.append(actions);
  return card;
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
      h('span', { text: `${fmt(m.due, { weekday: 'short', month: 'short', day: 'numeric' })}${saved.has(m.id) ? ' · saved' : ''}` }))))
    : [h('li', { class: 'board-empty', text: 'No deadlines from your matches this month.' })]));
}

// ---------- Actions ----------
function toggleSave(id) {
  if (saved.has(id)) saved.delete(id);
  else saved.set(id, { status: 'saved', done: new Set() });
  render();
}

app.addEventListener('click', (e) => {
  const t = e.target.closest('[data-save], [data-move], [data-filter], [data-view], [data-month]');
  if (!t) return;
  if (t.dataset.save) {
    toggleSave(t.dataset.save);
    // Keep the keyboard where it was after the list is redrawn
    app.querySelector(`[data-save="${t.dataset.save}"]`)?.focus();
  } else if (t.dataset.move) {
    const [id, status] = t.dataset.move.split(':');
    saved.get(id).status = status;
    render();
  } else if (t.dataset.filter) {
    filter = t.dataset.filter;
    render();
    app.querySelector(`[data-filter="${filter}"]`)?.focus();
  } else if (t.dataset.view) {
    // Pressing the picked number again goes back to all matches.
    const fromStat = t.classList.contains('stat-button');
    view = fromStat && t.dataset.view === view ? 'all' : t.dataset.view;
    tab = 'matches';
    // Stay on the same kind tab if it has any; otherwise jump to the first kind that does.
    const inView = matches.filter(VIEWS[view].pick);
    if (!inView.some((m) => m.type === filter)) filter = Object.keys(TYPES).find((k) => inView.some((m) => m.type === k)) || filter;
    render();
    app.querySelector(fromStat ? `.stat-button[data-view="${t.dataset.view}"]` : `[data-filter="${filter}"]`)?.focus();
  } else if (t.dataset.month) {
    month = new Date(month.getFullYear(), month.getMonth() + Number(t.dataset.month), 1);
    drawCalendar();
  }
});

app.addEventListener('change', (e) => {
  const box = e.target.closest('[data-step]');
  if (!box) return;
  const [id, i] = box.dataset.step.split(':');
  const s = saved.get(id);
  if (box.checked) s.done.add(Number(i)); else s.done.delete(Number(i));
  render();
  app.querySelector(`[data-step="${box.dataset.step}"]`)?.focus();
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
    matches = [];
    saved = new Map();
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
  matches = p ? findMatches(p) : [];
  // Drop saves that no longer match (e.g. after a grade change)
  for (const id of saved.keys()) if (!matches.some((m) => m.id === id)) saved.delete(id);
  render();
});

// Signed in, but the profile has not loaded yet
profile = undefined;
new MutationObserver(() => {
  if (document.body.dataset.auth === 'signed-in' && !signedIn) { signedIn = true; render(); }
}).observe(document.body, { attributes: true, attributeFilter: ['data-auth'] });
