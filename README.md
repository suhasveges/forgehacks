# Waypoint

Our project for [ForgeHacks](https://devpost.com) 2026 (Dec 20–27, "AI for real problems").
**Live site:** https://forgehacks-2026.web.app

**Try it without an account:** open the live site and press **Try it as a sample student**. It opens the real app as Alex, a 10th grader in Texas, with real listings. Nothing is saved.

Waypoint helps students find scholarships, competitions, internships and volunteering they would otherwise never hear about. It matches real, hand-checked listings to each student's profile, explains which rules they meet, and keeps what they got into in one Tracker.

## What it does
- **Matches from real listings:** 124 opportunities, each read on its official page: 74 scholarships and grants, 17 competitions, 16 internships, 17 volunteering. 48 are open nationwide; the rest are each state's and DC's own programs, so every state has its own.
- **Why you match:** each match lists the rules you meet, the ones Waypoint can't check from your profile, the steps to apply, and the deadline quoted from the official page.
- **Sort and filter:** by deadline, yellow ring (due in 30 days), difficulty or skill. Thumbs up and down hide what doesn't fit and similar listings on the next visit.
- **Tracker and calendar:** what you got into, with dates, hours and to-dos; a month calendar of your matches' deadlines.
- **Safe for students:** 13 and older, Terms and Privacy Policy, every database rule tested, no ads or tracking.

> **Status:** live at the link above. Sign-up and sign-in (email or Google), matches, saves, thumbs, the Tracker and the calendar all work and are kept in the account.
> Tested: unit (55), Firestore rules (25), account and Tracker against the emulators (19), and browser tests in a real Chromium (411 checks), all passing.

## Tech
- HTML / CSS / JavaScript (no build step), Firebase JS SDK 13.5.1
- Firebase Authentication, Cloud Firestore, Firebase Hosting (free Spark plan)
- Security rules tested on the Firebase emulator

## Run it locally
See [docs/SETUP.md](docs/SETUP.md) for first-time setup on Mac or Windows. Then, from this folder:
```
firebase emulators:start
```
Open http://localhost:5050. On localhost the site uses the **local emulators**, not the real project: test accounts and data appear in the emulator UI at http://localhost:4000 and are wiped when the emulators stop.

## Keeping listings fresh
`npm run check:listings` (from the ForgeHacks folder) opens each listing's official page and writes `listing-check/report.md`. It flags dead links, deadlines that passed or are close, pages whose dates changed since the last run, checks older than 90 days, and scam warning signs (fees, "guaranteed" awards, bank details). It never edits a listing: a person reads the page, fixes `public/js/opportunities-data.js` in a pull request, and deploys. Sites that block robots are listed as "check by hand". People can suggest listings with the "Suggest an opportunity" issue form or by emailing one of the team addresses shown in the app.

## Deploy
```
firebase deploy --only hosting,firestore
```
Run the tests first: `npm run test:unit`, `npm run test:rules`, `npm run test:auth` (see [tests/rules/README.md](tests/rules/README.md)) and `npm run test:ui` (see [tests/ui/README.md](tests/ui/README.md)).

## Team
Suhas and Shlok.
