// Saved opportunities and application tracking for the signed-in student. No UI yet.
//
//   import { saveOpportunity, setStatus, watchSaved } from './js/tracker.js';
//
// Each saved item lives at users/{uid}/saved/{opportunityId}, so only its owner can see it
// (firestore.rules). It stores only the student's progress: the opportunity itself (title,
// deadline, steps) comes from the opportunity data, looked up by opportunityId.
//   status          where the application is (TRACKER_STATUSES)
//   note            optional private note, up to 500 characters
//   completedSteps  ids of checklist steps they have finished (step ids come from the opportunity)
import { db } from './firebase.js';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, onSnapshot,
  serverTimestamp, arrayUnion, arrayRemove,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { WaypointError, toWaypointError, requireUser } from './auth.js';

export const TRACKER_STATUSES = ['saved', 'in-progress', 'submitted', 'accepted', 'not-selected'];
export const MAX_NOTE_LENGTH = 500;
export const MAX_STEPS = 20;

const ID_RE = /^[a-z0-9-]{1,80}$/; // opportunity and step ids, e.g. 'txstem-scholarship-2027'

function checkId(id, what = 'opportunity') {
  if (typeof id !== 'string' || !ID_RE.test(id)) {
    throw new WaypointError(`That ${what} id is not valid.`, { code: 'waypoint/invalid-id' });
  }
}

function savedRef(opportunityId) {
  const user = requireUser();
  checkId(opportunityId);
  return doc(db, 'users', user.uid, 'saved', opportunityId);
}

const run = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    throw toWaypointError(err);
  }
};

// Saves an opportunity (status 'saved'). Saving one that is already saved changes nothing.
export function saveOpportunity(opportunityId) {
  const ref = savedRef(opportunityId);
  return run(async () => {
    if ((await getDoc(ref)).exists()) return;
    await setDoc(ref, {
      status: 'saved',
      completedSteps: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}

export function setStatus(opportunityId, status) {
  const ref = savedRef(opportunityId);
  if (!TRACKER_STATUSES.includes(status)) {
    throw new WaypointError('Pick a status from the list.', { code: 'waypoint/invalid-status' });
  }
  return run(() => updateDoc(ref, { status, updatedAt: serverTimestamp() }));
}

// Saves a private note; an empty note removes it.
export function setNote(opportunityId, note) {
  const ref = savedRef(opportunityId);
  const text = typeof note === 'string' ? note.trim() : '';
  if (text.length > MAX_NOTE_LENGTH) {
    throw new WaypointError(`Keep notes to ${MAX_NOTE_LENGTH} characters or fewer.`, { code: 'waypoint/note-too-long' });
  }
  return run(async () => {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new WaypointError('Save this opportunity first.', { code: 'waypoint/not-saved' });
    const { note: _old, ...rest } = snap.data();
    // Rewrite the whole item so an empty note is removed rather than stored as ''.
    await setDoc(ref, { ...rest, ...(text ? { note: text } : {}), updatedAt: serverTimestamp() });
  });
}

// Marks a checklist step done (done = true) or not done (done = false).
export function setStepDone(opportunityId, stepId, done) {
  const ref = savedRef(opportunityId);
  checkId(stepId, 'step');
  return run(async () => {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new WaypointError('Save this opportunity first.', { code: 'waypoint/not-saved' });
    const steps = snap.data().completedSteps || [];
    if (done && !steps.includes(stepId) && steps.length >= MAX_STEPS) {
      throw new WaypointError('Too many steps on one opportunity.', { code: 'waypoint/too-many-steps' });
    }
    await updateDoc(ref, {
      completedSteps: done ? arrayUnion(stepId) : arrayRemove(stepId),
      updatedAt: serverTimestamp(),
    });
  });
}

export function unsaveOpportunity(opportunityId) {
  const ref = savedRef(opportunityId);
  return run(() => deleteDoc(ref));
}

const toItem = (d) => ({ opportunityId: d.id, ...d.data() });
const byRecent = (a, b) => (b.updatedAt?.toMillis?.() ?? Infinity) - (a.updatedAt?.toMillis?.() ?? Infinity);

// Returns all saved items, most recently changed first:
// [{ opportunityId, status, note?, completedSteps, createdAt, updatedAt }]
export function listSaved() {
  const user = requireUser();
  return run(async () => (await getDocs(collection(db, 'users', user.uid, 'saved'))).docs.map(toItem).sort(byRecent));
}

// Calls callback(items) now and on every change (for a live tracker or calendar).
// Returns a function that stops listening; call it when the student signs out.
export function watchSaved(callback, onError = console.error) {
  const user = requireUser();
  return onSnapshot(
    collection(db, 'users', user.uid, 'saved'),
    (snap) => callback(snap.docs.map(toItem).sort(byRecent)),
    (err) => onError(toWaypointError(err)),
  );
}
