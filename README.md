# Waypoint

Our project for [ForgeHacks](https://devpost.com) 2026 (Dec 20–27, "AI for real problems").
**Live site:** https://forgehacks-2026.web.app

Waypoint helps students find scholarships, competitions, internships and volunteering they would otherwise never hear about. It matches opportunities to each student's profile, explains why they qualify, and tracks the steps to every deadline.

> **Status:** sign-up and sign-in work on the live site (email or Google, with a student profile, edit and delete). Sign-up asks students to agree to the [Terms of Service](public/terms.html) and see the [Privacy Policy](public/privacy.html) (live after the next deploy). The feed, tracker and calendar sections still show samples.
> Behind it: Firebase Authentication, a Firestore database with locked-down, tested security rules, and automatic tests (unit, rules, end-to-end and browser).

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
