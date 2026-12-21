// Shared setup for the *.integration.test.js files: points public/js/firebase.js at the local
// emulators and refuses to run otherwise, so these tests can never touch real accounts or data.
export const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
export const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
export const PROJECT = 'forgehacks-2026'; // matches public/js/firebase.js; the emulator copy only

const isLocal = (h) => /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(h || '');
if (!isLocal(AUTH_HOST) || !isLocal(FS_HOST)) {
  throw new Error('Run these tests through `npm run test:auth` so they use the local emulators.');
}
globalThis.__WAYPOINT_EMULATORS__ = { auth: `http://${AUTH_HOST}`, firestore: FS_HOST };

// Deletes every test account and document in the emulators.
export async function wipeEmulators() {
  await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
}

// Reads a document with emulator admin access (bypasses rules), to check what is really stored.
export async function adminGet(path) {
  const res = await fetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
    headers: { Authorization: 'Bearer owner' },
  });
  return res.status === 404 ? null : res.json();
}
