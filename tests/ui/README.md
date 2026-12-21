# Browser tests for sign-up and sign-in

These open the real homepage in a headless Chrome and use the dialog the way a student would, against the local emulators (never the real project):
- `account-flow.test.mjs`: sign-up (empty form errors, under-13 blocked), header name, edit profile, sign out, wrong password, sign in, password reset, delete account, the form is cleared after sign-out, mobile layout.
- `google-flow.test.mjs`: Google sign-up from the form, Google sign-in, and a new Google user getting "Finish your profile". It uses the Auth emulator's pretend Google pop-up.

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
