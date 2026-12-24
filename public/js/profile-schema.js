// What Waypoint asks each student at sign-up, and how it is checked.
// Pure JavaScript with no Firebase imports, so the browser and the Node tests share it.
// firestore.rules enforces the same limits on the server: if you change a field or a
// list here, change firestore.rules too (tests/unit/profile.test.js checks they match).
//
// Why each field exists (we collect only what matching needs):
//   displayName      greet the student; many applications ask for a name
//   birthYear        age limits on opportunities (13+, 16+, 18+); also blocks under-13 sign-ups
//   gradYear         grade level, which never goes stale (grade 10 this year is grade 11 next year)
//   state, county    residency rules ("Texas residents", "Harris County students")
//   school           optional: some scholarships are for one school or district
//   opportunityTypes which of the four kinds they want
//   interests        topic matching (robotics, writing, ...)
//   goals            optional, a sentence or two; Sort by > Closest to my goals (Waypoint's on-device AI,
//                    js/goals-ai.js) puts the matches closest to it first
//   gpa, firstGen    optional: common scholarship requirements
// Deliberately NOT stored: email (Firebase Auth already has it), exact birth date, street
// address or ZIP, phone, income, race, citizenship. If an opportunity needs one of those,
// the eligibility checker asks at that moment and does not save the answer.

export const SCHEMA_VERSION = 1;
export const MIN_AGE = 13; // under 13 needs parent consent (COPPA); we do not support that

// The Terms of Service and Privacy Policy a new account agrees to (public/terms.html and
// public/privacy.html). It is the "Last updated" date on both pages. A new profile stores this
// version and when it was agreed (termsVersion, termsAcceptedAt). If the pages change, change
// this, both pages' dates and the list in firestore.rules together (tests/unit checks all four).
export const TERMS_VERSION = '2026-12-24';
export const TERMS_REQUIRED = 'Check this box to agree to the Terms of Service before you create your account.';

export const OPPORTUNITY_TYPES = ['scholarship', 'competition', 'internship', 'community'];

export const INTERESTS = [
  'ai', 'coding', 'robotics', 'engineering', 'math', 'science', 'medicine', 'environment',
  'business', 'entrepreneurship', 'finance', 'law', 'debate', 'writing', 'journalism',
  'history', 'languages', 'art', 'design', 'music', 'theater', 'film',
  'community-service', 'leadership', 'sports', 'agriculture',
];

// Two-letter US state codes plus DC. No state is assumed: the student picks theirs.
export const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN',
  'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH',
  'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT',
  'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
];

// Every field a sign-up form should show, in order. A UI can be built from this list later.
// Full names, for showing a state to a person (codes are for storing and matching).
export const STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky',
  LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire',
  NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota',
  OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island',
  SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

export const PROFILE_FIELDS = [
  { key: 'displayName', label: 'Your name', required: true, type: 'text', maxLength: 60 },
  { key: 'birthYear', label: 'Birth year', required: true, type: 'year' },
  { key: 'gradYear', label: 'Grade (stored as graduation year)', required: true, type: 'year' },
  { key: 'state', label: 'State', required: true, type: 'choice', options: US_STATES },
  { key: 'county', label: 'County', required: false, type: 'text', maxLength: 40 },
  { key: 'school', label: 'School', required: false, type: 'text', maxLength: 100 },
  { key: 'opportunityTypes', label: 'What are you looking for?', required: true, type: 'multi', options: OPPORTUNITY_TYPES, min: 1 },
  { key: 'interests', label: 'Interests (pick 1 to 10)', required: true, type: 'multi', options: INTERESTS, min: 1, max: 10 },
  { key: 'goals', label: 'Goals, in a sentence or two', required: false, type: 'longtext', maxLength: 300 },
  { key: 'gpa', label: 'Unweighted GPA (0 to 4.0)', required: false, type: 'number', min: 0, max: 4 },
  { key: 'firstGen', label: 'First in your family to go to college?', required: false, type: 'boolean' },
];

// Students pick a grade (6th to 12th); we store the graduation year, which never goes stale.
// A school year runs August to June, so from August on, this year's seniors graduate next year.
export const GRADES = [6, 7, 8, 9, 10, 11, 12];

export function seniorClassYear(now = new Date()) {
  return now.getMonth() >= 7 ? now.getFullYear() + 1 : now.getFullYear();
}

