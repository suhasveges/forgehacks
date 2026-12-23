// The search box above the matches, and Tracker dates on the calendar. Runs in the sample student
// (js/demo.js), so it needs no account.
import { chromium } from 'playwright';
import { findMatches } from '../../public/js/matching.js';
import { SAMPLE } from '../../public/js/about-samples.js';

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

// ---------- Search ----------
const box = app.getByLabel('Search your matches');
await expect(box.isVisible(), 'a search box sits above the matches');
const all = findMatches(SAMPLE);
const fits = (m, q) => q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => `${m.title} ${m.org} ${m.summary}`.toLowerCase().includes(w));
const q = 'science';
const want = all.filter((m) => fits(m, q));
await box.pressSequentially(q);
await expect(page.evaluate(() => document.activeElement?.matches('[data-search]')), 'typing keeps the keyboard in the search box');
for (const t of ['scholarship', 'competition', 'internship', 'community']) {
  const n = want.filter((m) => m.type === t).length;
  await expect(app.locator(`[data-filter="${t}"]`).textContent().then((s) => s.trim().endsWith(` ${n}`)), `"${q}": the ${t} tab counts ${n}`);
}
const kind = want[0].type;
await app.locator(`[data-filter="${kind}"]`).click();
const titles = await app.locator('.match-title').allTextContents();
await expect(titles.length === want.filter((m) => m.type === kind).length && titles.every((t) => want.some((m) => m.title === t)), `"${q}": only matching ${kind} listings show (${titles.length})`);
await box.fill('zzzz nothing like this');
await expect(app.locator('[data-match-list] .empty').textContent().then((t) => /^No .+ match "zzzz nothing like this"\./.test(t)), 'no results: says so');
await app.getByRole('button', { name: 'Clear search' }).click();
await expect(box.inputValue().then((v) => v === ''), 'Clear search empties the box');
await expect(app.locator('.match-title').count().then((n) => n === all.filter((m) => m.type === kind).length), '...and every match of the kind is back');
await expect(page.evaluate(() => document.activeElement?.matches('[data-search]')), '...with the keyboard in the search box');

// ---------- Tracker dates on the calendar ----------
const now = new Date();
const start = new Date(now.getFullYear(), now.getMonth() + 1, 5);
const end = new Date(now.getFullYear(), now.getMonth() + 2, 3);
const val = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
await page.locator('[data-tab="tracker"]').click();
await page.locator('[data-mine-add]').click();
await page.locator('#mine-title').fill('Robotics camp');
await page.locator('#mine-start').fill(val(start));
await page.locator('#mine-end').fill(val(end));
await page.locator('[data-mine-submit]').click();
await page.locator('[data-tab="calendar"]').click();
await page.locator('[data-month="1"]').click();
const day = page.locator('[data-month-grid] .cal-day').nth(start.getDate() - 1);
await expect(day.getAttribute('class').then((c) => c.includes('has-mine')), "the calendar marks the Tracker entry's start day");
await expect(day.getAttribute('aria-label').then((l) => l?.includes('Robotics camp starts')), '...and says so to screen readers');
await expect(page.locator('[data-due-list] li.is-mine').textContent().then((t) => t.includes('Robotics camp') && t.includes('Starts') && t.includes('in your Tracker')), '...and lists it under This month');
await page.locator('[data-month="1"]').click();
await expect(page.locator('[data-due-list] li.is-mine').textContent().then((t) => t.includes('Ends')), 'the next month lists when it ends');

console.log('page errors:', pageErrors.length ? pageErrors : 'none');
await browser.close();
if (pageErrors.length) process.exit(1);
