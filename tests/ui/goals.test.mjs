// Sort by > Closest to my goals (js/goals-ai.js, js/goals-match.js). The model is replaced by a
// stand-in (window.__WAYPOINT_EMBED__) so the test needs no internet; it returns real numbers from
// js/listing-vectors.json, and the expected order is worked out here with the same code.
// The real model is checked by hand with tests/ui/goals-real-model.check.mjs.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { findMatches } from '../../public/js/matching.js';
import { SAMPLE } from '../../public/js/about-samples.js';
import { randomOrder } from '../../public/js/sort-matches.js';
import { OPPORTUNITIES } from '../../public/js/opportunities-data.js';
import { readVectors, scoreListings, keywordIndex, keywordScores, combineScores, goalTopics } from '../../public/js/goals-match.js';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(AUTH || '') || !/^(127\.0\.0\.1|localhost):\d+$/.test(FS || '')) {
  throw new Error('Run this through `npm run test:ui` so it uses the local emulators.');
}
const HOME = 'http://127.0.0.1:5050/';
const OWNER = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const log = (...a) => console.log('•', ...a);
const pageErrors = [];
const expect = async (cond, msg) => { if (!(await cond)) throw new Error('FAILED: ' + msg); log('ok:', msg); };

await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

// The stand-in model: a goal sentence becomes the numbers of the listing named in STAND_IN (so the
// answer is known), and any other sentence the numbers of the "Environment" topic.
const file = JSON.parse(readFileSync(new URL('../../public/js/listing-vectors.json', import.meta.url)));
const table = readVectors(file);
const STAND_IN = { [SAMPLE.goals]: 'us-stockholm-junior-water-prize-2027' };
const numbersFor = (text) => Array.from(STAND_IN[text] ? table.docs.get(STAND_IN[text]) : table.tags.get('environment'));
const standIns = Object.fromEntries([SAMPLE.goals, 'I want to protect forests and wildlife.'].map((t) => [t, numbersFor(t)]));

// What the page should show for a goal and one kind of match, worked out with the same code.
function expected(profile, kind, goal) {
  const ofKind = randomOrder(findMatches(profile).filter((m) => m.type === kind), 7);
  const ai = scoreListings(Float32Array.from(standIns[goal]), table, OPPORTUNITIES);
  const scores = combineScores(ai, keywordScores(goal, keywordIndex(OPPORTUNITIES)), ofKind.map((m) => m.id));
  const order = [...ofKind].sort((a, b) => scores.get(b.id).score - scores.get(a.id).score);
  return { titles: order.map((m) => m.title), topics: order.map((m) => goalTopics(m, scores).join(' and ')) };
}

