// A Google account from the app's first test page (Dec 20) has a leftover users/{uid} document
// holding only { name, updatedAt }. Waypoint must not treat that as a finished profile (an empty
// "Your profile" form, matches for every grade, and saves the rules refuse). It asks the profile
// questions instead, with the name filled in, and saving replaces the leftover with a real profile.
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
const DOCS = `http://${FS}/v1/projects/forgehacks-2026/databases/(default)/documents`;
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }; // emulator only: skips the rules
const log = (...a) => console.log('•', ...a);
const expect = async (cond, msg) => { if (!(await cond)) throw new Error('FAILED: ' + msg); log('ok:', msg); };

await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => { window.__WAYPOINT_EMULATORS__ = hosts; }, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://127.0.0.1:5050/');
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
const title = () => page.locator('#account-title').textContent();

// A Google login, as the first test page made one
const [popup] = await Promise.all([
  page.waitForEvent('popup'),
  page.getByRole('button', { name: 'Sign in' }).first().click().then(() =>
    dlg.locator('[data-view="signin"]').getByRole('button', { name: 'Sign in with Google' }).click()),
]);
await popup.waitForLoadState();
await popup.getByText('Add new account').click();
await popup.locator('#autogen-button').click();
await popup.getByText('Sign in with Google.com').click();
await page.waitForFunction(() => document.querySelector('#account-title').textContent === 'Finish signing up');
const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/projects/forgehacks-2026/accounts:query`, { method: 'POST', headers: OWNER, body: '{}' });
const [{ localId: uid }] = (await res.json()).userInfo;

// ...and the leftover document that page wrote
await fetch(`${DOCS}/users/${uid}`, {
  method: 'PATCH', headers: OWNER,
  body: JSON.stringify({ fields: { name: { stringValue: 'Jo Early' }, updatedAt: { timestampValue: '2026-12-20T20:00:00Z' } } }),
});
await page.reload();
await page.waitForFunction(() => document.body.dataset.auth !== 'loading');
await page.waitForTimeout(500);

// Before the fix the header showed the Google name, and clicking it opened an empty "Your profile".
if (await page.locator('.account-name').isVisible()) await page.locator('.account-name').click();
log('state:', await page.evaluate(() => document.body.dataset.auth), '| title:', await title(), '| name box:', JSON.stringify(await prof.getByLabel('Your name').inputValue()), '| grade:', await prof.getByLabel('Grade').inputValue() || '(empty)');
await expect(title().then((t) => t !== 'Your profile'), 'a leftover document is not shown as an empty "Your profile" form');
await expect(prof.locator('[data-step="about"]').isVisible(), '...the profile questions are asked instead');
await expect(prof.getByLabel('Your name').inputValue().then((v) => v === 'Jo Early'), '...with the old name filled in');
await expect(page.locator('main.app').isHidden(), '...and no matches are shown until the grade is known');
await expect(prof.locator('[data-lede]').textContent().then((t) => !/cancels sign-up/.test(t)), '...without saying closing cancels sign-up (the account exists)');
await dlg.screenshot({ path: `${OUT}/20-leftover-profile.png` });

await prof.getByLabel('Birth year').fill(String(YEAR - 16));
await prof.getByLabel('Grade').selectOption({ label: '11th grade' });
await prof.getByLabel('State').selectOption({ label: 'Ohio' });
await prof.locator('[data-submit]').click();
await dlg.getByText('Scholarships', { exact: true }).click();
await dlg.locator('.chip', { hasText: /^Writing$/ }).click();
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.locator('[data-submit]').click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible', timeout: 10000 });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');

const saved = (await (await fetch(`${DOCS}/users/${uid}`, { headers: OWNER })).json()).fields;
await expect(!('name' in saved) && saved.displayName?.stringValue === 'Jo Early' && saved.state?.stringValue === 'OH', 'saving replaces the leftover with a real profile');

await page.reload();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await page.locator('.account-name').click();
await expect(title().then((t) => t === 'Your profile'), 'after a reload, the name opens "Your profile"');
await expect(prof.getByLabel('Your name').inputValue().then((v) => v === 'Jo Early'), '...with the name');
await expect(prof.getByLabel('Grade').locator('option:checked').textContent().then((t) => t === '11th grade'), '...the grade');
await expect(prof.getByLabel('State').inputValue().then((v) => v === 'OH'), '...the state');
await expect(dlg.locator('.chip:has(input[value="writing"]:checked)').count().then((n) => n === 1), '...and the interests');

console.log('\npage errors:', errors.length ? errors : 'none');
await browser.close();
if (errors.length) process.exit(1);
