// Signed out: the description page, where only Sign in / Sign up do anything.
// Signed in: the app (js/app-home.js): matches from the profile, save, tracker, calendar, sign-out clears it.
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
// Sign out lives in Settings now: open Settings from the header, then press Sign out.
const signOut = async () => {
  await page.locator('.site-header').getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('#account-dialog [data-view="settings"]').getByRole('button', { name: /^Sign out/ }).click();
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => { window.__WAYPOINT_EMULATORS__ = hosts; }, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));
// Firestore's write stream to the emulator sometimes gets an empty 400 when it reconnects after
// sign-in or sign-out (it happens on the older code too, and nothing the student does fails).
// Those are counted and allowed; any other failed request is an error.
let streamReconnects = 0;
page.on('response', (r) => {
  if (r.status() < 400) return;
  const url = r.url().split('?')[0];
  if (r.status() === 400 && url.endsWith('/google.firestore.v1.Firestore/Write/channel')) streamReconnects++;
  else consoleErrors.push(`${r.status()} ${r.request().method()} ${url}`);
});

await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

// ---------- Signed out ----------
await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await expect(page.locator('main.about').isVisible(), 'signed out: the description is shown');
await expect(page.locator('main.app').isHidden(), 'signed out: the app is hidden');
await expect(page.locator('.site-nav').isHidden(), 'signed out: no app tabs in the header');
// Every button a signed-out visitor can reach opens the sign-in / sign-up dialog.
const stray = await page.evaluate(() => [...document.querySelectorAll('main.about button, main.about a[href], .site-header button, .site-header a[href]')]
  .filter((el) => el.offsetParent !== null && !el.matches('[data-open="signin"], [data-open="signup"], .wordmark'))
  .map((el) => el.textContent.trim()));
await expect(stray.length === 0, `signed out: only Sign in / Sign up are clickable (others: ${stray.join(', ') || 'none'})`);
await expect(page.locator('main.about .is-static').first().evaluate((el) => getComputedStyle(el).pointerEvents === 'none'), 'sample buttons are only pictures');

// ---------- Sign up (email) ----------
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
const next = () => prof.locator('[data-submit]').click();
await page.getByRole('button', { name: 'Sign up free' }).click();
await prof.getByLabel('Email').fill('ana@example.com');
await prof.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await next();
await prof.getByLabel('Your name').fill('Ana Ruiz');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 15));
await prof.getByLabel('Grade').selectOption({ label: '10th grade' });
await prof.getByLabel('County').fill('Harris');
await next();
await dlg.getByText('Scholarships', { exact: true }).click();
for (const t of ['Robotics', 'Environment']) await dlg.locator('.chip', { hasText: new RegExp(`^${t}$`) }).click();
await prof.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();

// ---------- The app ----------
const app = page.locator('main.app');
await app.waitFor({ state: 'visible' });
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await expect(page.locator('main.about').isHidden(), 'signed in: the description is hidden');
await expect(app.locator('#app-greeting').textContent().then((t) => /, Ana$/.test(t)), 'greets the student by first name');
await expect(app.locator('[data-summary]').textContent().then((t) => t.includes('10th grade') && t.includes('Harris County')), 'summary shows grade and county');
const titles = await app.locator('.match-title').allTextContents();
await expect(titles.length > 0, `shows matches (${titles.length})`);
await expect(!titles.includes('First-Gen Futures Scholarship'), 'leaves out ones for other grades (11th-12th only)');
await expect(titles[0] === 'Bayou City STEM Scholars Award', 'best fit first (scholarship + robotics)');
await expect(app.locator('.match-why').first().textContent().then((t) => t.includes('robotics')), 'each match says why');
await page.screenshot({ path: `${OUT}/app-01-matches.png`, fullPage: true });

