# First-time setup (Mac and Windows)

Do this once per computer. Commands go in a terminal: **Terminal** on Mac, **PowerShell** on Windows (or the terminal inside VS Code).

## 1. Accept the invites
- GitHub: open the email from GitHub (or https://github.com/notifications) and accept the invite to the repo.
- Firebase: once Suhas adds you, the project `forgehacks-2026` shows up at https://console.firebase.google.com when you're signed in with your Google account.

## 2. Install the tools (skip any you already have)
Check what you have: `git --version`, `node -v` (needs v20 or newer), `firebase --version`, `java -version` (needs 21+).

| Tool | Mac | Windows |
|---|---|---|
| Git | `brew install git` | `winget install --id Git.Git -e` |
| Node.js LTS | `brew install node` | `winget install OpenJS.NodeJS.LTS` |
| Java 21 (rules tests and emulator) | `brew install openjdk@21` | `winget install Microsoft.OpenJDK.21` |
| GitHub CLI (optional) | `brew install gh` | `winget install --id GitHub.cli -e` |

Close and reopen the terminal after installing on Windows so it sees the new tools. Then, on both:
```
npm install -g firebase-tools
```

## 3. Log in (opens your browser)
```
firebase login
gh auth login
```
`gh auth login` is optional; GitHub Desktop or VS Code's GitHub sign-in work too.

## 4. Get the code
Go to the folder where you keep projects (for example `cd ~/Documents` on Mac, `cd $HOME\Documents` on Windows), then:
```
git clone https://github.com/suhasveges/forgehacks.git
cd forgehacks
npm --prefix tests/rules install
firebase use forgehacks-2026
```

## 5. Check everything works
Run the security rules tests (should end with `fail 0`):
- Mac: `PATH="/opt/homebrew/opt/openjdk@21/bin:$PATH" npx firebase-tools emulators:exec --only firestore --project demo-forgehacks "npm --prefix tests/rules test"`
- Windows: `npx firebase-tools emulators:exec --only firestore --project demo-forgehacks "npm --prefix tests/rules test"`

Run the site locally:
```
firebase emulators:start
```
Open http://localhost:5000, sign in, click **Save test profile**. You should see "Firestore works". Press Ctrl+C in the terminal to stop.

## Everyday workflow
```
git checkout main
git pull
git checkout -b my-task-name
# ...make changes...
git add .
git commit -m "Say what changed"
git push -u origin my-task-name
```
Then open a pull request on GitHub; the other person reviews and merges. Never push straight to main.
