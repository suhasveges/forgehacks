// Thumbs up / thumbs down on matches (js/app-home.js, learned by js/personalize.js):
// thumbs up stays pressed after a reload; thumbs down asks why, hides the match (with Undo);
// on the next visit the "why" hides what the student said no to; Settings brings them all back.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { findMatches } from '../../public/js/matching.js';
import { learn, rank } from '../../public/js/personalize.js';
import { randomOrder } from '../../public/js/sort-matches.js';
import { gradYearForGrade } from '../../public/js/profile-schema.js';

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
let streamReconnects = 0; // see app-home.test.mjs: an empty 400 when the write stream reconnects is allowed
page.on('response', (r) => {
  if (r.status() < 400) return;
  const url = r.url().split('?')[0];
  if (r.status() === 400 && url.endsWith('/google.firestore.v1.Firestore/Write/channel')) streamReconnects++;
  else consoleErrors.push(`${r.status()} ${r.request().method()} ${url}`);
});

await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

// ---------- Sign up ----------
await page.addInitScript(() => { window.waypointSeed = 7; }); // a fixed seed, so the random order is the same every run
await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
const next = () => prof.locator('[data-submit]').click();
await page.getByRole('button', { name: 'Sign up free' }).click();
await prof.getByLabel('Email').fill('leo@example.com');
await prof.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await next();
await prof.getByLabel('Your name').fill('Leo Park');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 16));
await prof.getByLabel('Grade').selectOption({ label: '11th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await next();
await dlg.getByText('Scholarships', { exact: true }).click();
for (const t of ['Coding', 'Robotics']) await dlg.locator('.chip', { hasText: new RegExp(`^${t}$`) }).click();
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();

const app = page.locator('main.app');
const ready = () => page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await ready();
const all = findMatches({ birthYear: new Date().getFullYear() - 16, gradYear: gradYearForGrade(11), state: 'TX', opportunityTypes: ['scholarship'], interests: ['coding', 'robotics'] });
const ofKind = (list, t) => list.filter((m) => m.type === t);
const card = (id) => app.locator(`[data-match-card="${id}"]`);
const tab = (t) => app.locator(`[data-filter="${t}"]`).click();
const shownIds = () => app.locator('[data-match-card]').evaluateAll((els) => els.map((e) => e.dataset.matchCard));
const kindCount = (t) => app.locator(`[data-filter="${t}"]`).textContent().then((s) => Number(s.trim().split(' ').at(-1)));
await expect(ofKind(all, 'internship').length >= 2 && ofKind(all, 'scholarship').length >= 3, 'the student has internships and scholarships to work with');

// ---------- Thumbs up ----------
const [LIKE, DISLIKE] = ofKind(all, 'scholarship');
await tab('scholarship');
await expect(card(LIKE.id).locator('.match-side .vote').count().then((n) => n === 1), 'every match has thumbs up and down');
await expect(card(LIKE.id).locator('.match-side').evaluate((side) => {
  const save = side.querySelector('[data-save]').getBoundingClientRect();
  const vote = side.querySelector('.vote').getBoundingClientRect();
  return vote.top >= save.bottom;
}), '...below the Save button');
const up = card(LIKE.id).getByRole('button', { name: `Good match: ${LIKE.title}` });
await up.click();
await expect(up.getAttribute('aria-pressed').then((v) => v === 'true'), 'thumbs up is pressed');
await expect(card(LIKE.id).isVisible(), '...and the match stays where it is');
await expect(app.locator('[data-why-form]').count().then((n) => n === 0), 'thumbs up asks nothing');

// ---------- Thumbs down: asks why, hides, Undo ----------
const down = () => card(DISLIKE.id).getByRole('button', { name: `Not for me: ${DISLIKE.title}` });
await down().click();
const why = card(DISLIKE.id).locator('[data-why-form]');
await expect(why.isVisible(), 'thumbs down opens a "why" box in that match');
await expect(page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'), '...with the text box focused');
await expect(why.getByLabel("What didn't fit? What would you like to see instead?").isVisible(), '...asking what did not fit and what they want instead');
await why.locator('textarea').click();
await expect(page.locator('#overview-dialog').evaluate((d) => !d.open), 'clicking in the box does not open the overview');
await why.getByRole('button', { name: 'Cancel' }).click();
await expect(why.count().then((n) => n === 0), 'Cancel closes the box');
await expect(card(DISLIKE.id).isVisible(), '...and the match stays');

await down().click();
await why.locator('textarea').fill('No more internships please. Too far away, I want coding instead.');
await page.screenshot({ path: `${OUT}/feedback-01-why.png` });
await why.getByRole('button', { name: 'Hide this match' }).click();
await expect(card(DISLIKE.id).count().then((n) => n === 0), '"Hide this match" hides it');
const status = app.locator('[data-match-status]');
await expect(status.textContent().then((t) => t.includes(`Hidden: ${DISLIKE.title}`)), '...and says so');
await expect(page.evaluate(() => document.activeElement?.matches('[data-undo-hide]')), '...with Undo focused');
await expect(tab('internship').then(() => kindCount('internship')).then((n) => n === ofKind(all, 'internship').length), 'nothing else is hidden until the next visit');
await tab('scholarship');
await status.getByRole('button', { name: 'Undo' }).click();
await expect(card(DISLIKE.id).isVisible(), 'Undo brings it back');
await expect(status.textContent().then((t) => t === ''), '...and clears the note');

await down().click();
await why.locator('textarea').fill('No more internships please. Too far away, I want coding instead.');
await why.getByRole('button', { name: 'Hide this match' }).click();
await expect(card(DISLIKE.id).count().then((n) => n === 0), 'hidden again');
await page.waitForTimeout(800); // let the writes reach the emulator

// ---------- Next visit: Waypoint has learned ----------
// Records every Internships count and every match card the page draws while it loads, so a
// flash of matches that the feedback hides (shown for a split second, then gone) is caught.
await page.addInitScript(() => {
  window.__seenInternships = [];
  window.__seenCards = new Set();
  new MutationObserver(() => {
    const b = document.querySelector('[data-filter="internship"]');
    if (b) window.__seenInternships.push(b.textContent.trim());
    // Every number drawn in the 3 boxes under the greeting and on the kind tabs, by label.
    window.__seenNumbers ||= {};
    document.querySelectorAll('.stat-button, [data-filter]').forEach((el) => {
      const n = (el.querySelector('strong') || el).textContent.match(/\d+/)?.[0]; // a box's number is in bold
      if (n === undefined) return;
      const key = el.dataset.view ? `view:${el.dataset.view}` : `kind:${el.dataset.filter}`;
      (window.__seenNumbers[key] ||= new Set()).add(n);
    });
    document.querySelectorAll('[data-match-card]').forEach((c) => window.__seenCards.add(c.dataset.matchCard));
  }).observe(document, { childList: true, subtree: true, characterData: true });
});
await page.reload();
await ready();
await page.waitForFunction(() => document.querySelector('[data-vote][aria-pressed="true"]'));
const model = learn({ feedback: [
  { opportunityId: LIKE.id, vote: 'up' },
  { opportunityId: DISLIKE.id, vote: 'down', reason: 'No more internships please. Too far away, I want coding instead.' },
] });
const expected = rank(all, model);
await expect(card(LIKE.id).getByRole('button', { name: `Good match: ${LIKE.title}` }).getAttribute('aria-pressed').then((v) => v === 'true'), 'after a reload, the thumbs up is still pressed');
await tab('scholarship');
await expect(card(DISLIKE.id).count().then((n) => n === 0), '...the turned-down match is still hidden');
await expect(shownIds().then((ids) => ids.join('|') === randomOrder(ofKind(expected, 'scholarship'), 7).map((m) => m.id).join('|')), '...scholarships are trimmed by what Waypoint learned, and shown in random order');
await expect(kindCount('internship').then((n) => n === 0), '..."no more internships" hides the internships');
await expect(page.evaluate(() => window.__seenInternships.length > 0 && window.__seenInternships.every((s) => !/\d/.test(s) || s.endsWith(' 0'))),
  '...and the page never showed an Internships count above 0 while it loaded');
await expect(page.evaluate((id) => !window.__seenCards.has(id), DISLIKE.id), '...nor flashed the turned-down match');
await expect(page.evaluate(() => {
  const now = {};
  document.querySelectorAll('.stat-button, [data-filter]').forEach((el) => {
    now[el.dataset.view ? `view:${el.dataset.view}` : `kind:${el.dataset.filter}`] = (el.querySelector('strong') || el).textContent.match(/\d+/)?.[0];
  });
  const keys = Object.keys(now);
  return keys.length === 7 && keys.every((k) => now[k] !== undefined && [...(window.__seenNumbers[k] || [])].every((n) => n === now[k]));
}), '...and the 3 boxes and the kind tabs never showed a number other than their real one (no 0 while loading)');
for (const t of ['competition', 'community']) {
  await expect(kindCount(t).then((n) => n === ofKind(expected, t).length), `...and ${t} shows what Waypoint picked (${ofKind(expected, t).length} of ${ofKind(all, t).length})`);
}
await expect(page.locator('main.app').textContent().then((t) => !t.includes('too far away')), 'the "why" is never shown on the page');

// ---------- Settings > Show hidden matches again ----------
await page.locator('.site-header').getByRole('button', { name: 'Settings', exact: true }).click();
const settings = dlg.locator('[data-view="settings"]');
await settings.getByRole('button', { name: /^Show hidden matches again/ }).click();
await page.waitForFunction(() => !document.querySelector('#account-dialog [data-action="reset-feedback"]').disabled);
const said = await settings.locator('.form-alert').textContent();
await expect(said.includes('every match is back'), `Settings: "Show hidden matches again" says it worked (${said})`);
await page.keyboard.press('Escape');
await expect(tab('internship').then(() => kindCount('internship')).then((n) => n === ofKind(all, 'internship').length), '...the internships are back');
await tab('scholarship');
await expect(card(DISLIKE.id).isVisible(), '...and the turned-down match too');
await expect(app.locator('[data-vote][aria-pressed="true"]').count().then((n) => n === 0), '...and no thumb is pressed');
await page.waitForTimeout(500);
await page.reload();
await ready();
await tab('scholarship');
await expect(card(DISLIKE.id).isVisible().then(async (v) => v && await app.locator('[data-vote][aria-pressed="true"]').count() === 0), '...still after a reload (the feedback is deleted)');

// ---------- Phone ----------
await page.setViewportSize({ width: 390, height: 844 });
await card(DISLIKE.id).getByRole('button', { name: `Not for me: ${DISLIKE.title}` }).click();
await expect(page.evaluate(() => document.documentElement.scrollWidth <= 390), 'on a phone, the "why" box fits the screen');
await page.screenshot({ path: `${OUT}/feedback-02-mobile.png` });

let allowed = streamReconnects;
const unexpected = consoleErrors.filter((e) => !(e.includes('status of 400') && allowed-- > 0));
console.log(`\nFirestore stream reconnects (allowed): ${streamReconnects}`);
console.log('unexpected console errors:', unexpected.length ? unexpected : 'none');
await browser.close();
if (unexpected.length) process.exit(1);
