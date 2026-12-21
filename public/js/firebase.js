// Firebase setup for Waypoint. Import { app, auth, db, usingEmulators } from this file.
// This web config is safe to be public: Firebase protects data with
// firestore.rules, not by hiding these values. Never put AI API keys here.
//
// On your own computer (http://localhost:5050 from `firebase emulators:start`) the site talks
// to the local emulators, so test accounts and test data never reach the real project.
// The emulator UI at http://localhost:4000 shows those fake accounts and data.
// Ports match firebase.json. Tests can override them with globalThis.__WAYPOINT_EMULATORS__.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, connectAuthEmulator } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCSyvu4LUIC4CmAct5UtVscdPUjDOiV1IY',
  authDomain: 'forgehacks-2026.firebaseapp.com',
  projectId: 'forgehacks-2026',
  storageBucket: 'forgehacks-2026.firebasestorage.app',
  messagingSenderId: '752370118924',
  appId: '1:752370118924:web:368115cf68a705ff0b9929',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const override = globalThis.__WAYPOINT_EMULATORS__;
const onLocalhost = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
export const usingEmulators = Boolean(override) || onLocalhost;

if (usingEmulators) {
  const authUrl = override?.auth || 'http://127.0.0.1:9099';
  const [fsHost, fsPort] = (override?.firestore || '127.0.0.1:8080').split(':');
  connectAuthEmulator(auth, authUrl, { disableWarnings: true });
  connectFirestoreEmulator(db, fsHost, Number(fsPort));
  console.info('[Waypoint] Using local Firebase emulators (test data only).');
}
