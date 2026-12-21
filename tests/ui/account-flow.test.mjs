// Drives the real homepage against the emulators: sign-up, sign-out, sign-in, edit, errors, delete.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Run through `npm run test:ui` (ForgeHacks folder), which starts the emulators and sets these.
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(AUTH || '') || !/^(127\.0\.0\.1|localhost):\d+$/.test(FS || '')) {
  throw new Error('Run this through `npm run test:ui` so it uses the local emulators.');
}
const OUT = fileURLToPath(new URL('./screenshots', import.meta.url));
mkdirSync(OUT, { recursive: true });
const HOME = 'http://127.0.0.1:5050/'; // hosting emulator port from firebase.json
const log = (...a) => console.log('•', ...a);
const consoleErrors = [];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await ctx.addInitScript((hosts) => {
  window.__WAYPOINT_EMULATORS__ = hosts;
}, { auth: `http://${AUTH}`, firestore: FS });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));

// Fresh emulator data
await fetch(`http://${AUTH}/emulator/v1/projects/forgehacks-2026/accounts`, { method: 'DELETE' });
await fetch(`http://${FS}/emulator/v1/projects/forgehacks-2026/databases/(default)/documents`, { method: 'DELETE' });

const dlg = page.locator('#account-dialog');
const prof = dlg.locator('[data-view="profile"]');
const expect = async (cond, msg) => { if (!(await cond)) throw new Error('FAILED: ' + msg); log('ok:', msg); };

await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await expect(page.getByRole('button', { name: 'Sign in' }).first().isVisible(), 'signed-out header shows Sign in');
await page.screenshot({ path: `${OUT}/01-home.png` });

