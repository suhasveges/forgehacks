# Contributing to Waypoint

Thanks for helping! Waypoint matches students to real, hand-checked opportunities, so accuracy matters more than speed.

## Suggest or fix a listing
- **New opportunity:** use the [Suggest an opportunity](https://github.com/suhasveges/forgehacks/issues/new/choose) issue form.
- **Wrong date or dead link:** open an issue with the listing's name and a link to the official page.

## Change the code
1. First-time setup (Mac or Windows): [docs/SETUP.md](docs/SETUP.md).
2. `git checkout main`, `git pull`, then make a branch for **one** change.
3. Run the tests before you push: `npm run test:unit`, `npm run test:rules`, `npm run test:auth`, `npm run test:ui`.
4. After changing a listing's title, summary or tags, run `npm --prefix ai run embed`.
5. Push and open a pull request; the other team member reviews and merges. Nobody commits straight to `main`.

## Rules we keep
- Plain HTML, CSS and JavaScript in `public/`, no build step. Paths use forward slashes so everything works on Mac and Windows.
- No API keys or secrets in the repo, ever. The AI runs on the student's device.
- `firestore.rules` denies everything by default; every new rule needs a test in `tests/rules/rules.test.js`.