// Category tabs: no "All", one kind picked at a time
await expect(app.locator('[data-filter="all"]').count().then((n) => n === 0), 'there is no All tab');
await expect(app.locator('[data-filter]').count().then((n) => n === 4), '...only the 4 kinds');
await expect(app.locator('[data-filter="scholarship"]').getAttribute('aria-pressed').then((v) => v === 'true'), 'opens on the kind of the best match (Scholarships)');
await expect(app.locator('[data-filter][aria-pressed="true"]').count().then((n) => n === 1), '...and exactly one tab is picked');
await expect(app.locator('.match').count().then(async (n) => n > 0 && n === await app.locator('.match .sym-scholarship').count()), '...showing only scholarships');
await app.locator('[data-filter="internship"]').click();
await expect(app.locator('.match').count().then(async (n) => n > 0 && n === await app.locator('.match .sym-internship').count()), 'the Internships tab shows only internships');
await expect(app.locator('[data-filter="community"]').textContent().then((t) => t.startsWith('Volunteering')), 'the last tab is Volunteering (no Community tab)');
await app.locator('[data-filter="community"]').click();
await expect(app.locator('.match').count().then((n) => n === 4), 'the Volunteering tab shows the 4 volunteering samples');
await expect(app.locator('.match .draft-tag').count().then((n) => n === 4), '...each marked Draft');
await expect(app.locator('.match-sub').first().textContent().then((t) => t.startsWith('Volunteering')), '...and labelled Volunteering');
await page.screenshot({ path: `${OUT}/app-01b-volunteering.png`, fullPage: true });
await app.locator('[data-filter="scholarship"]').click();

// Details
await app.locator('.match-details summary').first().click();
await expect(app.locator('.match-details[open] .check').count().then((n) => n >= 2), 'details list the checks');

// Save two, then track one
await app.locator('[data-panel="matches"] [data-save="bayou-city-stem-scholars-2027"]').click();
await expect(app.locator('[data-panel="matches"] [data-save="bayou-city-stem-scholars-2027"]').getAttribute('aria-pressed').then((v) => v === 'true'), 'Save marks it saved');
await app.locator('[data-filter="competition"]').click();
await app.locator('[data-panel="matches"] [data-save="lone-star-climate-challenge-2027"]').click();
await expect(page.locator('[data-saved-count]').textContent().then((t) => t === '2'), 'Tracker tab shows 2 saved');
await page.locator('[data-tab="tracker"]').click();
await expect(app.locator('[data-panel="tracker"]').isVisible(), 'Tracker tab opens the tracker');
await expect(app.locator('[data-panel="matches"]').isHidden(), '...and hides matches');
await app.getByRole('button', { name: 'Start applying' }).first().click();
await expect(app.locator('.board-col[aria-label="Applying"] .board-card').count().then((n) => n === 1), 'Start applying moves it to Applying');

