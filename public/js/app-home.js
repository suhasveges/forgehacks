// The signed-in app (main.app in index.html): matches, tracker and calendar.
// Matches: what Waypoint found for the student; they can save one, and press "I got in"
// on a saved one to move it to the Tracker. Tracker: the opportunities the student is
// already in (accepted to, or doing now), with dates, hours and to-dos. No button inside
// a tab switches to another tab; only the Matches / Tracker / Calendar tabs at the top do.
// The opportunities are real, hand-checked listings (js/opportunities-data.js) for every state
// and DC; js/matching.js decides which ones fit. Saves and Tracker entries are kept in the
// student's account (js/tracker.js, Firestore): loaded once at sign-in, then each change is
// shown at once and written straight away. If a write fails, the page reloads what is saved.
//
// Thumbs up / down: below Save on each match. A thumbs down asks why (optional) and hides the match;
// js/personalize.js learns from the thumbs, the "why"s and the saves once per sign-in, so the next
// visit hides matches like those turned down. (The order is random until the student picks a sort.)
// The feedback is never shown.
//
// Sort by > Closest to my goals: Waypoint's on-device AI (js/goals-ai.js, js/goals-match.js) orders
// the matches by how close they are to the goals sentence in the student's profile, combined with
// keyword search. It runs in the browser; the goals sentence is not sent to any AI service.
//
// account-ui.js sends a 'waypoint:account' event with { user, profile } after sign-in,
// after each profile save, and after sign-out. Student text is written with textContent only.
import { findMatches, tagLabel } from './matching.js';
import { reportLink } from './listing-links.js';
import { openOverview } from './overview.js';
import { OPPORTUNITIES } from './opportunities-data.js';
import { learn, rank } from './personalize.js';
import { SORTS, sortChoices, skillChoices, randomOrder, applyChoices } from './sort-matches.js';
import { goalScores } from './goals-ai.js';
import { findWithinReach, groupWithinReach, reachLine } from './within-reach.js';
import { keywordIndex, keywordScores, combineScores, goalTopics } from './goals-match.js';
import {
  saveOpportunity, unsaveOpportunity, listSaved, listMine, addMine, newMineId, updateMine, removeMine,
  listFeedback, setFeedback, clearFeedback, MAX_REASON_LENGTH,
} from './tracker.js';

