// Light / dark mode. The choice ('light', 'dark' or 'system') is kept in this browser only
// (localStorage), never in the account. A small inline script in each page's <head> applies it
// before the page is drawn, so there is no flash of the wrong colors; this module keeps it up
// to date afterwards: when the student picks another choice, when the device switches between
// light and dark, and when another tab changes it.

export const THEME_KEY = 'waypoint-theme';
export const THEME_CHOICES = ['system', 'light', 'dark'];
const deviceDark = matchMedia('(prefers-color-scheme: dark)');

// Used only when the browser blocks storage, so a choice still lasts until the page is closed.
let unsaved = null;

export function getThemeChoice() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch { return unsaved || 'system'; }
  return THEME_CHOICES.includes(saved) ? saved : 'system';
}

export function setThemeChoice(choice) {
  if (!THEME_CHOICES.includes(choice)) throw new Error(`Unknown theme: ${choice}`);
  unsaved = choice;
  try {
    if (choice === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch { /* storage blocked: getThemeChoice uses `unsaved` instead */ }
  applyTheme(choice);
}

// Sets <html data-theme="light|dark">, which picks the colors in style.css.
export function applyTheme(choice = getThemeChoice()) {
  const dark = choice === 'dark' || (choice === 'system' && deviceDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  dispatchEvent(new CustomEvent('waypoint:theme', { detail: { choice } })); // Settings keeps its radios in step
}

// Safari before 14 only has addListener; without this check the import would fail there and take
// the sign-in dialog (account-ui.js imports this file) down with it.
if (deviceDark.addEventListener) deviceDark.addEventListener('change', () => applyTheme());
else deviceDark.addListener(() => applyTheme());
addEventListener('storage', (e) => { if (e.key === THEME_KEY || e.key === null) applyTheme(); });
applyTheme();
