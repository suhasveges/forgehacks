// Connects the homepage's sign-in / sign-up dialog (index.html) to auth.js.
// Views: signin, reset, profile, settings, delete, done. The profile view has three modes:
//   signup  3 short steps: account, about you, interests (then the account is created)
//   finish  2 steps for someone signed in without a profile (e.g. a new Google user). Until they
//           finish, they are NOT treated as signed in (body[data-auth="pending"]), and closing
//           the dialog cancels the sign-up (auth.cancelUnfinishedSignUp deletes the empty login).
//   edit    everything on one page, plus the optional details
// Signing up (signup or finish) ends with the "I agree to the Terms of Service" box, so email and
// Google sign-ups both agree before Create account. Editing a profile doesn't show it.
// Student text is always written with textContent, never innerHTML.
import * as account from './auth.js';
import { getThemeChoice, setThemeChoice } from './theme.js';
import { clearAllFeedback } from './tracker.js';
import { startTour } from './tour.js';
import {
  validateProfile, checkCredentials, isCompleteProfile, INTERESTS, US_STATES, GRADES, gradYearForGrade, gradeForGradYear,
  TERMS_REQUIRED, STATE_NAMES,
} from './profile-schema.js';

const dialog = document.getElementById('account-dialog');
const title = dialog.querySelector('#account-title');
const profileView = dialog.querySelector('[data-view="profile"]');
const profileForm = dialog.querySelector('[data-form="profile"]');

const INTEREST_LABELS = { ai: 'AI', 'community-service': 'Community service' };
const labelFor = (tag) => INTEREST_LABELS[tag] || tag[0].toUpperCase() + tag.slice(1).replace(/-/g, ' ');

// Which steps each mode walks through, and which fields each step checks.
const STEPS = { signup: ['account', 'about', 'interests'], finish: ['about', 'interests'], edit: null };
// 'terms' is the "I agree to the Terms of Service" box at the end of the last step (sign-up only).
const STEP_FIELDS = {
  account: ['email', 'password'],
  about: ['displayName', 'birthYear', 'gradYear', 'state', 'county'],
  interests: ['opportunityTypes', 'interests', 'terms'],
  more: ['school', 'goals', 'gpa', 'firstGen'],
};
const STEP_COPY = {
  account: { label: 'Account', title: 'Create your account', lede: 'Free for students. It takes about a minute.' },
  about: { label: 'About you', title: 'About you', lede: 'Waypoint uses this to check what you qualify for.' },
  interests: { label: 'Interests', title: 'What are you looking for?', lede: 'Pick what you want to see. You can change this later.' },
};

let mode = 'signup'; // signup | finish | edit
let stepIndex = 0;
let profile = null;  // the signed-in student's saved profile, or null
let currentUser = null;
let loadError = false; // signed in, but the profile couldn't be read (e.g. no connection)
let leftover = null;    // a saved document that isn't a whole profile (see isCompleteProfile), or null

// Signed in and we KNOW there is no profile: a sign-up that is not finished yet.
// A profile that failed to load is not that: the student must not get an empty sign-up form.
const isPending = () => Boolean(currentUser && !profile && !loadError);

// ---------- Build the parts of the form that come from the schema ----------

function fillGrades(selected) {
  const select = profileForm.gradYear;
  select.replaceChildren(new Option('Choose', ''));
  for (const grade of GRADES) {
    const year = String(gradYearForGrade(grade));
    select.append(new Option(`${grade}th grade`, year, false, year === String(selected)));
  }
  // A saved graduation year that is no longer grades 6 to 12 (e.g. already graduated)
  if (selected && gradeForGradYear(Number(selected)) === null) {
    select.append(new Option(`Class of ${selected}`, String(selected), false, true));
  }
}

