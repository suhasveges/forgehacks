// The pictures on the signed-out page (main.about), drawn from the real listings: what Waypoint
// finds today for a sample student, a 10th grader in Texas into robotics, environment and coding.
// Nothing here is clickable (the signed-out page has only Sign in / Sign up), and nothing is saved.
// The pure parts (pickRoute, whyLine, pickSample) are checked by tests/unit/about-samples.test.js.
import { findMatches, tagLabel } from './matching.js';
import { gradYearForGrade } from './profile-schema.js';

export const SAMPLE = {
  displayName: 'Alex', birthYear: new Date().getFullYear() - 15, gradYear: gradYearForGrade(10),
  state: 'TX', opportunityTypes: ['scholarship', 'competition', 'internship', 'community'],
  interests: ['robotics', 'environment', 'coding'],
  // For Sort by > Closest to my goals in the sample (js/demo.js uses this profile).
  goals: 'I want to build robots that help clean up the environment, and maybe study engineering.',
};
const KINDS = { scholarship: 'Scholarship', competition: 'Competition', internship: 'Internship', community: 'Volunteering' };
const fmt = (d, opts) => d.toLocaleDateString('en-US', opts);

// Up to 4 dated matches in deadline order, at most one of each kind, preferring ones that share
// an interest with the student; filled with the next dated ones if there are fewer.
export function pickRoute(matches, interests, size = 4) {
  const dated = matches.filter((m) => m.due).sort((a, b) => a.due - b.due);
  const shares = (m) => m.tags.some((t) => interests.includes(t));
  const out = [];
  for (const m of dated) if (out.length < size && shares(m) && !out.some((x) => x.type === m.type)) out.push(m);
  for (const m of dated) if (out.length < size && !out.includes(m)) out.push(m);
  return out.sort((a, b) => a.due - b.due);
}

// One true sentence on why the sample student matches, from the match's own checks.
export function whyLine(m, interests) {
  const grades = m.grades[0] === m.grades[1] ? `in ${m.grades[0]}th grade` : `in grades ${m.grades[0]} to ${m.grades[1]}`;
  const where = m.states.includes('ALL') ? 'anywhere in the US' : 'in Texas';
  const shared = m.tags.filter((t) => interests.includes(t)).map(tagLabel);
  return `Open to students ${grades} ${where}${shared.length ? `, and you listed ${shared.join(' and ')}` : ''}.`;
}

// The sample match card: one that has a rule Waypoint can't check yet (a GPA or an age), so the
// picture shows both kinds of check; otherwise the first dated match.
export function pickSample(matches) {
  return matches.find((m) => m.due && m.checks.some((c) => c.met === null)) || matches.find((m) => m.due) || matches[0];
}

// ---------- Drawing (browser only) ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
function sym(type, extra = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `${extra} sym sym-${type}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#sym-${type}`);
  svg.append(use);
  return svg;
}
const dueWords = (m) => `${m.dateSure ? '' : 'Around '}${fmt(m.due, { month: 'short', day: 'numeric' })}`;

function drawRoute(root, all, route) {
  const today = new Date();
  root.replaceChildren(
    h('li', { class: 'stop stop-today' },
      h('time', { class: 'stop-date', datetime: today.toISOString().slice(0, 10), text: 'Today' }),
      h('span', { class: 'stop-mark', 'aria-hidden': 'true' }),
      h('div', { class: 'stop-body' }, h('p', { class: 'stop-title', text: `${all.length} matches for this student` }))),
    ...route.map((m) => h('li', { class: `stop${m.dueIn < 30 ? ' is-soon' : ''}` },
      h('div', { class: 'stop-date' },
        h('time', { datetime: m.deadline, text: dueWords(m) }),
        h('span', { class: 'days-left', text: m.dateSure ? `${m.dueIn} days` : 'to confirm' })),
      sym(m.type, 'stop-mark'),
      h('div', { class: 'stop-body' },
        h('h2', { class: 'stop-title', text: m.title }),
        h('p', { class: 'stop-meta' }, h('span', { class: 'visually-hidden', text: `${KINDS[m.type]}. ` }), m.value),
        h('p', { class: 'stop-why', text: whyLine(m, SAMPLE.interests) }),
        m.steps[0] && h('p', { class: 'stop-next' }, h('strong', { text: 'First step:' }), ` ${m.steps[0].text}`)))));
}

function drawMatch(root, m) {
  root.replaceChildren(
    h('div', { class: 'match-head' }, sym(m.type),
      h('div', {}, h('h3', { text: m.title }), h('p', { class: 'match-meta', text: `${m.value}, due ${m.dateSure ? '' : 'around '}${fmt(m.due, { month: 'long', day: 'numeric', year: 'numeric' })}` }))),
    h('h4', { class: 'check-title', text: 'Why you match' }),
    h('ul', { class: 'checks' }, m.checks.map((c) => h('li', { class: `check ${c.met ? 'is-met' : 'is-unknown'}` },
      h('span', { class: 'check-icon', 'aria-hidden': 'true' }),
      h('div', {}, h('strong', { text: c.rule }), h('span', { text: c.why }))))),
    h('p', { class: 'match-source', text: 'Deadline quoted from the official page, which every listing links to.' }),
    // A picture of the buttons, not real ones: they work once you sign in.
    h('div', { class: 'actions', 'aria-hidden': 'true' },
      h('span', { class: 'button button-primary is-static', text: 'Save' }),
      h('span', { class: 'button button-quiet is-static', text: 'Why you match and what to do' })));
}

function drawCalendar(root, all, route) {
  const first = route[0]?.due || new Date();
  const month = new Date(first.getFullYear(), first.getMonth(), 1);
  const dueDays = all.filter((m) => m.due && m.dateSure && m.due.getFullYear() === month.getFullYear() && m.due.getMonth() === month.getMonth())
    .map((m) => m.due.getDate());
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => h('span', { class: 'cal-dow', text: d }));
  for (let i = 0; i < month.getDay(); i++) cells.push(h('span'));
  for (let d = 1; d <= days; d++) cells.push(h('span', { class: dueDays.includes(d) ? 'cal-deadline' : undefined, text: String(d) }));
  const uniq = [...new Set(dueDays)].sort((a, b) => a - b);
  const name = fmt(month, { month: 'long', year: 'numeric' });
  root.setAttribute('aria-label', `Sample deadline calendar for ${name}`);
  root.replaceChildren(
    h('h3', { text: name }),
    h('div', { class: 'cal-grid' }, cells),
    h('ul', { class: 'cal-key' }, h('li', {}, h('span', { class: 'cal-deadline', 'aria-hidden': 'true' }),
      uniq.length ? `${fmt(month, { month: 'short' })} ${uniq.join(', ')}: deadlines` : 'No exact deadlines this month')));
}

if (typeof document !== 'undefined') {
  const route = document.querySelector('[data-sample-route]');
  if (route) {
    const all = findMatches(SAMPLE);
    const picked = pickRoute(all, SAMPLE.interests);
    drawRoute(route, all, picked);
    drawMatch(document.querySelector('[data-sample-match]'), pickSample(all));
    drawCalendar(document.querySelector('[data-sample-calendar]'), all, picked);
  }
}
