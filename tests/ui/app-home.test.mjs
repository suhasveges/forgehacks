// Signed out: the description page, where only Sign in / Sign up do anything.
// Signed in: the app (js/app-home.js): matches from the profile, save, "I got in", the tracker of what you are in, calendar, sign-out clears it.
import { chromium } from 'playwright';
import { findMatches, tagLabel } from '../../public/js/matching.js';
import { rank } from '../../public/js/personalize.js';
import { gradYearForGrade } from '../../public/js/profile-schema.js';
import { SORTS, skillChoices, randomOrder, applyChoices } from '../../public/js/sort-matches.js';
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
await page.addInitScript(() => { window.waypointSeed = 7; }); // a fixed seed, so the random order is the same every run
await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await expect(page.locator('main.about').isVisible(), 'signed out: the description is shown');
await expect(page.locator('main.app').isHidden(), 'signed out: the app is hidden');
await expect(page.locator('.site-nav').isHidden(), 'signed out: no app tabs in the header');
// Every button a signed-out visitor can reach opens the sign-in / sign-up dialog.
// The description and the header only; the footer's Terms / Privacy links are meant to work signed out
const stray = await page.evaluate(() => [...document.querySelectorAll('main.about button, main.about a[href], .site-header button, .site-header a[href]')]
  .filter((el) => el.offsetParent !== null && !el.matches('[data-open="signin"], [data-open="signup"], [data-demo-start], .wordmark'))
  .map((el) => el.textContent.trim()));
await expect(stray.length === 0, `signed out: only Sign in / Sign up / Try it as a sample student are clickable (others: ${stray.join(', ') || 'none'})`);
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
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await prof.getByLabel('County').fill('Harris');
await next();
await dlg.getByText('Scholarships', { exact: true }).click();
for (const t of ['Robotics', 'Environment']) await dlg.locator('.chip', { hasText: new RegExp(`^${t}$`) }).click();
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();

// ---------- The app ----------
const app = page.locator('main.app');
await app.waitFor({ state: 'visible' });
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await expect(page.locator('main.about').isHidden(), 'signed in: the description is hidden');
await expect(app.locator('#app-greeting').textContent().then((t) => /, Ana$/.test(t)), 'greets the student by first name');
await expect(app.locator('.app-summary, [data-summary]').count().then((n) => n === 0), 'no description of the student under the greeting');
// What matching.js finds for Ana (it is unit-tested for every state); the page must show the same.
const expected = findMatches({ birthYear: new Date().getFullYear() - 15, gradYear: gradYearForGrade(10), state: 'TX', county: 'Harris', opportunityTypes: ['scholarship'], interests: ['robotics', 'environment'] });
const SEED = 7;
const ofKind = (t) => randomOrder(expected.filter((m) => m.type === t), SEED); // the page shows each kind in this random order
const SCH = ofKind('scholarship')[0];
const COMP = ofKind('competition')[0];
const titles = await app.locator('.match-title').allTextContents();
await expect(titles.length > 0, `shows matches (${titles.length})`);
await expect(titles.join('|') === ofKind('scholarship').map((m) => m.title).join('|'), `shows the real scholarships Ana qualifies for, in random order (${titles.join(', ')})`);
await expect(app.locator('.match-summary').first().textContent().then((t) => t === SCH.summary), 'each match says in one sentence what it is');
await page.screenshot({ path: `${OUT}/app-01-matches.png`, fullPage: true });