function buildForm() {
  fillGrades();
  const states = [...US_STATES].sort((a, b) => STATE_NAMES[a].localeCompare(STATE_NAMES[b]));
  // Starts empty, like Grade: no state is assumed, and sign-up asks the student to pick theirs.
  profileForm.state.append(new Option('Choose', ''), ...states.map((code) => new Option(STATE_NAMES[code], code)));
  const chips = profileForm.querySelector('[data-chips]');
  for (const tag of INTERESTS) {
    const label = document.createElement('label');
    label.className = 'chip';
    const input = Object.assign(document.createElement('input'), { type: 'checkbox', name: 'interests', value: tag });
    label.append(input, labelFor(tag));
    chips.append(label);
  }
  profileForm.addEventListener('change', (e) => {
    if (e.target.name !== 'interests') return;
    const picked = profileForm.querySelectorAll('[name="interests"]:checked');
    if (picked.length > 10) e.target.checked = false;
    updateInterestCount(picked.length > 10);
  });
}

function updateInterestCount(hitLimit = false) {
  const n = profileForm.querySelectorAll('[name="interests"]:checked').length;
  const out = profileForm.querySelector('#interest-count');
  out.textContent = hitLimit ? 'You can pick up to 10.' : n ? `${n} of 10 picked.` : 'Pick 1 to 10.';
}

// ---------- Reading and filling the profile form ----------

// Every profile key is included, even when blank, so an edit can clear an optional answer.
function readProfile() {
  const f = new FormData(profileForm);
  const firstGen = f.get('firstGen');
  return {
    displayName: f.get('displayName'),
    birthYear: f.get('birthYear'),
    gradYear: f.get('gradYear'),
    state: f.get('state'),
    county: f.get('county'),
    school: f.get('school'),
    opportunityTypes: f.getAll('opportunityTypes'),
    interests: f.getAll('interests'),
    goals: f.get('goals'),
    gpa: f.get('gpa'),
    firstGen: firstGen === 'yes' ? true : firstGen === 'no' ? false : undefined,
  };
}

function fillProfile(p) {
  const f = profileForm;
  f.displayName.value = p.displayName || '';
  f.birthYear.value = p.birthYear || '';
  fillGrades(p.gradYear);
  f.state.value = p.state || '';
  for (const k of ['county', 'school', 'goals']) f[k].value = p[k] || '';
  f.gpa.value = p.gpa ?? '';
  for (const box of f.querySelectorAll('[name="opportunityTypes"], [name="interests"]')) {
    box.checked = (p[box.name] || []).includes(box.value);
  }
  f.querySelector(`[name="firstGen"][value="${p.firstGen === true ? 'yes' : p.firstGen === false ? 'no' : ''}"]`).checked = true;
  updateInterestCount();
}

// Empties every answer, e.g. after sign-out, so the next person on a shared computer sees nothing.
function resetProfileForm() {
  dialog.querySelectorAll('form').forEach((f) => f.reset());
  fillGrades();
  profileForm.state.value = '';
  hidePasswords();
  clearErrors(profileForm);
  updateInterestCount();
}

function hidePasswords() {
  dialog.querySelectorAll('[data-action="reveal"]').forEach((b) => setReveal(b, false));
}

function setReveal(button, visible) {
  document.getElementById(button.getAttribute('aria-controls')).type = visible ? 'text' : 'password';
  button.setAttribute('aria-pressed', String(visible));
  button.textContent = visible ? 'Hide' : 'Show';
}

// ---------- Errors and busy states ----------

function alertBox(scope) {
  return scope.querySelector('.form-alert');
}

function showAlert(scope, message, { success = false } = {}) {
  const box = alertBox(scope);
  box.textContent = message;
  box.classList.toggle('is-success', success);
  box.hidden = !message;
}

function clearErrors(scope) {
  scope.querySelectorAll('.field-error').forEach((el) => el.remove());
  scope.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  scope.querySelectorAll('[data-error-ids]').forEach((el) => {
    // Put aria-describedby back to what it was before errors were added
    const keep = el.dataset.errorIds;
    if (keep) el.setAttribute('aria-describedby', keep); else el.removeAttribute('aria-describedby');
    delete el.dataset.errorIds;
  });
  if (alertBox(scope)) showAlert(scope, '');
}

