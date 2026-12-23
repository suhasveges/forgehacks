// The tour: offered on the welcome screen after sign-up and in Settings; walks through the
// app one part at a time with Next / Back, outlines each part, switches tabs when needed,
// and Esc / End tour / Done all end it, go back to the tab you were on and put the keyboard
// on the Settings button.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(AUTH || '') || !/^(127\.0\.0\.1|localhost):\d+$/.test(FS || '')) {
  throw new Error('Run this through `npm run test:ui` so it uses the local emulators.');
}
const OUT = fileURLToPath(new URL('./screenshots', import.meta.url));
mkdirSync(OUT, { recursive: true });
const HOME = 'http://127.0.0.1:5050/';
const log = (...a) => console.log('•', ...a);
const consoleErrors = [];
const expect = async (cond, msg) => { if (!(await cond)) throw new Error('FAILED: ' + msg); log('ok:', msg); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => { window.__WAYPOINT_EMULATORS__ = hosts; }, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));

await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

const tour = page.locator('#tour');
const count = () => tour.locator('[data-tour-count]').textContent();
const tourTitle = () => tour.locator('#tour-title').textContent();
const outlined = () => page.evaluate(() => [...document.querySelectorAll('.tour-target')].map((e) => e.dataset.tab || e.className.split(' ')[0] || e.tagName));
const currentTab = () => page.evaluate(() => document.querySelector('.site-nav [aria-current="page"]')?.dataset.tab);
const focusIsSettings = () => page.evaluate(() => document.activeElement?.matches('.nav-settings'));

// ---------- Sign up: the welcome screen offers the tour ----------
await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
const done = dlg.locator('[data-view="done"]');
const next = () => prof.locator('[data-submit]').click();
await page.getByRole('button', { name: 'Sign up free' }).click();
await prof.getByLabel('Email').fill('tour@example.com');
await prof.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await next();
await prof.getByLabel('Your name').fill('Ana Reyes');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 16));
await prof.getByLabel('Grade').selectOption({ label: '11th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await next();
await dlg.getByText('Scholarships', { exact: true }).click();
for (const t of ['Robotics', 'Environment']) await dlg.locator('.chip', { hasText: new RegExp(`^${t}$`) }).click();
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.getByRole('button', { name: 'Create account' }).click();
await done.waitFor({ state: 'visible' });
await expect(done.getByRole('button', { name: 'Take the tour' }).isVisible(), 'the welcome screen after sign-up offers the tour');
await done.getByRole('button', { name: 'Take the tour' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');

// ---------- Step through it ----------
await expect(tour.isVisible(), 'the tour starts and the sign-up dialog closes');
await expect(dlg.isVisible().then((v) => !v), '...(the sign-up dialog is closed)');
await expect(count().then((t) => t === 'Step 1 of 8'), 'it starts at step 1 of 8');
await expect(tour.getByRole('button', { name: 'Back' }).isHidden(), '...with no Back button on the first step');
await expect(outlined().then((o) => o.join() === 'matches'), '...and outlines the Matches tab');
await expect(page.evaluate(() => document.activeElement?.dataset.tour === 'next'), '...with the keyboard on Next');
await page.screenshot({ path: `${OUT}/tour-01-matches.png` });

const seen = [await tourTitle()];
const tabs = [await currentTab()];
for (let i = 2; i <= 8; i++) {
  await page.keyboard.press('Enter'); // Next, from the keyboard
  await expect(count().then((t) => t === `Step ${i} of 8`), `Enter goes to step ${i}`);
  await expect(outlined().then((o) => o.length === 1), `...and one part is outlined (${(await outlined())[0]})`);
  seen.push(await tourTitle());
  tabs.push(await currentTab());
  if (i === 4) await page.screenshot({ path: `${OUT}/tour-02-match.png` });
  if (i === 5) await page.screenshot({ path: `${OUT}/tour-03-tracker.png` });
}
await expect(seen.join('|') === 'Matches|Your numbers|Kinds of opportunities|A match|Tracker|Calendar|Your profile|Settings', `the steps cover ${seen.join(', ')}`);
await expect(tabs.slice(0, 6).join() === 'matches,matches,matches,matches,tracker,calendar', 'it switches to the Tracker and Calendar tabs for their steps');
await expect(tour.getByRole('button', { name: 'Done' }).isVisible(), 'the last step says Done');
await tour.getByRole('button', { name: 'Back' }).click();
await expect(count().then((t) => t === 'Step 7 of 8'), 'Back goes one step back');
await tour.getByRole('button', { name: 'Next' }).click();
await tour.getByRole('button', { name: 'Done' }).click();
await expect(tour.isHidden(), 'Done ends the tour');
await expect(outlined().then((o) => o.length === 0), '...removes the outline');
await expect(currentTab().then((t) => t === 'matches'), '...goes back to the tab you were on (Matches)');
await expect(focusIsSettings(), '...and puts the keyboard on the Settings button');

// ---------- From Settings, starting on another tab; Esc ends it ----------
await page.locator('.site-nav').getByRole('button', { name: /^Calendar/ }).click();
await page.locator('.site-header').getByRole('button', { name: 'Settings', exact: true }).click();
await dlg.locator('[data-view="settings"]').getByRole('button', { name: /^Take the tour/ }).click();
await expect(tour.isVisible().then(async (v) => v && !(await dlg.isVisible())), 'Settings > Take the tour starts it and closes Settings');
await expect(count().then((t) => t === 'Step 1 of 8'), '...from step 1');
await page.keyboard.press('Escape');
await expect(tour.isHidden(), 'Esc ends the tour');
await expect(currentTab().then((t) => t === 'calendar'), '...and goes back to Calendar, where you started');
await expect(focusIsSettings(), '...with the keyboard on Settings');

// End tour, and a phone
await page.setViewportSize({ width: 390, height: 844 });
await page.locator('.site-header').getByRole('button', { name: 'Settings' }).click();
await dlg.locator('[data-view="settings"]').getByRole('button', { name: /^Take the tour/ }).click();
await tour.getByRole('button', { name: 'Next' }).click();
await page.waitForTimeout(400);
const box = await tour.boundingBox();
await expect(box && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844, 'on a phone the tour card fits on screen');
await page.screenshot({ path: `${OUT}/tour-04-phone.png` });
await tour.getByRole('button', { name: 'End tour' }).click();
await expect(tour.isHidden(), 'End tour ends it');
await expect(page.evaluate(() => document.documentElement.scrollWidth <= 390), '...and nothing scrolls sideways on a phone');

// The welcome screen for an edit (not a sign-up) doesn't offer the tour
await page.setViewportSize({ width: 1280, height: 900 });
await page.locator('.account-name').click();
for (let i = 0; i < 6 && !(await done.isVisible()); i++) {
  await prof.locator('[data-submit]').click();
  await page.waitForTimeout(300);
}
await done.waitFor({ state: 'visible' });
await expect(done.getByRole('button', { name: 'Take the tour' }).isHidden(), 'after saving profile changes, the tour is not offered again');

console.log('\nunexpected console errors:', consoleErrors.length ? consoleErrors : 'none');
await browser.close();
if (consoleErrors.length) process.exit(1);
