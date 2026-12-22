# Security Rules tests

Automatic checks that `firestore.rules` allows what it should and refuses what it shouldn't.
They run on the **Firebase emulator**, a fake empty database on your own computer, and never touch real data.
Add a test every time you add a rule. Run them **before every rules deploy**; the end should say `fail 0`.

## One-time setup
1. Install **Java 21** (free). Mac: `brew install openjdk@21`. Windows: install "Microsoft Build of OpenJDK 21" (or Temurin 21), then open a new terminal.
2. In the ForgeHacks folder: `npm --prefix tests/rules install`

## Run them (from the ForgeHacks folder)
Mac (Homebrew's Java isn't on the PATH by default, so add it for this command):
```
PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH" npx firebase-tools emulators:exec --only firestore --project demo-forgehacks "npm --prefix tests/rules test"
```
Windows (PowerShell or Command Prompt):
```
npx firebase-tools emulators:exec --only firestore --project demo-forgehacks "npm --prefix tests/rules test"
```
`demo-forgehacks` is a pretend project ID: the emulator runs only locally with it, so nothing can reach the real project.

**"Port 8080 is not open / port taken"?** Another app on your computer is using port 8080. Find it with `lsof -nP -iTCP:8080 -sTCP:LISTEN` (Mac) or `netstat -ano | findstr :8080` (Windows) and close it, then run the tests again.

## Profile schema tests (no emulator, no Java)
`public/js/profile-schema.js` (the sign-up questions and their checks) has its own quick tests:
```
npm run test:unit
```
One of them checks that the interest and opportunity-type lists in `firestore.rules` match the ones in `profile-schema.js`, so the browser and the server never disagree. Another checks that the Terms version (`TERMS_VERSION`) is the "Last updated" date on `terms.html` and `privacy.html` and the one `firestore.rules` accepts: if you change either page, change all four together.

`tests/unit/contrast.test.js` reads the colors from `public/css/style.css` and checks that text and button colors are readable (WCAG AA) in both light and dark mode, and that the dark block sets every color.

## Sign-up, sign-in and tracker tests (Auth + Firestore emulators)
`auth.integration.test.js` and `tracker.integration.test.js` run the real `public/js/auth.js` and `public/js/tracker.js` against the local emulators: sign-up (refused unless the student agrees to the Terms), sign-in, profile updates, password reset, account deletion, and saving and tracking opportunities. From the ForgeHacks folder (Mac: put the same `PATH=...` in front as above):
```
npm run test:auth
```
It refuses to run unless both emulators are on your computer, so it can never touch real accounts. `gstatic-loader.mjs` lets Node load the browser's Firebase imports from `node_modules`.