// errors: { fieldName: message }. Puts each message under its field and focuses the first one.
function showFieldErrors(scope, errors) {
  clearErrors(scope);
  let first = null;
  for (const [key, message] of Object.entries(errors)) {
    const target = scope.querySelector(`#p-${key}`) || scope.querySelector(`[name="${key}"]`);
    if (!target) continue;
    const err = Object.assign(document.createElement('p'), { className: 'field-error', id: `err-${key}`, textContent: message });
    target.setAttribute('aria-invalid', 'true');
    target.dataset.errorIds = target.getAttribute('aria-describedby') || '';
    target.setAttribute('aria-describedby', `${target.dataset.errorIds} ${err.id}`.trim());
    if (target.matches('fieldset')) target.append(err);
    else (target.closest('.input-wrap') || target).after(err);
    first ??= target;
  }
  if (!first) return;
  // Each message sits under its own question, so no summary box is needed. Focus the first
  // problem, then scroll its whole question into view with its message. The browser's own
  // focus scroll stops as soon as the input is inside the dialog, which can leave it and its
  // message under the sticky buttons; scroll-padding on .account-dialog keeps the block clear.
  (first.matches('fieldset') ? first.querySelector('input') : first).focus({ preventScroll: true });
  (first.matches('fieldset') ? first : first.closest('.field') || first).scrollIntoView({ block: 'nearest' });
}

// Disables a button and shows what is happening until fn finishes.
let busyCount = 0; // requests in flight; the dialog can't be closed while one is running

async function busy(button, text, fn) {
  const label = button.querySelector('[data-label]') || button;
  const original = label.textContent;
  busyCount++;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  label.textContent = text;
  try {
    return await fn();
  } finally {
    busyCount--;
    button.disabled = false;
    button.removeAttribute('aria-busy');
    label.textContent = original;
  }
}

function handleError(scope, err) {
  if (err?.fieldErrors) return showFieldErrors(scope, err.fieldErrors);
  showAlert(scope, err?.message || 'Something went wrong. Try again.');
  if (!err?.name || err.name !== 'WaypointError') console.error(err);
}

// ---------- Views ----------

const VIEW_TITLES = { signin: 'Sign in', reset: 'Reset your password', settings: 'Settings', delete: 'Delete your account', done: 'All set' };

// Focuses the first question on screen (in the delete view, the safe "Keep my account" button).
function focusFirst(scope) {
  const step = scope.querySelector('.step:not([hidden])');
  const target = step
    ? step.querySelector('input, select')
    : scope.querySelector('input:not([type="hidden"]):not([name="theme"])') || scope.querySelector('.button, li:not([hidden]) > .settings-row');
  // (Settings starts on its first row: landing on a theme radio, Space or an arrow key would switch the theme.)
  target?.focus();
}

