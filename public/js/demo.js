// "Try it as a sample student" on the signed-out page: shows the real app (js/app-home.js) with the
// sample profile from js/about-samples.js, without an account. Nothing is sent or saved: app-home.js
// keeps saves, thumbs and Tracker entries in memory while body[data-demo] is set, and forgets them
// when the student leaves the sample (or signs up, or signs in).
import { SAMPLE } from './about-samples.js';

const body = document.body;
const inDemo = () => 'demo' in body.dataset;

function startDemo() {
  if (body.dataset.auth !== 'signed-out') return;
  body.dataset.demo = '';
  body.dataset.auth = 'signed-in';
  document.querySelector('.account-first').textContent = 'Sample';
  document.querySelector('.account-initial').textContent = 'S';
  document.querySelector('[data-demo-goal]').textContent = SAMPLE.goals;
  document.dispatchEvent(new CustomEvent('waypoint:account', { detail: { user: { uid: 'sample', demo: true }, profile: SAMPLE } }));
  window.scrollTo({ top: 0 });
  document.querySelector('[data-demo-banner]')?.focus();
}

export function endDemo() {
  if (!inDemo()) return;
  delete body.dataset.demo;
  body.dataset.auth = 'signed-out';
  document.dispatchEvent(new CustomEvent('waypoint:account', { detail: { user: null, profile: null } }));
  window.scrollTo({ top: 0 });
}

// Capture phase, so the sample ends before account-ui.js opens the sign-up dialog for the same click.
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-demo-start]')) startDemo();
  else if (e.target.closest('[data-demo-end]')) {
    endDemo();
    if (!e.target.closest('[data-open]')) document.querySelector('[data-demo-start]')?.focus();
  }
}, true);

// A real sign-in (for example in another tab) replaces the sample.
document.addEventListener('waypoint:account', (e) => {
  if (e.detail.user && !e.detail.user.demo && inDemo()) delete body.dataset.demo;
});
