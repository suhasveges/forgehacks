// Connects the homepage's sign-in / sign-up dialog (index.html) to auth.js.
// Views: signin, reset, profile, delete, done. The profile view has three modes:
//   signup  3 short steps: account, about you, interests (then the account is created)
//   finish  2 steps for someone already signed in without a profile (e.g. a new Google user)
//   edit    everything on one page, plus the optional details
// Student text is always written with textContent, never innerHTML.
import * as account from './auth.js';
import {
  validateProfile, checkCredentials, INTERESTS, US_STATES, GRADES, gradYearForGrade, gradeForGradYear,
} from './profile-schema.js';

const dialog = document.getElementById('account-dialog');
const title = dialog.querySelector('#account-title');
const profileView = dialog.querySelector('[data-view="profile"]');
const profileForm = dialog.querySelector('[data-form="profile"]');

const INTEREST_LABELS = { ai: 'AI', 'community-service': 'Community service' };
const labelFor = (tag) => INTEREST_LABELS[tag] || tag[0].toUpperCase() + tag.slice(1).replace(/-/g, ' ');

const STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia',
  HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky',
  LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire',
  NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota',
  OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island',
  SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

// Which steps each mode walks through, and which fields each step checks.
const STEPS = { signup: ['account', 'about', 'interests'], finish: ['about', 'interests'], edit: null };
const STEP_FIELDS = {
  account: ['email', 'password'],
  about: ['displayName', 'birthYear', 'gradYear', 'state', 'county'],
  interests: ['opportunityTypes', 'interests'],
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

// ---------- "New" or "returning" visitor ----------
// We can't know whether someone has an account until they sign in, so we remember (in this
// browser only, no personal data) that someone has signed in here before. New visitors see
// "Sign up"; returning ones see "Sign in". Both are always one click apart in the dialog.
const VISITOR_KEY = 'waypoint.hasSignedIn';

function setReturning(returning) {
  try {
    if (returning) localStorage.setItem(VISITOR_KEY, '1');
    else localStorage.removeItem(VISITOR_KEY);
  } catch { /* storage blocked: treat as new */ }
  document.body.dataset.visitor = returning ? 'returning' : 'new';
}

function isReturning() {
  try { return localStorage.getItem(VISITOR_KEY) === '1'; } catch { return false; }
}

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
  for (const code of states) profileForm.state.append(new Option(STATE_NAMES[code], code, false, code === 'TX'));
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
  f.state.value = p.state || 'TX';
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
  profileForm.state.value = 'TX';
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
    first ??= target.matches('fieldset') ? target.querySelector('input') : target;
  }
  first?.focus(); // each message sits under its own question, so no summary box is needed

}

// Disables a button and shows what is happening until fn finishes.
async function busy(button, text, fn) {
  const label = button.querySelector('[data-label]') || button;
  const original = label.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  label.textContent = text;
  try {
    return await fn();
  } finally {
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

const VIEW_TITLES = { signin: 'Sign in', reset: 'Reset your password', delete: 'Delete your account', done: 'All set' };

// Focuses the first question on screen (in the delete view, the safe "Keep my account" button).
function focusFirst(scope) {
  const step = scope.querySelector('.step:not([hidden])');
  const target = step
    ? step.querySelector('input, select')
    : scope.querySelector('input:not([type="hidden"])') || scope.querySelector('.button');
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
    title.textContent = mode === 'finish' && stepIndex === 0 ? 'Finish your profile' : STEP_COPY[step].title;
    profileView.querySelector('[data-lede]').textContent = mode === 'finish' && stepIndex === 0
      ? "You're signed in. Two quick steps so Waypoint can find your matches."
      : STEP_COPY[step].lede;
  }
  profileForm.querySelector('[data-submit]').textContent =
    mode === 'edit' ? 'Save changes' : !last ? 'Continue' : mode === 'signup' ? 'Create account' : 'Save my profile';
  profileForm.querySelector('[data-back]').hidden = !steps || stepIndex === 0;
  profileForm.querySelector('[data-signin-link]').hidden = !(mode === 'signup' && stepIndex === 0);
  profileForm.querySelector('[data-edit-only]').hidden = mode !== 'edit';
  dialog.scrollTop = 0;
}

function goToStep(index) {
  stepIndex = index;
  renderProfile();
  focusFirst(profileView);
}

function show(view, { text, fine } = {}) {
  if (view === 'edit' && !profile) view = currentUser ? 'finish' : 'signup';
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
    if (view === 'done') {
      section.querySelector('[data-done-text]').textContent = text || '';
      section.querySelector('[data-done-fine]').textContent = fine || '';
    }
  }

  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  focusFirst(section);
}