// Shows the current step of the profile form (or every section, when editing).
function renderProfile() {
  const steps = STEPS[mode];
  const step = steps?.[stepIndex];
  dialog.dataset.mode = mode;
  clearErrors(profileForm);

  profileForm.querySelectorAll('[data-step]').forEach((el) => {
    el.hidden = steps ? el.dataset.step !== step : el.dataset.step === 'account';
  });
  // The Terms box is for creating an account (email or Google), not for editing a profile.
  profileForm.querySelector('[data-agree]').hidden = mode === 'edit';

  const progress = profileView.querySelector('[data-progress]');
  progress.hidden = !steps;
  if (steps) {
    progress.setAttribute('aria-label', `Step ${stepIndex + 1} of ${steps.length}`);
    progress.replaceChildren(...steps.map((s, i) => {
      const li = document.createElement('li');
      li.textContent = STEP_COPY[s].label;
      if (i < stepIndex) li.className = 'is-done';
      if (i === stepIndex) { li.className = 'is-current'; li.setAttribute('aria-current', 'step'); }
      return li;
    }));
  }

  const last = steps ? stepIndex === steps.length - 1 : true;
  if (mode === 'edit') {
    title.textContent = 'Your profile';
    profileView.querySelector('[data-lede]').textContent = 'Change any answer, then save.';
  } else {
    const first = mode === 'finish' && stepIndex === 0;
    title.textContent = !first ? STEP_COPY[step].title : leftover ? 'Finish your profile' : 'Finish signing up';
    profileView.querySelector('[data-lede]').textContent = !first ? STEP_COPY[step].lede
      // The account already exists, so closing only signs out (nothing is deleted).
      : leftover ? `Your account (${currentUser?.email || 'your Google account'}) is missing the answers Waypoint needs to find your matches. Answer two quick steps. Closing this window signs you out.`
        : `You're signing up as ${currentUser?.email || 'your Google account'}. Answer two quick steps to create your Waypoint account. Closing this window cancels sign-up.`;
  }
  profileForm.querySelector('[data-submit]').textContent =
    mode === 'edit' ? 'Save changes' : !last ? 'Continue' : 'Create account';
  profileForm.querySelector('[data-back]').hidden = !steps || stepIndex === 0;
  profileForm.querySelector('[data-signin-link]').hidden = !(mode === 'signup' && stepIndex === 0);
  dialog.scrollTop = 0;
}

function goToStep(index) {
  stepIndex = index;
  renderProfile();
  focusFirst(profileView);
}

function show(view, { text, fine, tour = false } = {}) {
  if (view === 'edit' && !profile) view = currentUser ? 'finish' : 'signup';
  if (view === 'settings' && !profile) view = currentUser ? 'finish' : 'signin';
  const isProfile = view in STEPS;
  const name = isProfile ? 'profile' : view;

  dialog.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== name; });
  const section = dialog.querySelector(`[data-view="${name}"]`);
  if (alertBox(section)) clearErrors(section);
  hidePasswords();

  if (isProfile) {
    mode = view;
    stepIndex = 0;
    if (mode === 'edit') fillProfile(profile);
    renderProfile();
  } else {
    dialog.dataset.mode = view;
    title.textContent = VIEW_TITLES[view];
    if (view === 'settings') renderSettings(section);
    if (view === 'done') {
      section.querySelector('[data-done-text]').textContent = text || '';
      section.querySelector('[data-done-fine]').textContent = fine || '';
      section.querySelector('[data-done-tour]').hidden = !tour; // offered only right after sign-up
    }
  }

  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  focusFirst(section);
}

// Fills in the Settings panel for whoever is signed in.
// "Change password" only makes sense for email accounts: Google accounts have no Waypoint password.
function renderSettings(section) {
  section.querySelector('[data-settings-email]').textContent = currentUser?.email || 'your account';
  const hasPassword = Boolean(currentUser?.providerData?.some((p) => p.providerId === 'password'));
  section.querySelector('[data-password-only]').hidden = !hasPassword;
  section.querySelector(`[name="theme"][value="${getThemeChoice()}"]`).checked = true;
}

// Appearance: applies at once and is kept in this browser (js/theme.js), not in the account.
dialog.querySelector('.theme-options').addEventListener('change', (e) => {
  if (e.target.name === 'theme') setThemeChoice(e.target.value);
});
// Another tab may change it while Settings is open: keep the picked radio in step.
addEventListener('waypoint:theme', () => {
  dialog.querySelector(`[name="theme"][value="${getThemeChoice()}"]`).checked = true;
});

// ---------- Actions ----------

// Only the newest profile load counts, so a slow older one can't overwrite it. An older one
// waits for the newest, so whoever awaits refreshProfile() always sees the latest profile.
let loadSeq = 0;
let latestLoad = Promise.resolve();

