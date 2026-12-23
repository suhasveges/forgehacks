// Layout and small-screen checks found in a hand test on 2026-12-23:
// - a 360px phone never scrolls sideways (the Calendar tab used to stick out by 9px),
// - small link-style buttons are at least 24px tall (WCAG 2.2 target size),
// - a calendar month with no deadlines names the next one and has a button that goes to its month.
import { chromium } from 'playwright';
import { OPPORTUNITIES } from '../../public/js/opportunities-data.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(AUTH || '') || !/^(127\.0\.0\.1|localhost):\d+$/.test(FS || '')) {
  throw new Error('Run this through `npm run test:ui` so it uses the local emulators.');
}
const HOME = 'http://127.0.0.1:5050/';
const log = (...a) => console.log('•', ...a);
const consoleErrors = [];
const expect = async (cond, msg) => { if (!(await cond)) throw new Error('FAILED: ' + msg); log('ok:', msg); };

await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
await ctx.addInitScript((hosts) => { window.__WAYPOINT_EMULATORS__ = hosts; window.waypointSeed = 7; }, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
page.on('pageerror', (e) => consoleErrors.push(String(e)));
const sideways = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await expect(sideways().then((s) => !s), 'phone, signed out: the page does not scroll sideways');
// The signed-out samples are drawn from the real listings (js/about-samples.js), not made up.
const real = new Set(OPPORTUNITIES.map((o) => o.title));
const routeTitles = await page.locator('[data-sample-route] h2.stop-title').allTextContents();
await expect(routeTitles.length === 4 && routeTitles.every((t) => real.has(t)), `signed out: the sample route shows 4 real listings (${routeTitles.join(', ')})`);
await expect(page.locator('[data-sample-match] h3').textContent().then((t) => real.has(t)), 'signed out: the sample match is a real listing');
await expect(page.locator('[data-sample-calendar] .cal-deadline').count().then((n) => n > 0), 'signed out: the sample calendar marks real deadlines');
await expect(page.locator('main.about').textContent().then((t) => !/Bayou City|Lone Star Climate|Found on 3 sites|school districts, museums/.test(t)), 'signed out: none of the old made-up samples or claims');

// Sign up a 10th grader in Texas
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
await page.getByRole('button', { name: 'Sign up free' }).click();
await prof.getByLabel('Email').fill('lee@example.com');
await prof.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await prof.locator('[data-submit]').click();
await prof.getByLabel('Your name').fill('Lee Park');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 15));
await prof.getByLabel('Grade').selectOption({ label: '10th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await prof.locator('[data-submit]').click();
await dlg.getByText('Scholarships', { exact: true }).click();
await dlg.locator('.chip', { hasText: /^Coding$/ }).click();
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');

for (const tab of ['matches', 'tracker', 'calendar']) {
  await page.locator(`[data-tab="${tab}"]`).click();
  await expect(sideways().then((s) => !s), `phone, ${tab}: the page does not scroll sideways`);
}
await expect(page.locator('[data-tab="calendar"]').boundingBox().then((b) => b.x + b.width <= 360), 'phone: the Calendar tab is fully on screen');

// Small buttons: "Why you match and what to do", and the Tracker's Edit / Mark finished / Remove
await page.locator('[data-tab="matches"]').click();
await expect(page.locator('[data-why-match]').first().boundingBox().then((b) => b.height >= 24), '"Why you match and what to do" is at least 24px tall');
await page.locator('[data-tab="tracker"]').click();
await page.locator('[data-mine-add]').click();
await page.locator('#mine-title').fill('Robotics club');
await page.locator('[data-mine-submit]').click();
for (const sel of ['[data-edit]', '[data-finish]', '[data-remove]']) {
  await expect(page.locator(sel).first().boundingBox().then((b) => b.height >= 24), `Tracker ${sel} is at least 24px tall`);
}
// With a Tracker entry, the Tracker tab shows its count badge: the widest the tabs get.
for (const tab of ['matches', 'tracker', 'calendar']) {
  await page.locator(`[data-tab="${tab}"]`).click();
  await expect(sideways().then((s) => !s), `phone, ${tab}, with the Tracker count showing: the page does not scroll sideways`);
}
await expect(page.locator('[data-tab="calendar"]').boundingBox().then((b) => b.x + b.width <= 360), 'phone, with the Tracker count showing: the Calendar tab is fully on screen');

// Calendar: step forward to a month with no deadlines that has a later one, then use its button
await page.locator('[data-tab="calendar"]').click();
const nextMonth = page.locator('[data-month="1"]');
let found = false;
for (let i = 0; i < 18 && !found; i++) {
  found = await page.locator('[data-month-go]').count() > 0;
  if (!found) await nextMonth.click();
}
await expect(found, 'some month with no deadlines points to a later one (a Show <month> button)');
const go = page.locator('[data-month-go]');
await expect(page.locator('[data-due-list]').textContent().then((t) => /No deadlines from your matches this month\. The next one is .+/.test(t)), '...and names the next deadline');
const label = (await go.textContent()).replace('Show ', '');
await go.click();
await expect(page.locator('[data-month-name]').textContent().then((t) => t === label), `...its button goes to ${label}`);
await expect(page.locator('[data-due-list] li').first().evaluate((li) => !li.classList.contains('board-empty')), '...which lists at least one deadline');
await expect(page.locator('[data-tab="calendar"]').getAttribute('aria-current').then((v) => v === 'page'), '...and stays on the Calendar tab');

console.log('page errors:', consoleErrors.length ? consoleErrors : 'none');
await browser.close();
if (consoleErrors.length) process.exit(1);
