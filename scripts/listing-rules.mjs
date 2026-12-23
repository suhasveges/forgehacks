// Rules for the listings in public/js/opportunities-data.js. Pure functions (no network), used by
// tests/unit/listing-rules.test.js (every listing, on every test run) and by
// scripts/check-listings.mjs (the nightly check on GitHub Actions).

// Scam warning signs, from the FTC's advice on scholarship scams: fees to apply or to "hold" an
// award, guaranteed winnings, and asking for bank or card details. A listing whose own text says
// any of these is refused until a person looks at it again.
const SCAM_SIGNS = [
  { re: /\b(application|processing|handling|redemption|registration|entry|service)\s+fee\b/i, why: 'mentions a fee' },
  { re: /\bpay\s+(a|an|the)?\s*(fee|deposit|to apply|to enter)\b/i, why: 'asks the student to pay' },
  { re: /\bguarantee(d)?\b/i, why: 'promises a guaranteed award' },
  { re: /\b(bank account|routing number|credit card|debit card|card number)\b/i, why: 'asks for bank or card details' },
  { re: /\byou('ve| have) (been selected|won)\b/i, why: 'says the student already won' },
];
// "No application fee" and "free to enter" are good signs, not warnings.
const SAFE = /\b(no|without|free of|waived?|never charges? an?)\s+(application\s+|entry\s+|registration\s+)?fees?\b|\bfree to (apply|enter)\b/gi;

// Listings a person checked and found real even though a sign matched. Each needs a reason.
// Add one here only after reading the official page; never to make a test pass.
export const REVIEWED = {
  'ny-simons-summer-research-program-2027': 'A university research program (Stony Brook) with a $75 application fee and a hardship waiver, both stated on its official page; not a scholarship seller.',
  'md-guaranteed-access-grant-2027': "Maryland's state grant is named Guaranteed Access: the state guarantees an award to eligible students (mhec.maryland.gov).",
  'us-scholastic-art-writing-awards-2027': 'A nonprofit art and writing contest (artandwriting.org) with a $15 entry fee and fee waivers for any teen who cannot afford it, no proof needed; both stated on its How to Enter page.',
  'mo-access-missouri-grant-2027': "Missouri's state agency says eligible students who apply by the priority deadline are guaranteed an award (dhewd.mo.gov).",
};

export function scamSigns(o) {
  const text = [o.title, o.value, o.summary, o.deadlineText, ...(o.requirements || []), ...(o.steps || []).map((s) => s.text)]
    .join('\n').replace(SAFE, '');
  return SCAM_SIGNS.filter((s) => s.re.test(text)).map((s) => s.why);
}

const DAY = 86400000;
const toDay = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };

// Date problems on a given day (today, in the nightly check): a deadline that passed (the app
// already hides it, but the listing should be updated to next year's), one coming up soon
// (re-check the page in case it moved), and a check older than 90 days.
export function dateProblems(o, todayIso) {
  const today = toDay(todayIso);
  const out = [];
  if (o.deadline) {
    const left = Math.round((toDay(o.deadline) - today) / DAY);
    if (left < 0) out.push({ level: 'fix', why: `deadline ${o.deadline} has passed; the app hides it. Add next year's dates or remove it.` });
    else if (left <= 14) out.push({ level: 'look', why: `deadline ${o.deadline} is in ${left} days; re-check the page in case it changed.` });
  }
  const age = Math.round((today - toDay(o.checked)) / DAY);
  if (age > 90) out.push({ level: 'look', why: `last checked ${o.checked} (${age} days ago).` });
  return out;
}

// What an HTTP answer means for a listing's official link. Some official sites refuse robots
// (403, 429) or time out: that is "check by hand", not a dead link.
export function linkVerdict(status) {
  if (status >= 200 && status < 400) return 'ok';
  if (status === 404 || status === 410) return 'dead';
  return 'by-hand';
}

// The visible words of a page, so that changes to scripts, ads or tracking codes don't count as
// "the page changed". Rough on purpose: it only decides whether a person should look again.
export function pageText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ') // clocks and timestamps change on every load
    .replace(/\s+/g, ' ')
    .trim();
}

// The dates a page mentions ("January 5, 2027", "Jan. 5", "1/5/2027", "2027-01-05"), sorted and
// without repeats. The nightly check compares these, not the whole page, so a rotating banner or
// news item doesn't count as a change, but a moved deadline does. null if the page has none.
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RE = new RegExp(`\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b|\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, 'gi');
export function pageDates(text) {
  const found = [...new Set((text.match(DATE_RE) || []).map((d) => d.toLowerCase().replace(/\s+/g, ' ')))].sort();
  return found.length ? found : null;
}
