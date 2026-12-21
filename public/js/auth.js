// Sign-in and profile helpers for Waypoint.
// No page loads this file yet: the homepage is a design draft. When we add
// sign-in back, import what you need, for example:
//   import { signInWithGoogle, onUserChanged } from './js/auth.js';
// Firestore rules allow each signed-in user to read and write only
// users/{their uid}, which is what saveProfile and loadProfile use.
import { auth, db } from './firebase.js';
import {
  GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, onAuthStateChanged, signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { doc, setDoc, getDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

// Each function returns a promise; catch it to show the error message.
export const signInWithGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
export const signInWithEmail = (email, password) => signInWithEmailAndPassword(auth, email, password);
export const createAccount = (email, password) => createUserWithEmailAndPassword(auth, email, password);
export const signOutUser = () => signOut(auth);

// Calls callback(user) now and whenever someone signs in or out; user is null when signed out.
export const onUserChanged = (callback) => onAuthStateChanged(auth, callback);

function profileRef() {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in before reading or saving a profile.');
  return doc(db, 'users', user.uid);
}

// Saves fields (for example { grade: 10, interests: ['robotics'] }) into the
// signed-in user's profile, keeping fields it does not mention.
export async function saveProfile(fields) {
  await setDoc(profileRef(), { ...fields, updatedAt: serverTimestamp() }, { merge: true });
}

// Returns the signed-in user's profile, or null if they have not saved one.
export async function loadProfile() {
  const snap = await getDoc(profileRef());
  return snap.exists() ? snap.data() : null;
}