// Sort by and Skill menus, on the left above the list
const sortMenu = app.locator('select[data-sort]');
const skillMenu = app.locator('select[data-skill]');
const shownTitles = () => app.locator('.match-title').allTextContents();
const titlesOf = (list) => list.map((m) => m.title);
const schols = ofKind('scholarship');
await expect(sortMenu.isVisible().then(async (v) => v && await skillMenu.isVisible()), 'a Sort by menu and a Skill menu show above the matches');
await expect(app.getByLabel('Sort by').count().then((n) => n === 1), '...the Sort by menu has a visible label');
await expect(app.getByLabel('Skill').count().then((n) => n === 1), '...and so does the Skill menu');
await expect(Promise.all([app.getByLabel('Search your matches').boundingBox(), app.locator('.match').first().boundingBox()]).then(([a, b]) => Math.abs(a.x - b.x) <= 1), '...on the left side: the search box lines up with the list');
await expect(Promise.all([app.getByLabel('Search your matches').boundingBox(), sortMenu.boundingBox()]).then(([a, b]) => b.x > a.x && Math.abs(a.y - b.y) <= 1), '...and Sort by sits next to it, in the same row');
await expect(sortMenu.locator('option').allTextContents().then((t) => t.join('|') === ['Choose', ...Object.values(SORTS)].join('|')), '...the sort menu offers Choose and the six sorts');
const mySkills = skillChoices(schols, ['robotics', 'environment']);
await expect(skillMenu.locator('option').allTextContents().then((t) => t.join('|') === ['Any skill', ...mySkills.map(tagLabel)].join('|')), `...the skill menu offers Any skill and Ana's skills the scholarships use (${mySkills.join(', ')})`);
// The behaviour checks run on Ana's Competitions (16 of them: 4 competitive, 4 beginner, 3 due soon, a skill on 4), where every sort has something to show.
await app.locator('[data-filter="competition"]').click();
const comps = ofKind('competition');
const only = (sort, skill = null) => applyChoices(comps, { sort, skill });
await expect(comps.length === 16 && only('competitive').length > 0 && only('beginner').length > 0 && only('soon').length > 0, 'Ana has competitions of every kind to sort (so the checks below are not empty)');
await expect(titlesOf(comps).join('|') !== titlesOf(rank(expected, null).filter((m) => m.type === 'competition')).join('|'), 'the random order is not the old best-fit order');
await expect(shownTitles().then((t) => t.join('|') === titlesOf(comps).join('|')), '...and the page shows the random order before any sort is picked');
await sortMenu.selectOption('deadline');
await expect(shownTitles().then((t) => t.length === 16 && t.join('|') === titlesOf(only('deadline')).join('|')), 'Deadline, soonest first puts the soonest deadlines on top (listings with no date last)');
await expect(page.evaluate(() => document.activeElement?.matches('select[data-sort]')), '...and keeps the keyboard on the sort menu');
await sortMenu.selectOption('competitive');
await expect(shownTitles().then((t) => t.length > 0 && t.join('|') === titlesOf(only('competitive')).join('|')), 'Competitive only shows just the competitive ones, in the random order');
await app.locator('.match').first().locator('[data-save]').click();
await expect(shownTitles().then((t) => t.join('|') === titlesOf(only('competitive')).join('|')), '...and pressing Save keeps the same order');
await app.locator('.match').first().locator('[data-save]').click(); // unsave again
await sortMenu.selectOption('beginner');
await expect(app.locator('.match').count().then(async (n) => n === only('beginner').length && n > 0 && n === await app.locator('.match .is-beginner').count()), 'Beginner friendly only shows just the beginner ones');
await sortMenu.selectOption('intermediate');
await expect(app.locator('.match').count().then(async (n) => n === only('intermediate').length && n > 0 && n === await app.locator('.match .is-intermediate').count()), 'Intermediate only shows just the intermediate ones');
await sortMenu.selectOption('soon');
await expect(app.locator('.match').count().then(async (n) => n === only('soon').length && n > 0 && n === await app.locator('.match.is-soon').count()), 'Yellow ring only shows just the yellow-ring ones');
await sortMenu.selectOption('');
await expect(shownTitles().then((t) => t.join('|') === titlesOf(comps).join('|')), 'choosing "Choose" brings back the random order');
await skillMenu.selectOption('environment');
await expect(shownTitles().then((t) => t.length > 0 && t.length < 16 && t.join('|') === titlesOf(applyChoices(comps, { sort: null, skill: 'environment' })).join('|')), 'picking the skill Environment shows only competitions with it');
await sortMenu.selectOption('soon');
await expect(app.locator('[data-clear-choices]').isVisible(), 'a sort and skill with nothing in common show a "Clear sort and skill" button');
await expect(app.locator('[data-match-list] .empty').textContent().then((t) => t.includes('Nothing here with this sort and skill.')), '...and say nothing is here');
await app.locator('[data-clear-choices]').click();
await expect(shownTitles().then((t) => t.join('|') === titlesOf(comps).join('|')), '...pressing it brings the whole list back');
await expect(Promise.all([sortMenu.inputValue(), skillMenu.inputValue()]).then(([a, b]) => a === '' && b === ''), '...with both menus back on Choose and Any skill');
await sortMenu.selectOption('deadline');
await skillMenu.selectOption('environment');
await app.locator('[data-filter="community"]').click();
await expect(sortMenu.locator('option').allTextContents().then((t) => t.join('|') === 'Choose|Closest to my goals|Deadline, soonest first|Yellow ring only'), 'on Volunteering the sort menu has only Choose, Closest to my goals, Deadline and Yellow ring');
await expect(skillMenu.count().then((n) => n === 0), '...and there is no Skill menu');
await expect(app.locator('[data-match-tools] select').count().then((n) => n === 1), '...just the one menu');
await expect(app.locator('[data-match-tools]').textContent().then((t) => !t.includes('false')), '...and no stray "false" next to it');
await expect(sortMenu.inputValue().then((v) => v === ''), '...and its choice is its own (nothing chosen yet)');
await app.locator('[data-filter="competition"]').click();
await expect(sortMenu.inputValue().then((v) => v === 'deadline'), 'back on Competitions the earlier sort is still picked');
await expect(skillMenu.inputValue().then((v) => v === 'environment'), '...and so is the skill');
await sortMenu.selectOption('');
await skillMenu.selectOption('');
await expect(shownTitles().then((t) => t.join('|') === titlesOf(comps).join('|')), 'clearing both brings back the full random order');
await app.locator('[data-filter="scholarship"]').click();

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
await expect(app.locator('.match').count().then((n) => n > 0 && n === ofKind('community').length), `the Volunteering tab shows the ${ofKind('community').length} volunteering listings`);
await expect(app.locator('.match .draft-tag').count().then((n) => n === 0), '...with no Draft tags (they are real)');
await expect(app.locator('.match .match-difficulty').count().then((n) => n === 0), '...with no difficulty (volunteering has none)');
await page.screenshot({ path: `${OUT}/app-01b-volunteering.png`, fullPage: true });
await app.locator('[data-filter="scholarship"]').click();
await expect(app.locator('.match-sub').count().then((n) => n === 0), 'no "Scholarship | value | org" line on the matches');
await expect(app.locator('.match').count().then(async (n) => n === await app.locator('.match .match-difficulty').count()), '...each scholarship shows its difficulty under the name');
await expect(app.locator('.match .match-difficulty').first().textContent().then((t) => /Beginner friendly|Intermediate|Competitive/.test(t)), '...as Beginner friendly, Intermediate or Competitive');