// Open sign-up and submit empty: errors shown
await page.getByRole('button', { name: 'Build my profile' }).click();
await expect(dlg.isVisible(), 'Build my profile opens the dialog');
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/02-signup-empty.png`, fullPage: false });
await dlg.getByRole('button', { name: 'Create account' }).click();
await expect(dlg.locator('[data-view="profile"] .form-alert').isVisible(), 'empty submit shows an error summary');
const errCount = await dlg.locator('.field-error').count();
await expect(errCount >= 6, `field errors shown (${errCount})`);
await expect(page.evaluate(() => document.activeElement?.id === 'p-displayName'), 'focus moves to the first problem');
await dlg.screenshot({ path: `${OUT}/03-signup-errors.png` });

// Under-13 is blocked
await prof.getByLabel('Your name').fill('Maya Lopez');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 10));
await prof.getByLabel('High school graduation year').selectOption(String(new Date().getFullYear() + 2));
await dlg.getByText('Scholarships', { exact: true }).click();
await dlg.getByText('Internships', { exact: true }).click();
for (const t of ['Robotics', 'AI', 'Coding']) await dlg.locator('.chip', { hasText: new RegExp(`^${t}$`) }).click();
await expect(dlg.locator('#interest-count').textContent().then((t) => t.includes('3 of 10')), 'interest counter updates');
await prof.getByLabel('County').fill('Harris');
await prof.getByLabel('Email').fill('maya@example.com');
await prof.getByLabel('Password').fill('correct-horse-9');
await dlg.getByRole('button', { name: 'Create account' }).click();
await expect(dlg.locator('#err-birthYear').textContent().then((t) => /at least 13/.test(t)), 'under-13 birth year is blocked');

// Valid sign-up
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 16));
await dlg.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await expect(dlg.locator('[data-done-text]').textContent().then((t) => t.includes('Maya')), 'sign-up succeeds and greets by name');
await dlg.screenshot({ path: `${OUT}/04-signup-done.png` });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await expect(page.locator('.account-first').textContent().then((t) => t === 'Maya'), 'header shows the student name');
await expect(page.getByRole('button', { name: 'Edit my profile' }).first().isVisible(), 'hero button becomes Edit my profile');
await page.screenshot({ path: `${OUT}/05-signed-in.png` });

// Edit profile: prefilled, change, save
await page.locator('.account-name').click();
await expect(prof.getByLabel('Your name').inputValue().then((v) => v === 'Maya Lopez'), 'edit form is prefilled');
await expect(dlg.locator('[data-account-leg]').isHidden(), 'edit form hides email/password');
await prof.getByLabel('County').fill('');
await dlg.locator('.chip', { hasText: /^Music$/ }).click();
await dlg.screenshot({ path: `${OUT}/06-edit.png` });
await dlg.getByRole('button', { name: 'Save changes' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await expect(dlg.locator('[data-done-text]').textContent().then((t) => t === 'Changes saved.'), 'edits save');
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.locator('.account-name').click();
await expect(prof.getByLabel('County').inputValue().then((v) => v === ''), 'cleared county stays cleared');
await expect(dlg.locator('.chip:has(input[value="music"]:checked)').count().then((n) => n === 1), 'new interest saved');
await page.keyboard.press('Escape');

// Sign out, then wrong password, then right password
await page.getByRole('button', { name: 'Sign out' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
log('ok: sign out');
await page.getByRole('button', { name: 'Sign in' }).first().click();
const signin = dlg.locator('[data-view="signin"]');
await signin.getByLabel('Email').fill('maya@example.com');
await signin.getByLabel('Password').fill('wrong-password');
await signin.getByRole('button', { name: 'Sign in' }).click();
await signin.locator('.form-alert:not([hidden])').waitFor();
await expect(signin.locator('.form-alert').textContent().then((t) => t === 'Email or password is incorrect.'), 'wrong password gives a friendly error');
await dlg.screenshot({ path: `${OUT}/07-signin-error.png` });
await signin.getByLabel('Password').fill('correct-horse-9');
await signin.getByRole('button', { name: 'Sign in' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await dlg.waitFor({ state: 'hidden', timeout: 5000 });
log('ok: correct password signs in and closes the dialog');

// Reset password view
await page.getByRole('button', { name: 'Sign out' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await page.getByRole('button', { name: 'Sign in' }).first().click();
await dlg.getByRole('button', { name: 'Forgot your password?' }).click();
await dlg.locator('[data-view="reset"]').getByLabel('Email').fill('maya@example.com');
await dlg.getByRole('button', { name: 'Send reset link' }).click();
await dlg.locator('[data-view="reset"] .form-alert.is-success').waitFor();
log('ok: password reset message');
await page.keyboard.press('Escape');

// Delete account (just signed in, so allowed)
await page.getByRole('button', { name: 'Sign in' }).first().click();
await signin.getByLabel('Email').fill('maya@example.com');
await signin.getByLabel('Password').fill('correct-horse-9');
await signin.getByRole('button', { name: 'Sign in' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await page.locator('.account-name').click();
await dlg.getByRole('button', { name: 'Delete my account' }).click();
await dlg.screenshot({ path: `${OUT}/08-delete.png` });
await dlg.locator('[data-view="delete"]').getByRole('button', { name: 'Delete my account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
log('ok: account deleted and signed out');

// Mobile layout
await page.setViewportSize({ width: 390, height: 844 });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.screenshot({ path: `${OUT}/09-mobile-home.png` });
await page.getByRole('button', { name: 'Build my profile' }).click();
await page.waitForTimeout(400);
await expect(prof.getByLabel('Your name').inputValue().then((v) => v === ''), 'after delete, the form no longer shows the old answers');
await expect(dlg.locator('[name="interests"]:checked').count().then((n) => n === 0), 'after delete, no interests are still picked');
await page.screenshot({ path: `${OUT}/10-mobile-signup.png` });
await dlg.evaluate((d) => { d.scrollTop = 900; });
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/11-mobile-signup-scrolled.png` });
const overflow = await page.evaluate(() => document.querySelector('#account-dialog').scrollWidth - document.querySelector('#account-dialog').clientWidth);
await expect(overflow <= 0, `no sideways scrolling on mobile (overflow ${overflow}px)`);

// The wrong-password test makes one expected 400 response; anything else is a real problem.
const unexpected = consoleErrors.filter((e) => !e.includes('status of 400'));
console.log('\nunexpected console errors:', unexpected.length ? unexpected : 'none');
await browser.close();
if (unexpected.length) process.exit(1);
