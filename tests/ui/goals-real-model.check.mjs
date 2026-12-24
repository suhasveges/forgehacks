// A by-hand check (not in `npm run test:ui`, because it downloads the real model from the internet):
// the sample student's "Closest to my goals" with the real on-device AI, timed.
//   firebase emulators:exec --only auth,firestore,hosting "node tests/ui/goals-real-model.check.mjs"
// (from the repo folder; needs tests/ui's node_modules). It prints how long the first load and a
// second, cached load took, and the top matches with the line the AI picked.
import { chromium } from 'playwright';

const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!AUTH || !FS) throw new Error('Run this through firebase emulators:exec so it uses the local emulators.');
const HOME = 'http://127.0.0.1:5050/';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => { window.__WAYPOINT_EMULATORS__ = hosts; window.waypointSeed = 7; }, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

async function sortByGoals() {
  await page.goto(HOME);
  await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
  await page.getByRole('button', { name: 'Try it as a sample student' }).click();
  await page.waitForFunction(() => document.querySelector('main.app').dataset.state === 'ready');
  const start = Date.now();
  await page.locator('[data-sort]').selectOption('goals');
  await page.waitForFunction(() => /Closest first|Couldn't load/.test(document.querySelector('[data-goals-status]')?.textContent || ''), null, { timeout: 180000 });
  return Date.now() - start;
}

const first = await sortByGoals();
console.log(`First load (downloads the model): ${(first / 1000).toFixed(1)} s`);
console.log('Status:', (await page.locator('[data-goals-status]').textContent()).trim());
for (const kind of ['scholarship', 'competition', 'internship', 'community']) {
  await page.locator(`[data-filter="${kind}"]`).click();
  if (await page.locator('[data-sort]').inputValue() !== 'goals') await page.locator('[data-sort]').selectOption('goals');
  const cards = await page.locator('[data-match-card]').evaluateAll((els) => els.slice(0, 3).map((el) => `${el.querySelector('.match-title').textContent}${el.querySelector('.match-goal') ? `  [${el.querySelector('.match-goal').textContent}]` : ''}`));
  console.log(`\n${kind}:\n  ${cards.join('\n  ')}`);
}
const again = await sortByGoals();
console.log(`\nSecond visit (model cached): ${(again / 1000).toFixed(1)} s`);
console.log(errors.length ? `\nPage errors:\n${errors.join('\n')}` : '\nNo page errors.');
await browser.close();