export function gradYearForGrade(grade, now = new Date()) {
  return seniorClassYear(now) + (12 - grade);
}

// Returns 6 to 12, or null if that graduation year is not a current middle or high school grade.
export function gradeForGradYear(gradYear, now = new Date()) {
  const grade = 12 - (gradYear - seniorClassYear(now));
  return GRADES.includes(grade) ? grade : null;
}

// True when a saved document is a whole profile: every question sign-up asks is answered and valid.
// Not true for the leftovers the app's first test page (Dec 20) wrote at users/{uid}, which hold
// only { name, updatedAt }: those students are asked the profile questions again.
export function isCompleteProfile(data, now = new Date()) {
  if (!data || typeof data !== 'object') return false;
  const known = Object.fromEntries(PROFILE_FIELDS.filter((f) => f.key in data).map((f) => [f.key, data[f.key]]));
  return validateProfile(known, now).ok;
}

export const MIN_PASSWORD_LENGTH = 8;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Returns a list of problems with an email and password (empty list = fine).
export function checkCredentials(email, password) {
  const errors = [];
  if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) errors.push('Enter a valid email address.');
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    errors.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  return errors;
}

const cleanText = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : v);
const isBlank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

// Checks a profile and returns { ok, errors, value }.
//   errors: { fieldKey: 'message for the student' }
//   value:  the cleaned profile, with only known fields and optional blanks removed.
// `now` can be passed in tests; it defaults to today.
export function validateProfile(input, now = new Date()) {
  const errors = {};
  const value = {};
  const year = now.getFullYear();
  const data = input && typeof input === 'object' ? input : {};

  for (const key of Object.keys(data)) {
    if (!PROFILE_FIELDS.some((f) => f.key === key)) errors[key] = 'Unknown field.';
  }

  const name = cleanText(data.displayName);
  if (isBlank(name)) errors.displayName = 'Enter your name.';
  else if (typeof name !== 'string' || name.length > 60) errors.displayName = 'Name must be 60 characters or fewer.';
  else value.displayName = name;

  const birthYear = Number(data.birthYear);
  if (isBlank(data.birthYear) || !Number.isInteger(birthYear)) errors.birthYear = 'Enter the year you were born, like 2011.';
  else if (birthYear > year - MIN_AGE) errors.birthYear = `You must be at least ${MIN_AGE} to use Waypoint.`;
  else if (birthYear < year - 100) errors.birthYear = 'Check your birth year.';
  else value.birthYear = birthYear;

  const gradYear = Number(data.gradYear);
  if (isBlank(data.gradYear) || !Number.isInteger(gradYear)) errors.gradYear = 'Choose your grade.';
  else if (gradYear < year - 10 || gradYear > year + 8) errors.gradYear = 'Choose your grade.';
  else value.gradYear = gradYear;

  const state = typeof data.state === 'string' ? data.state.trim().toUpperCase() : data.state;
  if (!US_STATES.includes(state)) errors.state = 'Pick your state.';
  else value.state = state;

  for (const [key, max] of [['county', 40], ['school', 100], ['goals', 300]]) {
    const text = cleanText(data[key]);
    if (isBlank(text)) continue;
    if (typeof text !== 'string' || text.length > max) errors[key] = `Keep this to ${max} characters or fewer.`;
    else value[key] = text;
  }

  for (const [key, options, max, msg] of [
    ['opportunityTypes', OPPORTUNITY_TYPES, OPPORTUNITY_TYPES.length, 'Pick at least one kind of opportunity.'],
    ['interests', INTERESTS, 10, 'Pick 1 to 10 interests.'],
  ]) {
    const list = Array.isArray(data[key]) ? [...new Set(data[key])] : null;
    if (!list || list.length < 1 || list.length > max) errors[key] = msg;
    else if (!list.every((item) => options.includes(item))) errors[key] = 'Pick from the list.';
    else value[key] = list;
  }

  if (!isBlank(data.gpa)) {
    const gpa = Number(data.gpa);
    if (!Number.isFinite(gpa) || gpa < 0 || gpa > 4) errors.gpa = 'Enter an unweighted GPA from 0 to 4.0.';
    else value.gpa = gpa;
  }

  if (data.firstGen !== undefined && data.firstGen !== null) {
    if (typeof data.firstGen !== 'boolean') errors.firstGen = 'Answer yes or no.';
    else value.firstGen = data.firstGen;
  }

  return { ok: Object.keys(errors).length === 0, errors, value };
}
