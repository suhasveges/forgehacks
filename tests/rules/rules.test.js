// Automatic tests for firestore.rules, run on the Firebase emulator (a fake, empty database
// on your computer). Nothing here touches the real Waypoint database.
// Run from the ForgeHacks folder: see tests/rules/README.md.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp } from 'firebase/firestore';

const RULES = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8');
let env;

// `firebase emulators:exec` sets FIRESTORE_EMULATOR_HOST (e.g. 127.0.0.1:8080); use it if present.
const [HOST, PORT] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-forgehacks',
    firestore: { rules: RULES, host: HOST, port: Number(PORT) },
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

const as = (uid) => env.authenticatedContext(uid).firestore();
const guest = () => env.unauthenticatedContext().firestore();
const YEAR = new Date().getUTCFullYear();
const TERMS = '2026-12-23'; // TERMS_VERSION in profile-schema.js
const T0 = Timestamp.fromMillis(0); // a time in the past, for documents that already exist

// A complete, valid new profile, exactly as auth.js writes it (agreed to the Terms just now).
const profile = (overrides = {}) => ({
  displayName: 'Alice Doe',
  birthYear: YEAR - 16,
  gradYear: YEAR + 2,
  state: 'TX',
  county: 'Travis',
  opportunityTypes: ['scholarship', 'competition'],
  interests: ['robotics', 'ai'],
  goals: 'Study computer engineering.',
  gpa: 3.8,
  firstGen: true,
  schemaVersion: 1,
  termsVersion: TERMS,
  termsAcceptedAt: serverTimestamp(),
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...overrides,
});
const without = (data, ...keys) => { const copy = { ...data }; for (const k of keys) delete copy[k]; return copy; };

// Saves a profile with rules off, as an existing document to test updates against.
const seed = (uid, data = {}) => env.withSecurityRulesDisabled((c) =>
  setDoc(doc(c.firestore(), `users/${uid}`), profile({ createdAt: T0, updatedAt: T0, termsAcceptedAt: T0, ...data })));
// An existing profile as auth.js rewrites it on edit: createdAt and the Terms agreement copied over.
const edit = (overrides = {}) => profile({ createdAt: T0, termsAcceptedAt: T0, ...overrides });

test('a user can create, read and delete their own profile', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), profile()));
  await assertSucceeds(getDoc(doc(as('alice'), 'users/alice')));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'users/alice')));
});

test('only the required fields are enough', async () => {
  const minimal = profile();
  for (const k of ['county', 'goals', 'gpa', 'firstGen']) delete minimal[k];
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), minimal));
});

test("a user cannot read, write or delete someone else's profile", async () => {
  await seed('bob');
  await assertFails(getDoc(doc(as('alice'), 'users/bob')));
  await assertFails(setDoc(doc(as('alice'), 'users/bob'), profile()));
  await assertFails(deleteDoc(doc(as('alice'), 'users/bob')));
});

test('signed-out visitors cannot read or write profiles', async () => {
  await assertFails(getDoc(doc(guest(), 'users/alice')));
  await assertFails(setDoc(doc(guest(), 'users/alice'), profile()));
});

test('under-13s are refused', async () => {
  await assertFails(setDoc(doc(as('kid'), 'users/kid'), profile({ birthYear: YEAR - 12 })));
  await assertSucceeds(setDoc(doc(as('teen'), 'users/teen'), profile({ birthYear: YEAR - 13 })));
});

test('missing required fields are refused', async () => {
  for (const key of ['displayName', 'birthYear', 'gradYear', 'state', 'opportunityTypes', 'interests', 'termsVersion', 'termsAcceptedAt']) {
    await assertFails(setDoc(doc(as('alice'), 'users/alice'), without(profile(), key)), key);
  }
});

test('extra fields are refused (no sneaking in data the app did not ask for)', async () => {
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), profile({ isAdmin: true })));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), profile({ phone: '5125550100' })));
});

