# ForgeHacks (working name)

Our project for [ForgeHacks](https://devpost.com) 2026 (Dec 20–27, "AI for real problems").
**Live site:** https://forgehacks-2026.web.app

> The idea and final name are still being decided. This repo currently holds the working Firebase setup:
> sign-in (Google + email), a Firestore database with locked-down security rules, hosting, and automatic rules tests.

## Tech
- HTML / CSS / JavaScript (no build step), Firebase JS SDK 13.5.1
- Firebase Authentication, Cloud Firestore, Firebase Hosting (free Spark plan)
- Security rules tested on the Firebase emulator

## Run it locally
See [docs/SETUP.md](docs/SETUP.md) for first-time setup on Mac or Windows. Then, from this folder:
```
firebase emulators:start
```
Open http://localhost:5050. The local site still talks to the **real** Firebase project; the emulator UI is at http://localhost:4000.

## Deploy
```
firebase deploy --only hosting,firestore
```
Run the rules tests first (see [tests/rules/README.md](tests/rules/README.md)).

## Team
Suhas and Shlok.
