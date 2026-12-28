// Sign-up, sign-in and profile functions for Waypoint. No UI yet: a page imports these.
//
//   import { signUpWithEmail, signInWithGoogle, completeProfile } from './js/auth.js';
//
// Flows:
//   Email sign-up:  signUpWithEmail({ email, password, profile, agreedToTerms })  -> account + profile in one step
//   Google sign-in: signInWithGoogle() -> { user, needsProfile }; if needsProfile, show the
//                   profile form and call completeProfile(profile, { agreedToTerms }), or
//                   cancelUnfinishedSignUp() if they stop before finishing
// A new account needs agreedToTerms: true (the "I agree to the Terms of Service" box). The profile
// then stores which version was agreed to and when; firestore.rules refuses a new profile without it.
//   Email sign-in:  signInWithEmail(email, password) -> { user, needsProfile }
//
// Every function returns a promise. On failure it throws a WaypointError whose .message is
// safe to show the student and whose .fieldErrors (if any) says which form field is wrong.
// The fields asked for, and why, are in profile-schema.js. Firestore rules check them again
// on the server, so a modified browser cannot save bad or extra data.
import { auth, db } from './firebase.js';
import {
  GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, onAuthStateChanged, signOut, sendEmailVerification,
  sendPasswordResetEmail, updateProfile, deleteUser,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import {
  doc, setDoc, getDoc, deleteDoc, serverTimestamp, collection, getDocs, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { validateProfile, checkCredentials, isCompleteProfile, SCHEMA_VERSION, TERMS_VERSION, TERMS_REQUIRED } from './profile-schema.js';

export class WaypointError extends Error {
  constructor(message, { code = 'waypoint/error', fieldErrors = null, cause } = {}) {
    super(message, { cause });
    this.name = 'WaypointError';
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

// Plain-language messages for the Firebase errors a student can actually hit.
const MESSAGES = {
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/invalid-email': 'That email address does not look right.',
  'auth/weak-password': 'Choose a stronger password (at least 8 characters).',
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/popup-closed-by-user': 'The Google window was closed before sign-in finished.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site.',
  'auth/account-exists-with-different-credential': 'This email already uses a different sign-in method.',
  'auth/requires-recent-login': 'For your security, sign in again and then retry.',
  // This web address isn't on Firebase's authorized domains list (npm run check:live catches it).
  'auth/unauthorized-domain': 'Google sign-in is not set up for this web address yet. Sign in with your email and password instead.',
  'auth/operation-not-allowed': 'This way of signing in is turned off right now. Try the other one.',
  'permission-denied': 'That change was not allowed. Check your answers and try again.',
};

// Projects without "email enumeration protection" (and the emulator) say whether the email or
// the password was wrong. Report both as one code so a page can't reveal which emails have accounts.
const SAME_AS_INVALID_CREDENTIAL = ['auth/wrong-password', 'auth/user-not-found'];

export function toWaypointError(err) {
  if (err instanceof WaypointError) return err;
  let code = err?.code || 'waypoint/unknown';
  if (SAME_AS_INVALID_CREDENTIAL.includes(code)) code = 'auth/invalid-credential';
  return new WaypointError(MESSAGES[code] || 'Something went wrong. Try again.', { code, cause: err });
}

export function requireUser() {
  const user = auth.currentUser;
  if (!user) throw new WaypointError('Sign in first.', { code: 'waypoint/signed-out' });
  return user;
}

const profileRef = (uid) => doc(db, 'users', uid);

function checkedProfile(profile) {
  const result = validateProfile(profile);
  if (!result.ok) {
    throw new WaypointError('Some answers need fixing.', { code: 'waypoint/invalid-profile', fieldErrors: result.errors });
  }
  return result.value;
}

// Is there any document at users/{uid}? (Even a leftover one: an account with one is never deleted.)
async function hasProfile(uid) {
  return (await getDoc(profileRef(uid))).exists();
}

// Is there a whole profile (see isCompleteProfile), so the student can skip the profile questions?
async function hasFinishedProfile(uid) {
  const snap = await getDoc(profileRef(uid));
  return snap.exists() && isCompleteProfile(snap.data());
}

// ---- Sign up and sign in ----

// Creates an email account and saves the profile. Everything is checked BEFORE the account is
// created (including the Terms agreement), so a typo in the form never leaves a half-made account behind.
// Returns { user, profileSaved }. If profileSaved is false the account exists but the profile
// write failed (e.g. network); show the form again and call completeProfile.
export async function signUpWithEmail({ email, password, profile, agreedToTerms = false }) {
  const credentialErrors = checkCredentials(email, password);
  const profileResult = validateProfile(profile);
  if (credentialErrors.length || !profileResult.ok || agreedToTerms !== true) {
    const fieldErrors = { ...profileResult.errors };
    if (credentialErrors.length) fieldErrors.credentials = credentialErrors.join(' ');
    if (agreedToTerms !== true) fieldErrors.terms = TERMS_REQUIRED;
    throw new WaypointError('Some answers need fixing.', { code: 'waypoint/invalid-profile', fieldErrors });
  }

  let user;
  try {
    ({ user } = await createUserWithEmailAndPassword(auth, email.trim(), password));
  } catch (err) {
    throw toWaypointError(err);
  }

  // Name on the Auth account too, so emails from Firebase can greet them. Not critical.
  updateProfile(user, { displayName: profileResult.value.displayName }).catch(() => {});
  // Verification email: we don't block sign-up on it, but the app can check user.emailVerified.
  sendEmailVerification(user).catch(() => {});

  try {
    await writeNewProfile(user.uid, profileResult.value);
    return { user, profileSaved: true };
  } catch (err) {
    console.error('Profile save failed after sign-up', err);
    return { user, profileSaved: false };
  }
}

export async function signInWithEmail(email, password) {
  try {
    const { user } = await signInWithEmailAndPassword(auth, String(email).trim(), password);
    return { user, needsProfile: !(await hasFinishedProfile(user.uid)) };
  } catch (err) {
    throw toWaypointError(err);
  }
}

// Google gives us a verified email and a name. New Google users still need the profile form.
export async function signInWithGoogle() {
  try {
    const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
    return { user, needsProfile: !(await hasFinishedProfile(user.uid)) };
  } catch (err) {
    throw toWaypointError(err);
  }
}

export async function signOutUser() {
  await signOut(auth);
}

// Cancels a sign-up that was never finished. The Google window creates a Firebase login as soon
// as a student picks their account, before they answer the profile questions. If they stop
// there, this deletes that login so no half-made account is left behind, then signs out.
// It first checks the database: an account that has a profile is never deleted, only signed out.
// If the check or the delete fails (e.g. no connection), the student is just signed out.
export async function cancelUnfinishedSignUp() {
  const user = auth.currentUser;
  if (!user) return;
  try {
    if (!(await hasProfile(user.uid))) await deleteUser(user);
  } catch (err) {
    console.warn('Could not remove the unfinished sign-up', err);
  }
  await signOut(auth).catch(() => {});
}

// Calls callback(user) now and whenever someone signs in or out; user is null when signed out.
export const onUserChanged = (callback) => onAuthStateChanged(auth, callback);

// Always reports success, even for unknown emails, so nobody can test which emails have accounts.
export async function resetPassword(email) {
  try {
    await sendPasswordResetEmail(auth, String(email).trim());
  } catch (err) {
    if (['auth/invalid-email', 'auth/too-many-requests', 'auth/network-request-failed'].includes(err?.code)) {
      throw toWaypointError(err);
    }
  }
  return 'If that email has an account, a reset link is on its way.';
}

export async function resendVerificationEmail() {
  try {
    await sendEmailVerification(requireUser());
  } catch (err) {
    throw toWaypointError(err);
  }
}

// ---- Profile ----

// Only called once the student has agreed to the Terms, so the agreement is saved with the profile.
async function writeNewProfile(uid, value) {
  await setDoc(profileRef(uid), {
    ...value,
    schemaVersion: SCHEMA_VERSION,
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

// Saves the profile for a signed-in user who does not have one yet (Google sign-up, or an
// email sign-up whose profile save failed). If a profile exists, it is updated instead.
// A new profile needs { agreedToTerms: true }.
export async function completeProfile(profile, { agreedToTerms = false } = {}) {
  const user = requireUser();
  const value = checkedProfile(profile);
  try {
    const snap = await getDoc(profileRef(user.uid));
    if (snap.exists() && isCompleteProfile(snap.data())) return await updateMyProfile(profile);
    if (agreedToTerms !== true) {
      throw new WaypointError('Some answers need fixing.', { code: 'waypoint/invalid-profile', fieldErrors: { terms: TERMS_REQUIRED } });
    }
    // A leftover from the first test page ({ name, updatedAt }) can't be updated into a profile
    // (the rules want its createdAt), so it is removed and the real profile is made in its place.
    // Saves and Tracker entries live in their own collections and are not touched.
    if (snap.exists()) await deleteDoc(profileRef(user.uid));
    await writeNewProfile(user.uid, value);
  } catch (err) {
    throw toWaypointError(err);
  }
}

// Returns the signed-in user's profile, or null if they have not saved one.
export async function loadProfile() {
  const user = requireUser();
  try {
    const snap = await getDoc(profileRef(user.uid));
    return snap.exists() ? snap.data() : null;
  } catch (err) {
    throw toWaypointError(err);
  }
}

// Changes some answers, e.g. updateMyProfile({ interests: ['robotics', 'ai'] }).
// The whole profile is re-checked and rewritten, so an optional field set to '' or null is removed.
// The Terms agreement is copied over unchanged (firestore.rules refuses any edit to it).
export async function updateMyProfile(changes) {
  const user = requireUser();
  try {
    const snap = await getDoc(profileRef(user.uid));
    if (!snap.exists()) throw new WaypointError('Finish your profile first.', { code: 'waypoint/no-profile' });
    const { schemaVersion, createdAt, updatedAt, termsVersion, termsAcceptedAt, ...current } = snap.data();
    const value = checkedProfile({ ...current, ...changes });
    await setDoc(profileRef(user.uid), {
      ...value,
      schemaVersion: SCHEMA_VERSION,
      // Profiles made before the Terms existed have neither field; Firestore refuses undefined values.
      ...(termsVersion !== undefined && { termsVersion }),
      ...(termsAcceptedAt !== undefined && { termsAcceptedAt }),
      createdAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw toWaypointError(err);
  }
}

// Deletes saved opportunities, the profile and the account (students can leave and take their data with them).
// Firebase requires a recent sign-in; if it was too long ago this throws
// code 'auth/requires-recent-login' and the page should ask them to sign in again.
export async function deleteMyAccount() {
  const user = requireUser();
  // Check first, so we never delete the profile and then fail to delete the account.
  const lastSignIn = Date.parse(user.metadata?.lastSignInTime || '');
  if (!(Date.now() - lastSignIn < 5 * 60 * 1000)) {
    throw new WaypointError(MESSAGES['auth/requires-recent-login'], { code: 'auth/requires-recent-login' });
  }
  try {
    // Firestore does not delete sub-collections with their parent, so remove saved items, feedback and
    // Tracker entries first.
    for (const name of ['saved', 'mine', 'feedback']) {
      const docs = (await getDocs(collection(db, 'users', user.uid, name))).docs;
      for (let i = 0; i < docs.length; i += 400) {
        const batch = writeBatch(db);
        docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
    await deleteDoc(profileRef(user.uid));
    await deleteUser(user);
  } catch (err) {
    throw toWaypointError(err);
  }
}