test('wrong types and out-of-range values are refused', async () => {
  const bad = [
    { displayName: '' },
    { displayName: 'x'.repeat(61) },
    { birthYear: '2009' },
    { gradYear: YEAR + 20 },
    { state: 'Texas' },
    { opportunityTypes: [] },
    { opportunityTypes: ['jobs'] },
    { interests: ['robotics', 'robotics'] },
    { interests: ['hacking'] },
    { interests: ['ai', 'coding', 'robotics', 'engineering', 'math', 'science', 'medicine', 'environment', 'business', 'finance', 'law'] },
    { goals: 'x'.repeat(301) },
    { gpa: 5 },
    { firstGen: 'yes' },
    { schemaVersion: 2 },
  ];
  for (const override of bad) {
    await assertFails(setDoc(doc(as('alice'), 'users/alice'), profile(override)), JSON.stringify(override));
  }
});

test('timestamps must come from the server', async () => {
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), profile({ createdAt: Timestamp.fromMillis(0) })));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), profile({ updatedAt: Timestamp.fromMillis(0) })));
});

test('updates keep createdAt and must still be valid', async () => {
  await seed('alice');
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), edit({ interests: ['music'] })));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), edit({ createdAt: serverTimestamp() })));
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), edit({ birthYear: YEAR - 5 })));
});

// ---- Terms of Service agreement (termsVersion, termsAcceptedAt) ----
test('a new profile must agree to the current Terms, at the moment it is saved', async () => {
  const ref = doc(as('alice'), 'users/alice');
  await assertFails(setDoc(ref, without(profile(), 'termsVersion', 'termsAcceptedAt')), 'no agreement');
  await assertFails(setDoc(ref, profile({ termsVersion: '2020-01-01' })), 'a version that does not exist');
  await assertFails(setDoc(ref, profile({ termsVersion: 20261222 })), 'version is not text');
  await assertFails(setDoc(ref, profile({ termsAcceptedAt: T0 })), 'a backdated agreement');
  await assertFails(setDoc(ref, profile({ termsAcceptedAt: true })), 'agreement time is not a time');
  await assertSucceeds(setDoc(ref, profile()));
});

test('the Terms agreement cannot be edited, backdated or removed later', async () => {
  await seed('alice');
  const ref = doc(as('alice'), 'users/alice');
  await assertSucceeds(setDoc(ref, edit({ goals: 'Build robots.' })), 'editing the profile keeps the agreement');
  await assertFails(setDoc(ref, edit({ termsAcceptedAt: Timestamp.fromMillis(5000) })), 'changed agreement time');
  await assertFails(setDoc(ref, edit({ termsVersion: '2020-01-01' })), 'changed version');
  await assertFails(setDoc(ref, without(edit(), 'termsVersion', 'termsAcceptedAt')), 'agreement removed');
  await assertFails(updateDoc(ref, { termsAcceptedAt: Timestamp.fromMillis(9000), updatedAt: serverTimestamp() }), 'partial update of the time');
  await assertSucceeds(setDoc(ref, edit({ termsAcceptedAt: serverTimestamp() })), 'agreeing again, now, is allowed');
});

test('a profile made before the Terms existed can still be edited, and can agree later', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users/early'),
    without(profile({ createdAt: T0, updatedAt: T0 }), 'termsVersion', 'termsAcceptedAt')));
  const ref = doc(as('early'), 'users/early');
  await assertSucceeds(setDoc(ref, without(edit({ interests: ['art'] }), 'termsVersion', 'termsAcceptedAt')));
  await assertFails(setDoc(ref, edit({ termsAcceptedAt: T0 })), 'cannot add a backdated agreement');
  await assertSucceeds(setDoc(ref, edit({ termsAcceptedAt: serverTimestamp() })), 'can agree now');
});

// ---- Saved opportunities: users/{uid}/saved/{opportunityId} ----
const saved = (overrides = {}) => ({
  status: 'saved', completedSteps: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...overrides,
});

