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
// On screen and drawn on top: not scrolled away, and not under the dialog's sticky title or buttons
const onTop = (locator) => locator.evaluate((el) => {
  const b = el.getBoundingClientRect();
  const hit = document.elementFromPoint(b.left + Math.min(b.width / 2, 8), b.top + b.height / 2);
  return b.top >= 0 && b.bottom <= window.innerHeight && (hit === el || el.contains(hit));
});
// Sign out lives in Settings now: open Settings from the header, then press Sign out.
const signOut = async () => {
  await page.locator('.site-header').getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('#account-dialog [data-view="settings"]').getByRole('button', { name: /^Sign out/ }).click();
};

await page.goto(HOME);
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
const header = page.locator('.site-header');
await expect(header.getByRole('button', { name: 'Sign up' }).isVisible(), 'the header shows Sign up');
await expect(header.getByRole('button', { name: 'Sign in' }).isVisible(), '...and Sign in next to it');
await page.screenshot({ path: `${OUT}/01-home.png` });

// The Terms of Service and Privacy Policy: linked from the footer, readable before signing up
const footer = page.locator('.site-footer');
for (const [name, file] of [['Terms of Service', 'terms.html'], ['Privacy Policy', 'privacy.html']]) {
  await expect(footer.getByRole('link', { name }).getAttribute('href').then((h) => h === file), `the footer links to the ${name}`);
}
for (const [file, heading] of [['terms.html', 'Terms of Service'], ['privacy.html', 'Privacy Policy']]) {
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const res = await page.goto(HOME + file);
    await expect(res.status() === 200 && await page.locator('h1').textContent() === heading, `${file} loads with the heading ${heading} (${width}px)`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await expect(overflow <= 0, `...no sideways scrolling (overflow ${overflow}px)`);
    await page.screenshot({ path: `${OUT}/01-${file.replace('.html', '')}-${width}.png`, fullPage: true });
  }
  await expect(page.locator('.legal-updated time').getAttribute('datetime').then((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)), `...and shows when it was last updated`);
  await page.getByRole('link', { name: 'Back to Waypoint' }).click();
  await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
  await expect(page.locator('main.about').isVisible(), '..."Back to Waypoint" goes home');
}
await page.setViewportSize({ width: 1280, height: 900 });

