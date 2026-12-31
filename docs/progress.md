# Progress

## 2026-12-20: setup
- Created Firebase project `forgehacks-2026` (Spark, free). Web app registered.
- Authentication: Email/Password and Google sign-in turned on. Authorized domains: forgehacks-2026.web.app, forgehacks-2026.firebaseapp.com, localhost.
- Firestore (Standard, nam5, delete protection on). Rules: users can read/write only `users/{their uid}`; everything else denied.
- Hosting live at https://forgehacks-2026.web.app with a setup-check page (sign in, save a test profile).
- 4 rules tests pass on the emulator. Same checks passed against the real project (own profile allowed; other users, guests and other collections refused).
- Gotcha: rules released in the same deploy that created the database did not take effect at first. Redeploying `firestore:rules` fixed it. If a fresh database refuses everything, redeploy the rules and wait about a minute.

## 2026-12-20: team setup check
- Mac setup verified: Java 21 installed, rules tests pass (4/4), local site runs. Shlok has write access on GitHub.
- Fixed: local hosting port 5000 clashes with macOS AirPlay Receiver, so it is now 5050 (http://localhost:5050).
- Added .gitattributes so Mac and Windows line endings do not create fake changes.

## 2026-12-21: Waypoint homepage draft
- Picked the name **Waypoint** and the idea (opportunity finder for students; see CLAUDE.md).
- Replaced the sign-in test page with a homepage design draft: a "route" of deadlines with explained matches, a legend of the four opportunity types, a sample match with an eligibility checklist, how it works, and a tracker and calendar preview. Buttons are placeholders; all opportunities shown are made up.
- Sign-in code moved from `public/js/app.js` to `public/js/auth.js` as ready-to-use functions (not loaded by any page yet).
- Added the Impeccable and Playwright CLI skills for Claude Code. The Impeccable scan of the homepage is clean.
- Known issue (fixed 2026-12-21): the local site talked to the real Firebase project.

## 2026-12-21: sign-up / sign-in system (no UI yet)
- `public/js/profile-schema.js`: the profile questions, why each is needed, and `validateProfile()`. Required: name, birth year, graduation year, state, opportunity types, interests. Optional: county, school, goals, unweighted GPA, first-gen. Deliberately not stored: email in the profile (Auth has it), exact birth date, address/ZIP, phone, income, race, citizenship.
- `public/js/auth.js`: `signUpWithEmail` (checks everything before creating the account, sends a verification email), `signInWithEmail`, `signInWithGoogle` (both return `needsProfile`), `completeProfile`, `loadProfile`, `updateMyProfile`, `resetPassword` (does not reveal which emails exist), `resendVerificationEmail`, `deleteMyAccount`, `signOutUser`, `onUserChanged`. Errors come back as `WaypointError` with a student-friendly message and per-field errors.
- `firestore.rules`: profiles must match the schema (field allowlist, types, limits, under-13s refused, server timestamps, `createdAt` cannot change). Owners can delete their profile.
- Tests: 11 rules tests (emulator) and 7 schema tests (`npm run test:unit`) pass. Checked that breaking the age rule makes the tests fail.
- Gotcha: on Suhas's Mac, port 8080 (Firestore emulator) can be taken by another local app; the rules test now reads `FIRESTORE_EMULATOR_HOST`.
- Not deployed yet: the new rules go live only after review and `firebase deploy --only firestore:rules`.
- Local site now uses the emulators: `firebase.js` connects to the Auth and Firestore emulators on localhost (fixes the known issue from the homepage entry).
- `npm run test:auth`: 9 end-to-end tests of `auth.js` on the emulators pass. They found that some Firebase setups say "wrong password" vs "no such user"; `auth.js` now reports both as `auth/invalid-credential`.
- Email enumeration protection: confirmed on (see the deploy entry).

## 2026-12-21: saved opportunities and application tracker (no UI yet)
- `public/js/tracker.js`: `saveOpportunity`, `setStatus` (saved / in-progress / submitted / accepted / not-selected), `setNote` (private, 500 chars), `setStepDone` (checklist step ids, max 20), `unsaveOpportunity`, `listSaved`, `watchSaved` (live updates for the tracker and calendar).
- Stored at `users/{uid}/saved/{opportunityId}`: only the student's progress. Opportunity details (title, deadline, steps) will come from the opportunity data, looked up by id.
- `firestore.rules`: owner-only, schema-checked, id format checked, server timestamps.
- `deleteMyAccount` now deletes saved items too (Firestore does not delete sub-collections on its own).
- Tests: 15 rules tests, 16 end-to-end tests (`npm run test:auth` runs auth + tracker), 7 unit tests, all pass.

## 2026-12-21: deployed sign-up / sign-in and tracker rules
- After PRs #5 and #6 merged, all tests passed on `main` (unit 7, rules 15, auth + tracker 16), then `firebase deploy --only hosting,firestore:rules`.
- Live check against the real project with a throwaway account (deleted afterwards): under-13 profile refused, valid profile saved, extra field refused, other users' profiles, guests and other collections refused. `auth.js`, `tracker.js` and `profile-schema.js` are served on the live site.
- Email enumeration protection is on (unknown email gives `INVALID_LOGIN_CREDENTIALS`).
- Email/Password and Google sign-in were already enabled (Dec 20). No page uses the new code yet: the sign-up form is next.

## 2026-12-21: sign-up / sign-in on the homepage
- The header's "Sign in" and the hero's "Build my profile" open a dialog (`public/js/account-ui.js`, styles at the end of `style.css`).
  - Sign up: the profile questions come first, drawn as a route with one stop per section, then Google or email/password.
  - Sign in: email/password or Google, plus "Forgot your password?".
  - A new Google user without a profile gets "Finish your profile".
  - Signed in: the header shows the student's first name (opens "Your profile", which includes delete account) and Sign out; the hero button becomes "Edit my profile".
- After sign-out or account deletion, the form is emptied so the next person on a shared computer sees nothing.
- Browser tests (`npm run test:ui`, see tests/ui/README.md): 23 checks in the account flow and 5 in the Google flow (using the emulator's pretend Google pop-up) pass, desktop and 390px mobile.
- Checked: our hosting headers (X-Frame-Options) do not apply to Firebase's `/__/auth/` sign-in pages, so Google sign-in works on the live site.

## 2026-12-21: sign-up / sign-in live
- After PR #8 merged: unit and browser tests passed on `main`, then `firebase deploy --only hosting` (rules unchanged since the last deploy).
- Live check in a headless browser on https://forgehacks-2026.web.app (no real accounts created): page loads signed-out, both dialogs open, empty sign-up shows the 7 field errors, no console errors, and the page uses the real Firebase (not the emulators).
- Not yet tried on the live site: a real Google pop-up and a real email sign-up. Do one by hand with a throwaway account (then delete it from the profile dialog) before the demo.

## 2026-12-21: simpler sign-up for middle and high schoolers
- Header: a first-time visitor sees **Sign up** (with a smaller "Sign in" next to it); once someone has signed in on that browser it shows **Sign in**. Only a "has signed in here before" flag is kept in the browser (`localStorage`), no personal data. Deleting the account clears it. The hero button is now "Sign up free".
- Sign-up is 3 short steps with a progress bar instead of one long form: (1) Google, or email + password, (2) name, birth year, grade, state, county, (3) kinds of opportunities and interests. A Google sign-up goes straight to steps 2 and 3. If the email is already taken, the form jumps back to step 1 and shows the message under Email.
- Students pick their **grade (6th to 12th)** instead of a graduation year; the page converts it (`gradYearForGrade` in `profile-schema.js`, school year rolls over in August). Stored data and `firestore.rules` are unchanged. States show full names.
- School, goals, GPA and first-gen moved out of sign-up into "Your profile" (edit), under "More details (optional)".
- Look: one height for every text box, dropdown and button (`--control-h`), field borders dark enough to see (3.2:1), custom dropdown arrow, Show/Hide on passwords, a narrow dialog for signing in and a wider one only for editing, Back / Continue stay on screen on long steps.
- Tests: unit 8, rules 15, auth + tracker 16, browser 46 checks (account flow + Google), all pass. A deliberate break of the returning-visitor logic made the browser test fail, so the check is real.
- Still 13+ only: under-13 needs parent consent (COPPA), which we don't support, so 6th and 7th graders under 13 can't sign up yet.

## 2026-12-21: signed-out description, signed-in app (draft)
- Signed out, the homepage is only a description of Waypoint (`main.about`). The samples in it are pictures: the old Feed/Tracker/Calendar/Saved links and the "See a sample match", "Save opportunity" and "Add my GPA" buttons are gone or not clickable. Only Sign in and Sign up work (plus a sign-up box at the bottom).
- Signed in, the description is replaced by the app (`main.app`, drawn by the new `public/js/app-home.js`), with tabs in the header:
  - **Matches**: 10 made-up Texas opportunities, filtered by the student's grade (and first-gen answer), ranked by their interests and chosen kinds, each with a one-line reason and a "Why you match and what to do" list. Filter by kind; Save.
  - **Tracker**: Saved / Applying / Submitted. Start applying, tick each step (progress bar), mark as sent, undo, remove.
  - **Calendar**: month view with every match's deadline (saved ones darker), previous / next month, list of that month's deadlines.
  - Greeting with first name, profile summary, Edit profile, and a count strip.
- DRAFT: saves live only in the page and are gone after a reload or sign-out (a note on screen says so). Next: real opportunity data, then save through `tracker.js` (same ids).
- `account-ui.js` now sends a `waypoint:account` event (user + profile) that the app listens to; sign-in logic is unchanged.
- Tests: new `tests/ui/app-home.test.mjs` (signed-out page has no other clickable buttons, matches, filter, save, tracker, calendar, phone layout, sign-out clears it). Browser 75 checks and unit tests pass.

## 2026-12-21: fixes to sign-up
- The header always shows **Sign in** and **Sign up** side by side when signed out. Before, Sign up disappeared after someone had signed in once on that browser; that "returning visitor" flag (`localStorage`) is gone.
- Google sign-up no longer counts as an account straight away. The Google window always creates a Firebase login when you pick your account (Firebase works that way), but Waypoint now treats it as **unfinished** (`body[data-auth="pending"]`): no name, Sign out or app, just the dialog "Finish signing up" with the Google email, the About you and Interests steps, and **Create account** at the end. Only then are you signed in.
- Closing the dialog (X or Esc) before Create account cancels sign-up: `cancelUnfinishedSignUp()` in `auth.js` deletes that empty login and signs out. It checks the database first and never deletes an account that has a profile. Reloading mid sign-up reopens the steps. The dialog can't be closed while a request is running.
- Also fixed: two profile loads at once could finish out of order; now the newest always wins.
- Tests: Google test rewritten (36 checks: not signed in until Create account, closing or Esc deletes the unfinished login, a finished account is never deleted, reload). Header test checks Sign up sits next to Sign in after sign-out. Browser 108 checks pass 3 runs in a row; unit 8, rules 15, auth 16 pass.
- Known test noise: the Firestore emulator sometimes answers an empty 400 on its write stream after sign-in/out (old code too); the app test allows only that exact one.

## 2026-12-22: Settings replaces Sign out
- Signed in, the header shows the student's name and a **Settings** button (gear icon) where Sign out used to be. On phones (480px and narrower) it is just the gear; screen readers still hear "Settings". Clicking the name opens the profile form (Edit profile), as before; Settings opens the Settings panel in the account dialog (`data-view="settings"`).
- Settings shows "Signed in as <email>" and lists: **Edit profile** (the existing profile form), **Change password** (emails a reset link to your own address; hidden for Google accounts, which have no Waypoint password), **Sign out** (closes the dialog, then signs out), and **Delete account** (set apart in red, opens the existing confirmation; "Keep my account" now goes back to Settings).
- The "Delete my account" link at the bottom of the profile form is gone, since it lives in Settings now.
- Later the same day: **Edit profile** is now only reached by clicking your name in the header. It was removed from Settings and from the app page (the button next to the greeting). Settings has Change password, Sign out and Delete account.
- Tests: the browser tests sign out through Settings, and new checks cover the panel (title, email, all four options, Change password message, the header name opens the profile form (not Settings), Keep my account goes back, no delete link in the form, Google accounts have no Change password). Browser and unit tests pass.

## 2026-12-22: Matches has only category tabs
- The **All** tab on Matches is gone. The tabs are Scholarships, Competitions, Internships and Community, and one is always picked. Matches opens on the kind of the student's best match (Scholarships if there are no matches), and goes back to that after sign-out.
- Tests: no All tab, 4 tabs with exactly one picked, opens on the best match's kind, each tab shows only its kind. Browser and unit tests pass.

## 2026-12-22: Volunteering replaces Community
- On Matches, the **Community** tab is now **Volunteering**. Its samples are four made-up volunteering listings (Shelter Pet Helpers, Neighborhood Tree Census, Weekend Pantry Crew, Summer Reading Buddies), each marked with a **Draft** tag until real, hand-checked listings replace them. The leadership camp and summer art studio samples are gone.
- The homepage ("Four kinds of opportunities") and the profile form now say Volunteering instead of Community programs.
- The value saved in profiles is still `community`, so existing accounts and `firestore.rules` did not change; only the labels did.
- Tests: the Volunteering tab has the right name, shows 4 samples, each marked Draft. Browser (133 checks) and unit tests pass. The known Firestore emulator 400 failed one run and the next run passed.

## 2026-12-22: The 4 numbers filter the matches
- The four numbers above Matches (**matches for you**, **due in the next 30 days**, **saved**, **applying now**) are now buttons. Clicking one shows only those matches, still split into the Scholarships / Competitions / Internships / Volunteering tabs, and each tab's count changes to match. The picked number gets a blue underline.
- Clicking the picked number again goes back to all matches. An empty tab just says there are none, naming the tab ("You have not saved any competitions yet."), with no extra button. If the tab you were on has none, it jumps to the first kind that has some. Clicking a number from the Tracker or Calendar opens Matches.
- Tests: the counts, saved/applying/due-soon filtering per tab, the jump, the empty note (no button) and going back to all. Browser and unit tests pass.

## 2026-12-22: Tracker is now "Your opportunities"
- The **Tracker** tab is about what the student is already in (got accepted to, or doing now), not applications. The old Saved / Applying / Submitted board is gone.
- Each card shows the kind, organization, dates ("20 days left" or "starts in 30 days") with a time bar, an hours counter (+ and −) for internships and volunteering or anything with an hours goal, and a to-do list (add, tick, delete). Cards are grouped into **Happening now**, **Coming up** and **Finished**, worked out from the dates or **Mark finished**.
- Two ways in: **Add an opportunity** (a form at the top of the Tracker: name, kind, organization, start, end, hours goal; an end before the start is caught), or **I got in** on a saved match, which moves it to the Tracker and takes it out of Matches. Removing one asks first ("Yes, remove" / "Keep it"), and a removed match goes back to Matches.
- No button inside a tab switches tabs any more: only the Matches / Tracker / Calendar tabs at the top do. The numbers show on Matches only, and **applying now** is gone, so there are 3 numbers. The Tracker tab's badge counts what is in the Tracker.
- DRAFT like the rest: tracker entries live only in the page and are gone after a reload or sign-out.
- Tests: "I got in" (stays on Matches, leaves the list), the form (add, edit, cancel, date check), hours, to-dos, the three groups, Mark finished, Remove with Keep it, numbers hidden on Tracker and Calendar, and every Tracker button pressed without leaving the Tracker. Browser (168 checks) and unit tests pass. The known Firestore emulator 400 failed one run and the next two passed.

## 2026-12-22: Draft note at the bottom, Calendar title at the top
- The dashed **Draft** note moved from the top of the signed-in app to the bottom, under the tabs' content. The app is still a draft and the note still says so.
- On the Calendar tab, the month, year and arrows now sit where the "Calendar" heading was, right above the calendar, and the **Calendar** heading moved up to the very top of the page, where the draft note used to be. Matches and Tracker have no title there.
- Tests: the draft note is the last thing in the app; the Calendar title shows only on Calendar and is first on the page; the month and arrows replace the old heading. Browser and unit tests pass.

## 2026-12-22: No greeting on the Calendar
- The greeting ("Good afternoon, Ana" and the grade / county line) is hidden on the Calendar tab, so it starts with the Calendar title and the month. Matches and Tracker still greet the student.
- Tests: greeting hidden on Calendar, shown on Matches and Tracker. Browser and unit tests pass.

## 2026-12-22: Plainer redesign
- New look for the whole site, so it reads less like a template: square corners everywhere, no shadows, gradients, blur or background art, and no animations (the route no longer draws itself and the stops no longer fade in). Only map symbols stay round, because their shape means something.
- Type is now Overpass (based on road-sign lettering) instead of Atkinson Hyperlegible Next. Colors: grey-green paper, white panels, dark pine ink, road-sign green for main buttons, the same yellow for deadlines under 30 days. The style isn't tied to Texas.
- Homepage: a bigger headline, sections alternate between paper and full-width white bands, the map key has a heavy ink frame, "How it works" uses square numbered markers, and the last call to action is drawn as a green guide sign.
- Plainer text: new headline ("Every opportunity you qualify for, in deadline order.") and section text without marketing lines. The " · " separators in the app are gone: the profile summary is a sentence, and match details are set apart by thin rules (screen readers hear commas).
- `public/img/contours.svg` is deleted (no longer used). Every class the JavaScript uses is kept, and labels the tests check (such as "Sign up free") are unchanged.
- Tests: browser and unit tests pass.

## 2026-12-22: Terms of Service and Privacy Policy
- New pages `public/terms.html` and `public/privacy.html`, in the site's look and in plain words, written from what the code really does: what Waypoint keeps and why, who can see it, what it never asks, and how to delete everything. Settings links to both (they open in a new tab), and so does the footer. They are not legal advice: a parent or teacher should read them before Waypoint is promoted. There is no contact email yet.
- Sign-up (email and Google) now ends with a required box: "I agree to the Terms of Service, and I've read the Privacy Policy." Its links open in a new tab, so the answers stay. The profile stores which version was agreed to and when (`termsVersion`, `termsAcceptedAt`). The rules refuse a new profile without them, and nobody can change, remove or backdate them later. Older profiles without them can still be edited.
- The version is `TERMS_VERSION` in `profile-schema.js`, the pages' "Last updated" date. If a page changes, change it, both dates and the list in `firestore.rules` together; a unit test checks that all four match.
- Fixed while testing: on a laptop, an error near the bottom of a sign-up step (like the Terms box) was hidden under the sticky Back / Create account buttons, so Create account seemed to do nothing. The dialog now scrolls the whole question and its message into view. And `.visually-hidden` can no longer be stretched by other styles (a hidden legend had made the dialog scroll sideways on phones).
- The pages describe only what the app does today (sample listings, saves not kept yet). Each later change (light/dark mode, real listings, saves that last) updates them in the same pull request, so main is always safe to deploy.
- Tests: unit 9, rules 18, sign-up + tracker 18, browser 218 checks; all pass. Each new check was broken on purpose once to see it fail.

## 2026-12-22: Light and dark mode
- Settings has **Appearance**: Same as device (the default), Light or Dark. It changes at once and is kept in this browser only (`localStorage`, never in the account); the Privacy Policy now says so.
- Dark mode is the same map read at night: dark green-grey paper, light ink, a lighter sign green and alert red that work as text and as button fills, with dark text on them. The yellow deadline color stays the same.
- No flash: a small script in each page's `<head>` sets the theme before anything is drawn. `js/theme.js` keeps it right afterwards, also when the device switches or another tab changes it.
- All fixed white text on buttons is now a token (`--on-fill`), so new styles work in both modes.
- Tests: `tests/unit/contrast.test.js` checks every color pairing in both modes (WCAG AA) and that every page sets the theme before its stylesheet; it was broken on purpose once to see it fail. `tests/ui/theme.test.mjs` checks the device setting, Settings, reload with no flash, and the Terms / Privacy pages. Unit 13 and browser 245 checks pass. A code review found five problems, now fixed and tested (focus landing on a theme option, another tab leaving the radios stale, blocked storage forgetting a choice, old Safari failing to load the sign-in dialog, and dark text colors printing light-on-white).

## Next
- Real opportunity data for the app, and saves through `tracker.js` so they last. ForgeHacks ends Dec 27.
- Add a team contact email to the Privacy Policy and Terms (none yet), and add both links to the Google sign-in consent screen (Google Cloud console, Google Auth Platform, Branding).
- Decide: the age check uses birth year only, so a 12-year-old who turns 13 later this year can sign up. Ask for birth month too, or accept it?
- Decide: require a verified email before saving data? (rules could check `request.auth.token.email_verified`).
- Build the hand-checked set of Texas opportunities. Each needs a lowercase-hyphen id (e.g. `tx-stem-scholarship-2027`) and checklist step ids, which `tracker.js` uses.
- Check Devpost rules: repo visibility at submission, demo video, what counts as new work.

## 2026-12-22: tour
- Settings > Take the tour, also offered on the welcome screen after sign-up. 8 short steps: Matches, the numbers, the kind filters, a match, Tracker, Calendar, your profile, Settings. Each part gets a yellow outline; the tour switches to Tracker and Calendar for their steps.
- Next / Back / End tour; Esc ends it. Afterwards you're back on the tab you started from, with the keyboard on Settings. Nothing is saved, so the Privacy Policy and Terms don't change.
- Fix found by the new test: a `.button` with the `hidden` attribute still showed (CSS `display` beat `hidden`). `.button[hidden]` now stays hidden everywhere.
- Tests: new `tests/ui/tour.test.mjs` (33 checks) passes. The other browser suites passed on the first run of this branch; they were not rerun after the one-line CSS fix.

## 2026-12-22: real listings for every state and DC
- `public/js/opportunities-data.js`: 102 real listings checked by hand on their official pages on 2026-12-22. 26 national (open in every state) plus each state's and DC's own official programs. Every state and DC has at least one. Fields: official link, grades, age, GPA, first-gen, deadline quoted from the page, checked date, confidence.
- `public/js/matching.js` (pure, unit-tested): leaves out a listing only when the profile shows you can't apply (other state, grade, too young even next year, GPA below the minimum, not first-gen when required, deadline passed). What it can't check is shown as "can't check" or under "Also needed".
- Deadlines: an exact date only when the official page gives the full date ("high" confidence). Dates worked out from a yearly date with no year show as "Around ..., date to confirm". Rolling ones say "Rolling".
- Each match links to its official page, quotes the deadline text and shows the date it was checked. The Terms page now says the listings are real (Terms version unchanged: it hasn't been deployed or agreed to yet).
- To re-check by hand before a demo (they blocked automated checks): Delaware ScIP, Virginia SCHEV, Illinois ISAC, Minnesota OHE, New Hampshire, JFK Profile in Courage. Re-check DC and Maryland dates in February 2027, and Army STEM and the Youth Conservation Corps in mid-January 2027. Research notes are in `research_notes/` (not committed).
- Not done yet: the state question still starts on Texas in the sign-up form.
- Tests: new `tests/unit/opportunities.test.js` (every listing's fields; every state and DC gets matches, only from where they live; each rule that leaves a listing out). The browser test now reads what matching finds and checks the page shows the same. Unit 20/20, browser 285 checks pass.

## 2026-12-22: saves and the Tracker are kept in the account
- Saved matches use `users/{uid}/saved/{opportunityId}` (rules from before). Tracker entries use the new `users/{uid}/mine/{entryId}`: title, kind, organization, the match it came from, start/end dates, hours, hours goal, to-dos (up to 30) and finished. Only the owner can read or change them.
- `app-home.js` loads both once at sign-in. Each change shows at once and is written straight away; if a write fails, the page says so and reloads what is really saved. "I got in" removes the save and adds the Tracker entry in one write.
- Delete account now also deletes Tracker entries. The Privacy Policy says what is kept.
- Rules can't check each to-do inside the list, so the app trims each to { text up to 120, done }. The list itself is capped at 30.
- Deploy note: `firestore.rules` changed. Run the rules tests, then `firebase deploy --only firestore:rules,hosting` after merging.
- Tests: rules 22/22 (4 new for the Tracker), account 18/18 (delete account removes Tracker entries), browser 291 checks (everything is still there after a reload).


## 2026-12-22: draft marks removed
- Removed the "Draft" note at the bottom of the app, the Draft tag style and the footer's "Work in progress" line. Listings are real and saves are kept, so they no longer apply.
- Fixed a weak test from the saves PR: it checked that the Tracker was empty after signing back in, and only passed because it looked before the data loaded. It now checks that the Tracker and saves come back.
- Still sample pictures: the signed-out homepage's "Sample route" and "Sample match" use made-up names and are labelled as samples.
- Open: the sign-up state question still starts on Texas.
- Tests: browser 292 checks pass.

## 2026-12-22: deployed tour, real listings, kept saves
- After PRs #28 to #31 merged: rules 22/22 and unit 20/20 passed on `main`, then `firebase deploy --only firestore:rules,hosting`.
- Checked live: tour.js, matching.js and opportunities-data.js (102 listings) load; the homepage says all 50 states and DC; no Draft note or "Work in progress" line.
- The Terms and Privacy pages (version 2026-12-22) are live now, so any later change to either page must change `TERMS_VERSION`, both pages' dates and the list in `firestore.rules` together.

## 2026-12-22: team contact emails
- Terms and Privacy now end with "Questions and support" and list suhasveges@gmail.com and shlokckansara@gmail.com (both confirmed by Suhas). Both are personal Gmail addresses on public pages; a shared project inbox would be safer if spam or privacy becomes a concern.
- Terms version unchanged (2026-12-22): adding a contact line changes nothing the pages promise. Corrected the listing count above: 26 national, not 31.
- Live-app totals checked with the Firebase CLI (totals only, no names): 2 accounts, both Google sign-in, both email-verified, both created 2026-12-20.

## 2026-12-22: state starts empty, and a bug-review pass
- The sign-up State question now starts on "Choose" (no Texas default) and sign-up refuses an empty state ("Pick your state."). Every sign-up test now picks a state.
- A review of the new saves, matching and tour code found 4 real bugs, all fixed with tests:
  - Saving then un-saving quickly could leave a "ghost" save on the server. Writes now go one at a time, in order.
  - Tracker date boxes accepted 5-digit years that the database rules reject, so the entry vanished on reload. Dates are limited to 2000 to 2100.
  - A graduation year outside grades 6 to 12 (graduated, or younger) was shown grade-specific listings. Only listings open to every grade are shown, with a note.
  - Tracker buttons could throw if an entry was replaced by a reload. They now check the entry exists.
- Not changed (accepted): if the network drops in the middle of Delete account, after the data is deleted but before the login is, the student stays signed in with an empty account and can try again.
- The ghost-save test was not proven to fail without the fix (it depends on timing).
- Tests: unit 23, browser 297 checks. Rules unchanged (not rerun).

## 2026-12-22: scaling the listings (research, card links, checks, 22 new listings)
- Research report (local, git-excluded): `reports/Scaling Waypoint opportunity data.md`. Short version: hundreds of fresh listings are possible for free with a nightly check plus human review; no free, legal feed covers everything. Gemini's terms rule out apps used by under-18s; other AI APIs need a parent's account.
- PR #35: every card shows "Checked <date> on <site>"; Add the deadline to my calendar (.ics made in the browser, only for exact dates); Report a problem and Suggest an opportunity (emails to the team). `public/js/listing-links.js`.
- PR #36: scam-sign rules (FTC: fees, guaranteed awards, bank details) checked on every listing by a unit test, with reviewed exceptions in `scripts/listing-rules.mjs` (`REVIEWED`, each with a reason). `npm run check:listings` opens every official link and writes `listing-check/report.md`. It found a dead New Hampshire link, now pointed to the state law. Suggest an opportunity issue form.
- 22 new national listings, each read on its official page (11 volunteering, 5 internships, 6 competitions): 124 listings, volunteering up from 6 to 17. I re-checked 5 deadline quotes and the Scholastic fee waiver myself.
- Waiting on Suhas: the nightly GitHub Actions run of the check is on the local branch `nightly-check`. Pushing a workflow file needs the GitHub `workflow` permission: run `gh auth refresh -h github.com -s workflow` in Terminal, then push that branch.
- Not done (needs an adult, a key or money): USAJOBS import (free key, age rule unconfirmed), AI reading of pages, Idealist/Points of Light partnerships, email reminders.
- Re-check soon: Amazon Future Engineer and Taco Bell Live Más (Jan 5), Christmas Bird Count (ends Jan 5). Robots are blocked on JFK Library, M3 Challenge, Delaware, Illinois ISAC and AmeriCorps MLK Day: open them in a browser.

## 2026-12-22: profile shows saved answers even when loading fails
- Bug: if the saved profile couldn't be read (dropped connection, school network, ad blocker), Waypoint treated the account as an unfinished sign-up. It opened an empty "Finish signing up" form, looked signed out, and showed the sample matches instead of the student's own. Reproduced in the emulators by blocking Firestore.
- Fix (`public/js/account-ui.js`): a read that fails is tried once more after a second. If it still fails, the page says "We couldn't load your profile. Your answers are still saved." with Try again and Sign out, and loads again by itself when the connection comes back. "No profile" is now only when the read worked and found none.
- Grade: matches were already limited to the student's grade. A new unit test checks it for every grade 6 to 12 in every state on all 124 real listings.
- Tests: unit 34, all browser tests pass. Rules unchanged.

## 2026-12-22: old Google accounts showed an empty profile (the real cause)
- The Try again fix (PR #38) did not fix it for an early Google account. The cause: the app's first test page (Dec 20) wrote `users/{uid}` = `{ name, updatedAt }` on Google sign-in. Waypoint took any document there as a finished profile, so the name opened an empty "Your profile" form, matches skipped the grade check (no grade saved), and saving failed (the rules refuse an update to a document with no `createdAt`). Reproduced in the emulators by planting that document.
- Fix: `isCompleteProfile()` in `profile-schema.js`. Only a whole profile counts. A leftover opens "Finish your profile" (2 steps, name filled in, Terms box). Saving deletes the leftover and writes a real profile; saves and Tracker entries are separate collections and stay. An account with a leftover is never deleted: closing the window only signs out.
- Tests: unit 35; new browser test `tests/ui/leftover-profile.test.mjs`; all browser tests pass. Rules unchanged.
- After the deploy, a student with a leftover sees "Finish your profile" on their next visit and answers the questions once. Anything they typed into the empty form before was never saved.

## 2026-12-23: competitions labeled online or in person
- Each of the 17 competitions now has `format` (`online`, `in-person`, `both` or `mail`) and `formatNote` (one sentence saying why) in `opportunities-data.js`, checked on the official pages on 2026-12-23. The card's top line shows it next to "Competition", and the open card has a "How it runs" line. A unit test checks every competition has one and nothing else does.
- 9 online, 3 in person (Congressional Art, Poetry Out Loud, JSHS), 4 both (Diamond Challenge, Stockholm Junior Water Prize, National History Day, Hack Club list), 1 by mail (Junior Duck Stamp).
- Not stated on the official pages, so worth a re-check: whether Congressional Art entries can be mailed (each office sets this), whether Poetry Out Loud finals are always in person, and how NHD's school, regional and state rounds run (it varies by state).
- Gotcha (Windows): port 8080 was taken by another program, so the UI tests ran with the Firestore emulator on 8081 (temporary edit to `firebase.json` and `firebase.js`, not committed).
- Next: make every listing clickable, with an overview, website link and contact info.

## 2026-12-23: every listing labeled online or in person
- All 124 listings now have `format` and `formatNote`. For scholarships and grants the label means how you apply (70 online, 2 in person, 2 both); for internships and volunteering it means where you take part.
- Cards show the label as a bold tag where the "Checked ... on ..." line was. When and where it was checked is still in the opened card, next to the official link. The open card says "How you apply" (scholarships) or "How it runs" (the rest), with the note.
- The official pages don't say, so these labels are our best reading and worth a re-check: REACH Georgia interview (in person?), Arkansas A2A (set up through your counselor), NASA internships (in person at a center), Volunteer.gov (page wouldn't load), Project Linus drop-off, Girl Up clubs.

## 2026-12-23: date span on the right of each card
- New optional `opens` field: the day applications (or the event) open, added only where the listing's checked quote or steps give it (15 listings, e.g. Barron Prize, Cooke, Bright Futures, USACO, Audubon bird count).
- Those cards show "opens – deadline" on the right (e.g. "Jan 7 – Mar 15"), with "to" for screen readers. Every other card is unchanged: just the deadline, or Rolling / No set date. The days-left line still counts to the deadline.
- Tests: unit 37 (an opening day must be a real date before the deadline); browser test checks the Barron Prize span and a card with no opening day.

## 2026-12-23: every opportunity opens an overview
- Pressing a listing's name (or anywhere on a match card) opens an overview window, `public/js/overview.js`: what it is, worth, who can apply, how you apply / how it runs, the dates, a button to the official website, and contact info. Tracker entries from a match and Calendar deadlines open it too. Close button, Escape or a click outside closes it.
- New `contact` field on every listing: `{ email, phone, page, note, checked }`, looked up on each official site on 2026-12-23. 105 listings have one. 19 are `null` (the site blocks automated reading or shows no contact): Pell/FAFSA, JFK essay, M3, Red Cross, USACO, AFRL, Delaware ScIP, Illinois MAP, NIH SIP, both Michigan programs, Minnesota, NH Governor's, NJ TAG, Ohio OCOG, PA State Grant, Utah, Virginia, MLK Day. Those overviews say to use the official website. Worth filling in by hand.
- Phone numbers become tap-to-call links (`telHref` in `listing-links.js`).
- Tests: unit 39 (contact shape, phone links); browser test opens the overview from a match name, a card click, the Tracker and the Calendar.

## 2026-12-23: contact info for the missing listings
- Filled in 18 of the 19 listings that had `contact: null`. Their sites block the page reader, so the contacts came from web searches limited to each program's own official domain (e.g. studentaid.gov, isac.org, michigan.gov, hesaa.org, pheaa.org, ushe.edu). Addresses shown only in obfuscated form, staff names from internal manuals, and school-only lines were left out.
- Still `null`: USACO. Its site lists no contact and hides the director's email. That overview tells students to use the official website.
- Worth a quick check by hand: NH Governor's Scholarship uses the NH State Treasury's main line, from a state document (the program has no contact page of its own).

## 2026-12-23: one "Last updated" date instead of "checked" labels
- Removed every per-listing "checked" line: "Checked by the Waypoint team on …" in a match's details, and "Listing checked …" / "Contact info checked …" in the overview. The `checked` dates stay in `opportunities-data.js` (the listing check and tests still use them); they just aren't shown.
- The homepage footer now has the site's one date: "Last updated December 23, 2026". Change it in `public/index.html` whenever the site or a listing changes.
- Tests: unit 42 (`tests/unit/site-updated.test.js`: one footer date, its words match its `datetime`, and it is not older than the newest `checked` date); browser test checks that no per-listing "checked" date shows and the footer date does.
- Not changed yet: `terms.html` still says each listing shows the date it was checked. Fixing that wording means a new `TERMS_VERSION` (see CLAUDE.md).

## 2026-12-23: Privacy Policy and Terms only in the footer
- Removed the Privacy Policy and Terms of Service rows from Settings: the footer at the bottom of every page already links to both. The tour's Settings step no longer mentions them.
- The sign-up step's "Read the Terms of Service and the Privacy Policy" links are unchanged.
- Tests: browser test checks Settings has no links and the footer still links to both while signed in.

## 2026-12-23: thumbs up / down on matches
- Each match has thumbs up and thumbs down below Save. Thumbs up (or Save) tells Waypoint the student likes it. Thumbs down opens a box: "What didn't fit? What would you like to see instead?" (optional, 500 characters). "Hide this match" hides it at once, and the note above the list offers Undo. A thumbs down on a saved match also unsaves it.
- New `public/js/personalize.js` learns in the browser (no AI service: the free plan can't keep an AI key safe). On the next visit it re-sorts the matches: ones like those liked move up, ones like those turned down move down. It hides the turned-down ones, ones very like them (same kind, a shared topic other than the ones most of that kind share, mostly the same topics and format), and anything the "why" said no to ("no more internships", "too far away" = in person, "essays take too long"). Saved and liked ones are never hidden. It doesn't learn mid-visit, so cards don't jump around.
- Topics come from each listing's tags plus words in its title and summary (69 of 124 listings have no tags). On real data one thumbs down hides about one more listing on average.
- Stored at `users/{uid}/feedback/{opportunityId}`: `vote` and an optional `reason` (only with a thumbs down). New rule plus 3 rules tests; deleting the account deletes it. Settings > Show hidden matches again deletes all of it.
- The Privacy Policy now lists this data, so `TERMS_VERSION` is now 2026-12-23 (both pages, `firestore.rules`). That also fixed the Terms wording about per-listing "checked" dates. Existing accounts keep their old agreement; nobody is asked to agree again.
- Tests: unit 50 (new `tests/unit/personalize.test.js`), rules 25, auth + tracker 19, and all 7 browser test files pass, including the new `tests/ui/feedback.test.mjs`.
- Worth knowing: the "why" is read by matching words, not by an AI. Phrasing it doesn't know does nothing ("not interested in food drives" changes nothing), and broad words act broadly ("too far away" hides every in-person listing). A real AI reading it would need a server, so a paid plan; ask the team first.
- Gotcha (Windows): port 8080 was taken again, so tests ran with the Firestore emulator on 8081 (temporary, not committed).


## 2026-12-23: difficulty tiers on matches
- Every scholarship, competition and internship now has a `difficulty` in `opportunities-data.js`: `beginner` (shown "Beginner friendly"), `intermediate` or `competitive`. Volunteering has none.
- On each match, the line under the name ("Scholarship | $2,500 | Org") is gone; in its place is the difficulty with a small 3-bar meter. The value and the organization are still in the overview window. Volunteering cards have no line under the name. Tracker entries keep their line.
- How the tiers were picked: open state and federal aid you get by meeting the rules (FAFSA, Promise grants, page programs, open art contests, hackathons) = Beginner friendly; GPA/test-score merit scholarships and contests you enter with a project or essay = Intermediate; national programs that pick a few winners from many applicants (Davidson, Cooke, QuestBridge, NIH, MITES, JSHS, Breakthrough) = Competitive. Count: 57 beginner, 27 intermediate, 23 competitive.
- Tests: unit test checks every non-volunteering listing has a valid tier and volunteering has none; browser test checks the old line is gone and each scholarship shows its tier.

## 2026-12-23: Sort by and Skill menus on the matches
- Matches no longer come in "best fit" order: they are in a random order (the same until the page is reloaded, so Save, thumbs and tab switches do not reshuffle them). Thumbs up/down still hide the matches turned down.
- On the left above the list there is a Sort by menu (Deadline soonest first, Yellow ring only, Beginner friendly only, Intermediate only, Competitive only) and a Skill menu (the interests saved in the profile that some listing of that kind has). Volunteering only gets the first two sorts and no Skill menu. Each kind tab keeps its own choices; if nothing is left, "Clear sort and skill" resets them.
- The logic is in `public/js/sort-matches.js` (unit tested); the menus are drawn in `app-home.js`. The tour and the signed-out description say the same.
- Tests: browser tests use a fixed seed (`window.waypointSeed = 7`) so the random order is the same every run, and check the menus, each sort, the skill, Save keeping the order, and the Volunteering menu.

## 2026-12-23: no flash of hidden matches on reload
- Bug: on reload, matches the student had turned down (e.g. all internships after "no more internships") showed for a split second, then vanished. The page drew the matches as soon as the profile loaded, before the saves, Tracker entries and thumbs had loaded.
- Fix (`app-home.js`, `keptReady`): until those load, the Matches tab shows "Finding your matches…" with counts of 0, as it already did while the profile loaded. If they fail to load, every match shows with the usual connection note. The kind tab it starts on is now picked after they load, so it is the best match's kind with the feedback counted.
- Tests: `tests/ui/feedback.test.mjs` records every Internships count and match card drawn during the reload and checks none of the hidden ones ever appeared (it failed before the fix). Unit 56, all 7 browser test files pass.

## 2026-12-23: no 0s in the boxes while loading
- Bug: on reload, the 3 boxes under the greeting (matches for you, due in the next 30 days, saved) showed 0 for a split second, and the kind tabs showed "Scholarships 0" and so on.
- Fix (`app-home.js`, `waiting()`): while the profile, saves or thumbs are still loading, the boxes show a blank space where the number goes and the kind tabs show just their names. The real numbers appear once everything has loaded.
- Tests: `tests/ui/feedback.test.mjs` records every number drawn in the boxes and on the kind tabs during the reload and checks each only ever showed its real value (it failed before the fix). Unit 56, all 7 browser test files pass.

## 2026-12-23: hand test of the whole app, and fixes
- Drove every tab, button, dialog and form in a real browser (desktop light, phone 360px dark), on top of all the automatic tests (all passing).
- Fixed:
  - On a phone, the Calendar tab stuck out past the screen once the Tracker showed its count, so the page scrolled sideways.
  - Small link-style buttons (Why you match, Edit, Mark finished, Remove) were under 24px tall; now at least 24px (WCAG 2.2 target size).
  - The calendar opened on an empty month with nothing to do. A month with no deadlines now names the next one and has a "Show <month>" button (stays in the Calendar tab).
  - "More details" said "These find you more matches"; GPA and first-gen only check more rules, school and goals aren't used. Now says what they do.
  - Delete account didn't mention the Tracker or thumbs, which it also deletes.
  - TEXAS Grant: the official link (hhloans.com) no longer exists. Now the Texas Comptroller's program page. Its "January 15" priority date came only from the dead page, so it is removed; the card says to ask the college's aid office.
  - README described the feed as samples.
- Re-read on their official pages (nothing changed but an unrelated banner): Connecticut Willis, Kansas Comprehensive Grant, Hack Club list.
- Tests: new `tests/ui/layout.test.mjs` (18 checks; fails without the fixes). Unit 55, rules 25, auth 19, browser 429 checks.
- Still on the signed-out page: made-up sample listings and claims the app doesn't do (next PR).

## 2026-12-23: signed-out page shows real listings and only true claims
- The signed-out page's pictures were made up ("Bayou City STEM Scholars Award", "Neighborhood Tree Census"), and several sentences described things the app doesn't do: matching by county, "found on 3 sites, shown once", listings from "school districts, museums and city programs", a "skills" question, Saved / Applying / Submitted columns, steps on the calendar, sorting by your goals.
- New `public/js/about-samples.js` runs the real matching for a sample 10th grader in Texas (robotics, environment, coding) when the page loads and draws: the hero route (4 real dated matches in deadline order, with days left counted from today), the sample match card (its real checks, including one Waypoint can't check), and the sample calendar (that month's real deadlines). Still nothing clickable but Sign in / Sign up.
- The sample Tracker uses the real groups (Happening now, Coming up, Finished) with entries a student types in themselves, labelled as a sample. All the wording now matches the app.
- Tests: new `tests/unit/about-samples.test.js` (3) and 4 browser checks in `tests/ui/layout.test.mjs`. Unit 58, browser 433 checks.

## 2026-12-23: Try it as a sample student
- New link on the signed-out page, under Sign up free / Sign in: "Try it as a sample student". It opens the real app as Alex, a 10th grader in Texas (robotics, environment, coding), with the real listings, without an account. For judges and anyone who wants to look before signing up.
- `public/js/demo.js` starts and ends it; `app-home.js` reads and writes nothing while in the sample (saves, thumbs and Tracker entries stay in the page and are forgotten on leaving). A yellow banner says it's a sample, with Sign up free and Leave the sample. The profile and Settings buttons are hidden (no account).
- Privacy Policy and Terms unchanged: nothing is sent or kept.
- Tests: new `tests/ui/demo.test.mjs` (24 checks): real matches, save, thumbs, Tracker, zero requests to the database, nothing carried over after Leave or after signing up from the banner. Fails if the "no writes in the sample" guard is removed.

## 2026-12-23: search the matches; Tracker dates on the calendar
- A "Search your matches" box sits left of Sort by. Every word typed must be in a listing's name, organization or summary. The kind tabs count the results, so you can see which kind has them; an empty kind says which ones do and offers Clear search. Nothing is stored.
- The calendar now also shows each Tracker entry's start and end days (a green bar under the day, and "Starts ... / Ends ..., in your Tracker" in the list, now titled "This month").
- Not done, on purpose: ticking off "Steps to apply" on saved matches. The database already allows it (`completedSteps`), but it would keep something new in each account, so the Privacy Policy, `TERMS_VERSION` (2026-12-23 is live) and `firestore.rules` would change, and the Policy promises to tell students before such a change. Worth doing after the hackathon.
- Tests: new `tests/ui/search.test.mjs` (15 checks, runs in the sample student).

## 2026-12-24: Waypoint's AI: Closest to my goals (on-device)
- Why: ForgeHacks judges score "thoughtful integration of AI (not just a wrapper)", and Waypoint had none; the profile even asked for goals that nothing read. Hosted AI APIs were ruled out: Gemini (also through Firebase AI Logic), Groq and OpenRouter require developers to be 18+, and Gemini's terms bar apps used by people under 18.
- What: Sort by > **Closest to my goals**. A small sentence-embedding model (all-MiniLM-L6-v2, 8-bit, about 23 MB, Apache-2.0) runs in the student's browser with Transformers.js 4.3.2 (`public/js/goals-worker.js`, a Web Worker; `public/js/goals-ai.js`). Listings were turned into numbers ahead of time (`public/js/listing-vectors.json`, 83 KB, made by `ai/embed-listings.mjs`); the browser only turns the goal sentence into numbers. The AI order is merged with keyword search (reciprocal rank fusion, `public/js/goals-match.js`). Each card names its topics close to the goal. The rules still decide who can apply. Default order stays random; the student picks this sort.
- Measured (`npm --prefix ai run eval`): 40 goals labeled before the first run, plus 20 held-out goals labeled before choosing to merge with keywords. Held-out: AI + keywords 83% recall@5 / MRR 0.77; keywords alone 53% / 0.65; random 10% / 0.12. With shuffled numbers the AI drops to random, so the test can fail. The labels were drafted with Claude: **Suhas and Shlok still need to check them** (`ai/goals-eval-set.json`, `ai/goals-eval-holdout.json`) and rerun the eval if any change.
- If the model can't load (offline, or a school network blocks Hugging Face or jsDelivr), it says so, offers Try again, and keeps the usual order.
- Privacy Policy: new line under "What your browser does" (the model and its code download from Hugging Face and jsDelivr; the goal isn't sent to them or any AI service), and a line about goals. Nothing new is kept and nobody new can see anything. `TERMS_VERSION`, both pages' dates and `firestore.rules` changed to 2026-12-24 together; rules and hosting deploy together.
- Bug caught by the new test: `.goals-status { display: grid }` overrode the `hidden` attribute, so the line stayed on other tabs; added `.goals-status[hidden]`.
- Tests: new `tests/unit/goals-match.test.js` (8 tests: numbers up to date with the listings, same model in browser and build, scoring, keywords, merging, sort), `tests/ui/goals.test.mjs` (21 checks with a stand-in model: exact order, topics, one download, offline fallback, sign-up with no goals, "Add my goals"). `tests/ui/goals-real-model.check.mjs` runs the real model by hand (first load 2.5 s, cached 0.3 s, no page errors).

## 2026-12-24: Within reach
- Below each kind's matches: the listings the student is one step away from. They open in a later grade (grouped "Next school year, in 11th grade", "In 12th grade"), at an older age, or need a GPA up to 0.3 higher (with the deadline still ahead). It never suggests what a student can't change: another state, first-gen only, being too old, or a passed deadline. The sample 10th grader sees 3 scholarships now and 6 more within reach.
- Why: most listings (72 of 124) start at grade 11 or later, so 9th and 10th graders saw little. Research on "what would I need to change" explanations warns against suggesting things people can't change, hence the rules above.
- Plain code, no AI. `public/js/within-reach.js` is pure; names open the overview like a match. Nothing new is kept, so the Privacy Policy is unchanged.
- Tests: `tests/unit/within-reach.test.js` (6 tests, incl. every grade × 5 states on the real listings: each item would match once its one thing is fixed; fails if the state rule is removed), `tests/ui/within-reach.test.mjs` (14 checks).

## 2026-12-24: Judges can find the AI
- The signed-out page had no word about the AI or Within reach, and the AI is a sort you have to pick, so a judge could miss both. Added a short section "Waypoint's AI reads your goals, on your device" (goal stays on the device, the measured 83% vs 53% vs 10%, Within reach) and "your goal" in How it works.
- The sample student's banner now quotes Alex's goal with a "Sort Alex's matches by this goal" button that turns the AI sort on.
- If the eval numbers change, change them in the README and in that section of `index.html`.
- Tests: 5 new browser checks (512 in all), all passing; the button check was shown to fail when the button is broken.
- Still to do by the team: parent/guardian permission, check the eval labels, make the GitHub repo public (it's private, and judges need to see the code), the video.

## Site address renamed to Waypoint
- Added a second Hosting site, `waypoint-2026`, and deployed to it: https://waypoint-2026.web.app (`waypoint` and `waypoint-app` were already taken by other projects). `firebase.json` now has `"site": "waypoint-2026"`, so `firebase deploy` goes there. The project ID `forgehacks-2026` can't be renamed.
- The old https://forgehacks-2026.web.app still works but is no longer updated.
- Still to do in the Firebase console: Authentication > Settings > Authorized domains > add `waypoint-2026.web.app` (needed for Google sign-in).
## 2026-12-24: ready for real testers (check of the live site)
- All tests pass: unit 72, rules 25, auth 19, browser 512 checks (run on port 8085 because 8080 was taken on Suhas's Mac).
- The live site is the same as main (compared file by file).
- Listings: 124, none past its deadline, all checked Dec 22–23. The link check found 119 of 124 links fine (the other 5 block robots; they were checked by hand before). Re-read 7 official pages by hand (3 flagged "page changed": Indiana Senate Page, TEXAS Grant, Vermont Grant; 4 due within 14 days: Amazon Future Engineer, GE-Reagan, Taco Bell Live Más, Audubon bird count). All still say what the listings say; the "changes" were holiday banners and news.
- Live-site run in a real browser with a throwaway account (deleted after): the sample student's real AI model loaded in 2.3 s; sign-up, matches (42 for an 11th grader in Texas), Save, "I got in" → Tracker, Tracker kept after a reload, no sideways scroll at 360px, Delete account; no console errors.
- New `docs/testing-guide.md`: a 10-minute task list and 4 questions to send testers with the link.
- Not checked by a robot: Google sign-in on the live site (needs a real Google account). Do it once by hand before sending the link.
- Still to do by the team: parent/guardian permission, check the eval labels, make the GitHub repo public, the video.

## 2026-12-28: standard repo files
- Added `LICENSE` (MIT, Suhas Vegesena and Shlok), `SECURITY.md` (GitHub private vulnerability reporting, now turned on), `CONTRIBUTING.md` (our workflow), `.github/pull_request_template.md` (test checklist) and a License section in the README. Nothing in `public/` changed, so nothing to deploy during judging.
- GitHub page: website set to https://waypoint-2026.web.app, description updated from the old link, topics added.
- Commits signed "My name" (Dec 21-23, a placeholder git identity) are mapped to Suhas in `.mailmap`, so `git shortlog -sne` shows the real authors (GitHub ignores .mailmap, so its contributor list may still show them separately). LICENSE now names Shlok Kansara.

## 2026-12-28: sign-in error fixed, and a check so it can't come back
- Cause: Google sign-in on https://waypoint-2026.web.app failed with `auth/unauthorized-domain`, because the new address was not on Firebase Authentication's Authorized domains; the app had no message for that code, so it said "Something went wrong". Email sign-in was not affected. The address is now on the list (checked through Firebase's public config).
- New `npm run check:live` (`scripts/check-live.mjs`): every Hosting address loads and is an authorized domain; exits 1 otherwise (shown failing with a made-up site). Run it after every deploy or new site.
- `auth.js`: plain messages for `auth/unauthorized-domain` and `auth/operation-not-allowed` instead of "Something went wrong". **Not deployed yet**, on purpose: judging runs Dec 28 - Jan 2, so deploy it after Jan 2 (`firebase deploy --only hosting`, then `npm run check:live`).

- Devpost draft brought up to date (2026-12-30, branch docs-devpost-status): repo is public, authorized domains and 72 unit tests re-checked, deadline marked passed. Only the team can still: parent permission, upload the video and add its link, check the eval labels. Also added `docs/devpost.md`, `docs/devpost-about.md`, `docs/demo-script.md` (PR #77). `docs/idea.md` stays uncommitted on purpose
