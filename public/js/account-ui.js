// Connects the homepage's sign-in / sign-up dialog (index.html) to auth.js.
// Views: signin, reset, profile (modes: signup | finish | edit), delete, done.
// Student text is always written with textContent, never innerHTML.
import * as account from './auth.js';
import { validateProfile, checkCredentials, INTERESTS, US_STATES } from './profile-schema.js';

const dialog = document.getElementById('account-dialog');
const title = dialog.querySelector('#account-title');
const profileForm = dialog.querySelector('[data-form="profile"]');
const YEAR = new Date().getFullYear();

const INTEREST_LABELS = { ai: 'AI', 'community-service': 'Community service' };
const labelFor = (tag) => INTEREST_LABELS[tag] || tag[0].toUpperCase() + tag.slice(1).replace(/-/g, ' ');

let mode = 'signup'; // what the profile form is doing: signup | finish | edit
let profile = null;  // the signed-in student's saved profile, or null

// ---------- Build the parts of the form that come from the schema ----------

function fillSelect(select, values, placeholder, selected) {
  select.replaceChildren();
  if (placeholder) select.append(new Option(placeholder, ''));
  for (const v of values) select.append(new Option(String(v), String(v), false, String(v) === String(selected)));
}

function buildForm() {
  fillSelect(profileForm.gradYear, Array.from({ length: 7 }, (_, i) => YEAR + i), 'Choose a year');
  fillSelect(profileForm.state, US_STATES, null, 'TX');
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
  const years = Array.from({ length: 7 }, (_, i) => YEAR + i);
  if (p.gradYear && !years.includes(p.gradYear)) years.unshift(p.gradYear); // e.g. already graduated
  fillSelect(f.gradYear, years, 'Choose a year', p.gradYear);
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
  profileForm.reset();
  fillSelect(profileForm.gradYear, Array.from({ length: 7 }, (_, i) => YEAR + i), 'Choose a year');
  profileForm.state.value = 'TX';
  dialog.querySelectorAll('form').forEach((f) => { if (f !== profileForm) f.reset(); });
  clearErrors(profileForm);
  updateInterestCount();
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
    if (target.matches('fieldset')) target.append(err);
    else {
      target.after(err);
      const ids = new Set((target.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      ids.add(err.id);
      target.setAttribute('aria-describedby', [...ids].join(' '));
    }
    first ??= target.matches('fieldset') ? target.querySelector('input') : target;
  }
  const n = Object.keys(errors).length;
  showAlert(scope, n === 1 ? 'Fix the highlighted answer to continue.' : `Fix the ${n} highlighted answers to continue.`);
  first?.focus();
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

const PROFILE_COPY = {
  signup: {
    title: 'Build your profile',
    lede: 'Answer a few questions so Waypoint can find what you qualify for. It takes about two minutes.',
    submit: 'Create account',
  },
  finish: {
    title: 'Finish your profile',
    lede: "You're signed in. Answer these so Waypoint can match you to opportunities.",
    submit: 'Save my profile',
  },
  edit: { title: 'Your profile', lede: 'Change any answer, then save.', submit: 'Save changes' },
};

function show(view, { text, fine } = {}) {
  if (view === 'edit' && !profile) view = 'finish';
  const isProfile = ['signup', 'finish', 'edit'].includes(view);
  const name = isProfile ? 'profile' : view;

  dialog.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== name; });
  const section = dialog.querySelector(`[data-view="${name}"]`);
  if (alertBox(section)) clearErrors(section);

  if (isProfile) {
    mode = view;
    const copy = PROFILE_COPY[mode];
    title.textContent = copy.title;
    section.querySelector('[data-lede]').textContent = copy.lede;
    profileForm.querySelector('[data-submit]').textContent = copy.submit;
    profileForm.querySelector('[data-account-leg]').hidden = mode !== 'signup';
    profileForm.querySelector('[data-signin-link]').hidden = mode !== 'signup';
    profileForm.querySelector('[data-edit-only]').hidden = mode !== 'edit';
    if (mode === 'edit') fillProfile(profile);
  } else {
    title.textContent = { signin: 'Sign in', reset: 'Reset your password', delete: 'Delete your account', done: 'All set' }[view];
    if (view === 'done') {
      section.querySelector('[data-done-text]').textContent = text || '';
      section.querySelector('[data-done-fine]').textContent = fine || '';
    }
  }

  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  const focusTarget = section.querySelector('input:not([type="hidden"]), button.button-primary, button.button-danger');
  focusTarget?.focus();
}

