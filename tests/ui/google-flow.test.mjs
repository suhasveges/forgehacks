// Google sign-up and sign-in through the Auth emulator's pretend Google pop-up.
// The Google window creates a Firebase login straight away, so these check that Waypoint does
// NOT treat that as an account until the profile steps are done, and that stopping early
// (closing the dialog) removes the login again, while a finished account is never removed.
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
const log = (...a) => console.log('•', ...a);
const expect = async (cond, msg) => { if (!(await cond)) throw new Error('FAILED: ' + msg); log('ok:', msg); };
// Sign out lives in Settings now: open Settings from the header, then press Sign out.
const signOut = async () => {
  await page.locator('.site-header').getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('#account-dialog [data-view="settings"]').getByRole('button', { name: /^Sign out/ }).click();
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => {
  window.__WAYPOINT_EMULATORS__ = hosts;
}, { auth: `http://${AUTH}`, firestore: FS });
await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

// Emails of every login in the Auth emulator
async function logins() {
  const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/projects/forgehacks-2026/accounts:query`, {
    method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: '{}',
  });
  const { userInfo = [] } = await res.json();
  return userInfo.map((u) => u.email);
}

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:5050/'); // hosting emulator port from firebase.json
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
const header = page.locator('.site-header');
const title = () => page.locator('#account-title').textContent();

async function googlePopup(trigger, { newAccount }) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), trigger()]);
  await popup.waitForLoadState();
  if (newAccount) {
    await popup.getByText('Add new account').click();
    await popup.locator('#autogen-button').click(); // fills a random email and name
    await popup.screenshot({ path: `${OUT}/12-google-popup.png` });
    await popup.getByText('Sign in with Google.com').click();
    return;
  }
  await popup.locator('.mdc-list-item').first().click(); // the account created above
}

// Waits for "Finish signing up" and returns the Google email it names.
async function pendingEmail() {
  await page.waitForFunction(() => document.querySelector('#account-title').textContent === 'Finish signing up');
  const lede = await prof.locator('[data-lede]').textContent();
  return lede.match(/signing up as (\S+@\S+)\. Answer/)?.[1];
}

async function gone(email) {
  for (let i = 0; i < 20; i++) {
    if (!(await logins()).includes(email)) return true;
    await page.waitForTimeout(150);
  }
  return false;
}

async function looksSignedOut(when) {
  await expect(page.evaluate(() => document.body.dataset.auth !== 'signed-in'), `${when}: not treated as signed in yet`);
  await expect(header.getByRole('button', { name: 'Sign up' }).isVisible(), `${when}: header still shows Sign up`);
  await expect(header.locator('.account-name').isHidden(), `${when}: no name or Sign out in the header`);
  await expect(page.locator('main.app').isHidden(), `${when}: the app is not shown`);
}

// 1) "Sign up with Google": Google only gives us the email; the profile steps come next,
//    and the account counts only after "Create account".
await header.getByRole('button', { name: 'Sign up' }).click();
await googlePopup(() => prof.getByRole('button', { name: 'Sign up with Google' }).click(), { newAccount: true });
const anaEmail = await pendingEmail();
await expect(Boolean(anaEmail), `the dialog names the Google email (${anaEmail})`);
await expect(prof.locator('[data-step="account"]').isHidden(), 'after Google, the email/password step is skipped');
await expect(prof.locator('[data-step="about"]').isVisible(), '...and the About you questions are asked');
await expect(prof.locator('[data-lede]').textContent().then((t) => /cancels sign-up/.test(t)), '...and says closing cancels sign-up');
await looksSignedOut('mid Google sign-up');
await page.waitForTimeout(300);
await dlg.screenshot({ path: `${OUT}/13-finish-signup.png` });
await prof.getByLabel('Your name').fill('Ana Ruiz');
await prof.getByLabel('Birth year').fill(String(YEAR - 15));
await prof.getByLabel('Grade').selectOption({ label: '9th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await prof.locator('[data-submit]').click();
await expect(title().then((t) => t === 'What are you looking for?'), 'step 2 is the interests');
await looksSignedOut('on the last step');
await dlg.getByText('Competitions', { exact: true }).click();
await dlg.locator('.chip', { hasText: /^Math$/ }).click();
// A Google sign-up has to agree to the Terms too, on the same last step
await prof.getByRole('button', { name: 'Create account' }).click();
await expect(dlg.locator('#err-terms').isVisible(), 'a Google sign-up also has to tick the Terms of Service box');
await looksSignedOut('without the Terms box');
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await expect(dlg.locator('[data-done-text]').textContent().then((t) => t === 'Welcome to Waypoint, Ana.'), 'Create account finishes sign-up and welcomes by name');
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await page.waitForFunction(() => document.querySelector('.account-first')?.textContent === 'Ana');
await expect(page.locator('main.app').isVisible(), 'only now is the student signed in (name in header, app shown)');
await expect(logins().then((l) => l.includes(anaEmail)), 'the finished account exists');

// Settings for a Google account: no password to change, everything else is there
await page.locator('.site-header').getByRole('button', { name: 'Settings', exact: true }).click();
const settings = dlg.locator('[data-view="settings"]');
await settings.waitFor({ state: 'visible' });
await expect(settings.getByRole('button', { name: /^Change password/ }).isHidden(), 'Google accounts have no Change password in Settings');
await expect(settings.getByRole('button', { name: /^Sign out/ }).isVisible(), '...but do have Sign out');
await page.keyboard.press('Escape');

// 2) Sign out, sign back in with Google: existing profile, dialog closes, nothing deleted
await signOut();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await page.getByRole('button', { name: 'Sign in' }).first().click();
await googlePopup(() => dlg.locator('[data-view="signin"]').getByRole('button', { name: 'Sign in with Google' }).click(), { newAccount: false });
await dlg.waitFor({ state: 'hidden' });
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await page.waitForTimeout(500);
await expect(page.evaluate(() => document.body.dataset.auth === 'signed-in'), 'Google sign-in with an existing account closes the dialog and stays signed in');
await expect(logins().then((l) => l.includes(anaEmail)), 'closing the dialog never deletes a finished account');

// 3) "Sign up with Google", then close the dialog: sign-up is cancelled and the login removed
await signOut();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await header.getByRole('button', { name: 'Sign up' }).click();
await googlePopup(() => prof.getByRole('button', { name: 'Sign up with Google' }).click(), { newAccount: true });
const quitterEmail = await pendingEmail();
await expect(logins().then((l) => l.includes(quitterEmail)), '(the Google window did create a login)');
await dlg.getByRole('button', { name: 'Close' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await expect(gone(quitterEmail), 'closing before Create account cancels sign-up: the login is deleted');
await looksSignedOut('after cancelling');

// 4) A brand-new Google user from the Sign in button also has to finish signing up; Esc cancels too
await page.getByRole('button', { name: 'Sign in' }).first().click();
await googlePopup(() => dlg.locator('[data-view="signin"]').getByRole('button', { name: 'Sign in with Google' }).click(), { newAccount: true });
const newEmail = await pendingEmail();
await expect(prof.locator('[data-step="account"]').isHidden(), 'new Google user from Sign in gets the profile steps, not the email/password step');
await looksSignedOut('new Google user from Sign in');

// 5) Reloading in the middle brings the steps back (still not signed in)
await page.reload();
await expect(pendingEmail().then((e) => e === newEmail), 'after a reload mid sign-up, "Finish signing up" opens again for the same Google account');
await looksSignedOut('after the reload');
await page.keyboard.press('Escape');
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await expect(gone(newEmail), 'Esc also cancels: that login is deleted');
await expect(logins().then((l) => l.length === 1 && l[0] === anaEmail), 'only the finished account is left');

console.log('page errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
