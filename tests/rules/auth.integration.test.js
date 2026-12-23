// End-to-end tests for public/js/auth.js: the real sign-up / sign-in code, running against the
// local Auth and Firestore emulators with the real firestore.rules. Nothing touches the real project.
// Run from the ForgeHacks folder:  npm run test:auth   (see tests/rules/README.md)
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { AUTH_HOST, PROJECT, wipeEmulators, adminGet } from './emulator-env.js';

const { auth, usingEmulators } = await import('../../public/js/firebase.js');
const waypoint = await import('../../public/js/auth.js');
const { TERMS_VERSION } = await import('../../public/js/profile-schema.js');
const { createUserWithEmailAndPassword } = await import('firebase/auth');
// Every new account agrees to the Terms of Service (the box on the last sign-up step).
const signUp = (args) => waypoint.signUpWithEmail({ agreedToTerms: true, ...args });

const YEAR = new Date().getFullYear();
const goodProfile = (overrides = {}) => ({
  displayName: 'Maya Lopez',
  birthYear: YEAR - 16,
  gradYear: YEAR + 2,
  state: 'TX',
  county: 'Harris',
  opportunityTypes: ['scholarship', 'internship'],
  interests: ['coding', 'ai'],
  ...overrides,
});
const PASSWORD = 'correct-horse-9';

async function rejectsWith(promise, code) {
  await assert.rejects(promise, (err) => {
    assert.equal(err.name, 'WaypointError', `expected WaypointError, got ${err}`);
    assert.equal(err.code, code);
    assert.ok(err.message && !err.message.includes('Firebase'), `message should be student-friendly: ${err.message}`);
    return true;
  });
}

before(() => assert.equal(usingEmulators, true));
beforeEach(async () => {
  await waypoint.signOutUser();
  await wipeEmulators();
});

