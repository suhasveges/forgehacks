// The tour: a short walk through the signed-in app, one part at a time.
// Started from Settings > "Take the tour", or from the welcome screen after sign-up.
// The card is a modal <dialog> (#tour in index.html), so the keyboard stays in it, Esc ends
// it, and the page behind can't be clicked by mistake. The part being described gets a
// yellow outline (.tour-target). The tour may switch tabs; at the end it goes back to the
// tab the student was on and puts the keyboard on the Settings button.
// Nothing is saved: the tour is the same every time and doesn't touch the account.

const STEPS = [
  { tab: 'matches', target: '.site-nav [data-tab="matches"]', title: 'Matches',
    text: 'Every opportunity you qualify for. Waypoint checks each listing against your profile.' },
  { tab: 'matches', target: '[data-stats]', title: 'Your numbers',
    text: 'These are buttons. Press one to see only what is due in the next 30 days, or only what you saved. Press it again to see everything.' },
  { tab: 'matches', target: '[data-filters]', title: 'Kinds of opportunities',
    text: 'Switch between scholarships, competitions, internships and volunteering. The number on each is how many you match.' },
  { tab: 'matches', target: '[data-match-list] > li', title: 'A match',
    text: 'Each match shows how hard it is to get (Beginner friendly, Intermediate or Competitive) and when it is due. Press its name for an overview, the official website and who to contact. Press "Why you match and what to do" to see why you qualify, the rules and the steps. Press Save to keep it close. Thumbs down hides a match and ones like it next time; thumbs up keeps a match from being hidden. Use the search box, Sort by and Skill above the list to narrow them down. Sort by > Closest to my goals uses Waypoint\'s AI, on your device, to put the matches closest to the goal in your profile first. Below the matches, Within reach shows what opens up for you next year or with a slightly higher GPA.' },
  { tab: 'tracker', target: '.site-nav [data-tab="tracker"]', title: 'Tracker',
    text: 'What you got into or are already doing. Keep dates, hours and to-dos here. On a saved match, "I got in" moves it to the Tracker.' },
  { tab: 'calendar', target: '.site-nav [data-tab="calendar"]', title: 'Calendar',
    text: 'Deadlines from your matches, month by month, plus the start and end days of what is in your Tracker. Saved ones stand out.' },
  { tab: null, target: '.account-name', title: 'Your profile',
    text: 'Your name opens your profile. Change your grade, state or interests there and your matches update.' },
  { tab: null, target: '.nav-settings', title: 'Settings',
    text: 'Light or dark mode, this tour, sign out and delete account.' },
];

const card = document.getElementById('tour');
let step = 0;
let startTab = 'matches';
let lit = null; // the element with the outline

const currentTab = () => document.querySelector('.site-nav [data-tab][aria-current="page"]')?.dataset.tab || 'matches';
const goToTab = (t) => { if (t && currentTab() !== t) document.querySelector(`.site-nav [data-tab="${t}"]`)?.click(); };
// A part can be missing (no matches yet) or hidden (e.g. the Settings word on a small phone).
const visible = (el) => el && el.getClientRects().length > 0;

function light(el) {
  lit?.classList.remove('tour-target');
  lit = visible(el) ? el : null;
  if (!lit) return;
  lit.classList.add('tour-target');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  lit.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
}

function draw() {
  const s = STEPS[step];
  goToTab(s.tab);
  card.querySelector('[data-tour-count]').textContent = `Step ${step + 1} of ${STEPS.length}`;
  card.querySelector('#tour-title').textContent = s.title;
  card.querySelector('#tour-text').textContent = s.text;
  card.querySelector('[data-tour="back"]').hidden = step === 0;
  const next = card.querySelector('[data-tour="next"]');
  next.textContent = step === STEPS.length - 1 ? 'Done' : 'Next';
  light(document.querySelector(s.target));
  next.focus();
}

export function startTour() {
  if (card.open) return;
  step = 0;
  startTab = currentTab();
  card.showModal();
  draw();
}

// Done, End tour, Esc and signing out all end it here, at once (the dialog's own 'close'
// event comes a moment later, so the page could briefly still show the outline).
function endTour() {
  if (!card.open) return;
  card.close();
  lit?.classList.remove('tour-target');
  lit = null;
  goToTab(startTab);
  document.querySelector('.nav-settings')?.focus();
}

card.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tour]');
  if (!b) return;
  const go = b.dataset.tour;
  if (go === 'end' || (go === 'next' && step === STEPS.length - 1)) return endTour();
  step += go === 'next' ? 1 : -1;
  draw();
});
card.addEventListener('cancel', (e) => { e.preventDefault(); endTour(); }); // Esc

// Signed out mid-tour (e.g. in another tab): stop it.
document.addEventListener('waypoint:account', (e) => { if (!e.detail.user) endTour(); });
