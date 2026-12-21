// Firebase setup for ForgeHacks. Import { app, auth, db } from this file.
// This web config is safe to be public: Firebase protects data with
// firestore.rules, not by hiding these values. Never put AI API keys here.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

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
