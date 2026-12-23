// Links on each match: add the deadline to a calendar (.ics file), report a problem with a
// listing, and suggest a missing one. Pure functions (no page, no network), checked by
// tests/unit/listing-links.test.js. The .ics file is made in the browser; nothing is sent anywhere.

// The team's contact emails (the same ones the Terms and Privacy pages give).
export const TEAM_EMAILS = ['suhasveges@gmail.com', 'shlokckansara@gmail.com'];
const SITE = 'https://forgehacks-2026.web.app';

const mailto = (subject, body) =>
  `mailto:${TEAM_EMAILS.join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

export function reportLink(o) {
  return mailto(`Problem with a Waypoint listing: ${o.title}`,
    `Listing: ${o.title} (${o.id})\nOfficial page: ${o.url}\n\nWhat is wrong (for example a changed deadline, a broken link, or something that looks like a scam):\n`);
}

export function suggestLink() {
  return mailto('Suggest an opportunity for Waypoint',
    'Name of the opportunity:\nOfficial page (link):\nWho can apply (grades, states):\nDeadline:\n\nWaypoint checks every suggestion on its official page before adding it.\n');
}

// "www.example.org/path" -> "example.org", for the "Visit example.org" button
export function sourceDomain(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// iCalendar text: escape \ ; , and new lines (RFC 5545, 3.3.11), and fold lines over 75 bytes (3.1).
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) { out.push(cur); cur = ''; size = 0; }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const day = (s) => s.replace(/-/g, ''); // '2027-01-05' -> '20270105'
function nextDay(s) {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return t.toISOString().slice(0, 10).replace(/-/g, '');
}

// One all-day event on the deadline, with a reminder a week before. Only for listings whose
// official page gives the full date (the app shows the button only then).
export function deadlineIcs(o, now = new Date()) {
  if (!o.deadline) throw new Error('This listing has no deadline');
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Waypoint//Deadlines//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${o.id}@forgehacks-2026.web.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day(o.deadline)}`,
    `DTEND;VALUE=DATE:${nextDay(o.deadline)}`,
    `SUMMARY:${esc(`Deadline: ${o.title}`)}`,
    `DESCRIPTION:${esc(`${o.deadlineText}\nOfficial page: ${o.url}\nFrom Waypoint: ${SITE}`)}`,
    `URL:${o.url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(`${o.title} is due in a week`)}`,
    'TRIGGER:-P7D',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

// A US phone number as a listing shows it -> a tel: link. "1-800-537-7508, press 2" -> "tel:+18005377508".
// Only the first number counts; anything that is not a 10-digit US number gets no link (null).
export function telHref(phone) {
  const first = phone.match(/\+?\d[\d\s().-]{6,}\d/);
  if (!first) return null;
  let digits = first[0].replace(/\D/g, '');
  if (digits.length === 10) digits = `1${digits}`;
  return digits.length === 11 && digits.startsWith('1') ? `tel:+${digits}` : null;
}
