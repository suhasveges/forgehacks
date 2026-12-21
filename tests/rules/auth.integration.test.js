// End-to-end tests for public/js/auth.js: the real sign-up / sign-in code, running against the
// local Auth and Firestore emulators with the real firestore.rules. Nothing touches the real project.
// Run from the ForgeHacks folder:  npm run test:auth   (see tests/rules/README.md)
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = 'forgehacks-2026'; // matches public/js/firebase.js; the emulator copy only

// Safety: refuse to run unless both emulators are on this computer.
const isLocal = (h) => /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(h || '');
if (!isLocal(AUTH_HOST) || !isLocal(FS_HOST)) {
  throw new Error('Run these tests through `npm run test:auth` so they use the local emulators.');
}
globalThis.__WAYPOINT_EMULATORS__ = { auth: `http://${AUTH_HOST}`, firestore: FS_HOST };

const { auth, usingEmulators } = await import('../../public/js/firebase.js');
const waypoint = await import('../../public/js/auth.js');
const { createUserWithEmailAndPassword } = await import('firebase/auth');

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

async function wipeEmulators() {
  await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
}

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
  const { user, profileSaved } = await waypoint.signUpWithEmail({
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
      return true;
    },
  );
  assert.equal(auth.currentUser, null);
  await rejectsWith(waypoint.signInWithEmail('kid@example.com', 'short'), 'auth/invalid-credential');
});

test('a second account with the same email gets a friendly error', async () => {
  await waypoint.signUpWithEmail({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  await waypoint.signOutUser();
  await rejectsWith(
    waypoint.signUpWithEmail({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() }),
    'auth/email-already-in-use',
  );
});

test('email sign-in: wrong password is refused, right password reports the profile exists', async () => {
  await waypoint.signUpWithEmail({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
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
  await rejectsWith(waypoint.completeProfile(goodProfile({ state: 'Texas' })), 'waypoint/invalid-profile');
  await waypoint.completeProfile(goodProfile());
  assert.equal((await waypoint.loadProfile()).displayName, 'Maya Lopez');
});

test('updating the profile re-checks it, removes cleared fields and keeps createdAt', async () => {
  await waypoint.signUpWithEmail({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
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
  await waypoint.signUpWithEmail({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  await waypoint.signOutUser();
  const known = await waypoint.resetPassword('maya@example.com');
  const unknown = await waypoint.resetPassword('nobody@example.com');
  assert.equal(known, unknown);
});

test('deleting the account removes the profile and the login', async () => {
  const { user } = await waypoint.signUpWithEmail({ email: 'maya@example.com', password: PASSWORD, profile: goodProfile() });
  const uid = user.uid;
  await waypoint.deleteMyAccount();
  assert.equal(auth.currentUser, null);
  await rejectsWith(waypoint.signInWithEmail('maya@example.com', PASSWORD), 'auth/invalid-credential');
  const res = await fetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}`, {
    headers: { Authorization: 'Bearer owner' }, // emulator admin access, to check the document is gone
  });
  assert.equal(res.status, 404);
});
