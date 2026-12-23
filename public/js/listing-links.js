// Links on each match: report a problem with a listing, the site name of its official page and
// tap-to-call phone links. Pure functions (no page, no network), checked by
// tests/unit/listing-links.test.js.

// The team's contact emails (the same ones the Terms and Privacy pages give).
export const TEAM_EMAILS = ['suhasveges@gmail.com', 'shlokckansara@gmail.com'];

const mailto = (subject, body) =>
  `mailto:${TEAM_EMAILS.join(',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

export function reportLink(o) {
  return mailto(`Problem with a Waypoint listing: ${o.title}`,
    `Listing: ${o.title} (${o.id})\nOfficial page: ${o.url}\n\nWhat is wrong (for example a changed deadline, a broken link, or something that looks like a scam):\n`);
}

// "www.example.org/path" -> "example.org", for the "Visit example.org" button
export function sourceDomain(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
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
