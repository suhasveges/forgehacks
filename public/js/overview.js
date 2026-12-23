// The overview window: what a listing is, its official website and how to reach the people who run it.
// Opened by pressing a listing's name (or anywhere on a match card) in Matches, the Tracker or the Calendar.
// Everything shown comes from the listing in opportunities-data.js; contact info was checked on the
// official site on the date in contact.checked. Nothing here is sent anywhere.
import { STATE_NAMES, US_STATES } from './profile-schema.js';
import { reportLink, sourceDomain, telHref } from './listing-links.js';

const dialog = document.getElementById('overview-dialog');
const titleEl = document.getElementById('overview-title');
const body = dialog.querySelector('[data-overview-body]');

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c !== false && c != null));
  return el;
}

const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (s, opts) => day(s).toLocaleDateString('en-US', opts);

// "Jan 7 – Mar 15, 2027", or one date, or Rolling / No set date
function dates(o) {
  if (o.rolling) return 'Rolling: apply any time';
  if (!o.deadline) return 'No set date: see the official website';
  const end = fmt(o.deadline, { month: 'short', day: 'numeric', year: 'numeric' });
  const sure = o.confidence === 'high';
  const span = o.opens ? `${fmt(o.opens, { month: 'short', day: 'numeric' })} – ${end}` : `Due ${end}`;
  return sure ? span : `${span} (date to confirm on the official website)`;
}

function grades([lo, hi]) {
  const ord = (n) => `${n}th`;
  return lo === hi ? `${ord(lo)} grade` : `Grades ${lo} to ${hi}`;
}

function where(states) {
  if (states.includes('ALL')) return 'anywhere in the U.S.';
  const names = (list) => list.map((s) => STATE_NAMES[s] || s).join(', ');
  const missing = US_STATES.filter((s) => !states.includes(s));
  if (states.length > 10 && missing.length <= 5) return `everywhere in the U.S. except ${names(missing)}`;
  return `in ${names(states)}`;
}

function contactBlock(c) {
  if (!c) {
    return [h('p', { class: 'overview-note', text: "The official site didn't list a contact we could check. Use the official website above to reach the people who run it." })];
  }
  const rows = [];
  if (c.email) rows.push(h('li', {}, h('span', { class: 'overview-label', text: 'Email' }), h('a', { href: `mailto:${c.email}`, text: c.email })));
  if (c.phone) {
    const tel = telHref(c.phone);
    rows.push(h('li', {}, h('span', { class: 'overview-label', text: 'Phone' }), tel ? h('a', { href: tel, text: c.phone }) : h('span', { text: c.phone })));
  }
  if (c.page) {
    rows.push(h('li', {}, h('span', { class: 'overview-label', text: 'Contact page' }),
      h('a', { href: c.page, target: '_blank', rel: 'noopener', text: sourceDomain(c.page) }),
      h('span', { class: 'visually-hidden', text: ' (opens in a new tab)' })));
  }
  return [
    h('ul', { class: 'overview-contact' }, rows),
    c.note && h('p', { class: 'overview-note', text: c.note }),
    h('p', { class: 'overview-checked', text: `Contact info checked by the Waypoint team on ${fmt(c.checked, { month: 'long', day: 'numeric', year: 'numeric' })}.` }),
  ];
}

/**
 * Open the overview for listing o.
 * labels: { kind: 'Scholarship', format: 'Online', how: 'How you apply' } (the app's own words)
 */
export function openOverview(o, labels) {
  titleEl.textContent = o.title;
  body.replaceChildren(
    h('p', { class: 'overview-org', text: `${labels.kind} from ${o.org}` }),
    h('section', { class: 'overview-section', 'aria-labelledby': 'overview-h-about' },
      h('h3', { class: 'overview-heading', id: 'overview-h-about', text: 'Overview' }),
      h('p', { text: o.summary }),
      h('dl', { class: 'overview-facts' },
        h('div', {}, h('dt', { text: 'Worth' }), h('dd', { text: o.value })),
        h('div', {}, h('dt', { text: 'Who can apply' }), h('dd', { text: `${grades(o.grades)}, ${where(o.states)}` })),
        h('div', {}, h('dt', { text: labels.how }), h('dd', {}, h('strong', { text: labels.format }), ` ${o.formatNote}`)),
        h('div', {}, h('dt', { text: 'Dates' }), h('dd', { text: dates(o) })))),
    h('section', { class: 'overview-section', 'aria-labelledby': 'overview-h-site' },
      h('h3', { class: 'overview-heading', id: 'overview-h-site', text: 'Website' }),
      h('p', {},
        h('a', { class: 'button button-primary button-small overview-site', href: o.url, target: '_blank', rel: 'noopener', text: `Visit ${sourceDomain(o.url)}` }),
        h('span', { class: 'visually-hidden', text: ' (opens in a new tab)' })),
      h('p', { class: 'overview-checked', text: `Listing checked by the Waypoint team on ${fmt(o.checked, { month: 'long', day: 'numeric', year: 'numeric' })}.` })),
    h('section', { class: 'overview-section', 'aria-labelledby': 'overview-h-contact' },
      h('h3', { class: 'overview-heading', id: 'overview-h-contact', text: 'Contact' }),
      ...contactBlock(o.contact)),
    h('p', { class: 'overview-report' }, h('a', { class: 'link link-small', href: reportLink(o), text: 'Report a problem with this listing' })),
  );
  if (!dialog.open) dialog.showModal();
  body.scrollTop = 0;
  dialog.scrollTop = 0;
}

dialog.addEventListener('click', (e) => {
  // The close button, or a click on the dark backdrop around the window
  if (e.target === dialog || e.target.closest('[data-overview-close]')) dialog.close();
});