test('a user can save, update, list and remove their own saved opportunities', async () => {
  const ref = doc(as('alice'), 'users/alice/saved/tx-stem-scholarship');
  await assertSucceeds(setDoc(ref, saved()));
  await assertSucceeds(updateDoc(ref, { status: 'in-progress', note: 'Ask Ms. Lee for a letter', completedSteps: ['essay'], updatedAt: serverTimestamp() }));
  await assertSucceeds(getDocs(collection(as('alice'), 'users/alice/saved')));
  await assertSucceeds(deleteDoc(ref));
});

test("a user cannot see or change someone else's saved opportunities", async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users/bob/saved/x'), saved({ createdAt: Timestamp.fromMillis(0), updatedAt: Timestamp.fromMillis(0) })));
  await assertFails(getDocs(collection(as('alice'), 'users/bob/saved')));
  await assertFails(getDoc(doc(as('alice'), 'users/bob/saved/x')));
  await assertFails(setDoc(doc(as('alice'), 'users/bob/saved/y'), saved()));
  await assertFails(deleteDoc(doc(as('alice'), 'users/bob/saved/x')));
  await assertFails(getDoc(doc(guest(), 'users/bob/saved/x')));
});

test('bad saved items are refused', async () => {
  const ref = doc(as('alice'), 'users/alice/saved/tx-stem-scholarship');
  for (const override of [
    { status: 'won' }, { note: '' }, { note: 'x'.repeat(501) }, { completedSteps: 'essay' },
    { completedSteps: ['a', 'a'] }, { completedSteps: Array.from({ length: 21 }, (_, i) => `s${i}`) },
    { deadline: '2027-01-01' }, { updatedAt: Timestamp.fromMillis(0) }, { createdAt: Timestamp.fromMillis(0) },
  ]) {
    await assertFails(setDoc(ref, saved(override)), JSON.stringify(override).slice(0, 80));
  }
  await assertFails(setDoc(doc(as('alice'), 'users/alice/saved/Bad_ID!'), saved()));
});

test('createdAt of a saved item cannot change', async () => {
  const ref = doc(as('alice'), 'users/alice/saved/x');
  await assertSucceeds(setDoc(ref, saved()));
  await assertFails(updateDoc(ref, { createdAt: Timestamp.fromMillis(0), updatedAt: serverTimestamp() }));
});

// ---- The Tracker: users/{uid}/mine/{entryId} ----
const mine = (overrides = {}) => ({
  title: 'Food Drive Team Lead', type: 'community', org: 'Riverbend Pantry', matchId: null,
  start: '2027-01-10', end: '2027-03-01', goal: 20, hours: 3, todos: [{ text: 'Bring the sheet', done: false }],
  finished: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...overrides,
});

test('a user can add, change, list and remove their own Tracker entries', async () => {
  const ref = doc(as('alice'), 'users/alice/mine/abc123');
  await assertSucceeds(setDoc(ref, mine()));
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/mine/fromMatch1'), mine({ matchId: 'us-davidson-fellows-scholarship-2027', start: null, end: null, goal: null, hours: 0, todos: [] })));
  await assertSucceeds(updateDoc(ref, { hours: 4, finished: true, updatedAt: serverTimestamp() }));
  await assertSucceeds(getDocs(collection(as('alice'), 'users/alice/mine')));
  await assertSucceeds(deleteDoc(ref));
});

test("a user cannot see or change someone else's Tracker", async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users/bob/mine/x1'), mine({ createdAt: T0, updatedAt: T0 })));
  await assertFails(getDocs(collection(as('alice'), 'users/bob/mine')));
  await assertFails(getDoc(doc(as('alice'), 'users/bob/mine/x1')));
  await assertFails(setDoc(doc(as('alice'), 'users/bob/mine/y1'), mine()));
  await assertFails(updateDoc(doc(as('alice'), 'users/bob/mine/x1'), { hours: 9, updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(as('alice'), 'users/bob/mine/x1')));
  await assertFails(getDoc(doc(guest(), 'users/bob/mine/x1')));
});

