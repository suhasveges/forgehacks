// Light and dark mode: follows the device to start, Settings > Appearance changes it at once,
// the choice survives a reload and applies before any module script runs (no flash), it reaches
// the Terms and Privacy pages, and "Same as device" follows the device live.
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

const DARK_PAPER = 'rgb(17, 26, 22)'; // --paper in html[data-theme="dark"]
const LIGHT_PAPER = 'rgb(236, 238, 232)';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
await ctx.addInitScript((hosts) => { window.__WAYPOINT_EMULATORS__ = hosts; }, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));
const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

// ---------- Nothing chosen yet: follow the device ----------
await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await expect(theme().then((t) => t === 'dark'), 'a device set to dark opens Waypoint in dark mode');
await expect(paper().then((c) => c === DARK_PAPER), '...with the dark page color');
await page.screenshot({ path: `${OUT}/theme-01-home-dark.png` });
await page.emulateMedia({ colorScheme: 'light' });
await expect(page.waitForFunction(() => document.documentElement.dataset.theme === 'light').then(() => true), 'switching the device to light switches the page live');
await expect(paper().then((c) => c === LIGHT_PAPER), '...to the light page color');
await page.emulateMedia({ colorScheme: 'dark' });
await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');

// ---------- Sign up, to reach Settings ----------
const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
const next = () => prof.locator('[data-submit]').click();
await page.getByRole('button', { name: 'Sign up free' }).click();
await prof.getByLabel('Email').fill('nia@example.com');
await prof.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await next();
await prof.getByLabel('Your name').fill('Nia Brooks');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 16));
await prof.getByLabel('Grade').selectOption({ label: '11th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await next();
await dlg.getByText('Scholarships', { exact: true }).click();
for (const t of ['Robotics', 'Environment']) await dlg.locator('.chip', { hasText: new RegExp(`^${t}$`) }).click();
await dlg.screenshot({ path: `${OUT}/theme-02-signup-dark.png` });
await prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ }).check();
await prof.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await dlg.locator('[data-view="done"]').getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/theme-03-matches-dark.png` });
for (const tab of ['Tracker', 'Calendar']) {
  await page.locator('.site-nav').getByRole('button', { name: new RegExp(`^${tab}`) }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/theme-04-${tab.toLowerCase()}-dark.png`, fullPage: true });
}

// ---------- Settings > Appearance ----------
const settings = dlg.locator('[data-view="settings"]');
const openSettings = () => page.locator('.site-header').getByRole('button', { name: 'Settings', exact: true }).click();
await openSettings();
const appearance = settings.getByRole('group', { name: 'Appearance' });
await expect(appearance.isVisible(), 'Settings has Appearance');
await expect(appearance.getByRole('radio').evaluateAll((r) => r.map((x) => x.value).join() === 'system,light,dark'), '...with Same as device, Light and Dark');
await expect(appearance.getByRole('radio', { name: 'Same as device' }).isChecked(), '...and Same as device is picked to start');
await dlg.screenshot({ path: `${OUT}/theme-05-settings-dark.png` });

await appearance.getByRole('radio', { name: 'Light' }).check();
await expect(theme().then((t) => t === 'light'), 'picking Light switches at once, even on a dark device');
await expect(paper().then((c) => c === LIGHT_PAPER), '...to the light colors');
await expect(page.evaluate(() => localStorage.getItem('waypoint-theme') === 'light'), '...and is saved in this browser');
await dlg.screenshot({ path: `${OUT}/theme-06-settings-light.png` });

await appearance.getByRole('radio', { name: 'Dark' }).check();
await expect(theme().then((t) => t === 'dark'), 'picking Dark switches back');
await page.emulateMedia({ colorScheme: 'light' });
await page.waitForTimeout(100);
await expect(theme().then((t) => t === 'dark'), '...and stays dark when the device turns light');

