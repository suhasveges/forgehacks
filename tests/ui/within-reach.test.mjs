// "Within reach" below the matches (js/within-reach.js), in the sample student (a 10th grader in
// Texas), so it needs no account.
import { chromium } from 'playwright';
import { findMatches } from '../../public/js/matching.js';
import { SAMPLE } from '../../public/js/about-samples.js';
import { findWithinReach, groupWithinReach } from '../../public/js/within-reach.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(AUTH || '') || !/^(127\.0\.0\.1|localhost):\d+$/.test(FS || '')) {
  throw new Error('Run this through `npm run test:ui` so it uses the local emulators.');
}
const log = (...a) => console.log('•', ...a);
const pageErrors = [];
const expect = async (cond, msg) => { if (!(await cond)) throw new Error('FAILED: ' + msg); log('ok:', msg); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => { window.__WAYPOINT_EMULATORS__ = hosts; window.waypointSeed = 7; }, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
page.on('pageerror', (e) => pageErrors.push(String(e)));
await page.goto('http://127.0.0.1:5050/');
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await page.getByRole('button', { name: 'Try it as a sample student' }).click();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
const app = page.locator('main.app');
const box = app.locator('[data-reach]');

const matches = findMatches(SAMPLE);
const later = findWithinReach(SAMPLE, undefined, new Date(), new Set(matches.map((m) => m.id)));
const ofKind = (t) => later.filter((m) => m.type === t);

await app.locator('[data-filter="scholarship"]').click();
const want = groupWithinReach(ofKind('scholarship'));
await expect(box.isVisible(), 'Scholarships: "Within reach" shows below the matches');
await expect(box.locator('.reach-title').textContent().then((t) => t === `Within reach: ${ofKind('scholarship').length} more scholarships`), `...counting ${ofKind('scholarship').length} more scholarships`);
await expect(box.locator('.reach-group').allTextContents().then((t) => JSON.stringify(t) === JSON.stringify(want.map((g) => g.title))), `...in groups: ${want.map((g) => g.title).join(' / ')}`);
const names = await box.locator('.title-button').allTextContents();
await expect(Promise.resolve(JSON.stringify(names) === JSON.stringify(want.flatMap((g) => g.items.map((m) => m.title)))), '...listing exactly the scholarships one step away');
const cards = await app.locator('[data-match-list] .match-title').allTextContents();
await expect(Promise.resolve(names.every((n) => !cards.includes(n))), '...none of which is already a match');
await expect(box.locator('.reach-why').count().then((n) => n === 0), '...without repeating the grade under each one (the heading says it)');
await expect(box.textContent().then((t) => t.includes('never where you live')), '...and it says it never counts where you live');

await box.locator('.title-button').first().click();
await expect(page.locator('#overview-dialog').isVisible(), 'pressing a name opens its overview, like a match');
await expect(page.locator('#overview-dialog').textContent().then((t) => t.includes(names[0])), '...for that listing');
await page.keyboard.press('Escape');

await app.locator('[data-filter="community"]').click();
await expect(box.isHidden(), ofKind('community').length ? 'Volunteering: shows its own' : 'Volunteering: nothing within reach, so no section');
await app.locator('[data-filter="internship"]').click();
await expect(box.locator('.reach-title').textContent().then((t) => t.endsWith(`${ofKind('internship').length} more internships`)), 'Internships: its own count');

await app.getByLabel('Search your matches').fill('zzzz nothing like this');
await expect(box.isHidden(), 'the search box filters it too');
await app.getByLabel('Search your matches').fill('');
await app.locator('.stat-button[data-view="saved"]').click();
await expect(box.isHidden(), 'the Saved view shows only saved matches, no "Within reach"');
await app.locator('.stat-button[data-view="all"]').click();
await expect(box.isVisible(), 'back to all matches: it is back');

console.log('page errors:', pageErrors.length ? pageErrors : 'none');
await browser.close();
if (pageErrors.length) process.exit(1);