test('bad Tracker entries are refused', async () => {
  const ref = doc(as('alice'), 'users/alice/mine/abc123');
  for (const override of [
    { title: '' }, { title: 'x'.repeat(121) }, { type: 'party' }, { org: 'x'.repeat(121) },
    { matchId: 'Bad ID!' }, { start: 'Jan 10' }, { end: '2027-01-01' }, { goal: 0 }, { goal: 2.5 }, { goal: 2001 },
    { hours: -1 }, { hours: 10001 }, { hours: '3' }, { todos: Array(31).fill({ text: 'x', done: false }) },
    { finished: 'no' }, { extra: true }, { updatedAt: T0 }, { createdAt: T0 },
  ]) {
    await assertFails(setDoc(ref, mine(override)), JSON.stringify(override).slice(0, 80));
  }
  await assertFails(setDoc(ref, without(mine(), 'todos')), 'missing field');
  await assertFails(setDoc(doc(as('alice'), 'users/alice/mine/bad_id!'), mine()), 'bad entry id');
});

test('createdAt of a Tracker entry cannot change, and end cannot move before start', async () => {
  const ref = doc(as('alice'), 'users/alice/mine/abc123');
  await assertSucceeds(setDoc(ref, mine()));
  await assertFails(updateDoc(ref, { createdAt: T0, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref, { end: '2027-01-01', updatedAt: serverTimestamp() }));
});

// ---- Feedback: users/{uid}/feedback/{opportunityId} ----
const vote = (overrides = {}) => ({ vote: 'down', reason: 'Too far away. I want online ones.', updatedAt: serverTimestamp(), ...overrides });

test('a user can give, change, list and remove their own thumbs up and down', async () => {
  const ref = doc(as('alice'), 'users/alice/feedback/us-davidson-fellows-scholarship-2027');
  await assertSucceeds(setDoc(ref, vote()));
  await assertSucceeds(setDoc(ref, without(vote({ vote: 'up' }), 'reason')));
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/feedback/x'), without(vote(), 'reason')));
  await assertSucceeds(getDocs(collection(as('alice'), 'users/alice/feedback')));
  await assertSucceeds(deleteDoc(ref));
});

test("a user cannot see or change someone else's feedback", async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users/bob/feedback/x'), vote({ updatedAt: T0 })));
  await assertFails(getDocs(collection(as('alice'), 'users/bob/feedback')));
  await assertFails(getDoc(doc(as('alice'), 'users/bob/feedback/x')));
  await assertFails(setDoc(doc(as('alice'), 'users/bob/feedback/y'), vote()));
  await assertFails(deleteDoc(doc(as('alice'), 'users/bob/feedback/x')));
  await assertFails(getDoc(doc(guest(), 'users/bob/feedback/x')));
});

test('bad feedback is refused', async () => {
  const ref = doc(as('alice'), 'users/alice/feedback/tx-stem-scholarship');
  for (const override of [
    { vote: 'meh' }, { vote: 1 }, { reason: '' }, { reason: 'x'.repeat(501) }, { reason: 5 },
    { vote: 'up' }, // a "why" only goes with a thumbs down
    { title: 'Copied listing' }, { updatedAt: T0 },
  ]) {
    await assertFails(setDoc(ref, vote(override)), JSON.stringify(override).slice(0, 80));
  }
  await assertFails(setDoc(ref, without(vote(), 'vote')), 'missing vote');
  await assertFails(setDoc(doc(as('alice'), 'users/alice/feedback/Bad_ID!'), vote()), 'bad id');
});

test('every other collection is denied by default', async () => {
  await assertFails(setDoc(doc(as('alice'), 'anything/else'), { a: 1 }));
  await assertFails(getDoc(doc(as('alice'), 'anything/else')));
});
