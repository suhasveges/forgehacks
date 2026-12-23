# Waypoint (ForgeHacks project)

Our entry for **ForgeHacks** (Devpost, Dec 20–27, 2026; theme: AI for real problems). Two-person team: Suhas (Mac) and Shlok (Windows).
The app is **Waypoint**: an AI-powered opportunity finder that matches students to scholarships, competitions, internships and volunteering, explains each match, and tracks deadlines. Hand-checked national opportunities plus each state's and DC's official programs. The repo and Firebase project keep the old name `forgehacks`.

Current state: `public/index.html` is the homepage. Signed out it is a description of the app (only Sign in / Sign up and the footer's Terms / Privacy links work); signed in it shows the app (`public/js/app-home.js`: matches, a tracker of the opportunities the student is in, and a calendar, on real listings (`public/js/opportunities-data.js`, matched by `public/js/matching.js`); saves and Tracker entries are kept in the account through `public/js/tracker.js`). Each match shows in bold whether it is online, in person, both or by mail (`format` and `formatNote` in the data: how you apply for scholarships, where you take part for the rest); pressing its name (or anywhere on the card; also a Tracker entry's or Calendar deadline's name) opens an overview window (`public/js/overview.js`: what it is, who can apply, dates, the official website, and `contact` email / phone / contact page checked on the official site, or `null` with a note to use the website); listings show no per-listing "checked" date: the homepage footer has the site's one "Last updated" date (change it whenever the site or a listing changes; `tests/unit/site-updated.test.js` checks it is not older than the newest `checked` date). "Why you match and what to do" on each card is a button that opens its own window (`#why-dialog`, filled by `showWhyMatch` in `app-home.js`; no dropdowns on the cards): the checks, what else is needed, how it runs, the steps and the deadline. It offers Add to calendar (.ics, only for exact dates), Report a problem and Suggest an opportunity (emails to the team), all made in `public/js/listing-links.js`. Below each match's Save button are thumbs up / down (`app-home.js`): a thumbs down asks an optional "why" and hides the match (Undo in the note); the votes and "why"s are kept at `users/{uid}/feedback/{id}` (`tracker.js`), and `public/js/personalize.js` learns from them and the saves in the browser once per sign-in, so the next visit re-sorts matches and hides ones like those turned down (no AI service; nothing is shown); Settings > Show hidden matches again deletes them. Only the Matches / Tracker / Calendar tabs switch tabs; no button inside a tab does. Sign-up / sign-in works through a dialog (`public/js/account-ui.js`) that calls `public/js/auth.js`; the profile questions and checks are in `public/js/profile-schema.js`, mirrored by `firestore.rules`. Sign-up requires agreeing to the Terms of Service (`public/terms.html`) and Privacy Policy (`public/privacy.html`), both linked from the footer (not from Settings); the profile stores `termsVersion` and `termsAcceptedAt`. If either page changes, change `TERMS_VERSION` in `profile-schema.js`, both pages' "Last updated" dates and the list in `firestore.rules` together (a unit test checks). Settings > Take the tour (also offered after sign-up) walks through the app in `public/js/tour.js`; if you rename or move a part of the app, update its step there. Settings > Appearance picks light, dark or the device's setting (`public/js/theme.js`, kept in localStorage); colors are CSS tokens in `style.css` with a `html[data-theme="dark"]` block, so use tokens (like `--on-fill` for text on a filled button), never fixed colors. On localhost, `firebase.js` uses the emulators.

## Tech and budget
- Frontend: plain HTML, CSS and JavaScript in `public/` (no build step). Firebase JS SDK loaded from gstatic, version 13.5.1.
- Backend: Firebase project `forgehacks-2026` (Authentication: Email/Password + Google; Firestore in nam5; Hosting at https://forgehacks-2026.web.app).
- Free Spark plan only. No Cloud Functions or anything that needs billing. Ask the team before adding any paid service.
- AI features: any AI API key must NEVER be in `public/` or committed. Put it in `.env.local` (git-ignored). A key in browser code is public to everyone, so calls to paid AI APIs need a server-side piece. Check the provider's age rules (many require 18+).

## Security
- `firestore.rules` denies everything by default. Add a rule only for what a feature needs, add a test for it in `tests/rules/rules.test.js`, and run the tests (`fail 0`) before every rules deploy.
- The web config in `public/js/firebase.js` is meant to be public; data is protected by the rules.

## Team workflow
- Never commit directly to main. `git checkout main` and `git pull`, make a branch, commit, push, open a pull request; the other person reviews and merges.
- One task per branch, small pull requests.
- Code must work on Mac and Windows: forward slashes in paths, no OS-only commands in npm scripts.

## How to work with us
- We are beginners. Explain changes in plain language.
- Show a short plan before anything bigger than a small change.
- Build the thinnest working demo first; hackathon judges reward a live, working demo.
- At the end of a session, update docs/progress.md.
