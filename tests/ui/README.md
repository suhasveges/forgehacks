# Browser tests for sign-up and sign-in

These open the real homepage in a headless Chrome and use the dialog the way a student would, against the local emulators (never the real project):
- `account-flow.test.mjs`: Sign in and Sign up side by side in the header (also after sign-out), the footer links and the Terms of Service and Privacy Policy pages (at laptop and phone width, no sideways scrolling), the 3 sign-up steps (errors per step, under-13 blocked, Back keeps answers, grade picker, Show password), the required Terms box (its links open in a new tab; unticked, its message shows on screen and clear of the buttons, on a laptop and a phone; hidden when editing; empty again after sign-out), a taken email sending you back to step 1, header name and Settings (Edit profile, Change password, Sign out, Delete account; no Privacy Policy or Terms links, which stay in the footer when signed in), edit profile with optional details, sign out from Settings, wrong password, sign in, password reset, delete account, the form is cleared afterwards, phone layout (buttons stay on screen).
- `app-home.test.mjs`: signed out, only Sign in / Sign up can be clicked; signed in, the app shows matches from the profile, filters, save, "I got in", the tracker of what you are in (add, edit, hours, to-dos, finish, remove; no button leaves it), calendar months, phone layout, and sign-out clears it.
- `feedback.test.mjs`: thumbs up / down under Save. Thumbs up stays pressed after a reload; thumbs down opens a "why" box (Cancel closes it), hides the match with Undo, and on the next visit the page sorts and hides matches exactly as `personalize.js` says; the "why" is never shown; Settings > Show hidden matches again brings everything back; the box fits a phone.
- `google-flow.test.mjs`: "Sign up with Google" then the two profile steps, not signed in until Create account (which also needs the Terms box ticked); closing or Esc before that deletes the unfinished login; a finished account is never deleted; Google sign-in; a new Google user from Sign in; Settings for a Google account has no Change password; reload mid sign-up. It uses the Auth emulator's pretend Google pop-up.
- `theme.test.mjs`: light and dark mode. It follows the device at first and live, Settings > Appearance (Same as device, Light, Dark) switches at once, the choice survives a reload and applies before any script file loads (no flash), and the Terms and Privacy pages use it. Screenshots of every screen in dark mode.
- `tour.test.mjs`: the tour. The welcome screen after sign-up offers it (a profile edit doesn't), Settings > Take the tour starts it, Enter / Next / Back step through all 8 parts (it switches to Tracker and Calendar), each part is outlined, and Done, End tour and Esc end it, go back to the tab you were on and put the keyboard on Settings. Also checked on a phone.

## One-time setup (ForgeHacks folder)
```
npm --prefix tests/ui install
npx --prefix tests/ui playwright install chromium-headless-shell
```
The second line downloads a test browser (about 100 MB, free).

## Run
From the ForgeHacks folder (Java 21 is needed, as for the rules tests; on Mac put the same `PATH=...` in front, see tests/rules/README.md):
```
npm run test:ui
```
Screenshots of each step are saved in `tests/ui/screenshots/` (not committed). If it says port 8080 is taken, close the app using it (see tests/rules/README.md).