// The 4 numbers filter the matches, still split into the kind tabs
const stat = (v) => app.locator(`.stat-button[data-view="${v}"]`);
await expect(stat('all').getAttribute('aria-pressed').then((v) => v === 'true'), 'numbers: "matches for you" is picked to start');
await expect(stat('saved').locator('strong').textContent().then((t) => t === '2'), 'numbers: 2 saved');
await expect(stat('applying').locator('strong').textContent().then((t) => t === '1'), 'numbers: 1 applying now');
await stat('saved').click();
await expect(app.locator('[data-panel="matches"]').isVisible(), 'clicking "saved" opens the matches');
await expect(app.locator('[data-filter]').count().then((n) => n === 4), '...still with the 4 kind tabs');
await expect(app.locator('[data-filter="scholarship"]').textContent().then((t) => t.endsWith(' 1')), '...counting only saved ones (1 scholarship)');
await expect(app.locator('.match-title').allTextContents().then((t) => t.length === 1 && t[0] === 'Lone Star Climate Solutions Challenge'), '...staying on the kind tab you were on (the saved competition)');
await app.locator('[data-filter="scholarship"]').click();
await expect(app.locator('.match-title').allTextContents().then((t) => t.length === 1 && t[0] === 'Bayou City STEM Scholars Award'), '...and the saved scholarship on its tab');
await page.screenshot({ path: `${OUT}/app-01c-saved-filter.png`, fullPage: true });
await app.locator('[data-filter="competition"]').click();
await stat('applying').click();
await expect(app.locator('[data-filter="scholarship"]').getAttribute('aria-pressed').then((v) => v === 'true'), '"applying now" jumps to the kind that has one');
await expect(app.locator('.match').count().then((n) => n === 1), '...and shows only the one being applied to');
await app.locator('[data-filter="internship"]').click();
await expect(app.locator('.match').count().then((n) => n === 0), 'a kind with none shows the empty note');
await expect(app.locator('.match-list .empty').textContent().then((t) => t === 'You are not applying to any internships yet. Start one from the Tracker.'), '...naming the tab you are on (internships)');
await expect(app.getByRole('button', { name: 'Show all matches' }).count().then((n) => n === 0), '...with no "Show all matches" button');
await stat('soon').click();
await expect(app.locator('.match.is-soon').count().then(async (n) => n === await app.locator('.match').count()), '"due in 30 days" shows only ones due soon');
await stat('soon').click();
await expect(stat('all').getAttribute('aria-pressed').then((v) => v === 'true'), 'clicking the picked number again goes back to all matches');
await page.locator('[data-tab="tracker"]').click();
await app.locator('.board-col[aria-label="Applying"] input[type="checkbox"]').first().check();
await expect(app.locator('[role="progressbar"]').getAttribute('aria-valuenow').then((v) => v === '1'), 'ticking a step moves the progress bar');
await app.getByRole('button', { name: /Mark as sent/ }).click();
await expect(app.locator('.board-col[aria-label="Submitted"] .board-card').count().then((n) => n === 1), 'Mark as sent moves it to Submitted');
await page.screenshot({ path: `${OUT}/app-02-tracker.png`, fullPage: true });

// Calendar
await page.locator('[data-tab="calendar"]').click();
const thisMonth = await app.locator('[data-month-name]').textContent();
await app.getByRole('button', { name: 'Next month' }).click();
await expect(app.locator('[data-month-name]').textContent().then((t) => t !== thisMonth), 'calendar moves to the next month');
await app.getByRole('button', { name: 'Previous month' }).click();
await expect(app.locator('.cal-day.is-today').count().then((n) => n === 1), 'today is marked');
let deadlines = 0;
for (let i = 0; i < 4; i++) {
  deadlines += await app.locator('.cal-day.has-due, .cal-day.has-saved').count();
  await app.getByRole('button', { name: 'Next month' }).click();
}
await expect(deadlines > 0, `deadlines appear on the calendar (${deadlines} in the next 4 months)`);
await page.screenshot({ path: `${OUT}/app-03-calendar.png`, fullPage: true });

// Phone layout
await page.setViewportSize({ width: 390, height: 844 });
await page.locator('[data-tab="matches"]').click();
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
await expect(overflow <= 0, `no sideways scrolling on a phone (overflow ${overflow}px)`);
await page.screenshot({ path: `${OUT}/app-04-mobile.png`, fullPage: true });
await page.setViewportSize({ width: 1280, height: 900 });

// Sign out clears the app; signing back in starts fresh
await signOut();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await expect(page.locator('main.about').isVisible(), 'after sign-out, the description is back');
await expect(page.locator('main.app').isHidden(), '...and the app is hidden');
await page.getByRole('button', { name: 'Sign in' }).first().click();
const signin = dlg.locator('[data-view="signin"]');
await signin.getByLabel('Email').fill('ana@example.com');
await signin.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await signin.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await expect(page.locator('[data-saved-count]').isHidden(), 'the last session’s saves are gone (draft keeps them in the page only)');
await expect(app.locator('[data-panel="matches"]').isVisible(), 'back on the Matches tab');

// Each allowed stream reconnect also prints one "Failed to load resource ... 400" line.
let allowed = streamReconnects;
const unexpected = consoleErrors.filter((e) => !(e.includes('status of 400') && allowed-- > 0));
console.log(`\nFirestore stream reconnects (allowed): ${streamReconnects}`);
console.log('unexpected console errors:', unexpected.length ? unexpected : 'none');
await browser.close();
if (unexpected.length) process.exit(1);