// Details
await expect(app.locator('.match details').count().then((n) => n === 0), 'no dropdowns on the cards');
const whyWin = page.locator('#why-dialog');
await app.locator('.match').first().getByRole('button', { name: 'Why you match and what to do' }).click();
await whyWin.waitFor({ state: 'visible' });
await expect(whyWin.locator('#why-dialog-title').textContent().then((t) => t === SCH.title), '"Why you match and what to do" opens its own window, named for the match');
await expect(page.locator('#overview-dialog').isHidden(), '...and not the overview');
await expect(whyWin.locator('.check').count().then((n) => n >= 2), 'details list the checks');
const open = whyWin;
await expect(open.getByRole('link', { name: /^Official page/ }).count().then((n) => n === 0), '...with no website link (the overview gives it)');
await expect(open.textContent().then((t) => !/checked/i.test(t)), '...and no per-listing "checked" date');
await expect(page.locator('.site-footer .footer-updated').textContent().then((t) => /^Last updated \w+ \d+, \d{4}$/.test(t.trim())), 'the footer has the one "Last updated" date');
await expect(open.locator('.match-quote').textContent().then((t) => t === SCH.deadlineText), '...and quote the deadline from the official page');
await expect(open.getByRole('link', { name: 'Report a problem with this listing' }).getAttribute('href').then((h) => h.startsWith('mailto:suhasveges@gmail.com,shlokckansara@gmail.com?') && decodeURIComponent(h).includes(SCH.id)), '...and have a Report a problem email link naming the listing');
await expect(open.locator('.match-actions').evaluate((el) => { const s = getComputedStyle(el); return s.borderTopStyle === 'solid' && s.borderTopWidth === '1px'; }), '...set off by a line above it, like the overview window');
const FORMAT_WORDS = { online: 'Online', 'in-person': 'In person', both: 'Online and in person', mail: 'By mail' };
await expect(app.locator('.match .format-tag').first().textContent().then((t) => t === FORMAT_WORDS[SCH.format]), 'every card says in bold if it is online, in person or both');
await expect(app.locator('.match').count().then(async (n) => n === await app.locator('.match .format-tag').count()), '...on every card');
await expect(open.locator('.match-format-note').textContent().then((t) => t === SCH.formatNote), '...and the details say why');
await page.screenshot({ path: `${OUT}/app-01a-why-match.png` });
await whyWin.getByRole('button', { name: 'Close' }).click();
await expect(whyWin.isHidden(), '...and Close closes the window');
// Overview: pressing a listing's name opens what it is, its official website and who to contact
const ovw = page.locator('#overview-dialog');
await app.locator('.match').first().getByRole('button', { name: SCH.title, exact: true }).click();
await ovw.waitFor({ state: 'visible' });
await expect(ovw.locator('#overview-title').textContent().then((t) => t === SCH.title), "pressing a match's name opens its overview");
await expect(ovw.getByText(SCH.summary, { exact: true }).isVisible(), '...with what it is');
await expect(ovw.getByRole('link', { name: /^Visit / }).getAttribute('href').then((h) => h === SCH.url), '...a link to its official website');
await expect(SCH.contact === null
  ? ovw.getByText(/didn't list a contact we could check/).isVisible()
  : ovw.locator('.overview-contact a').first().getAttribute('href').then((h) => h === (SCH.contact.email ? `mailto:${SCH.contact.email}` : h)), '...and its contact info');
await expect(ovw.textContent().then((t) => !/checked by the Waypoint team/i.test(t)), '...with no per-listing "checked" date');
await page.screenshot({ path: `${OUT}/app-01c-overview.png` });
await ovw.getByRole('button', { name: 'Close' }).click();
await expect(ovw.isHidden(), '...and Close closes it');
await app.locator('.match .match-summary').first().click();
await page.waitForTimeout(300);
await expect(ovw.isHidden(), 'a click elsewhere on the card does not open it');
await app.locator('.match .title-button').first().click();
await expect(ovw.isVisible(), '...only the name does');
await page.keyboard.press('Escape');
await expect(ovw.isHidden(), '...and Escape closes it');
await expect(app.locator('.match').count().then(async (n) => n === await app.locator('.match .title-button').count()), "every card's name is a button");

// Dates on the right: opening day to deadline when the official page gives the opening day
const short = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const spanned = ofKind('scholarship').find((m) => m.opens);
const dueOf = (m) => app.locator('.match', { has: page.getByRole('heading', { name: m.title, exact: true }) }).locator('.due-dates');
await expect(Boolean(spanned), 'Ana has a scholarship with an opening day');
await expect(dueOf(spanned).locator('time').allTextContents().then((t) => t.join('|') === `${short(spanned.opens)}|${short(spanned.deadline)}`), `${spanned.title} shows its dates from start to end`);
await expect(dueOf(spanned).textContent().then((t) => t.includes('–') && t.includes('to')), '...with a dash you see and "to" for screen readers');
const single = ofKind('scholarship').find((m) => m.deadline && !m.opens);
await expect(dueOf(single).textContent().then((t) => t === short(single.deadline)), `${single.title}, with no opening day, still shows only its deadline`);
// The window has no Add to calendar button: the Calendar tab already shows the deadlines.
const sure = ofKind('scholarship').find((m) => m.dateSure);
const cardOf = (m) => app.locator('.match', { has: page.getByRole('heading', { name: m.title, exact: true }) });
const whyOf = async (m) => { await cardOf(m).getByRole('button', { name: 'Why you match and what to do' }).click(); await whyWin.waitFor({ state: 'visible' }); };
await whyOf(sure);
await expect(whyWin.getByRole('button', { name: /calendar/i }).count().then((n) => n === 0), `the window offers no Add to calendar button (${sure.title})`);
await page.keyboard.press('Escape');
await expect(whyWin.isHidden(), 'Escape closes the window');
await expect(app.locator('[data-suggest]').evaluate((p) => p.textContent.includes('shlokckansara@gmail.com or suhasveges@gmail.com') && !p.querySelector('a')), 'Matches ends with both team emails as plain text, not links');

await expect(page.locator('[data-draft-note], .draft-tag').count().then((n) => n === 0), 'no Draft note or Draft tags anywhere');
await expect(page.locator('.site-footer').textContent().then((t) => !/work in progress|samples/i.test(t)), 'the footer no longer says work in progress');
await expect(app.locator('[data-tab-title="calendar"]').isHidden(), 'no Calendar title on Matches');
await expect(app.locator('#app-greeting').isVisible(), 'the greeting shows on Matches');

// Save two
await app.locator(`[data-panel="matches"] [data-save="${SCH.id}"]`).click();
await expect(app.locator(`[data-panel="matches"] [data-save="${SCH.id}"]`).getAttribute('aria-pressed').then((v) => v === 'true'), 'Save marks it saved');
await app.locator('[data-filter="competition"]').click();
await app.locator(`[data-panel="matches"] [data-save="${COMP.id}"]`).click();
await expect(page.locator('[data-tracker-count]').isHidden(), 'saving does not put anything in the Tracker');

// The 3 numbers filter the matches, still split into the kind tabs
const stat = (v) => app.locator(`.stat-button[data-view="${v}"]`);
await expect(app.locator('.stat-button').count().then((n) => n === 3), 'there are 3 numbers (no "applying now")');
await expect(stat('all').getAttribute('aria-pressed').then((v) => v === 'true'), 'numbers: "matches for you" is picked to start');
await expect(stat('saved').locator('strong').textContent().then((t) => t === '2'), 'numbers: 2 saved');
await stat('saved').click();
await expect(app.locator('[data-filter]').count().then((n) => n === 4), '"saved" keeps the 4 kind tabs');
await expect(app.locator('[data-filter="scholarship"]').textContent().then((t) => t.endsWith(' 1')), '...counting only saved ones (1 scholarship)');
await expect(app.locator('.match-title').allTextContents().then((t) => t.length === 1 && t[0] === COMP.title), '...staying on the kind tab you were on (the saved competition)');
await app.locator('[data-filter="internship"]').click();
await expect(app.locator('.match-list .empty').textContent().then((t) => t === 'You have not saved any internships yet.'), 'a kind with none shows the empty note, naming the kind');
await expect(app.getByRole('button', { name: 'Show all matches' }).count().then((n) => n === 0), '...with no "Show all matches" button');
await app.locator('[data-filter="scholarship"]').click();
await expect(app.locator('.match-title').allTextContents().then((t) => t.length === 1 && t[0] === SCH.title), '...and the saved scholarship on its tab');
await page.screenshot({ path: `${OUT}/app-01c-saved-filter.png`, fullPage: true });

// "I got in" moves a saved match to the Tracker, and you stay on Matches
await expect(app.locator('[data-accept]').count().then((n) => n === 1), '"I got in" shows only on saved matches');
await app.locator(`[data-accept="${SCH.id}"]`).click();
await expect(app.locator('[data-panel="matches"]').isVisible(), '"I got in" keeps you on Matches');
await expect(app.locator('[data-match-status]').textContent().then((t) => t.includes(`${SCH.title} is now in your Tracker`)), '...and says where it went');
await expect(app.locator(`[data-save="${SCH.id}"]`).count().then((n) => n === 0), '...and it leaves the matches');
await expect(stat('saved').locator('strong').textContent().then((t) => t === '1'), '...and the saved count drops to 1');
await expect(page.locator('[data-tracker-count]').textContent().then((t) => t === '1'), 'the Tracker tab counts 1');
await stat('saved').click();
await expect(stat('all').getAttribute('aria-pressed').then((v) => v === 'true'), 'clicking the picked number again goes back to all matches');
await stat('soon').click();
await expect(app.locator('.match.is-soon').count().then(async (n) => n === await app.locator('.match').count()), '"due in 30 days" shows only ones due soon');
await stat('soon').click();

// Tracker: the opportunities you are in
await page.locator('[data-tab="tracker"]').click();
const tracker = app.locator('[data-panel="tracker"]');
await expect(tracker.isVisible(), 'Tracker tab opens the tracker');
await expect(app.locator('[data-panel="matches"]').isHidden(), '...and hides matches');
await expect(app.locator('[data-tab-title="calendar"]').isHidden(), '...and the Calendar title');
await expect(app.locator('#app-greeting').isVisible(), '...and still greets you');
await expect(app.locator('[data-stats]').isHidden(), '...and the numbers (they belong to Matches)');
await expect(tracker.locator('.mine-group[aria-label="Happening now"] .mine-title').allTextContents().then((t) => t.join() === SCH.title), 'the accepted match is under Happening now');

const form = tracker.locator('[data-mine-form]');
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addMine = async ({ name, kind, start, end, goal }) => {
  await tracker.getByRole('button', { name: 'Add an opportunity' }).click();
  await form.getByLabel('Name').fill(name);
  await form.getByLabel('Kind').selectOption({ label: kind });
  if (start) await form.getByLabel(/^Starts/).fill(start);
  if (end) await form.getByLabel(/^Ends/).fill(end);
  if (goal) await form.getByLabel(/^Hours goal/).fill(String(goal));
  await form.getByRole('button', { name: /Add to Tracker|Save changes/ }).click();
};
// A wrong date range is caught
await addMine({ name: 'Backwards Dates', kind: 'Internship', start: day(10), end: day(2) });
await expect(form.locator('[data-mine-error]').textContent().then((t) => t === 'The end date is before the start date.'), 'an end date before the start is caught');
await form.getByRole('button', { name: 'Cancel' }).click();
await expect(form.isHidden(), 'Cancel closes the form');
await expect(tracker.locator('.mine-card').count().then((n) => n === 1), '...without adding anything');

await addMine({ name: 'Food Drive Team Lead', kind: 'Volunteering', start: day(-10), end: day(20), goal: 20 });
const food = tracker.locator('.mine-card', { hasText: 'Food Drive Team Lead' });
await expect(food.locator('.mine-dates').textContent().then((t) => t.endsWith('20 days left')), 'a hand-added one shows its dates and days left');
await expect(food.locator('[aria-label$="how far through"]').count().then((n) => n === 1), '...and how far through it you are');
await food.getByRole('button', { name: /Log an hour/ }).click();
await food.getByRole('button', { name: /Log an hour/ }).click();
await expect(food.locator('.mine-hours').textContent().then((t) => t.includes('2 hours of 20 logged')), 'logging hours counts toward the goal');
await food.getByRole('button', { name: /Take an hour off/ }).click();
await expect(food.locator('.mine-hours').textContent().then((t) => t.includes('1 hour of 20')), '...and an hour can be taken off');
await food.getByPlaceholder('Add a to-do').fill('Bring the sign-up sheet');
await food.getByRole('button', { name: 'Add', exact: true }).click();
await food.getByRole('checkbox', { name: 'Bring the sign-up sheet' }).check();
await expect(food.getByRole('checkbox', { name: 'Bring the sign-up sheet' }).isChecked(), 'to-dos can be added and ticked');
await expect(tracker.locator('[data-mine-note]').textContent().then((t) => t.includes('1 hour logged')), 'the note adds up the hours');

await addMine({ name: 'Summer Coding Camp', kind: 'Internship', start: day(30) });
await expect(tracker.locator('.mine-group[aria-label="Coming up"] .mine-title').allTextContents().then((t) => t.join() === 'Summer Coding Camp'), 'one that starts later is under Coming up');
const camp = tracker.locator('.mine-card', { hasText: 'Summer Coding Camp' });
await camp.getByRole('button', { name: 'Edit' }).click();
await expect(form.getByLabel('Name').inputValue().then((v) => v === 'Summer Coding Camp'), 'Edit fills in the form');
await form.getByLabel('Name').fill('Summer Coding Internship');
await form.getByRole('button', { name: 'Save changes' }).click();
await expect(tracker.locator('.mine-title').allTextContents().then((t) => t.includes('Summer Coding Internship')), '...and saves the change');

await tracker.locator('.mine-card', { hasText: SCH.title }).getByRole('button', { name: 'Mark finished' }).click();
await expect(tracker.locator('.mine-group[aria-label="Finished"] .mine-title').allTextContents().then((t) => t.join() === SCH.title), 'Mark finished moves it under Finished');
await page.screenshot({ path: `${OUT}/app-02-tracker.png`, fullPage: true });

// Everything is kept in the account: reload the page and it is all still there
await page.waitForTimeout(500); // let the last writes finish
await page.reload();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await page.waitForFunction(() => document.querySelector('[data-tracker-count]').textContent === '3');
await expect(stat('saved').locator('strong').textContent().then((t) => t === '1'), 'after a reload: the saved match is still saved');
await page.locator('[data-tab="tracker"]').click();
await expect(tracker.locator('.mine-title').allTextContents().then((t) => [SCH.title, 'Food Drive Team Lead', 'Summer Coding Internship'].every((x) => t.includes(x))), '...the Tracker entries are still there (with the edit)');
await expect(food.locator('.mine-hours').textContent().then((t) => t.includes('1 hour of 20')), '...with their hours');
await expect(food.getByRole('checkbox', { name: 'Bring the sign-up sheet' }).isChecked(), '...and ticked to-dos');
await expect(tracker.locator('.mine-group[aria-label="Finished"] .mine-title').allTextContents().then((t) => t.join() === SCH.title), '...and what was marked finished');
await expect(tracker.locator('.mine-card', { hasText: 'Summer Coding' }).locator('.mine-dates').textContent().then((t) => t.startsWith('From ')), '...and their dates');

// A Tracker entry from a match: its name opens the overview too
await tracker.getByRole('button', { name: SCH.title, exact: true }).click();
await expect(ovw.locator('#overview-title').textContent().then((t) => t === SCH.title), "a Tracker entry's name opens its overview");
await ovw.getByRole('button', { name: 'Close' }).click();

// No button in the Tracker switches tabs (a name opens the overview window; checked above)
let pressed = 0;
for (let i = 0; i < 60; i++) {
  const buttons = tracker.locator('button:visible:not([disabled]):not([data-remove-yes]):not([data-remove]):not(.title-button)');
  if (i >= await buttons.count()) break;
  await buttons.nth(i).click();
  pressed++;
  if (!(await tracker.isVisible()) || (await page.locator('[data-tab="tracker"]').getAttribute('aria-current')) !== 'page') {
    throw new Error(`FAILED: a Tracker button switched tabs (button ${i})`);
  }
  if (await form.isVisible()) await form.getByRole('button', { name: 'Cancel' }).click();
}
await expect(pressed > 5, `none of the Tracker's buttons leave the Tracker (${pressed} pressed)`);

// Remove asks first; a removed match goes back to Matches
const bayou = tracker.locator('.mine-card', { hasText: SCH.title });
await bayou.getByRole('button', { name: 'Remove' }).click();
await bayou.getByRole('button', { name: 'Keep it' }).click();
await expect(bayou.count().then((n) => n === 1), 'Remove asks first, and "Keep it" keeps it');
await bayou.getByRole('button', { name: 'Remove' }).click();
await bayou.getByRole('button', { name: 'Yes, remove' }).click();
await expect(tracker.locator('.mine-card', { hasText: SCH.title }).count().then((n) => n === 0), '"Yes, remove" removes it');
await page.locator('[data-tab="matches"]').click();
await app.locator('[data-filter="scholarship"]').click();
await expect(app.locator(`[data-save="${SCH.id}"]`).count().then((n) => n === 1), '...and the match is back in Matches');

// Calendar
await page.locator('[data-tab="calendar"]').click();
await expect(app.locator('[data-stats]').isHidden(), 'the numbers are hidden on the Calendar too');
await expect(app.locator('[data-tab-title="calendar"]').isVisible(), 'the Calendar title is at the top of the page');
await expect(app.locator('#app-greeting').isHidden(), 'no greeting on the Calendar');
await expect(page.evaluate(() => {
  const app = document.querySelector('main.app');
  const title = app.querySelector('[data-tab-title="calendar"]');
  return app.firstElementChild === title && title.textContent === 'Calendar';
}), '...above everything else');
await expect(app.locator('[data-panel="calendar"] .panel-head').textContent().then((t) => !t.includes('Calendar') && /\d{4}/.test(t)), 'the month, year and arrows take the old title spot above the calendar');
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
// A deadline's name in the month's list opens its overview
for (let i = 0; i < 5 && !(await app.locator('[data-due-list] .title-button').count()); i++) await app.getByRole('button', { name: 'Previous month' }).click();
const dueName = await app.locator('[data-due-list] .title-button').first().textContent();
await app.locator('[data-due-list] .title-button').first().click();
await expect(ovw.locator('#overview-title').textContent().then((t) => t === dueName), `a deadline's name on the Calendar opens its overview (${dueName})`);
await page.keyboard.press('Escape');

// Phone layout
await page.setViewportSize({ width: 390, height: 844 });
await page.locator('[data-tab="matches"]').click();
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
await expect(overflow <= 0, `no sideways scrolling on a phone (overflow ${overflow}px)`);
await page.screenshot({ path: `${OUT}/app-04-mobile.png`, fullPage: true });
await page.setViewportSize({ width: 1280, height: 900 });

// Sign out clears the page; signing back in brings back what is kept in the account
const keptTracker = await page.locator('[data-tracker-count]').textContent();
const keptSaved = await app.locator('.stat-button[data-view="saved"] strong').textContent();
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
await expect(page.waitForFunction((n) => document.querySelector('[data-tracker-count]').textContent === n, keptTracker).then(() => true), `signing back in brings back the Tracker (${keptTracker})`);
await expect(app.locator('.stat-button[data-view="saved"] strong').textContent().then((t) => t === keptSaved), `...and the saves (${keptSaved})`);
await expect(app.locator('[data-panel="matches"]').isVisible(), 'back on the Matches tab');

// A quick Save then unsave must end unsaved on the server too (writes go in order)
const quick = ofKind('scholarship')[1];
await app.locator('[data-filter="scholarship"]').click();
const quickSave = app.locator(`[data-panel="matches"] [data-save="${quick.id}"]`);
await quickSave.click();
await quickSave.click();
await expect(quickSave.getAttribute('aria-pressed').then((v) => v === 'false'), 'Save then unsave quickly shows unsaved');
await page.waitForTimeout(700);
await page.reload();
await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
await page.waitForFunction((n) => document.querySelector('[data-tracker-count]').textContent === n, keptTracker); // saves load together with the Tracker
await expect(app.locator('.stat-button[data-view="saved"] strong').textContent().then((t) => t === keptSaved), '...and after a reload it is still unsaved (no ghost save)');

// Tracker dates are limited to sensible years
await page.locator('[data-tab="tracker"]').click();
await expect(app.locator('#mine-start').getAttribute('min').then((v) => v === '2000-01-01'), 'Tracker dates have a minimum year');

// Each allowed stream reconnect also prints one "Failed to load resource ... 400" line.
let allowed = streamReconnects;
const unexpected = consoleErrors.filter((e) => !(e.includes('status of 400') && allowed-- > 0));
console.log(`\nFirestore stream reconnects (allowed): ${streamReconnects}`);
console.log('unexpected console errors:', unexpected.length ? unexpected : 'none');
await browser.close();
if (unexpected.length) process.exit(1);