// Step 1, account: empty Continue shows errors on this step only
const next = () => prof.locator('[data-submit]').click();
await header.getByRole('button', { name: 'Sign up' }).click();
await expect(dlg.isVisible(), 'Sign up opens the dialog');
await expect(page.locator('#account-title').textContent().then((t) => t === 'Create your account'), 'step 1 is Create your account');
await expect(prof.locator('[data-progress] [aria-current="step"]').textContent().then((t) => t === 'Account'), 'progress shows step 1');
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/02-signup-step1.png` });
await next();
await expect(dlg.locator('.field-error').count().then((n) => n === 2), 'empty step 1 shows 2 errors (email, password)');
await expect(page.evaluate(() => document.activeElement?.id === 'p-email'), 'focus moves to the first problem');
await prof.getByLabel('Email').fill('maya@example.com');
await prof.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await prof.getByRole('button', { name: 'Show' }).click();
await expect(prof.getByLabel('Password', { exact: true }).getAttribute('type').then((t) => t === 'text'), 'Show reveals the password');
await prof.getByRole('button', { name: 'Hide' }).click();
await next();

// Step 2, about you: errors, under-13 blocked, grade becomes a graduation year
await expect(page.locator('#account-title').textContent().then((t) => t === 'About you'), 'step 2 is About you');
await next();
await expect(prof.getByLabel('State').inputValue().then((v) => v === ''), 'the State question starts empty (no state is assumed)');
await expect(dlg.locator('.field-error').count().then((n) => n === 4), 'empty step 2 shows 4 errors (name, birth year, grade, state)');
await expect(dlg.locator('#err-state').textContent().then((t) => t === 'Pick your state.'), '...including "Pick your state."');
await dlg.screenshot({ path: `${OUT}/03-signup-step2-errors.png` });
await prof.getByLabel('Your name').fill('Maya Lopez');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 10));
await prof.getByLabel('Grade').selectOption({ label: '10th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await prof.getByLabel('County').fill('Harris');
await next();
await expect(dlg.locator('#err-birthYear').textContent().then((t) => /at least 13/.test(t)), 'under-13 birth year is blocked');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 16));
await next();

// Step 3, interests; Back keeps answers
await expect(page.locator('#account-title').textContent().then((t) => t === 'What are you looking for?'), 'step 3 is What are you looking for?');
await prof.getByRole('button', { name: 'Back' }).click();
await expect(prof.getByLabel('Your name').inputValue().then((v) => v === 'Maya Lopez'), 'Back keeps the answers');
await next();
await next();
await expect(dlg.locator('.field-error').evaluateAll((els) => els.map((e) => e.id).join() === 'err-opportunityTypes,err-interests,err-terms'), 'empty step 3 shows 3 errors (kinds, interests, the Terms box)');
await expect(page.evaluate(() => document.activeElement?.name === 'opportunityTypes'), '...and focus goes to the first one (kinds)');
await dlg.getByText('Scholarships', { exact: true }).click();
await dlg.getByText('Internships', { exact: true }).click();
for (const t of ['Robotics', 'AI', 'Coding']) await dlg.locator('.chip', { hasText: new RegExp(`^${t}$`) }).click();
await expect(dlg.locator('#interest-count').textContent().then((t) => t.includes('3 of 10')), 'interest counter updates');
await expect(prof.getByRole('button', { name: 'Create account' }).isVisible(), 'last step button says Create account');
await dlg.screenshot({ path: `${OUT}/04-signup-step3.png` });

// The Terms of Service box: required, and its links open in a new tab so the answers stay
const agree = prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ });
await expect(agree.isVisible(), 'the last step ends with the Terms of Service box');
await expect(agree.isChecked().then((c) => !c), '...not ticked to start');
for (const [name, file] of [['Terms of Service', 'terms.html'], ['Privacy Policy', 'privacy.html']]) {
  const link = prof.locator('[data-agree]').getByRole('link', { name });
  await expect(link.getAttribute('href').then((h) => h === file), `...it links to the ${name}`);
  await expect(link.getAttribute('target').then((t) => t === '_blank'), '...in a new tab');
}
await prof.getByRole('button', { name: 'Create account' }).click();
await expect(dlg.locator('#err-terms').textContent().then((t) => /agree to the Terms of Service/.test(t)), 'Create account without the box ticked asks you to tick it');
await expect(page.evaluate(() => document.activeElement?.name === 'terms'), '...moves focus to the box');
await expect(onTop(agree), '...scrolls the box into view, clear of the buttons');
await expect(onTop(dlg.locator('#err-terms')), '...and its message too');
await expect(page.evaluate(() => document.body.dataset.auth === 'signed-out'), '...and makes no account');
await dlg.screenshot({ path: `${OUT}/04b-signup-terms-error.png` });
await agree.check();
await prof.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await expect(dlg.locator('[data-done-text]').textContent().then((t) => t.includes('Maya')), 'sign-up succeeds and greets by name');
await dlg.screenshot({ path: `${OUT}/05-signup-done.png` });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await expect(page.locator('.account-first').textContent().then((t) => t === 'Maya'), 'header shows the student name');
await expect(header.getByRole('button', { name: 'Settings', exact: true }).isVisible(), 'the header shows Settings');
await expect(header.getByRole('button', { name: 'Sign out' }).count().then((n) => n === 0), '...and no Sign out button (it moved into Settings)');
await page.screenshot({ path: `${OUT}/06-signed-in.png` });

// Settings: everything about the account in one place
const settings = dlg.locator('[data-view="settings"]');
await header.getByRole('button', { name: 'Settings', exact: true }).click();
await settings.waitFor({ state: 'visible' });
await expect(page.locator('#account-title').textContent().then((t) => t === 'Settings'), 'Settings opens with its title');
await expect(settings.locator('[data-settings-email]').textContent().then((t) => t === 'maya@example.com'), 'Settings shows who is signed in');
for (const name of ['Change password', 'Sign out', 'Delete account']) {
  await expect(settings.getByRole('button', { name: new RegExp(`^${name}`) }).isVisible(), `Settings has ${name}`);
}
await expect(settings.getByRole('button', { name: /^Edit profile/ }).count().then((n) => n === 0), 'Settings has no Edit profile (it is only in the header name)');
for (const name of ['Privacy Policy', 'Terms of Service']) {
  const link = settings.getByRole('link', { name: new RegExp(`^${name}`) });
  await expect(link.isVisible(), `Settings links to the ${name}`);
  await expect(link.getAttribute('target').then((t) => t === '_blank'), '...in a new tab');
}
// rel="noopener" cuts the link to this page, so wait on the browser context for any new tab
const [policy] = await Promise.all([ctx.waitForEvent('page'), settings.getByRole('link', { name: /^Privacy Policy/ }).click()]);
await policy.waitForLoadState();
await expect(policy.locator('h1').textContent().then((t) => t === 'Privacy Policy'), '...which opens the Privacy Policy in a new tab');
await policy.close();
await expect(settings.isVisible(), '...and Settings is still open in the first tab');
await dlg.screenshot({ path: `${OUT}/06b-settings.png` });
await settings.getByRole('button', { name: /^Change password/ }).click();
await settings.locator('.form-alert.is-success').waitFor();
await expect(settings.locator('.form-alert').textContent().then((t) => t.includes('maya@example.com')), 'Change password emails a link to your own address');
await page.keyboard.press('Escape');
await header.getByRole('button', { name: 'Settings', exact: true }).click();
await expect(settings.locator('.form-alert').isHidden(), 'reopening Settings clears the old message');
await page.keyboard.press('Escape');
await expect(page.locator('main.app').getByRole('button', { name: 'Edit profile' }).count().then((n) => n === 0), 'the app page has no Edit profile button (only the header name)');

// Edit profile from the header name: prefilled, change, save
await page.locator('.account-name').click();
await expect(prof.isVisible(), 'the header name opens the profile form, not Settings');
await expect(settings.isHidden(), '...and Settings stays closed');
await expect(prof.getByRole('button', { name: 'Delete my account' }).count().then((n) => n === 0), 'Delete is no longer at the bottom of the profile form');
await expect(prof.getByLabel('Your name').inputValue().then((v) => v === 'Maya Lopez'), 'edit form is prefilled');
await expect(prof.locator('[data-step="account"]').isHidden(), 'edit form hides email/password');
await expect(prof.locator('[data-agree]').isHidden(), '...and the Terms box (only for new accounts)');
await expect(prof.getByLabel('Grade').locator('option:checked').textContent().then((t) => t === '10th grade'), 'grade is shown back as 10th grade');
await expect(prof.getByLabel('School').isVisible(), 'edit form shows the optional details');
await prof.getByLabel('County').fill('');
await dlg.locator('.chip', { hasText: /^Music$/ }).click();
await prof.getByLabel('School').fill('Lamar High School');
await dlg.screenshot({ path: `${OUT}/07-edit.png` });
await dlg.getByRole('button', { name: 'Save changes' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await expect(dlg.locator('[data-done-text]').textContent().then((t) => t === 'Changes saved.'), 'edits save');
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await page.locator('.account-name').click();
await expect(prof.getByLabel('County').inputValue().then((v) => v === ''), 'cleared county stays cleared');
await expect(dlg.locator('.chip:has(input[value="music"]:checked)').count().then((n) => n === 1), 'new interest saved');
await expect(prof.getByLabel('School').inputValue().then((v) => v === 'Lamar High School'), 'optional school saved');
await page.keyboard.press('Escape');

// The profile can't be loaded (no connection, or a blocker stops Firestore): Waypoint must not
// treat the account as an unfinished sign-up with an empty form. It says so and offers Try again.
const firestoreCalls = new RegExp(`:${FS.split(':')[1]}/`);
const errorsBefore = consoleErrors.length;
await page.route(firestoreCalls, (r) => r.abort());
await page.reload();
await page.waitForFunction(() => document.body.dataset.auth === 'load-error', null, { timeout: 60000 });
await expect(dlg.isHidden(), 'a failed profile load does not open "Finish signing up"');
const loadAlert = page.locator('[data-load-error]');
await expect(loadAlert.isVisible(), '...it shows that the profile could not be loaded');
await expect(header.getByRole('button', { name: 'Sign up' }).isHidden(), '...and does not look signed out');
await page.screenshot({ path: `${OUT}/07b-profile-load-error.png` });
await page.unroute(firestoreCalls);
consoleErrors.length = errorsBefore; // the connection errors above are the point of this check
await loadAlert.getByRole('button', { name: 'Try again' }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in', null, { timeout: 30000 });
await page.locator('.account-name').click();
await expect(prof.getByLabel('Your name').inputValue().then((v) => v === 'Maya Lopez'), 'Try again loads the saved profile into the form');
await expect(prof.getByLabel('School').inputValue().then((v) => v === 'Lamar High School'), '...with every saved answer');
await page.keyboard.press('Escape');

// Sign out, then wrong password, then right password
await signOut();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await dlg.waitFor({ state: 'hidden', timeout: 5000 });
log('ok: sign out from Settings closes the dialog');
await expect(header.getByRole('button', { name: 'Sign up' }).isVisible(), 'after sign-out, Sign up is still in the header');
await expect(header.getByRole('button', { name: 'Sign in' }).isVisible(), '...right next to Sign in');
const [inBox, upBox] = await Promise.all([header.getByRole('button', { name: 'Sign in' }).boundingBox(), header.getByRole('button', { name: 'Sign up' }).boundingBox()]);
await expect(upBox.x > inBox.x && upBox.x - (inBox.x + inBox.width) < 24 && Math.abs(upBox.y + upBox.height / 2 - (inBox.y + inBox.height / 2)) < 4, 'Sign up sits directly to the right of Sign in');
await page.getByRole('button', { name: 'Sign in' }).first().click();
const signin = dlg.locator('[data-view="signin"]');
await signin.getByLabel('Email').fill('maya@example.com');
await signin.getByLabel('Password').fill('wrong-password');
await signin.getByRole('button', { name: 'Sign in', exact: true }).click();
await signin.locator('.form-alert:not([hidden])').waitFor();
await expect(signin.locator('.form-alert').textContent().then((t) => t === 'Email or password is incorrect.'), 'wrong password gives a friendly error');
await dlg.screenshot({ path: `${OUT}/08-signin-error.png` });
await signin.getByLabel('Password').fill('correct-horse-9');
await signin.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await dlg.waitFor({ state: 'hidden', timeout: 5000 });
log('ok: correct password signs in and closes the dialog');

// Signing up again with the same email: the error shows on step 1, where the email is
await signOut();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await page.getByRole('button', { name: 'Sign up free' }).click();
await prof.getByLabel('Email').fill('maya@example.com');
await prof.getByLabel('Password', { exact: true }).fill('another-pass-1');
await next();
await prof.getByLabel('Your name').fill('Maya Again');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 15));
await prof.getByLabel('Grade').selectOption({ label: '9th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await next();
await dlg.getByText('Competitions', { exact: true }).click();
await dlg.locator('.chip', { hasText: /^Math$/ }).click();
await expect(agree.isChecked().then((c) => !c), 'after sign-out, the Terms box is empty again');
await agree.check();
await prof.getByRole('button', { name: 'Create account' }).click();
await dlg.locator('#err-email').waitFor();
await expect(page.locator('#account-title').textContent().then((t) => t === 'Create your account'), 'a taken email sends you back to step 1');
await expect(dlg.locator('#err-email').textContent().then((t) => /already exists/.test(t)), '...with the message under Email');
await page.keyboard.press('Escape');
await page.getByRole('button', { name: 'Sign in' }).first().click();
await signin.getByLabel('Email').fill('maya@example.com');
await signin.getByLabel('Password').fill('correct-horse-9');
await signin.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');

// Reset password view
await signOut();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
await page.getByRole('button', { name: 'Sign in' }).first().click();
await dlg.getByRole('button', { name: 'Forgot password?' }).click();
await dlg.locator('[data-view="reset"]').getByLabel('Email').fill('maya@example.com');
await dlg.getByRole('button', { name: 'Send reset link' }).click();
await dlg.locator('[data-view="reset"] .form-alert.is-success').waitFor();
log('ok: password reset message');
await page.keyboard.press('Escape');

// Delete account (just signed in, so allowed)
await page.getByRole('button', { name: 'Sign in' }).first().click();
await signin.getByLabel('Email').fill('maya@example.com');
await signin.getByLabel('Password').fill('correct-horse-9');
await signin.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForFunction(() => document.body.dataset.auth === 'signed-in');
await header.getByRole('button', { name: 'Settings', exact: true }).click();
await settings.getByRole('button', { name: /^Delete account/ }).click();
await dlg.getByRole('button', { name: 'Keep my account' }).click();
await expect(settings.isVisible(), 'Keep my account goes back to Settings');
await settings.getByRole('button', { name: /^Delete account/ }).click();
await dlg.screenshot({ path: `${OUT}/09-delete.png` });
await dlg.locator('[data-view="delete"]').getByRole('button', { name: 'Delete my account' }).click();
await dlg.locator('[data-view="done"]').waitFor({ state: 'visible' });
await page.waitForFunction(() => document.body.dataset.auth === 'signed-out');
log('ok: account deleted and signed out');

// Mobile layout
await page.setViewportSize({ width: 390, height: 844 });
await dlg.getByRole('button', { name: 'Back to Waypoint' }).click();
await expect(header.getByRole('button', { name: 'Sign up' }).isVisible(), 'after deleting the account, the header says Sign up again');
await page.screenshot({ path: `${OUT}/10-mobile-home.png` });
await page.getByRole('button', { name: 'Sign up free' }).click();
await page.waitForTimeout(400);
await expect(prof.getByLabel('Email').inputValue().then((v) => v === ''), 'after delete, the form no longer shows the old email');
await expect(prof.getByLabel('Your name').inputValue().then((v) => v === ''), 'after delete, the form no longer shows the old name');
await expect(dlg.locator('[name="interests"]:checked').count().then((n) => n === 0), 'after delete, no interests are still picked');
await page.screenshot({ path: `${OUT}/11-mobile-signup.png` });
await prof.getByLabel('Email').fill('leo@example.com');
await prof.getByLabel('Password', { exact: true }).fill('correct-horse-9');
await next();
await prof.getByLabel('Your name').fill('Leo Park');
await prof.getByLabel('Birth year').fill(String(new Date().getFullYear() - 13));
await prof.getByLabel('Grade').selectOption({ label: '8th grade' });
await prof.getByLabel('State').selectOption({ label: 'Texas' });
await next();
await page.screenshot({ path: `${OUT}/12-mobile-step3.png` });
const footInView = await prof.locator('.form-foot').evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight + 1);
await expect(footInView, 'on a phone, the Back / Create account buttons stay on screen on the long interests step');
const overflow = await page.evaluate(() => document.querySelector('#account-dialog').scrollWidth - document.querySelector('#account-dialog').clientWidth);
await expect(overflow <= 0, `no sideways scrolling on mobile (overflow ${overflow}px)`);
await dlg.getByText('Volunteering', { exact: true }).click();
await dlg.locator('.chip', { hasText: /^Art$/ }).click();
await prof.getByRole('button', { name: 'Create account' }).click();
await expect(onTop(prof.getByRole('checkbox', { name: /^I agree to the Terms of Service/ })), 'on a phone, an unticked Terms box is scrolled into view, clear of the buttons');
await expect(onTop(dlg.locator('#err-terms')), '...and so is its message');
await page.screenshot({ path: `${OUT}/13-mobile-terms-error.png` });

// The wrong-password test makes one expected 400 response; anything else is a real problem.
const unexpected = consoleErrors.filter((e) => !e.includes('status of 400'));
console.log('\nunexpected console errors:', unexpected.length ? unexpected : 'none');
await browser.close();
if (unexpected.length) process.exit(1);