// ---------- Actions ----------

async function refreshProfile() {
  profile = currentUser ? await account.loadProfile().catch(() => null) : null;
  renderHeader();
  announceAccount();
}

// Tells the signed-in app (js/app-home.js) who is signed in and their latest profile.
function announceAccount() {
  document.dispatchEvent(new CustomEvent('waypoint:account', { detail: { user: currentUser, profile } }));
}

function renderHeader() {
  document.body.dataset.auth = currentUser ? 'signed-in' : 'signed-out';
  if (!currentUser) return;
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

  // Check only the questions on this step (or every section when editing).
  const fields = steps ? STEP_FIELDS[steps[stepIndex]] : [...STEP_FIELDS.about, ...STEP_FIELDS.interests, ...STEP_FIELDS.more];
  const stepErrors = pick(errors, fields);
  if (Object.keys(stepErrors).length) return showFieldErrors(profileForm, stepErrors);
  if (steps && stepIndex < steps.length - 1) return goToStep(stepIndex + 1);

  const button = profileForm.querySelector('[data-submit]');
  try {
    if (mode === 'signup') {
      const email = profileForm.email.value;
      const result = await busy(button, 'Creating account…', () => account.signUpWithEmail({ email, password: profileForm.password.value, profile: answers }));
      profileForm.password.value = '';
      await refreshProfile();
      if (!result.profileSaved) {
        show('finish');
        return showAlert(profileForm, "Your account was created, but your profile didn't save. Check your connection, then try again.");
      }
      show('done', {
        text: `Welcome to Waypoint, ${profile?.displayName?.split(' ')[0] || 'you are signed in'}.`,
        fine: `We sent a link to ${result.user.email} to confirm your email. You can add your school, goals and GPA from your profile any time.`,
      });
    } else if (mode === 'finish') {
      await busy(button, 'Saving…', () => account.completeProfile(answers));
      await refreshProfile();
      show('done', { text: 'Your profile is saved.', fine: 'Waypoint will use it to match you to opportunities.' });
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
    const { user, needsProfile } = await busy(button, 'Waiting for Google…', () => account.signInWithGoogle());
    currentUser = user;
    await refreshProfile();
    if (needsProfile) {
      show('finish');
      if (!profileForm.displayName.value) profileForm.displayName.value = user.displayName || '';
    } else {
      show('done', { text: "You're signed in.", fine: 'You already had a Waypoint account, so your saved answers were kept.' });
    }
  } catch (err) {
    handleError(profileForm, err);
  }
}

async function afterSignIn({ user, needsProfile }) {
  currentUser = user;
  await refreshProfile();
  if (needsProfile) {
    show('finish');
    if (!profileForm.displayName.value) profileForm.displayName.value = user.displayName || '';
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

async function deleteAccount(button) {
  const scope = dialog.querySelector('[data-view="delete"]');
  clearErrors(scope);
  try {
    await busy(button, 'Deleting…', () => account.deleteMyAccount());
    profile = null;
    setReturning(false);
    show('done', { text: 'Your account is deleted.', fine: 'Your profile and saved opportunities are gone.' });
  } catch (err) {
    if (err?.code === 'auth/requires-recent-login') {
      return showAlert(scope, 'For your security, sign out, sign back in, then delete your account within 5 minutes.');
    }
    handleError(scope, err);
  }
}

// ---------- Wiring ----------

document.body.dataset.visitor = isReturning() ? 'returning' : 'new';
buildForm();
profileForm.addEventListener('submit', submitProfile);
profileForm.querySelector('[data-back]').addEventListener('click', () => goToStep(stepIndex - 1));
dialog.querySelector('[data-form="signin"]').addEventListener('submit', emailSignin);
dialog.querySelector('[data-form="reset"]').addEventListener('submit', sendReset);
dialog.addEventListener('close', hidePasswords);

document.addEventListener('click', (e) => {
  const opener = e.target.closest('[data-open]');
  if (opener) return show(opener.dataset.open);
  const action = e.target.closest('[data-action]');
  if (!action) return;
  const run = {
    close: () => dialog.close(),
    'sign-out': () => account.signOutUser(),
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
  if (!user) profile = null;
  if (user) setReturning(true);
  if (signedOut) resetProfileForm();
  renderHeader();
  if (user) await refreshProfile();
  else announceAccount();
});