const TYPES = {
  scholarship: { label: 'Scholarship', plural: 'Scholarships', noun: 'scholarships' },
  competition: { label: 'Competition', plural: 'Competitions', noun: 'competitions' },
  internship: { label: 'Internship', plural: 'Internships', noun: 'internships' },
  community: { label: 'Volunteering', plural: 'Volunteering', noun: 'volunteering opportunities' }, // id 'community' is what profiles and firestore.rules store
};
// How a listing runs (its "format" in opportunities-data.js): for scholarships, how you apply;
// for everything else, where you take part. Shown in bold on every card.
// How hard a listing is to get into ("difficulty" in opportunities-data.js; volunteering has none).
// Shown under the name on each match as a 1-3 step meter and its words.
const DIFFICULTY = {
  beginner: { label: 'Beginner friendly', steps: 1 },
  intermediate: { label: 'Intermediate', steps: 2 },
  competitive: { label: 'Competitive', steps: 3 },
};
const FORMATS = { online: 'Online', 'in-person': 'In person', both: 'Online and in person', mail: 'By mail' };
// The 3 numbers above the matches are also buttons: each shows only the matches it counts,
// still split into the kind tabs (Scholarships, Competitions, ...). They show on Matches only.
const VIEWS = {
  all: { label: 'matches for you', pick: () => true, empty: (n) => `No ${n} match you yet. Try another tab.` },
  soon: { label: 'due in the next 30 days', pick: (m) => m.dueIn !== null && m.dueIn < 30, empty: (n) => `No ${n} are due in the next 30 days.` },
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
let keptLoad = 0; // only the newest load of saves and Tracker entries counts
// Have the saves, Tracker entries and thumbs loaded for this sign-in? Until then no matches are shown:
// drawn earlier, the ones the student turned down (or moved to the Tracker) would flash, then vanish.
let keptReady = false;
// The sample student (js/demo.js): no account, so nothing is read from or written to the database.
let demo = false;
let demoIds = 0;
let editing = null; // null = form closed, 'new' = adding, or the id of the entry being edited
let confirmRemove = null; // id of the entry whose Remove is waiting for "Yes, remove"
let matchStatus = ''; // short note on Matches, e.g. after "I got in"
// Thumbs up / down: opportunityId -> { vote: 'up' | 'down', reason }. Same shape tracker.js stores.
let feedback = new Map();
let model = null; // what js/personalize.js learned at sign-in (null until saves and feedback load)
let askWhy = null; // id of the match whose "why" box is open after a thumbs down
let undoHide = null; // { id, title, wasSaved, text }: the match just hidden, while its note shows
// The Sort by and Skill menus, one pair for each kind tab: kind -> { sort, skill } (null = nothing chosen).
let choices = {};
let query = ''; // the search box above the matches (name, organization or summary)
// Closest to my goals: the goals sentence it was worked out for, and how far it got.
// status: 'loading' | 'ready' | 'failed'; ai: id -> { score, topics } once ready.
let goalsAI = { text: null, status: 'loading', progress: 0, ai: null };
let wordIndex = null; // keyword counts for the listings, made the first time they're needed
let reach = { profile: null, items: [] }; // "Within reach" for this profile, worked out once per profile
// Decides the "random" order of the matches. Read once, so Save, thumbs and tab switches never reshuffle them.
// (A test can set window.waypointSeed to get the same order every time.)
const SEED = window.waypointSeed ?? Math.random();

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
// A listing's name is a button that opens its overview (js/overview.js).
const titleButton = (id, text) => h('button', { type: 'button', class: 'title-button', 'data-overview': id, text });
const listing = (id) => allMatches.find((x) => x.id === id) || OPPORTUNITIES.find((x) => x.id === id);
function showOverview(id) {
  const o = listing(id);
  if (!o) return;
  openOverview(o, { kind: TYPES[o.type].label, format: FORMATS[o.format], how: o.type === 'scholarship' ? 'How you apply' : 'How it runs' });
}

function subLine(parts) {
  return h('p', { class: 'match-sub' }, parts.filter(Boolean).flatMap((t, i) => [
    i > 0 && h('span', { class: 'visually-hidden', text: ', ' }),
    h('span', { class: 'part', text: t }),
  ]));
}

function difficultyLine(m) {
  const d = DIFFICULTY[m.difficulty];
  if (!d) return null;
  return h('p', { class: `match-difficulty is-${m.difficulty}` },
    h('span', { class: 'difficulty-meter', 'aria-hidden': 'true' }, [1, 2, 3].map((i) => h('span', { class: i <= d.steps ? 'is-on' : '' }))),
    h('span', { class: 'visually-hidden', text: 'Difficulty: ' }),
    h('span', { text: d.label }));
}

function today() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const parseCheck = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (d, opts) => d.toLocaleDateString('en-US', opts);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const listWords = (words) => words.length < 3 ? words.join(' or ') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`;

let allMatches = []; // everything this student qualifies for
let matches = []; // ...minus the ones already moved to the Tracker
// ...and without the ones turned down (ranking only hides them; the order shown is random until a sort is picked).
// Still loading the profile, or the saves and thumbs? Then no numbers are shown yet (a 0 would be wrong).
const waiting = () => profile === undefined || Boolean(profile && !keptReady);
function refreshMatches() {
  if (!keptReady) { matches = []; return; }
  const inTracker = new Set(mine.map((e) => e.matchId).filter(Boolean));
  matches = rank(allMatches, model).filter((m) => !inTracker.has(m.id) && feedback.get(m.id)?.vote !== 'down');
}

// ---------- Drawing ----------
function render() {
  if (!signedIn) return;
  app.dataset.state = waiting() ? 'loading' : profile ? 'ready' : 'no-profile';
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
}

function drawStats() {
  app.querySelector('[data-stats]').replaceChildren(...Object.entries(VIEWS).map(([v, { label, pick }]) =>
    h('li', { class: 'stat' }, h('button', {
      type: 'button', class: 'stat-button', 'data-view': v, 'aria-pressed': String(view === v),
      disabled: !profile || !keptReady,
    }, h('strong', { text: waiting() ? '\u00a0' : String(matches.filter(pick).length) }), h('span', { text: label })))));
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

// Thumbs up / down, below Save. Pressed thumbs up = they liked it; thumbs down opens the "why" box.
function voteButtons(m) {
  const vote = feedback.get(m.id)?.vote;
  const button = (dir, label) => h('button', {
    type: 'button', class: 'vote-button', 'data-vote': `${m.id}:${dir}`,
    'aria-pressed': String(dir === 'up' ? vote === 'up' : askWhy === m.id),
    'aria-label': `${label}: ${m.title}`, title: label,
  }, sym(`thumb-${dir}`));
  return h('div', { class: 'vote', role: 'group', 'aria-label': 'Is this a good match for you?' },
    button('up', 'Good match'), button('down', 'Not for me'));
}

// The box under a match after a thumbs down. Writing is optional.
function whyForm(m) {
  const id = `why-${m.id}`;
  return h('form', { class: 'why-form field', 'data-why-form': m.id },
    h('label', { htmlFor: id, text: "What didn't fit? What would you like to see instead?" }),
    h('span', { class: 'hint', id: `${id}-hint`, text: 'Optional. Only Waypoint reads this, to pick better matches for you. This match will be hidden.' }),
    h('textarea', { id, name: 'reason', rows: 3, maxLength: MAX_REASON_LENGTH, 'aria-describedby': `${id}-hint` }),
    h('div', { class: 'why-actions' },
      h('button', { type: 'submit', class: 'button button-small button-primary', text: 'Hide this match' }),
      h('button', { type: 'button', class: 'button button-small button-quiet', 'data-why-cancel': m.id, text: 'Cancel' })));
}

const isSoon = (m) => m.dueIn !== null && m.dueIn < 30;

// The deadline on a match. A date the official page gives in full shows as is; one Waypoint
// worked out from a yearly date without a year shows as "Around ..., to confirm".
function daysLeft(m) {
  if (!m.due) return h('span', { class: 'due' }, h('strong', { text: m.rolling ? 'Rolling' : 'No set date' }), h('small', { text: m.rolling ? 'apply any time' : 'see official page' }));
  return h('span', { class: `due${isSoon(m) ? ' is-soon' : ''}` },
    !m.dateSure && h('small', { text: 'Around' }),
    // From the day it opens to the deadline, when the official page gives the opening day.
    h('span', { class: 'due-dates' },
      m.opens && h('time', { dateTime: m.opens, text: fmt(parseCheck(m.opens), { month: 'short', day: 'numeric' }) }),
      m.opens && h('span', { 'aria-hidden': 'true', text: ' – ' }),
      m.opens && h('span', { class: 'visually-hidden', text: ' to ' }),
      h('time', { dateTime: m.deadline, text: fmt(m.due, { month: 'short', day: 'numeric' }) })),
    h('small', { text: m.dateSure ? plural(m.dueIn, 'day') : 'date to confirm' }));
}

// "Why you match and what to do" opens in its own window, like the overview.
const whyDialog = document.getElementById('why-dialog');
function showWhyMatch(id) {
  const m = matches.find((x) => x.id === id);
  if (!m) return;
  whyDialog.querySelector('#why-dialog-title').textContent = m.title;
  whyDialog.querySelector('[data-why-body]').replaceChildren(h('div', { class: 'match-details' },
    h('p', { class: 'list-title', text: 'Why you match' }),
    h('ul', { class: 'checks' }, m.checks.map((c) => h('li', { class: `check ${c.met ? 'is-met' : 'is-unknown'}` },
      h('span', { class: 'check-icon', 'aria-hidden': 'true' }),
      h('div', {}, h('strong', { text: c.rule }), h('span', { text: c.why }))))),
    m.requirements.length > 0 && h('p', { class: 'list-title', text: "Also needed (Waypoint can't check these)" }),
    m.requirements.length > 0 && h('ul', { class: 'req-list' }, m.requirements.map((r) => h('li', { text: r }))),
    h('p', { class: 'list-title', text: m.type === 'scholarship' ? 'How you apply' : 'How it runs' }),
    h('p', { class: 'match-format-note', text: m.formatNote }),
    h('p', { class: 'list-title', text: 'Steps to apply' }),
    h('ol', { class: 'step-list' }, m.steps.map((s) => h('li', { text: s.text }))),
    h('p', { class: 'list-title', text: 'Deadline, from the official page' }),
    h('blockquote', { class: 'match-quote', text: m.deadlineText }),
    // No website link (the overview window gives it); a line above Report a problem, as in the overview.
    h('p', { class: 'match-actions overview-report' },
      h('a', { class: 'link link-small', href: reportLink(m), text: 'Report a problem with this listing' }))));
  if (!whyDialog.open) whyDialog.showModal();
  whyDialog.scrollTop = 0;
}
whyDialog.addEventListener('click', (e) => {
  // The close button, or a click on the dark backdrop around the window
  if (e.target === whyDialog || e.target.closest('[data-why-close]')) whyDialog.close();
});

// The Sort by menu and the Skill menu (Volunteering has no Skill menu), on the left above the list.
function drawMatchTools(skills, picked) {
  const tools = app.querySelector('[data-match-tools]');
  const menu = (name, label, first, options) => h('div', { class: 'match-tool' },
    h('label', { htmlFor: `match-${name}`, text: label }),
    h('select', { id: `match-${name}`, [`data-${name}`]: '' },
      [['', first], ...options].map(([value, text]) => h('option', { value, text, selected: value === (picked[name] || '') }))));
  tools.replaceChildren(
    menu('sort', 'Sort by', 'Choose', sortChoices(filter).map((k) => [k, SORTS[k]])),
    ...(filter !== 'community' ? [menu('skill', 'Skill', 'Any skill', skills.map((k) => [k, tagLabel(k)]))] : []));
}

// ---------- Closest to my goals (Waypoint's on-device AI) ----------
const goalsLoadingText = () => `Waypoint's AI is reading your goal on this device…${goalsAI.progress ? ` ${Math.round(goalsAI.progress * 100)}%.` : ''} The first time, it downloads about 23 MB; after that it's quick.`;

// Starts working out the scores for this goals sentence (once per sentence), then redraws.
function startGoals(goals) {
  if (goalsAI.text === goals) return;
  goalsAI = { text: goals, status: 'loading', progress: 0, ai: null };
  goalScores(goals, (p) => {
    if (goalsAI.text !== goals) return;
    goalsAI.progress = p;
    const line = app.querySelector('[data-goals-progress]');
    if (line) line.textContent = goalsLoadingText();
  }).then((ai) => {
    if (goalsAI.text === goals) { goalsAI = { ...goalsAI, status: 'ready', ai }; render(); }
  }).catch(() => {
    if (goalsAI.text === goals) { goalsAI = { ...goalsAI, status: 'failed' }; render(); }
  });
}

// The line above the list while this sort is on: loading, the goal it's sorted by, or why it can't.
function drawGoalsStatus(on, goals) {
  const box = app.querySelector('[data-goals-status]');
  box.hidden = !on || !goals;
  if (box.hidden) { box.replaceChildren(); return; }
  if (goalsAI.status === 'loading') {
    box.replaceChildren(h('p', { 'data-goals-progress': '', text: goalsLoadingText() }));
  } else if (goalsAI.status === 'failed') {
    box.replaceChildren(
      h('p', { text: "Couldn't load Waypoint's on-device AI, so your matches are in the usual order. Everything else still works." }),
      h('button', { type: 'button', class: 'button button-small button-quiet', 'data-goals-retry': '', text: 'Try again' }));
  } else {
    box.replaceChildren(h('p', {}, 'Closest first to your goal: ', h('q', { text: goals })),
      h('p', { class: 'fine', text: "Waypoint's AI works this out on your device, so your goal isn't sent to any AI service. Who can apply is still decided by each listing's rules." }));
  }
}

// ---------- Within reach: one step away (js/within-reach.js) ----------
function withinReach() {
  if (reach.profile !== profile) reach = { profile, items: findWithinReach(profile, undefined, new Date(), new Set(allMatches.map((m) => m.id))) };
  return reach.items;
}

// Below the list: this kind's listings that open later (a higher grade or age) or need a little higher GPA.
function drawWithinReach(items) {
  const box = app.querySelector('[data-reach]');
  box.hidden = !items.length;
  if (!items.length) { box.replaceChildren(); return; }
  box.replaceChildren(
    h('h3', { id: 'reach-title', class: 'reach-title', text: `Within reach: ${plural(items.length, `more ${TYPES[filter].label.toLowerCase()}`, `more ${TYPES[filter].noun}`)}` }),
    h('p', { class: 'reach-note', text: "You can't apply to these yet, but you're one step away. Waypoint only counts what will change, like your grade, or what you can change, like your GPA; never where you live." }),
    ...groupWithinReach(items).flatMap((g) => [
      h('h4', { class: 'reach-group', text: g.title }),
      h('ul', { class: 'reach-list' }, g.items.map((m) => h('li', { 'data-reach-item': m.id },
        titleButton(m.id, m.title),
        // The group heading already says the grade; a GPA or age line adds the details.
        m.reach.kind !== 'grade' && h('span', { class: 'reach-why', text: reachLine(m.reach) }),
        m.value && h('span', { class: 'reach-value', text: m.value })))),
    ]));
}

// The search box: every word typed must be in the listing's name, organization or summary.
function fitsQuery(m) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = `${m.title} ${m.org} ${m.summary}`.toLowerCase();
  return words.every((w) => text.includes(w));
}

function drawMatches() {
  const filters = app.querySelector('[data-filters]');
  const inView = matches.filter(VIEWS[view].pick).filter(fitsQuery);
  const counts = Object.fromEntries(Object.keys(TYPES).map((t) => [t, inView.filter((m) => m.type === t).length]));
  // No "All" tab: one kind is always picked. It starts on the kind of the student's best match
  // (picked once the matches are in, so a still-empty list does not choose it).
  if (!(filter in TYPES) && keptReady) filter = matches[0]?.type || Object.keys(TYPES)[0];
  filters.replaceChildren(
    ...Object.entries(TYPES).map(([t, { plural: name }]) => h('button', {
      type: 'button', class: 'filter', 'data-filter': t, 'aria-pressed': String(filter === t),
    }, sym(t), waiting() ? name : `${name} ${counts[t]}`)),
  );

  const list = app.querySelector('[data-match-list]');
  const note = app.querySelector('[data-match-note]');
  app.querySelector('[data-reach]').hidden = true; // drawn again below once the matches are known
  // After hiding a match, its note offers Undo.
  app.querySelector('[data-match-status]').replaceChildren(matchStatus,
    ...(undoHide && undoHide.text === matchStatus ? [' ', h('button', { type: 'button', class: 'link link-small', 'data-undo-hide': undoHide.id, text: 'Undo' })] : []));
  app.querySelector('[data-match-bar]').hidden = !profile || !keptReady;
  if (!profile || !keptReady) {
    note.textContent = '';
    app.querySelector('[data-match-tools]').replaceChildren();
    list.replaceChildren(waiting() ? h('li', { class: 'empty', text: 'Finding your matches…' }) : h('li', { class: 'empty' },
      h('p', { text: 'Waypoint needs your grade and interests to find matches.' }),
      h('button', { type: 'button', class: 'button button-primary', 'data-open': 'edit', text: 'Finish my profile' })));
    return;
  }
  const ofKind = inView.filter((m) => m.type === filter);
  // A skill chosen earlier may not be in this view's list (e.g. in the Saved view): ignore it for this
  // draw, but keep it stored so it is back when the student returns to the other view.
  const skills = skillChoices(ofKind, profile.interests || []);
  choices[filter] ||= { sort: null, skill: null };
  const active = { sort: choices[filter].sort, skill: skills.includes(choices[filter].skill) ? choices[filter].skill : null };
  drawMatchTools(skills, active);
  // Closest to my goals: the AI's scores combined with keyword search, for this kind's matches.
  const goals = profile.goals?.trim() || '';
  const byGoals = active.sort === 'goals';
  let scores = null;
  if (byGoals && goals) {
    startGoals(goals);
    if (goalsAI.status === 'ready') {
      wordIndex ||= keywordIndex(OPPORTUNITIES);
      scores = combineScores(goalsAI.ai, keywordScores(goals, wordIndex), ofKind.map((m) => m.id));
    }
  }
  drawGoalsStatus(byGoals, goals);
  if (byGoals && !goals) {
    note.textContent = '';
    list.replaceChildren(h('li', { class: 'empty' },
      h('p', { text: "Add a sentence about your goals to your profile, and Waypoint's on-device AI will put the matches closest to it first." }),
      h('button', { type: 'button', class: 'button button-small button-primary', 'data-open': 'edit', text: 'Add my goals' })));
    return;
  }
  const shown = applyChoices(randomOrder(ofKind, SEED), active, scores);
  // Within reach shows under all of this kind's matches (not the Saved or Due soon views), searched like them.
  const later = view === 'all' ? withinReach().filter((m) => m.type === filter && fitsQuery(m) && (!active.skill || m.tags.includes(active.skill))) : [];
  drawWithinReach(later);
  note.textContent = [
    VIEW_NOTES[view],
    'A yellow ring means the deadline is less than 30 days away.',
  ].filter(Boolean).join(' ');
  if (!shown.length) {
    // Empty because of the menus: say so and offer to clear them. Otherwise the view's own message.
    const picked = active.sort || active.skill;
    if (query.trim() && !ofKind.length) {
      // Nothing of this kind fits the search: say which kinds do, and offer to clear it.
      const elsewhere = Object.keys(TYPES).filter((t) => counts[t]).map((t) => `${TYPES[t].plural} (${counts[t]})`);
      list.replaceChildren(h('li', { class: 'empty' },
        h('p', { text: `No ${TYPES[filter].noun} match "${query.trim()}".${elsewhere.length ? ` Try ${listWords(elsewhere)}.` : ''}` }),
        h('button', { type: 'button', class: 'button button-small button-quiet', 'data-clear-search': '', text: 'Clear search' })));
      return;
    }
    list.replaceChildren(ofKind.length && picked ? h('li', { class: 'empty' },
      h('p', { text: 'Nothing here with this sort and skill.' }),
      h('button', { type: 'button', class: 'button button-small button-quiet', 'data-clear-choices': '', text: 'Clear sort and skill' }))
      : h('li', { class: 'empty', text: VIEWS[view].empty(TYPES[filter].noun) }));
    return;
  }
  list.replaceChildren(...shown.map((m) => h('li', { class: `match${isSoon(m) ? ' is-soon' : ''}`, 'data-match-card': m.id },
    h('div', { class: 'match-mark' }, sym(m.type)),
    h('div', { class: 'match-main' },
      h('h3', { class: 'match-title' }, titleButton(m.id, m.title)),
      difficultyLine(m),
      // One sentence on what it is; why the student matches opens in its own window (showWhyMatch).
      h('p', { class: 'match-summary', text: m.summary }),
      // Sorted by goals: the listing's own topics that the AI found close to the goal.
      scores && goalTopics(m, scores).length > 0 && h('p', { class: 'match-goal' },
        h('span', { class: 'match-goal-label', text: 'Close to your goal: ' }), goalTopics(m, scores).join(' and ')),
      h('p', { class: 'match-format' }, h('span', { class: 'format-tag', text: FORMATS[m.format] })),
      h('p', { class: 'match-why-open' },
        h('button', { type: 'button', class: 'link link-small', 'data-why-match': m.id, 'aria-haspopup': 'dialog', text: 'Why you match and what to do' }))),
    h('div', { class: 'match-side' }, daysLeft(m), saveButton(m), voteButtons(m),
      saved.has(m.id) && h('button', {
        type: 'button', class: 'link link-small', 'data-accept': m.id,
        'aria-label': `I got in: move ${m.title} to my Tracker`, text: 'I got in',
      })),
    askWhy === m.id && whyForm(m))));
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
        h('p', { class: 'mine-title' }, e.matchId && listing(e.matchId) ? titleButton(e.matchId, e.title) : e.title),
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
    : [start, end].some((d) => d && (d.getFullYear() < 2000 || d.getFullYear() > 2100)) ? 'Use dates between the years 2000 and 2100.'
    : start && end && end < start ? 'The end date is before the start date.'
    : goal !== null && (!Number.isInteger(goal) || goal < 1 || goal > 2000) ? 'The hours goal should be a whole number from 1 to 2000.'
    : '';
  if (problem) {
    err.textContent = problem;
    err.hidden = false;
    return null;
  }
  const fields = { title, type: form.elements.type.value in TYPES ? form.elements.type.value : 'scholarship', org: form.elements.org.value.trim(), start, end, goal };
  const e = mine.find((x) => x.id === editing);
  if (!e) return { fields }; // new: added by the submit handler, which waits for its id
  Object.assign(e, fields);
  editing = null;
  keepEntry(e);
  return e;
}

function drawCalendar() {
  app.querySelector('[data-month-name]').textContent = fmt(month, { month: 'long', year: 'numeric' });
  const grid = app.querySelector('[data-month-grid]');
  const now = today();
  const cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => h('span', { class: 'cal-dow', 'aria-hidden': 'true', text: d }));
  for (let i = 0; i < month.getDay(); i++) cells.push(h('span'));
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const inThisMonth = (d) => d && d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth();
  const inMonth = matches.filter((m) => inThisMonth(m.due));
  // Tracker entries that start or end this month: { e, day, what: 'Starts' | 'Ends' }
  const trackerDays = mine.flatMap((e) => [['Starts', e.start], ['Ends', e.end]]
    .filter(([, day]) => inThisMonth(day)).map(([what, day]) => ({ e, day, what })));
  for (let d = 1; d <= days; d++) {
    const date = new Date(month.getFullYear(), month.getMonth(), d);
    const due = inMonth.filter((m) => sameDay(m.due, date));
    const ofMine = trackerDays.filter((x) => sameDay(x.day, date));
    const mineSaved = due.some((m) => saved.has(m.id));
    const said = [...due.map((m) => `${m.title} due`), ...ofMine.map((x) => `${x.e.title} ${x.what.toLowerCase()}`)];
    cells.push(h('span', {
      class: ['cal-day', sameDay(date, now) && 'is-today', due.length && (mineSaved ? 'has-saved' : 'has-due'), ofMine.length && 'has-mine'].filter(Boolean).join(' '),
      'aria-label': said.length ? `${fmt(date, { month: 'long', day: 'numeric' })}: ${said.join(', ')}` : undefined, text: String(d),
    }));
  }
  grid.replaceChildren(...cells);

  // Deadlines and Tracker dates, in day order
  const items = [
    ...inMonth.map((m) => ({ day: m.due, el: h('li', { class: saved.has(m.id) ? 'is-saved' : '' },
      sym(m.type),
      h('div', {}, h('strong', {}, titleButton(m.id, m.title)),
        h('span', { text: `${m.dateSure ? '' : 'Around '}${fmt(m.due, { weekday: 'short', month: 'short', day: 'numeric' })}${saved.has(m.id) ? ', saved' : ''}` }))) })),
    ...trackerDays.map(({ e, day, what }) => ({ day, el: h('li', { class: 'is-mine' },
      sym(e.type),
      h('div', {}, h('strong', {}, e.matchId && listing(e.matchId) ? titleButton(e.matchId, e.title) : e.title),
        h('span', { text: `${what} ${fmt(day, { weekday: 'short', month: 'short', day: 'numeric' })}, in your Tracker` }))) })),
  ].sort((a, b) => a.day - b.day);
  const list = app.querySelector('[data-due-list]');
  list.replaceChildren(...(items.length ? items.map((x) => x.el) : [emptyMonth()]));
}

// A month with no deadlines points to the next month that has one, with a button to go there
// (it stays on the Calendar tab), so an empty first month is never a dead end.
function emptyMonth() {
  const after = new Date(month.getFullYear(), month.getMonth() + 1, 1);
  const next = matches.filter((m) => m.due && m.due >= after).sort((a, b) => a.due - b.due)[0];
  if (!next) return h('li', { class: 'board-empty', text: 'No deadlines from your matches this month.' });
  const when = startOfMonth(next.due);
  return h('li', { class: 'board-empty' },
    h('div', {},
      h('span', { text: `No deadlines from your matches this month. The next one is ${next.title}, ${next.dateSure ? '' : 'around '}${fmt(next.due, { month: 'long', day: 'numeric' })}.` }),
      h('button', { type: 'button', class: 'button button-small button-quiet', 'data-month-go': toValue(when), text: `Show ${fmt(when, { month: 'long', year: 'numeric' })}` })));
}

// ---------- Keeping it in the account (js/tracker.js) ----------
const toEntry = (d) => ({ ...d, start: toDate(d.start), end: toDate(d.end), todos: d.todos || [] });
const toStored = (e) => ({ ...e, start: toValue(e.start) || null, end: toValue(e.end) || null });

async function loadKept() {
  const seq = ++keptLoad;
  if (demo) {
    // The sample starts with nothing saved; what the visitor does stays in this page only.
    saved = new Map();
    mine = [];
    feedback = new Map();
    model = learn({ feedback: [], savedIds: [] });
    keptReady = true;
    refreshMatches();
    render();
    return;
  }
  try {
    // Feedback that can't load only means no personal sorting this time.
    const [items, entries, votes] = await Promise.all([listSaved(), listMine(), listFeedback().catch(() => [])]);
    if (seq !== keptLoad || !signedIn) return; // signed out, or a newer load started
    saved = new Map(items.map((i) => [i.opportunityId, { status: i.status, done: new Set(i.completedSteps) }]));
    mine = entries.map(toEntry);
    feedback = new Map(votes.map((v) => [v.opportunityId, { vote: v.vote, reason: v.reason || '' }]));
    model = learn({ feedback: votes, savedIds: [...saved.keys()] });
  } catch {
    if (seq !== keptLoad) return;
    showSyncAlert("Couldn't load your saved opportunities and Tracker. Check your connection, then reload the page.");
  }
  keptReady = true; // also after a failed load: then every match shows, with the note above
  refreshMatches();
  render();
}

function showSyncAlert(text) {
  const box = app.querySelector('[data-sync-alert]');
  box.textContent = text;
  box.hidden = !text;
}

// Runs one write. Writes go one at a time, in the order they were made (a quick Save then
// unsave must not reach the server the other way round). If one fails, says so and shows what
// is really saved.
let writes = Promise.resolve();
function keep(write) {
  if (demo) return writes; // the sample student: nothing is saved
  writes = writes.then(async () => {
    try {
      await write();
    } catch {
      showSyncAlert("Couldn't save your last change. Check your connection and try again; the page now shows what is saved.");
      await loadKept();
    }
  });
  return writes;
}
const keepEntry = (e) => keep(() => updateMine(e.id, toStored(e)));

// Adds a Tracker entry (from the form, or "I got in" on a saved match) and returns it.
// It shows at once; the write goes on in the background (keep() reloads if it fails).
function addEntry(fields, fromSaved = null) {
  const e = { id: demo ? `sample${++demoIds}` : newMineId(), matchId: null, hours: 0, todos: [], finished: false, ...fields };
  mine.push(e);
  keep(() => addMine(toStored(e), { id: e.id, fromSaved }));
  return e;
}

// ---------- Actions ----------
function toggleSave(id) {
  const now = !saved.has(id);
  if (now) saved.set(id, { status: 'saved', done: new Set() });
  else saved.delete(id);
  render();
  keep(() => (now ? saveOpportunity(id) : unsaveOpportunity(id)));
}

// Thumbs up: press again to take it back. Stays where it is until the next visit.
function voteUp(id) {
  const was = feedback.get(id)?.vote === 'up';
  if (was) feedback.delete(id); else feedback.set(id, { vote: 'up', reason: '' });
  askWhy = null;
  render();
  app.querySelector(`[data-vote="${id}:up"]`)?.focus();
  keep(() => (was ? clearFeedback(id) : setFeedback(id, 'up')));
}

// Thumbs down, after the "why" box: the match is hidden at once (and unsaved, if it was saved).
// Ones like it are hidden from the next visit, when Waypoint learns again.
function voteDown(id, reason) {
  const m = matches.find((x) => x.id === id);
  if (!m) return;
  const wasSaved = saved.has(id);
  feedback.set(id, { vote: 'down', reason });
  saved.delete(id);
  askWhy = null;
  matchStatus = `Hidden: ${m.title}. Waypoint will show fewer like it next time.`;
  undoHide = { id, title: m.title, wasSaved, text: matchStatus };
  refreshMatches();
  render();
  app.querySelector('[data-undo-hide]')?.focus();
  keep(async () => {
    await setFeedback(id, 'down', reason);
    if (wasSaved) await unsaveOpportunity(id);
  });
}

function undoVoteDown() {
  if (!undoHide) return;
  const { id, wasSaved } = undoHide;
  feedback.delete(id);
  if (wasSaved) saved.set(id, { status: 'saved', done: new Set() });
  undoHide = null;
  matchStatus = '';
  refreshMatches();
  // Back on the match's own kind tab, so it can be seen again.
  const m = matches.find((x) => x.id === id);
  if (m && VIEWS[view].pick(m)) filter = m.type; else if (m) { view = 'all'; filter = m.type; }
  render();
  app.querySelector(`[data-vote="${id}:down"]`)?.focus();
  keep(async () => {
    await clearFeedback(id);
    if (wasSaved) await saveOpportunity(id);
  });
}

function gotIn(id) {
  // "I got in": the match moves to the Tracker. You stay on Matches.
  const m = matches.find((x) => x.id === id);
  if (!m) return;
  addEntry({ matchId: m.id, title: m.title, type: m.type, org: m.org, start: null, end: null, goal: null }, saved.has(m.id) ? m.id : null);
  saved.delete(m.id);
  refreshMatches();
  matchStatus = `Nice! ${m.title} is now in your Tracker.`;
  undoHide = null;
  render();
  app.querySelector(`[data-filter="${filter}"]`)?.focus();
}

const findMine = (id) => mine.find((x) => x.id === id);

const focusCard = (id, sel) => (app.querySelector(`[data-mine-card="${id}"] ${sel}`) || app.querySelector(`[data-mine-card="${id}"]`))?.focus();

app.addEventListener('click', (e) => {
  if (e.target.closest('[data-why-match]')) {
    showWhyMatch(e.target.closest('[data-why-match]').dataset.whyMatch);
    return;
  }
  // Only a listing's name opens its overview, not a click elsewhere on the card.
  if (e.target.closest('[data-overview]')) {
    showOverview(e.target.closest('[data-overview]').dataset.overview);
    return;
  }
  const t = e.target.closest('[data-clear-search], [data-clear-choices], [data-goals-try], [data-goals-retry], [data-save], [data-vote], [data-why-cancel], [data-undo-hide], [data-accept], [data-filter], [data-view], [data-month], [data-month-go], [data-mine-add], [data-mine-cancel], [data-edit], [data-finish], [data-remove], [data-remove-yes], [data-remove-no], [data-hours], [data-todo-delete]');
  if (!t) return;
  const d = t.dataset;
  if ('clearSearch' in d) {
    query = '';
    app.querySelector('[data-search]').value = '';
    drawMatches();
    app.querySelector('[data-search]').focus();
  } else if ('clearChoices' in d) {
    choices[filter] = { sort: null, skill: null };
    drawMatches();
    app.querySelector('[data-sort]')?.focus();
  } else if ('goalsTry' in d) {
    // The sample student's banner: sort the kind on screen by Alex's goal, then show the result.
    // It sits above the tabs, not inside one, so it may bring back the Matches tab.
    tab = 'matches';
    drawTabs();
    if (!(filter in TYPES)) drawMatches(); // picks the kind on screen
    choices[filter] = { sort: 'goals', skill: null };
    drawMatches();
    app.querySelector('[data-goals-status]')?.scrollIntoView({ block: 'center' });
  } else if ('goalsRetry' in d) {
    goalsAI = { text: null, status: 'loading', progress: 0, ai: null }; // forget the failure
    drawMatches();
    app.querySelector('[data-sort]')?.focus();
  } else if (d.save) {
    toggleSave(d.save);
    // Keep the keyboard where it was after the list is redrawn
    app.querySelector(`[data-save="${d.save}"]`)?.focus();
  } else if (d.vote) {
    const [id, dir] = d.vote.split(':');
    if (dir === 'up') return voteUp(id);
    // Thumbs down opens (or closes) the "why" box under the match.
    askWhy = askWhy === id ? null : id;
    drawMatches();
    (askWhy ? app.querySelector(`[data-why-form="${id}"] textarea`) : app.querySelector(`[data-vote="${id}:down"]`))?.focus();
  } else if (d.whyCancel) {
    askWhy = null;
    drawMatches();
    app.querySelector(`[data-vote="${d.whyCancel}:down"]`)?.focus();
  } else if (d.undoHide) {
    undoVoteDown();
  } else if (d.accept) {
    gotIn(d.accept);
  } else if (d.filter) {
    filter = d.filter;
    if (!undoHide) matchStatus = ''; // the "Hidden ... Undo" note stays while switching tabs
    render();
    app.querySelector(`[data-filter="${filter}"]`)?.focus();
  } else if (d.view) {
    // Pressing the picked number again goes back to all matches.
    view = d.view === view ? 'all' : d.view;
    if (!undoHide) matchStatus = '';
    // Stay on the same kind tab if it has any; otherwise jump to the first kind that does.
    const inView = matches.filter(VIEWS[view].pick);
    if (!inView.some((m) => m.type === filter)) filter = Object.keys(TYPES).find((k) => inView.some((m) => m.type === k)) || filter;
    render();
    app.querySelector(`.stat-button[data-view="${d.view}"]`)?.focus();
  } else if (d.month) {
    month = new Date(month.getFullYear(), month.getMonth() + Number(d.month), 1);
    drawCalendar();
  } else if (d.monthGo) {
    month = startOfMonth(toDate(d.monthGo));
    drawCalendar();
    app.querySelector('[data-month="1"]')?.focus();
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
    if (!m) return;
    m.finished = !m.finished;
    render();
    focusCard(m.id, '[data-finish]');
    keepEntry(m);
  } else if (d.remove) {
    confirmRemove = d.remove;
    drawTracker();
    app.querySelector(`[data-remove-no="${d.remove}"]`)?.focus();
  } else if (d.removeNo) {
    confirmRemove = null;
    drawTracker();
    app.querySelector(`[data-remove="${d.removeNo}"]`)?.focus();
  } else if (d.removeYes) {
    const id = d.removeYes;
    mine = mine.filter((x) => x.id !== id);
    if (editing === id) editing = null;
    confirmRemove = null;
    refreshMatches(); // a removed match shows up in Matches again
    render();
    app.querySelector('[data-mine-add]')?.focus();
    keep(() => removeMine(id));
  } else if (d.hours) {
    const [id, step] = d.hours.split(':');
    const m = findMine(id);
    if (!m) return;
    m.hours = Math.max(0, Math.min(10000, m.hours + Number(step)));
    render();
    keepEntry(m);
    // Keep focus on the same button; if "−" just got disabled, move to "+"
    const again = app.querySelector(`[data-hours="${d.hours}"]`);
    (again && !again.disabled ? again : app.querySelector(`[data-hours="${id}:1"]`))?.focus();
  } else if (d.todoDelete) {
    const [id, i] = d.todoDelete.split(':');
    const entry = findMine(id);
    if (!entry) return;
    entry.todos.splice(Number(i), 1);
    drawTracker();
    focusCard(id, 'input[name="todo"]');
    keepEntry(entry);
  }
});

app.addEventListener('submit', (e) => {
  const form = e.target;
  if (form.matches('[data-why-form]')) {
    e.preventDefault();
    voteDown(form.dataset.whyForm, form.elements.reason.value.trim().slice(0, MAX_REASON_LENGTH));
  } else if (form.matches('[data-mine-form]')) {
    e.preventDefault();
    const result = saveMineForm(form);
    if (!result) { form.elements.title.focus(); return; }
    const entry = result.fields ? addEntry(result.fields) : result;
    editing = null;
    confirmRemove = null;
    render();
    focusCard(entry.id, '[data-edit]');
  } else if (form.matches('[data-todo-form]')) {
    e.preventDefault();
    const text = form.elements.todo.value.trim();
    if (!text) return;
    const id = form.dataset.todoForm;
    const entry = findMine(id);
    if (!entry || entry.todos.length >= 30) return;
    entry.todos.push({ text, done: false });
    drawTracker();
    focusCard(id, 'input[name="todo"]');
    keepEntry(entry);
  }
});

app.addEventListener('input', (e) => {
  if (!e.target.matches('[data-search]')) return;
  query = e.target.value;
  drawMatches();
});

app.addEventListener('change', (e) => {
  // The Sort by or Skill menu: remember the choice for this kind, redraw, and keep the keyboard on the menu.
  const menu = e.target.closest('[data-sort], [data-skill]');
  if (menu) {
    const name = 'sort' in menu.dataset ? 'sort' : 'skill';
    choices[filter] ||= { sort: null, skill: null };
    choices[filter][name] = menu.value || null;
    drawMatches();
    app.querySelector(`[data-${name}]`)?.focus();
    return;
  }
  const box = e.target.closest('[data-todo]');
  if (!box) return;
  const [id, i] = box.dataset.todo.split(':');
  const entry = findMine(id);
  if (!entry) return;
  entry.todos[Number(i)].done = box.checked;
  drawTracker();
  app.querySelector(`[data-todo="${box.dataset.todo}"]`)?.focus();
  keepEntry(entry);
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
    demo = false;
    keptLoad++; // ignore a load still running for the previous student
    kept = false;
    keptReady = false;
    showSyncAlert('');
    profile = undefined;
    allMatches = [];
    matches = [];
    saved = new Map();
    mine = [];
    feedback = new Map();
    model = null;
    askWhy = null;
    undoHide = null;
    editing = null;
    confirmRemove = null;
    matchStatus = '';
    tab = 'matches';
    filter = null;
    choices = {};
    query = '';
    app.querySelector('[data-search]').value = '';
    view = 'all';
    month = startOfMonth(new Date());
    app.dataset.state = 'signed-out';
    drawTabs();
    return;
  }
  // From the sample to a real account (or back): start clean, like a new sign-in.
  if (Boolean(user.demo) !== demo) { kept = false; keptReady = false; }
  demo = Boolean(user.demo);
  signedIn = true;
  profile = p;
  allMatches = p ? findMatches(p) : [];
  refreshMatches();
  render();
  // Saves and Tracker entries: loaded once per sign-in (later events are profile edits).
  if (!kept) { kept = true; loadKept(); }
});
let kept = false; // loaded for this sign-in yet?

// Settings > Show hidden matches again (account-ui.js) has deleted every thumbs up and down.
document.addEventListener('waypoint:feedback-reset', () => {
  if (!signedIn) return;
  feedback = new Map();
  model = learn({ savedIds: [...saved.keys()] });
  askWhy = null;
  undoHide = null;
  matchStatus = '';
  refreshMatches();
  render();
});

// Signed in, but the profile has not loaded yet
profile = undefined;
new MutationObserver(() => {
  if (document.body.dataset.auth === 'signed-in' && !signedIn) { signedIn = true; render(); }
}).observe(document.body, { attributes: true, attributeFilter: ['data-auth'] });
