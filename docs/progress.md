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

## Next
- Decide the idea and name (ForgeHacks ends Dec 27).
- Check Devpost rules: repo visibility at submission, demo video, what counts as new work.
