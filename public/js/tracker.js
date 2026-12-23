// What the signed-in student keeps: saved matches and the Tracker. Used by js/app-home.js.
//
// Saved matches
// Each saved item lives at users/{uid}/saved/{opportunityId}, so only its owner can see it
// (firestore.rules). It stores only the student's progress: the opportunity itself (title,
// deadline, steps) comes from the opportunity data, looked up by opportunityId.
//   status          where the application is (TRACKER_STATUSES)
//   note            optional private note, up to 500 characters
//   completedSteps  ids of checklist steps they have finished (step ids come from the opportunity)
//
// The Tracker (opportunities the student got into or is doing) lives at users/{uid}/mine/{autoId}:
//   title, type, org, matchId (the opportunity it came from, or null), start / end ('YYYY-MM-DD'
//   or null), goal (hours or null), hours, todos [{ text, done }], finished.
import { db } from './firebase.js';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, onSnapshot,
  serverTimestamp, arrayUnion, arrayRemove, writeBatch,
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

// ---------- The Tracker ----------
export const MAX_TODOS = 30;
const MINE_FIELDS = ['title', 'type', 'org', 'matchId', 'start', 'end', 'goal', 'hours', 'todos', 'finished'];
const mineCol = () => collection(db, 'users', requireUser().uid, 'mine');
function mineRef(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(id)) {
    throw new WaypointError('That Tracker entry id is not valid.', { code: 'waypoint/invalid-id' });
  }
  return doc(mineCol(), id);
}
// Only the fields firestore.rules allows, with each to-do cut down to { text, done }.
function mineData(entry) {
  const data = Object.fromEntries(MINE_FIELDS.map((k) => [k, entry[k] ?? null]));
  data.org = data.org || '';
  data.hours = data.hours || 0;
  data.finished = Boolean(data.finished);
  data.todos = (entry.todos || []).slice(0, MAX_TODOS).map((t) => ({ text: String(t.text).slice(0, 120), done: Boolean(t.done) }));
  return data;
}

// Every Tracker entry: [{ id, title, type, ... }], oldest first (the order they were added).
export function listMine() {
  return run(async () => (await getDocs(mineCol())).docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0)));
}

// A new entry id, made on this device (no network), so the page can show the entry at once.
export const newMineId = () => doc(mineCol()).id;

// Adds an entry (with an id from newMineId, or a new one) and returns its id. With fromSaved, the
// saved match is removed in the same write ("I got in"), so it is never in both places or lost.
export function addMine(entry, { id = newMineId(), fromSaved = null } = {}) {
  const ref = mineRef(id);
  const batch = writeBatch(db);
  batch.set(ref, { ...mineData(entry), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  if (fromSaved) batch.delete(savedRef(fromSaved));
  return run(async () => { await batch.commit(); return ref.id; });
}

// Rewrites an entry's fields (createdAt is kept by updateDoc).
export function updateMine(id, entry) {
  const ref = mineRef(id);
  return run(() => updateDoc(ref, { ...mineData(entry), updatedAt: serverTimestamp() }));
}

export function removeMine(id) {
  const ref = mineRef(id);
  return run(() => deleteDoc(ref));
}


// ---------- Feedback: thumbs up and thumbs down on a match ----------
// users/{uid}/feedback/{opportunityId}: { vote: 'up' | 'down', reason? (only with 'down', up to
// 500 characters), updatedAt }. Only its owner can see it (firestore.rules). js/personalize.js
// learns from it in the browser; it is never shown on the page or sent anywhere else.
export const MAX_REASON_LENGTH = 500;
const feedbackCol = () => collection(db, 'users', requireUser().uid, 'feedback');
function feedbackRef(opportunityId) {
  checkId(opportunityId);
  return doc(feedbackCol(), opportunityId);
}

// vote 'up' or 'down'; reason is the student's optional "why" for a thumbs down.
export function setFeedback(opportunityId, vote, reason = '') {
  const ref = feedbackRef(opportunityId);
  if (vote !== 'up' && vote !== 'down') {
    throw new WaypointError('Pick thumbs up or thumbs down.', { code: 'waypoint/invalid-vote' });
  }
  const text = vote === 'down' && typeof reason === 'string' ? reason.trim() : '';
  if (text.length > MAX_REASON_LENGTH) {
    throw new WaypointError(`Keep it to ${MAX_REASON_LENGTH} characters or fewer.`, { code: 'waypoint/reason-too-long' });
  }
  return run(() => setDoc(ref, { vote, ...(text ? { reason: text } : {}), updatedAt: serverTimestamp() }));
}

export function clearFeedback(opportunityId) {
  const ref = feedbackRef(opportunityId);
  return run(() => deleteDoc(ref));
}

// [{ opportunityId, vote, reason?, updatedAt }]
export function listFeedback() {
  return run(async () => (await getDocs(feedbackCol())).docs.map(toItem));
}

// Forgets every thumbs up and down (Settings > Show hidden matches again).
export function clearAllFeedback() {
  return run(async () => {
    const docs = (await getDocs(feedbackCol())).docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  });
}
