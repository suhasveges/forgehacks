// Google sign-up and sign-in through the Auth emulator's pretend Google pop-up.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Run through `npm run test:ui` (ForgeHacks folder), which starts the emulators and sets these.
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(AUTH || '') || !/^(127\.0\.0\.1|localhost):\d+$/.test(FS || '')) {
  throw new Error('Run this through `npm run test:ui` so it uses the local emulators.');
}
const OUT = fileURLToPath(new URL('./screenshots', import.meta.url));
mkdirSync(OUT, { recursive: true });
const YEAR = new Date().getFullYear();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => {
  window.__WAYPOINT_EMULATORS__ = hosts;
}, { auth: `http://${AUTH}`, firestore: FS });
await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:5050/'); // hosting emulator port from firebase.json
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');

async function googlePopup(trigger, { newAccount }) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), trigger()]);
  await popup.waitForLoadState();
  if (newAccount) {
    await popup.getByText('Add new account').click();
    await popup.locator('#autogen-button').click(); // fills a random email and name
    await popup.screenshot({ path: `${OUT}/12-google-popup.png` });
    await popup.getByText('Sign in with Google.com').click();
  } else {
    await popup.locator('.mdc-list-item').first().click(); // the account created above
  }
}

// 1) "Sign up with Google" on step 1: Google first, then the two profile steps
await page.locator('.site-header').getByRole('button', { name: 'Sign up' }).click();
await googlePopup(() => prof.getByRole('button', { name: 'Sign up with Google' }).click(), { newAccount: true });
await page.waitForFunction(() => document.querySelector('#account-title').textContent === 'Finish your profile');
console.log('• ok: after Google, a new student goes to "Finish your profile"; name prefilled from Google:',
  JSON.stringify(await prof.getByLabel('Your name').inputValue()));
await prof.getByLabel('Your name').fill('Ana Ruiz');
await prof.getByLabel('Birth year').fill(String(YEAR - 15));
await prof.getByLabel('Grade').selectOption({ label: '9th grade' });
await prof.locator('[data-submit]').click();
await dlg.getByText('Competitions', { exact: true }).click();
await dlg.locator('.chip', { hasText: /^Math$/ }).click();
await prof.getByRole('button', { name: 'Save my profile' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
console.log('• ok: Google sign-up done:', await dlg.locator('[data-done-text]').textContent());
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.querySelector('.account-first')?.textContent === 'Ana');
console.log('• ok: header shows', await page.locator('.account-first').textContent(), '(name from the profile, not Google)');

// 2) Sign out, sign back in with Google: existing profile, dialog closes
await page.getByRole('button', { name: 'Sign out' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await page.getByRole('button', { name: 'Sign in' }).first().click();
await googlePopup(() => dlg.locator('[data-view="signin"]').getByRole('button', { name: 'Sign in with Google' }).click(), { newAccount: false });
await dlg.waitFor({ state: 'hidden' });
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
console.log('• ok: Google sign-in with an existing profile closes the dialog');

// 3) A brand-new Google user from the Sign in button gets "Finish your profile"
await page.getByRole('button', { name: 'Sign out' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await page.getByRole('button', { name: 'Sign in' }).first().click();
await googlePopup(() => dlg.locator('[data-view="signin"]').getByRole('button', { name: 'Sign in with Google' }).click(), { newAccount: true });
await page.waitForFunction(() => document.querySelector('#account-title').textContent === 'Finish your profile');
const accountStepHidden = await prof.locator('[data-step="account"]').isHidden();
if (!accountStepHidden) errors.push('email/password step should be hidden for a signed-in Google user');
console.log('• ok: new Google user from Sign in sees "Finish your profile" without the email/password step');
await page.waitForTimeout(300);
await dlg.screenshot({ path: `${OUT}/13-finish-profile.png` });

console.log('page errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