// Reads the profile, trying once more after a second if the first read fails.
// Returns { profile } (null when there is none) or { failed: true }.
async function loadProfileWithRetry() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return { profile: await account.loadProfile() };
    } catch (err) {
      console.warn('Could not load the profile', err);
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1000));
    }
  }
  return { failed: true };
}

function refreshProfile() {
  const seq = ++loadSeq;
  const load = (async () => {
    const result = currentUser ? await loadProfileWithRetry() : { profile: null };
    if (seq !== loadSeq) return latestLoad;
    if (result.failed) {
      // Keep a profile we already have (e.g. a reload after saving failed); otherwise say so.
      loadError = !profile;
    } else {
      // Only a whole profile counts. A leftover one means the profile questions are asked
      // again (filled in with what it has), instead of an empty "Your profile" form.
      const data = result.profile;
      profile = isCompleteProfile(data) ? data : null;
      leftover = data && !profile ? data : null;
      loadError = false;
    }
    renderHeader();
    announceAccount();
  })();
  latestLoad = load;
  return load;
}

// Tells the app (js/app-home.js) who is signed in. An unfinished sign-up counts as signed out.
function announceAccount() {
  const user = isPending() ? null : currentUser;
  document.dispatchEvent(new CustomEvent('waypoint:account', { detail: { user, profile: user ? profile : null } }));
}

function renderHeader() {
  document.body.dataset.auth = !currentUser ? 'signed-out' : profile ? 'signed-in' : loadError ? 'load-error' : 'pending';
  if (!profile) return;
  const name = profile?.displayName || currentUser.displayName || currentUser.email || 'You';
  const first = name.split(/[\s@]/)[0];
  document.querySelector('.account-first').textContent = first;
  document.querySelector('.account-initial').textContent = first[0]?.toUpperCase() || '';
}

const pick = (errors, keys) => Object.fromEntries(Object.entries(errors).filter(([k]) => keys.includes(k)));

// Errors that belong to the account step, found only when the account is created at the end.
const ACCOUNT_ERRORS = { 'auth/email-already-in-use': 'email', 'auth/invalid-email': 'email', 'auth/weak-password': 'password' };

async function submitProfile(e) {
  e.preventDefault();
  const steps = STEPS[mode];
  const answers = readProfile();
  const errors = { ...validateProfile(answers).errors };
  if (mode === 'signup') {
    for (const msg of checkCredentials(profileForm.email.value, profileForm.password.value)) {
      errors[/email/i.test(msg) ? 'email' : 'password'] = msg;
    }
  }
  const agreed = profileForm.terms.checked;
  if (mode !== 'edit' && !agreed) errors.terms = TERMS_REQUIRED;

  // Check only the questions on this step (or every section when editing).
  const fields = steps ? STEP_FIELDS[steps[stepIndex]] : [...STEP_FIELDS.about, ...STEP_FIELDS.interests, ...STEP_FIELDS.more];
  const stepErrors = pick(errors, fields);
  if (Object.keys(stepErrors).length) return showFieldErrors(profileForm, stepErrors);
  if (steps && stepIndex < steps.length - 1) return goToStep(stepIndex + 1);

  const button = profileForm.querySelector('[data-submit]');
  try {
    if (mode === 'signup') {
      const email = profileForm.email.value;
      const result = await busy(button, 'Creating account…', () => account.signUpWithEmail({ email, password: profileForm.password.value, profile: answers, agreedToTerms: agreed }));
      profileForm.password.value = '';
      await refreshProfile();
      if (!result.profileSaved) {
        show('finish');
        return showAlert(profileForm, "Your answers didn't save. Check your connection, then press Create account again.");
      }
      show('done', {
        text: `Welcome to Waypoint, ${profile?.displayName?.split(' ')[0] || 'you are signed in'}.`,
        fine: `We sent a link to ${result.user.email} to confirm your email. You can add your school, goals and GPA from your profile any time.`,
        tour: true,
      });
    } else if (mode === 'finish') {
      await busy(button, 'Creating account…', () => account.completeProfile(answers, { agreedToTerms: agreed }));
      await refreshProfile();
      show('done', {
        text: `Welcome to Waypoint, ${profile?.displayName?.split(' ')[0] || 'your account is ready'}.`,
        fine: 'Your account is ready. You can add your school, goals and GPA from your profile any time.',
        tour: true,
      });
    } else {
      await busy(button, 'Saving…', () => account.updateMyProfile(answers));
      await refreshProfile();
      show('done', { text: 'Changes saved.' });
    }
  } catch (err) {
    const field = ACCOUNT_ERRORS[err?.code];
    if (mode === 'signup' && field) {
      goToStep(0);
      return showFieldErrors(profileForm, { [field]: err.message });
    }
    handleError(profileForm, err);
  }
}