// The choice comes back after a reload, before any module script runs: block them all and look
const errorsBefore = consoleErrors.length;
await page.route('**/js/*.js', (r) => r.abort());
await page.reload();
await expect(theme().then((t) => t === 'dark'), 'after a reload, Dark applies before any script file loads (no flash)');
await expect(paper().then((c) => c === DARK_PAPER), '...with the dark page color');
await page.unroute('**/js/*.js');
// The blocked script files are logged as failed loads: expected here, so drop just those
consoleErrors.splice(errorsBefore, Infinity, ...consoleErrors.slice(errorsBefore).filter((e) => !e.includes('net::ERR_FAILED')));
await page.reload();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await openSettings();
await expect(appearance.getByRole('radio', { name: 'Dark' }).isChecked(), 'Settings shows Dark as the choice after a reload');
await expect(page.evaluate(() => document.activeElement?.name !== 'theme' && document.activeElement?.matches('.settings-row')), '...and starts on its first row, not on a theme option (Space would switch it)');

// Another tab changes it while Settings is open here: this tab follows, and its radios too
const other = await ctx.newPage();
await other.goto(HOME + 'terms.html');
await other.evaluate(() => localStorage.setItem('waypoint-theme', 'light'));
await expect(page.waitForFunction(() => document.documentElement.dataset.theme === 'light').then(() => true), 'Light picked in another tab reaches this one');
await expect(appearance.getByRole('radio', { name: 'Light' }).isChecked(), '...and its Settings shows Light');
await appearance.getByRole('radio', { name: 'Dark' }).check();
await expect(theme().then((t) => t === 'dark'), '...so picking Dark here works straight away');
await other.close();

// The Terms and Privacy pages use it too
for (const file of ['terms.html', 'privacy.html']) {
  await page.goto(HOME + file);
  await expect(theme().then((t) => t === 'dark'), `${file} opens in the chosen Dark mode`);
}
await page.screenshot({ path: `${OUT}/theme-07-privacy-dark.png`, fullPage: true });
await page.emulateMedia({ media: 'print' });
await expect(paper().then((c) => c === LIGHT_PAPER), 'printing in Dark mode uses the light colors (printers drop dark backgrounds)');
await page.emulateMedia({ media: 'screen' });

// Same as device: follows the device again, live
await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await openSettings();
await appearance.getByRole('radio', { name: 'Same as device' }).check();
await expect(theme().then((t) => t === 'light'), 'Same as device follows the device (now light)');
await expect(page.evaluate(() => localStorage.getItem('waypoint-theme') === null), '...and forgets the saved choice');
await page.emulateMedia({ colorScheme: 'dark' });
await expect(page.waitForFunction(() => document.documentElement.dataset.theme === 'dark').then(() => true), '...and follows it live when the device turns dark');

// Phone width in dark mode
await page.keyboard.press('Escape');
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/theme-08-mobile-dark.png` });

// Storage blocked (some school or private browsers): the choice still lasts while the page is open
const locked = await browser.newContext({ colorScheme: 'dark' });
await locked.addInitScript(() => {
  for (const m of ['getItem', 'setItem', 'removeItem']) Storage.prototype[m] = () => { throw new DOMException('blocked', 'SecurityError'); };
});
const lp = await locked.newPage();
lp.on('pageerror', (e) => consoleErrors.push(String(e)));
await lp.goto(HOME + 'terms.html');
await expect(lp.evaluate(() => document.documentElement.dataset.theme === 'dark'), 'with storage blocked, the page still follows the device');
await lp.evaluate(async () => (await import('./js/theme.js')).setThemeChoice('light'));
await lp.emulateMedia({ colorScheme: 'light' });
await lp.emulateMedia({ colorScheme: 'dark' });
await lp.waitForTimeout(100);
await expect(lp.evaluate(async () => document.documentElement.dataset.theme === 'light' && (await import('./js/theme.js')).getThemeChoice() === 'light'), '...and a Light choice is kept when the device changes');
await locked.close();

console.log('\nunexpected console errors:', consoleErrors.length ? consoleErrors : 'none');
await browser.close();
if (consoleErrors.length) process.exit(1);