const browser = await chromium.launch();
async function newPage({ standIn = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(({ hosts, numbers, standIn: on }) => {
    window.__WAYPOINT_EMULATORS__ = hosts;
    window.waypointSeed = 7;
    if (on) window.__WAYPOINT_EMBED__ = async (text) => numbers[text] || numbers['I want to protect forests and wildlife.'];
  }, { hosts: { auth: `http://${AUTH}`, firestore: FS }, numbers: standIns, standIn });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  return page;
}
async function startSample(page) {
  await page.goto(HOME);
  await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
  await page.getByRole('button', { name: 'Try it as a sample student' }).click();
  await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
}

// ---------- The sample student, sorted by goals ----------
let page = await newPage();
const vectorRequests = [];
page.on('request', (r) => { if (r.url().includes('listing-vectors.json')) vectorRequests.push(r.url()); });
await startSample(page);
const app = page.locator('main.app');
const sortMenu = app.getByLabel('Sort by');
await expect(sortMenu.locator('option[value="goals"]').textContent().then((t) => t === 'Closest to my goals'), 'Sort by offers "Closest to my goals"');
await expect(Promise.resolve(vectorRequests.length === 0), "the listings' numbers aren't downloaded until that sort is picked");
await app.locator('[data-filter="competition"]').click();
await sortMenu.selectOption('goals');
const status = app.locator('[data-goals-status]');
await page.waitForFunction(() => /Closest first/.test(document.querySelector('[data-goals-status]').textContent));
await expect(status.locator('q').textContent().then((t) => t === SAMPLE.goals), "the line above the list quotes the sample student's goal");
await expect(status.textContent().then((t) => t.includes("isn't sent to any AI service")), '...and says the goal is not sent to an AI service');
const want = expected(SAMPLE, 'competition', SAMPLE.goals);
const titles = await app.locator('.match-title').allTextContents();
await expect(Promise.resolve(JSON.stringify(titles) === JSON.stringify(want.titles)), `competitions are in the AI + keyword order (first: ${want.titles[0]})`);
await expect(Promise.resolve(titles[0] === 'Stockholm Junior Water Prize (U.S.)'), '...with the listing the goal points to first');
const shownTopics = await app.locator('[data-match-card]').evaluateAll((els) => els.map((el) => el.querySelector('.match-goal')?.textContent.replace('Close to your goal: ', '') || ''));
await expect(Promise.resolve(JSON.stringify(shownTopics) === JSON.stringify(want.topics)), 'each card names its topics close to the goal (or nothing)');
await expect(Promise.resolve(shownTopics[0] !== ''), `...e.g. the first card: "Close to your goal: ${shownTopics[0]}"`);
await expect(Promise.resolve(vectorRequests.length === 1), "the listings' numbers are downloaded once");

// The choice is per kind, like the other sorts; another kind keeps its random order until picked.
await app.locator('[data-filter="scholarship"]').click();
await expect(status.isHidden(), 'another kind tab: no goals line until that tab picks the sort');
await sortMenu.selectOption('goals');
await expect(app.locator('.match-title').allTextContents().then((t) => JSON.stringify(t) === JSON.stringify(expected(SAMPLE, 'scholarship', SAMPLE.goals).titles)), 'scholarships sort by the goal too, without downloading again');
await expect(Promise.resolve(vectorRequests.length === 1), '...(still one download)');
await sortMenu.selectOption('');
await expect(status.isHidden().then(async (h) => h && (await app.locator('.match-goal').count()) === 0), 'back to "Choose": the goals line and topics go away');
await page.context().close();

// ---------- Judges find it: the signed-out page and the sample's banner point to it ----------
page = await newPage();
await page.goto(HOME);
await expect(page.locator('main.about #ai-title').textContent().then((t) => t.includes('on your device')), 'signed out: a section says the AI reads your goals on your device');
await startSample(page);
const banner = page.locator('[data-demo-banner]');
await expect(banner.locator('[data-demo-goal]').textContent().then((t) => t === SAMPLE.goals), "the sample's banner quotes Alex's goal");
await page.locator('[data-tab="calendar"]').first().click();
await banner.getByRole('button', { name: "Sort Alex's matches by this goal" }).click();
await page.waitForFunction(() => /Closest first/.test(document.querySelector('[data-goals-status]').textContent));
await expect(page.locator('[data-panel="matches"]').isVisible(), '...its button brings back Matches');
await expect(page.locator('main.app').getByLabel('Sort by').inputValue().then((v) => v === 'goals'), '...with Sort by set to "Closest to my goals"');
const kindShown = await page.locator('main.app [data-filter][aria-pressed="true"]').getAttribute('data-filter');
await expect(page.locator('main.app .match-title').allTextContents().then((t) => JSON.stringify(t) === JSON.stringify(expected(SAMPLE, kindShown, SAMPLE.goals).titles)), `...and the ${kindShown} matches in the AI + keyword order`);
await page.context().close();

// ---------- The model can't load (offline, or a school network blocks it) ----------
page = await newPage({ standIn: false });
await page.route(/huggingface\.co|cdn\.jsdelivr\.net/, (route) => route.abort());
await startSample(page);
const before = await page.locator('main.app .match-title').allTextContents();
await page.locator('main.app').getByLabel('Sort by').selectOption('goals');
await page.waitForFunction(() => /Couldn't load/.test(document.querySelector('[data-goals-status]').textContent), null, { timeout: 20000 });
await expect(page.locator('[data-goals-status]').textContent().then((t) => t.includes('Everything else still works')), "the model can't load: it says so plainly");
await expect(page.locator('main.app .match-title').allTextContents().then((t) => JSON.stringify(t) === JSON.stringify(before)), '...and the matches stay, in the usual order');
await page.getByRole('button', { name: 'Try again' }).click();
await page.waitForFunction(() => /Couldn't load/.test(document.querySelector('[data-goals-status]').textContent), null, { timeout: 20000 });
await expect(page.getByRole('button', { name: 'Try again' }).isVisible(), 'Try again tries again (and still fails gracefully)');
await page.context().close();

// ---------- A signed-in student with no goals yet ----------
page = await newPage();
await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
const [popup] = await Promise.all([
  page.waitForEvent('popup'),
  page.getByRole('button', { name: 'Sign up' }).first().click().then(() => dlg.getByRole('button', { name: /Google/ }).first().click()),
]);
await popup.waitForLoadState();
await popup.getByText('Add new account').click();
await popup.locator('#autogen-button').click();
await popup.getByText('Sign in with Google.com').click();
await page.waitForFunction(() => document.querySelector('#account-title').textContent === 'Finish signing up');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 16));
await prof.getByLabel('Grade').selectOption({ label: '11th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await prof.locator('[data-submit]').click();
await dlg.getByText('Competitions', { exact: true }).click();
await dlg.locator('.chip', { hasText: /^Science$/ }).click();
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.locator('[data-submit]').click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible', timeout: 10000 });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
// (The tour may be offered after sign-up; it isn't part of this test.)
if (await page.locator('[data-tour-skip]').isVisible().catch(() => false)) await page.locator('[data-tour-skip]').click();
await page.locator('main.app').getByLabel('Sort by').selectOption('goals');
const empty = page.locator('main.app [data-match-list] .empty');
await expect(empty.textContent().then((t) => t.includes('Add a sentence about your goals')), 'no goals yet: it asks for a sentence about them');
await empty.getByRole('button', { name: 'Add my goals' }).click();
await expect(page.locator('#account-title').textContent().then((t) => t === 'Your profile'), '"Add my goals" opens the profile');
const goal = 'I want to protect forests and wildlife.';
await prof.getByLabel(/Your goals/).fill(goal);
await prof.locator('[data-submit]').click();
await page.waitForFunction(() => !document.querySelector('#account-dialog').open || /saved/i.test(document.querySelector('#account-dialog').textContent));
if (await dlg.evaluate((d) => d.open)) await page.keyboard.press('Escape');
await page.waitForFunction(() => /Closest first/.test(document.querySelector('[data-goals-status]')?.textContent || ''));
await expect(page.locator('[data-goals-status] q').textContent().then((t) => t === goal), 'after saving, the matches sort by the new goal');
const res = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/projects/forgehacks-2026/accounts:query`, { method: 'POST', headers: OWNER, body: '{}' });
const [{ localId: uid }] = (await res.json()).userInfo;
const saved = (await (await fetch(`http://${FS}/v1/projects/forgehacks-2026/databases/(default)/documents/users/${uid}`, { headers: OWNER })).json()).fields;
await expect(Promise.resolve(saved.goals?.stringValue === goal), '...and the goal is kept in the profile');

console.log('page errors:', pageErrors.length ? pageErrors : 'none');
await browser.close();
if (pageErrors.length) process.exit(1);