// "Sign up with Google" on the first step: sign in first, then ask the profile questions.
async function googleSignup(button) {
  clearErrors(profileForm);
  try {
    const { user } = await busy(button, 'Waiting for Google…', () => account.signInWithGoogle());
    currentUser = user;
    await refreshProfile();
    if (isPending()) {
      show('finish');
      prefillFinish(user);
    } else {
      show('done', { text: "You're signed in.", fine: 'You already had a Waypoint account, so your saved answers were kept.' });
    }
  } catch (err) {
    handleError(profileForm, err);
  }
}

// Fills in what we already know before the profile questions: a leftover document's answers
// (its old "name" too), or else the name on the Google account.
function prefillFinish(user) {
  if (leftover) fillProfile({ ...leftover, displayName: leftover.displayName || leftover.name || user.displayName || '' });
  else if (!profileForm.displayName.value) profileForm.displayName.value = user.displayName || '';
}

// Decides from the profile just loaded (not an earlier check), so it always agrees with
// isPending(), which the dialog's close handler uses.
async function afterSignIn({ user }) {
  currentUser = user;
  await refreshProfile();
  if (isPending()) {
    show('finish');
    prefillFinish(user);
  } else {
    dialog.close();
  }
}

async function googleSignin(button) {
  const scope = dialog.querySelector('[data-view="signin"]');
  clearErrors(scope);
  try {
    await afterSignIn(await busy(button, 'Waiting for Google…', () => account.signInWithGoogle()));
  } catch (err) {
    handleError(scope, err);
  }
}

async function emailSignin(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const scope = dialog.querySelector('[data-view="signin"]');
  clearErrors(scope);
  const errors = {};
  if (!form.email.value.trim()) errors.email = 'Enter your email.';
  if (!form.password.value) errors.password = 'Enter your password.';
  if (Object.keys(errors).length) return showFieldErrors(scope, errors);
  try {
    const result = await busy(form.querySelector('[type="submit"]'), 'Signing in…', () => account.signInWithEmail(form.email.value, form.password.value));
    form.password.value = '';
    await afterSignIn(result);
  } catch (err) {
    handleError(scope, err);
  }
}

async function sendReset(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const scope = dialog.querySelector('[data-view="reset"]');
  clearErrors(scope);
  if (!form.email.value.trim()) return showFieldErrors(scope, { email: 'Enter your email.' });
  try {
    const message = await busy(form.querySelector('[type="submit"]'), 'Sending…', () => account.resetPassword(form.email.value));
    showAlert(scope, message, { success: true });
  } catch (err) {
    handleError(scope, err);
  }
}

// Sends a password reset link to the signed-in student's own email.
async function changePassword(button) {
  const scope = dialog.querySelector('[data-view="settings"]');
  clearErrors(scope);
  const email = currentUser?.email;
  if (!email) return showAlert(scope, 'Something went wrong. Try again.');
  try {
    await busy(button, 'Sending…', () => account.resetPassword(email));
    showAlert(scope, `We sent a link to ${email}. Open it to choose a new password.`, { success: true });
  } catch (err) {
    handleError(scope, err);
  }
}

