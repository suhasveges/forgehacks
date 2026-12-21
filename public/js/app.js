import { auth, db } from './firebase.js';
import {
  GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword,
  createUserWithEmailAndPassword, onAuthStateChanged, signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { doc, setDoc, getDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const $ = (id) => document.getElementById(id);
const say = (msg, bad = false) => { $('status').textContent = msg; $('status').className = bad ? 'bad' : 'good'; };

$('google').onclick = () => signInWithPopup(auth, new GoogleAuthProvider()).catch((e) => say(e.message, true));

let mode = 'in';
$('email-form').querySelectorAll('button').forEach((b) => { b.onclick = () => { mode = b.dataset.mode; }; });
$('email-form').onsubmit = async (e) => {
  e.preventDefault();
  const email = $('email').value, password = $('password').value;
  try {
    if (mode === 'up') await createUserWithEmailAndPassword(auth, email, password);
    else await signInWithEmailAndPassword(auth, email, password);
  } catch (err) { say(err.message, true); }
};

$('save').onclick = async () => {
  const ref = doc(db, 'users', auth.currentUser.uid);
  try {
    await setDoc(ref, { name: auth.currentUser.displayName || auth.currentUser.email, updatedAt: serverTimestamp() }, { merge: true });
    const snap = await getDoc(ref);
    say(`Firestore works: saved and read back "${snap.data().name}".`);
  } catch (err) { say(err.message, true); }
};
$('out').onclick = () => signOut(auth);

onAuthStateChanged(auth, (user) => {
  $('signed-out').hidden = !!user;
  $('signed-in').hidden = !user;
  if (user) { $('who').textContent = user.displayName || user.email; say('Auth works.'); }
});
