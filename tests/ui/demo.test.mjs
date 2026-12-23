// "Try it as a sample student" (js/demo.js): the real app with the sample profile, no account,
// nothing sent to the database, everything forgotten on leaving.
import { chromium } from 'playwright';
import { findMatches } from '../../public/js/matching.js';
import { SAMPLE } from '../../public/js/about-samples.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(AUTH || '') || !/^(127\.0\.0\.1|localhost):\d+$/.test(FS || '')) {
  throw new Error('Run this through `npm run test:ui` so it uses the local emulators.');
}
const HOME = 'http://127.0.0.1:5050/';
const log = (...a) => console.log('•', ...a);
const pageErrors = [];
const expect = async (cond, msg) => { if (!(await cond)) throw new Error('FAILED: ' + msg); log('ok:', msg); };

await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => { window.__WAYPOINT_EMULATORS__ = hosts; window.waypointSeed = 7; }, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
page.on('pageerror', (e) => pageErrors.push(String(e)));
// Every request to the database or the sign-in service while in the sample
let dbRequests = [];
page.on('request', (r) => { if (r.url().includes(FS) || r.url().includes(AUTH)) dbRequests.push(r.url().split('?')[0]); });

const app = page.locator('main.app');
const savedCount = () => app.locator('.stat-button[data-view="saved"] strong').textContent();

await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
const tryIt = page.getByRole('button', { name: 'Try it as a sample student' });
await expect(tryIt.isVisible(), 'signed out: "Try it as a sample student" is on the page');
dbRequests = [];
await tryIt.click();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await expect(app.isVisible().then(async (v) => v && await page.locator('main.about').isHidden()), 'the sample opens the real app');
await expect(page.locator('[data-demo-banner]').isVisible(), '...with a banner saying it is a sample');
await expect(page.locator('[data-demo-banner]').textContent().then((t) => /Nothing you do here is saved/.test(t)), '...and that nothing is saved');
await expect(page.locator('.site-header [data-open="edit"]').isHidden().then(async (h) => h && await page.locator('.site-header [data-open="settings"]').isHidden()), 'no profile or Settings buttons (there is no account)');
const expected = findMatches(SAMPLE);
await expect(app.locator('.stat-button[data-view="all"] strong').textContent().then((t) => t === String(expected.length)), `shows the sample student's real matches (${expected.length})`);

// Use it: save, thumbs down, Tracker
await app.locator('[data-save]').first().click();
await expect(savedCount().then((t) => t === '1'), 'Save works in the sample');
await app.locator('[data-vote$=":down"]').nth(1).click();
await app.locator('[data-why-form] button[type="submit"]').click();
await expect(app.locator('[data-match-status]').textContent().then((t) => t.startsWith('Hidden:')), 'thumbs down hides a match in the sample');
await page.locator('[data-tab="tracker"]').click();
await page.locator('[data-mine-add]').click();
await page.locator('#mine-title').fill('Robotics club');
await page.locator('[data-mine-submit]').click();
await expect(page.locator('[data-tracker-count]').textContent().then((t) => t === '1'), 'adding to the Tracker works in the sample');
await page.locator('[data-tab="calendar"]').click();
await page.locator('[data-tab="matches"]').click();
await app.locator('[data-why-match]').first().click();
await expect(page.locator('#why-dialog').isVisible(), '"Why you match" opens in the sample');
await page.locator('[data-why-close]').click();
await page.waitForTimeout(500);
await expect(page.locator('[data-sync-alert]').isHidden(), 'no "couldn\'t save" alert: the sample never tries to write');
await expect(dbRequests.length === 0, `nothing was sent to the database or sign-in service (${dbRequests.length} requests)`);

// Leave: back to the signed-out page; trying again starts clean
await page.getByRole('button', { name: 'Leave the sample' }).click();
await expect(page.waitForFunction(() => document.body.dataset.auth === 'signed-out').then(() => true), 'Leave the sample goes back to the signed-out page');
await expect(app.isHidden().then(async (h) => h && await page.locator('main.about').isVisible()), '...the app is hidden again');
await tryIt.click();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await expect(savedCount().then((t) => t === '0'), 'trying again starts clean (the save is forgotten)');
await expect(page.locator('[data-tracker-count]').isHidden(), '...and the Tracker is empty');

// Phone: the banner fits
await page.setViewportSize({ width: 360, height: 780 });
await expect(page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: the sample with its banner does not scroll sideways');
await page.setViewportSize({ width: 1280, height: 900 });

// Sign up from the banner: the sample ends, sign-up opens, and the new account starts clean
await app.locator('[data-save]').first().click(); // a sample save that must not carry over
await page.locator('[data-demo-banner]').getByRole('button', { name: 'Sign up free' }).click();
const prof = page.locator('#account-dialog [data-view="profile"]');
await expect(prof.isVisible(), 'Sign up free in the banner opens sign-up');
await expect(page.evaluate(() => document.body.dataset.auth === 'signed-out' && !('demo' in document.body.dataset)), '...and ends the sample');
await prof.getByLabel('Email').fill('sam@example.com');
await prof.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await prof.locator('[data-submit]').click();
await prof.getByLabel('Your name').fill('Sam Diaz');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 15));
await prof.getByLabel('Grade').selectOption({ label: '10th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await prof.locator('[data-submit]').click();
await page.locator('#account-dialog').getByText('Scholarships', { exact: true }).click();
await page.locator('#account-dialog .chip', { hasText: /^Coding$/ }).click();
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.getByRole('button', { name: 'Create account' }).click();
await page.locator('#account-dialog [data-view="done"]').waitFor({ state: 'visible' });
await page.locator('#account-dialog').getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await expect(page.locator('[data-demo-banner]').isHidden(), 'after signing up: no sample banner');
await expect(page.locator('.site-header [data-open="edit"]').isVisible(), '...the profile button is back');
await expect(page.locator('.account-first').textContent().then((t) => t === 'Sam'), '...with the new name');
await expect(savedCount().then((t) => t === '0'), '...and nothing from the sample carried over');
await app.locator('[data-save]').first().click();
await page.waitForTimeout(800);
await expect(page.locator('[data-sync-alert]').isHidden(), '...and a save in the real account works');

console.log('page errors:', pageErrors.length ? pageErrors : 'none');
await browser.close();
if (pageErrors.length) process.exit(1);