test('email sign-up creates the account, saves a clean profile and sends a verification email', async () => {
  const { user, profileSaved } = await signUp({
    email: ' maya@example.com ', password: PASSWORD, profile: goodProfile({ displayName: '  Maya   Lopez ' }),
  });
  assert.equal(profileSaved, true);
  assert.equal(user.email, 'maya@example.com');
  assert.equal(user.emailVerified, false);

  const profile = await waypoint.loadProfile();
  assert.equal(profile.displayName, 'Maya Lopez');
  assert.deepEqual(profile.interests, ['coding', 'ai']);
  assert.equal(profile.schemaVersion, 1);
  assert.ok(profile.createdAt?.toMillis() > 0, 'server timestamp saved');
  assert.equal('email' in profile, false, 'email stays in Auth, not the profile');

  const codes = await (await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
  assert.ok(codes.oobCodes.some((c) => c.email === 'maya@example.com' && c.requestType === 'VERIFY_EMAIL'));
});

test('bad answers are rejected before any account is created', async () => {
  await assert.rejects(
    waypoint.signUpWithEmail({ email: 'kid@example.com', password: 'short', profile: goodProfile({ birthYear: YEAR - 10, interests: [] }) }),
    (err) => {
      assert.equal(err.code, 'waypoint/invalid-profile');
      assert.ok(err.fieldErrors.birthYear && err.fieldErrors.interests && err.fieldErrors.credentials);
      assert.ok(err.fieldErrors.terms, 'not agreeing to the Terms is reported too');
      return true;
    },
  );
  assert.equal(auth.currentUser, null);
  await rejectsWith(waypoint.signInWithEmail('kid@example.com', 'short'), 'auth/invalid-credential');
});

test('sign-up without agreeing to the Terms is refused before any account is created', async () => {
  for (const agreedToTerms of [false, undefined, 'yes']) {
    await assert.rejects(
      waypoint.signUpWithEmail({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile(), agreedToTerms }),
      (err) => {
        assert.equal(err.code, 'waypoint/invalid-profile');
        assert.deepEqual(Object.keys(err.fieldErrors), ['terms'], `only the Terms box is wrong (agreedToTerms: ${agreedToTerms})`);
        return true;
      },
    );
  }
  assert.equal(auth.currentUser, null);
  await rejectsWith(waypoint.signInWithEmail('maya@example.com', PASSWORD), 'auth/invalid-credential');
});

test('the profile records which Terms were agreed to and when, and edits keep it', async () => {
  await signUp({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  const first = await waypoint.loadProfile();
  assert.equal(first.termsVersion, TERMS_VERSION);
  assert.ok(first.termsAcceptedAt?.toMillis() > 0, 'agreement time comes from the server');
  await waypoint.updateMyProfile({ goals: 'Build robots that help farmers.' });
  const after = await waypoint.loadProfile();
  assert.equal(after.termsVersion, TERMS_VERSION);
  assert.equal(after.termsAcceptedAt.toMillis(), first.termsAcceptedAt.toMillis(), 'editing the profile keeps the original agreement');
});

test('a second account with the same email gets a friendly error', async () => {
  await signUp({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  await waypoint.signOutUser();
  await rejectsWith(
    signUp({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() }),
    'auth/email-already-in-use',
  );
});

test('email sign-in: wrong password is refused, right password reports the profile exists', async () => {
  await signUp({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  await waypoint.signOutUser();
  await rejectsWith(waypoint.signInWithEmail('maya@example.com', 'wrong-password'), 'auth/invalid-credential');
  const { user, needsProfile } = await waypoint.signInWithEmail('maya@example.com', PASSWORD);
  assert.equal(user.email, 'maya@example.com');
  assert.equal(needsProfile, false);
});

test('an account without a profile (like a new Google user) is told to finish it, then can', async () => {
  await createUserWithEmailAndPassword(auth, 'noprofile@example.com', PASSWORD);
  await waypoint.signOutUser();
  const { needsProfile } = await waypoint.signInWithEmail('noprofile@example.com', PASSWORD);
  assert.equal(needsProfile, true);
  assert.equal(await waypoint.loadProfile(), null);
  await rejectsWith(waypoint.completeProfile(goodProfile({ state: 'Texas' }), { agreedToTerms: true }), 'waypoint/invalid-profile');
  await rejectsWith(waypoint.completeProfile(goodProfile()), 'waypoint/invalid-profile'); // no Terms agreement
  assert.equal(await waypoint.loadProfile(), null, 'nothing saved without the agreement');
  await waypoint.completeProfile(goodProfile(), { agreedToTerms: true });
  const saved = await waypoint.loadProfile();
  assert.equal(saved.displayName, 'Maya Lopez');
  assert.equal(saved.termsVersion, TERMS_VERSION);
});

test('updating the profile re-checks it, removes cleared fields and keeps createdAt', async () => {
  await signUp({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  const before = await waypoint.loadProfile();
  await waypoint.updateMyProfile({ interests: ['music'], county: '' });
  const after = await waypoint.loadProfile();
  assert.deepEqual(after.interests, ['music']);
  assert.equal('county' in after, false);
  assert.equal(after.createdAt.toMillis(), before.createdAt.toMillis());
  await rejectsWith(waypoint.updateMyProfile({ birthYear: YEAR - 5 }), 'waypoint/invalid-profile');
});

test('signed-out calls fail clearly', async () => {
  await rejectsWith(waypoint.loadProfile(), 'waypoint/signed-out');
  await rejectsWith(waypoint.updateMyProfile({ interests: ['art'] }), 'waypoint/signed-out');
});

test('password reset answers the same for known and unknown emails', async () => {
  await signUp({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  await waypoint.signOutUser();
  const known = await waypoint.resetPassword('maya@example.com');
  const unknown = await waypoint.resetPassword('nobody@example.com');
  assert.equal(known, unknown);
});

test('deleting the account removes saved items, feedback, Tracker entries, the profile and the login', async () => {
  const { user } = await signUp({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  const uid = user.uid;
  const { saveOpportunity, addMine, setFeedback } = await import('../../public/js/tracker.js');
  await saveOpportunity('tx-stem-scholarship');
  await setFeedback('us-davidson-fellows-scholarship-2027', 'down', 'Too far away');
  assert.ok(await adminGet(`users/${uid}/feedback/us-davidson-fellows-scholarship-2027`), 'feedback written (passes the rules)');
  const entryId = await addMine({ title: 'Food Drive', type: 'community', start: '2027-01-10', end: null, goal: 20, hours: 2, todos: [{ text: 'Call', done: true }] });
  assert.ok(await adminGet(`users/${uid}/saved/tx-stem-scholarship`));
  assert.ok(await adminGet(`users/${uid}/mine/${entryId}`), 'Tracker entry written (passes the rules)');
  await waypoint.deleteMyAccount();
  assert.equal(auth.currentUser, null);
  await rejectsWith(waypoint.signInWithEmail('maya@example.com', PASSWORD), 'auth/invalid-credential');
  assert.equal(await adminGet(`users/${uid}`), null);
  assert.equal(await adminGet(`users/${uid}/saved/tx-stem-scholarship`), null, 'saved items deleted too');
  assert.equal(await adminGet(`users/${uid}/mine/${entryId}`), null, 'Tracker entries deleted too');
  assert.equal(await adminGet(`users/${uid}/feedback/us-davidson-fellows-scholarship-2027`), null, 'feedback deleted too');
});
