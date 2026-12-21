// Automatic tests for firestore.rules, run on the Firebase emulator (a fake, empty database
// on your computer). Nothing here touches the real ForgeHacks database.
// Run from the ForgeHacks folder: see tests/rules/README.md.
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const RULES = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8');
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-forgehacks',
    firestore: { rules: RULES, host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

const as = (uid) => env.authenticatedContext(uid).firestore();
const guest = () => env.unauthenticatedContext().firestore();

test('a user can write and read their own profile', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice'), { name: 'Alice' }));
  await assertSucceeds(getDoc(doc(as('alice'), 'users/alice')));
});

test("a user cannot read or write someone else's profile", async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users/bob'), { name: 'Bob' }));
  await assertFails(getDoc(doc(as('alice'), 'users/bob')));
  await assertFails(setDoc(doc(as('alice'), 'users/bob'), { name: 'hacked' }));
});

test('signed-out visitors cannot read or write profiles', async () => {
  await assertFails(getDoc(doc(guest(), 'users/alice')));
  await assertFails(setDoc(doc(guest(), 'users/alice'), { name: 'x' }));
});

test('every other collection is denied by default', async () => {
  await assertFails(setDoc(doc(as('alice'), 'anything/else'), { a: 1 }));
  await assertFails(getDoc(doc(as('alice'), 'anything/else')));
});
