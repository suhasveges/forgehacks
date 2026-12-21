# Waypoint

Our project for [ForgeHacks](https://devpost.com) 2026 (Dec 20–27, "AI for real problems").
**Live site:** https://forgehacks-2026.web.app

Waypoint helps students find scholarships, competitions, internships and community programs they would otherwise never hear about. It matches opportunities to each student's profile, explains why they qualify, and tracks the steps to every deadline.

> **Status:** the homepage is a design draft (buttons don't work yet; opportunities shown are samples).
> Behind it is a working Firebase setup: a tested sign-up / sign-in system (Google + email, with a validated student profile) in `public/js/auth.js`, a Firestore database with locked-down security rules, hosting, and automatic rules tests.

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

## Deploy
```
firebase deploy --only hosting,firestore
```
Run the tests first: `npm run test:unit`, `npm run test:rules` and `npm run test:auth` (see [tests/rules/README.md](tests/rules/README.md)).

## Team
Suhas and Shlok.