// Settings > Show hidden matches again: forgets every thumbs up and down (js/tracker.js), then
// tells js/app-home.js to show all the matches again.
async function resetFeedback(button) {
  const scope = dialog.querySelector('[data-view="settings"]');
  clearErrors(scope);
  try {
    await busy(button, 'Working…', () => clearAllFeedback());
    document.dispatchEvent(new CustomEvent('waypoint:feedback-reset'));
    showAlert(scope, 'Done. Waypoint forgot your thumbs up and down, and every match is back.', { success: true });
  } catch (err) {
    handleError(scope, err);
  }
}

async function signOutFromSettings() {
  if (dialog.open) dialog.close();
  await account.signOutUser();
}

async function deleteAccount(button) {
  const scope = dialog.querySelector('[data-view="delete"]');
  clearErrors(scope);
  try {
    await busy(button, 'Deleting…', () => account.deleteMyAccount());
    profile = null;
    leftover = null;
    show('done', { text: 'Your account is deleted.', fine: 'Your profile and saved opportunities are gone.' });
  } catch (err) {
    if (err?.code === 'auth/requires-recent-login') {
      return showAlert(scope, 'For your security, sign out, sign back in, then delete your account within 5 minutes.');
    }
    handleError(scope, err);
  }
}

// ---------- Wiring ----------

buildForm();
profileForm.addEventListener('submit', submitProfile);
profileForm.querySelector('[data-back]').addEventListener('click', () => goToStep(stepIndex - 1));
dialog.querySelector('[data-form="signin"]').addEventListener('submit', emailSignin);
dialog.querySelector('[data-form="reset"]').addEventListener('submit', sendReset);
dialog.addEventListener('close', () => {
  hidePasswords();
  // Closed before finishing sign-up: cancel it, so no account is left without a profile.
  if (isPending()) account.cancelUnfinishedSignUp();
});
// Esc can't close the dialog while a request (e.g. creating the account) is running.
dialog.addEventListener('cancel', (e) => { if (busyCount) e.preventDefault(); });

document.addEventListener('click', (e) => {
  const opener = e.target.closest('[data-open]');
  if (opener) return show(opener.dataset.open);
  const action = e.target.closest('[data-action]');
  if (!action) return;
  const run = {
    close: () => { if (!busyCount) dialog.close(); },
    'sign-out': () => signOutFromSettings(),
    'retry-profile': () => busy(action, 'Loading…', () => refreshProfile()),
    // From Settings or the welcome screen: close this dialog first, then walk through the app.
    tour: () => { if (!busyCount) { dialog.close(); startTour(); } },
    'change-password': () => changePassword(action),
    'reset-feedback': () => resetFeedback(action),
    google: () => googleSignin(action),
    'google-signup': () => googleSignup(action),
    delete: () => deleteAccount(action),
    reveal: () => setReveal(action, action.getAttribute('aria-pressed') !== 'true'),
  }[action.dataset.action];
  run?.();
});

account.onUserChanged(async (user) => {
  const signedOut = currentUser && !user;
  currentUser = user;
  if (!user) {
    profile = null;
    leftover = null;
    loadError = false;
    loadSeq++; // ignore any profile load still running for the previous user
    latestLoad = Promise.resolve();
    if (signedOut) resetProfileForm();
    renderHeader();
    announceAccount();
    return;
  }
  await refreshProfile(); // the header and page change only once we know if they have a profile
  // e.g. the page was reloaded in the middle of a Google sign-up: pick up where they left off
  if (currentUser === user && isPending() && !dialog.open) {
    show('finish');
    prefillFinish(user);
  }
});

// The profile couldn't be loaded and the connection is back: try again by itself.
addEventListener('online', () => { if (loadError) refreshProfile(); });