// ---------- Actions ----------

let currentUser = null;

async function refreshProfile() {
  profile = currentUser ? await account.loadProfile().catch(() => null) : null;
  renderHeader();
}

function renderHeader() {
  document.body.dataset.auth = currentUser ? 'signed-in' : 'signed-out';
  if (!currentUser) return;
  const name = profile?.displayName || currentUser.displayName || currentUser.email || 'You';
  const first = name.split(/[\s@]/)[0];
  document.querySelector('.account-first').textContent = first;
  document.querySelector('.account-initial').textContent = first[0]?.toUpperCase() || '';
}

async function submitProfile(e) {
  e.preventDefault();
  const button = profileForm.querySelector('[data-submit]');
  const answers = readProfile();
  const { ok, errors } = validateProfile(answers);
  const allErrors = { ...errors };

  if (mode === 'signup') {
    const email = profileForm.email.value;
    const password = profileForm.password.value;
    for (const msg of checkCredentials(email, password)) {
      if (/email/i.test(msg)) allErrors.email = msg;
      else allErrors.password = msg;
    }
    if (!ok || Object.keys(allErrors).length) return showFieldErrors(profileForm, allErrors);
    try {
      const result = await busy(button, 'Creating account…', () => account.signUpWithEmail({ email, password, profile: answers }));
      if (!result.profileSaved) {
        show('finish');
        return showAlert(profileForm, "Your account was created, but your profile didn't save. Check your connection, then save again.");
      }
      await refreshProfile();
      profileForm.password.value = '';
      show('done', {
        text: `Your profile is saved, ${profile?.displayName?.split(' ')[0] || 'and you are signed in'}.`,
        fine: `We sent a link to ${result.user.email}. Open it to confirm your email address.`,
      });
    } catch (err) {
      handleError(profileForm, err);
    }
    return;
  }

  if (!ok) return showFieldErrors(profileForm, errors);
  try {
    if (mode === 'finish') {
      await busy(button, 'Saving…', () => account.completeProfile(answers));
      await refreshProfile();
      show('done', { text: 'Your profile is saved.', fine: 'Waypoint will use it to match you to opportunities.' });
    } else {
      await busy(button, 'Saving…', () => account.updateMyProfile(answers));
      await refreshProfile();
      show('done', { text: 'Changes saved.' });
    }
  } catch (err) {
    handleError(profileForm, err);
  }
}

// Google from the sign-up form: check the answers first, then sign in and save them.
async function googleSignup(button) {
  const answers = readProfile();
  const { ok, errors } = validateProfile(answers);
  if (!ok) return showFieldErrors(profileForm, errors);
  clearErrors(profileForm);
  try {
    const { needsProfile } = await busy(button, 'Waiting for Google…', () => account.signInWithGoogle());
    if (needsProfile) {
      await account.completeProfile(answers);
      await refreshProfile();
      show('done', { text: 'Your profile is saved.', fine: 'You can sign in with Google any time.' });
    } else {
      await refreshProfile();
      show('done', { text: "You're signed in.", fine: 'You already had a Waypoint profile, so your saved answers were kept.' });
    }
  } catch (err) {
    handleError(profileForm, err);
  }
}

async function afterSignIn({ needsProfile }) {
  await refreshProfile();
  if (needsProfile) show('finish');
  else dialog.close();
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
dialog.querySelector('[data-form="signin"]').addEventListener('submit', emailSignin);
dialog.querySelector('[data-form="reset"]').addEventListener('submit', sendReset);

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
  }[action.dataset.action];
  run?.();
});

account.onUserChanged(async (user) => {
  const signedOut = currentUser && !user;
  currentUser = user;
  if (!user) profile = null;
  if (signedOut) resetProfileForm();
  renderHeader();
  if (user) await refreshProfile();
});
