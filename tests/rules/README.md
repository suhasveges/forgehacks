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
